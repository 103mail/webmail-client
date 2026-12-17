// The customer's lists, groups and tasks, kept in step with the server.
//
// Unlike the other sections this is a store rather than a request per screen:
// the smart lists are computed from every task the customer has (server ADR
// 25), so all of them are read once through the change feed and kept here.
// The feed is polled every 30 seconds and when the window gains focus, and
// changes made here are shown at once and sent behind the user's back.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import type { ApiTaskChanges, TaskInput, TaskListInput } from "../api/types";
import type { Task, TaskGroup, TaskList } from "./model";
import { nextInstance, uuidv7 } from "./model";

const POLL_MS = 30_000;

interface State {
  lists: Map<number, TaskList>;
  groups: Map<number, TaskGroup>;
  /** By federationId, which a task has before the server has answered its POST. */
  tasks: Map<string, Task>;
}

const EMPTY: State = { lists: new Map(), groups: new Map(), tasks: new Map() };

export type TaskStatus = "loading" | "ready" | "unavailable" | "error";

export interface TaskStore {
  status: TaskStatus;
  lists: TaskList[];
  groups: TaskGroup[];
  tasks: Task[];
  /** The mailbox new lists go in, and the addresses that are this customer's. */
  mailboxId: number | null;
  myAddresses: Set<string>;
  /** The last thing that went wrong, in words, for a snackbar. */
  error: string;
  clearError: () => void;
  sync: () => void;

  addTask: (listId: number, fields: TaskInput & { title: string }) => Task;
  updateTask: (task: Task, changes: TaskInput) => void;
  setDone: (task: Task, done: boolean) => void;
  deleteTask: (task: Task) => void;

  addList: (name: string, groupId?: number) => Promise<TaskList | null>;
  editList: (list: TaskList, changes: TaskListInput) => void;
  deleteList: (list: TaskList) => void;
  addMember: (list: TaskList, email: string) => Promise<boolean>;
  removeMember: (list: TaskList, email: string) => Promise<void>;

  addGroup: (name: string) => Promise<TaskGroup | null>;
  editGroup: (group: TaskGroup, changes: { name?: string; position?: number; collapsed?: boolean }) => void;
  deleteGroup: (group: TaskGroup) => void;
}

// A server from before categories and assignees leaves them out.
function normal(task: Task): Task {
  return { ...task, steps: task.steps ?? [], categories: task.categories ?? [], assignee: task.assignee ?? null };
}

function describe(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 403) return `${fallback} Only the owner of the list can do that.`;
    if (err.status === 404) return `${fallback} It is no longer there.`;
    if (err.status === 400) return `${fallback} The server did not accept it.`;
  }
  return fallback;
}

export function useTaskStore(): TaskStore {
  const { user, api } = useSession();
  const [state, setState] = useState<State>(EMPTY);
  const [status, setStatus] = useState<TaskStatus>("loading");
  const [error, setError] = useState("");
  const [mailbox, setMailbox] = useState<{ id: number; addresses: Set<string> } | null>(null);

  const cursor = useRef(0);
  const polling = useRef(false);
  // A server without tasks answers 404. It is asked again on focus rather
  // than every 30 seconds.
  const missing = useRef(false);
  const again = useRef(false);
  // Tasks with a change on its way. The feed leaves them alone, because what
  // it has may be from before the change; the answer to the change is newer.
  const pending = useRef(new Map<string, number>());
  // The server's id of a task whose POST is on its way.
  const creating = useRef(new Map<string, Promise<number>>());

  const hold = (key: string) => pending.current.set(key, (pending.current.get(key) ?? 0) + 1);
  const release = (key: string) => {
    const n = (pending.current.get(key) ?? 1) - 1;
    if (n <= 0) pending.current.delete(key);
    else pending.current.set(key, n);
  };

  const apply = useCallback((changes: ApiTaskChanges, full: boolean) => {
    setState((previous) => {
      const lists = full ? new Map<number, TaskList>() : new Map(previous.lists);
      const groups = full ? new Map<number, TaskGroup>() : new Map(previous.groups);
      const tasks = full ? new Map<string, Task>() : new Map(previous.tasks);
      if (full) {
        // A full read replaces everything except what is on its way.
        for (const [key, task] of previous.tasks) {
          if (pending.current.has(key)) tasks.set(key, task);
        }
      }
      for (const list of changes.lists ?? []) {
        if (list.deleted) lists.delete(list.listId);
        else lists.set(list.listId, list);
      }
      for (const group of changes.groups ?? []) {
        if (group.deleted) groups.delete(group.groupId);
        else groups.set(group.groupId, group);
      }
      for (const task of changes.tasks ?? []) {
        if (pending.current.has(task.federationId)) continue;
        if (task.deleted) {
          tasks.delete(task.federationId);
          for (const [key, t] of tasks) if (t.taskId === task.taskId) tasks.delete(key);
        } else {
          tasks.set(task.federationId, normal(task));
        }
      }
      // The tasks of a list that is gone, deleted or left, go with it.
      for (const [key, t] of tasks) {
        if (!lists.has(t.listId) && !pending.current.has(key)) tasks.delete(key);
      }
      return { lists, groups, tasks };
    });
  }, []);

  const poll = useCallback(async () => {
    if (polling.current) {
      again.current = true;
      return;
    }
    polling.current = true;
    try {
      for (;;) {
        const since = cursor.current;
        const changes = await api.taskChanges(user.customerId, since);
        apply(changes, since === 0);
        cursor.current = changes.cursor;
        missing.current = false;
        setStatus("ready");
        if (!changes.more && !again.current) break;
        again.current = false;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        missing.current = true;
        setStatus("unavailable");
      }
      else setStatus((s) => (s === "loading" ? "error" : s));
    } finally {
      polling.current = false;
    }
  }, [api, user.customerId, apply]);

  // Starts again from nothing, after a change the server refused, so that
  // what is shown is what the server has.
  const resync = useCallback(() => {
    cursor.current = 0;
    void poll();
  }, [poll]);

  useEffect(() => {
    cursor.current = 0;
    void poll();
    const timer = window.setInterval(() => {
      if (!document.hidden && !missing.current) void poll();
    }, POLL_MS);
    const onFocus = () => void poll();
    const onVisible = () => {
      if (!document.hidden) void poll();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [poll]);

  // A list belongs to a mailbox (ADR 25), and new ones go in the default one.
  useEffect(() => {
    let live = true;
    api.mailboxes(user.customerId).then(
      (mailboxes) => {
        if (!live) return;
        const chosen = mailboxes.find((m) => m.isDefault) ?? mailboxes[0];
        setMailbox({
          id: chosen?.mailboxId ?? 0,
          addresses: new Set(mailboxes.map((m) => m.senderEmail.toLowerCase())),
        });
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [api, user.customerId]);

  const fail = useCallback(
    (err: unknown, fallback: string) => {
      setError(describe(err, fallback));
      resync();
    },
    [resync],
  );

  const put = (task: Task) =>
    setState((s) => {
      const tasks = new Map(s.tasks);
      tasks.set(task.federationId, task);
      return { ...s, tasks };
    });

  const taskIdOf = useCallback(async (task: Task): Promise<number> => {
    if (task.taskId) return task.taskId;
    const created = creating.current.get(task.federationId);
    if (!created) throw new Error("task not saved");
    return created;
  }, []);

  const addTask = useCallback(
    (listId: number, fields: TaskInput & { title: string }): Task => {
      const now = new Date().toISOString();
      const federationId = uuidv7();
      const task: Task = {
        taskId: 0,
        listId,
        federationId,
        title: fields.title,
        note: fields.note ?? "",
        isImportant: fields.isImportant ?? false,
        isDone: false,
        doneAt: null,
        dueDate: fields.dueDate ?? null,
        repeat: fields.repeat ?? null,
        steps: fields.steps ?? [],
        position: fields.position ?? 0,
        myDay: fields.myDay ?? null,
        myDayAt: fields.myDay ? now : null,
        remindAt: fields.remindAt ?? null,
        categories: fields.categories ?? [],
        assignee: fields.assignee || null,
        createdAt: now,
        createdBy: "",
        changedAt: now,
        changedBy: "",
      };
      put(task);
      hold(federationId);
      const request = api.addTask(listId, { ...fields, federationId });
      creating.current.set(
        federationId,
        request.then((saved) => saved.taskId),
      );
      request.then(
        (saved) => {
          release(federationId);
          // Changes made while the POST was on its way are sent after it and
          // answered with the task as it then is, so only the id is taken here
          // when one of those is still out.
          if (pending.current.has(federationId)) {
            setState((s) => {
              const current = s.tasks.get(federationId);
              if (!current) return s;
              const tasks = new Map(s.tasks);
              tasks.set(federationId, { ...current, taskId: saved.taskId });
              return { ...s, tasks };
            });
          } else {
            put(normal(saved));
          }
          creating.current.delete(federationId);
        },
        (err: unknown) => {
          release(federationId);
          creating.current.delete(federationId);
          fail(err, `"${fields.title}" could not be added.`);
        },
      );
      // A promise nobody awaits must not be reported as unhandled.
      creating.current.get(federationId)?.catch(() => {});
      return task;
    },
    [api, fail],
  );

  const updateTask = useCallback(
    (task: Task, changes: TaskInput) => {
      const key = task.federationId;
      const changedAt = new Date().toISOString();
      setState((s) => {
        const current = s.tasks.get(key);
        if (!current) return s;
        const next: Task = { ...current, ...(changes as Partial<Task>), changedAt };
        if (changes.isDone === true && !current.isDone) next.doneAt = changedAt;
        if (changes.isDone === false) next.doneAt = null;
        if (changes.myDay !== undefined) next.myDayAt = changes.myDay ? changedAt : null;
        if (changes.categories !== undefined) next.categories = changes.categories ?? [];
        if (changes.assignee !== undefined) next.assignee = changes.assignee ? changes.assignee.toLowerCase() : null;
        // A task moved to another list keeps its assignee only if they are a
        // member there too, as the server does.
        if (changes.listId !== undefined && changes.listId !== current.listId && next.assignee) {
          const target = s.lists.get(changes.listId);
          const lower = next.assignee;
          if (!target?.members?.some((m) => m.email.toLowerCase() === lower)) next.assignee = null;
        }
        const tasks = new Map(s.tasks);
        tasks.set(key, next);
        return { ...s, tasks };
      });
      hold(key);
      void taskIdOf(task)
        .then((taskId) => api.editTask(taskId, { ...changes, changedAt }))
        .then(
          (saved) => {
            release(key);
            setState((s) => {
              const tasks = new Map(s.tasks);
              // A move to another list answers a new task in that list.
              if (saved.federationId !== key) tasks.delete(key);
              if (!pending.current.has(saved.federationId)) {
                tasks.set(saved.federationId, normal(saved));
              }
              return { ...s, tasks };
            });
          },
          (err: unknown) => {
            release(key);
            fail(err, `"${task.title}" could not be changed.`);
          },
        );
    },
    [api, taskIdOf, fail],
  );

  const setDone = useCallback(
    (task: Task, done: boolean) => {
      if (task.isDone === done) return;
      // Completing a repeating task makes the next one (ADR 25): the done one
      // stops repeating and the next takes its place in the list.
      const next = done ? nextInstance(task, new Date()) : null;
      updateTask(task, next ? { isDone: true, repeat: null } : { isDone: done });
      if (next) {
        addTask(task.listId, {
          title: next.title,
          note: next.note,
          isImportant: next.isImportant,
          dueDate: next.dueDate,
          repeat: next.repeat,
          steps: next.steps,
          remindAt: next.remindAt,
          position: next.position,
          ...(next.categories.length > 0 && { categories: next.categories }),
          ...(next.assignee && { assignee: next.assignee }),
        });
      }
    },
    [updateTask, addTask],
  );

  const deleteTask = useCallback(
    (task: Task) => {
      const key = task.federationId;
      setState((s) => {
        const tasks = new Map(s.tasks);
        tasks.delete(key);
        return { ...s, tasks };
      });
      hold(key);
      void taskIdOf(task)
        .then((taskId) => api.deleteTask(taskId))
        .then(
          () => release(key),
          (err: unknown) => {
            release(key);
            fail(err, `"${task.title}" could not be deleted.`);
          },
        );
    },
    [api, taskIdOf, fail],
  );

  const putList = (list: TaskList) =>
    setState((s) => {
      const lists = new Map(s.lists);
      lists.set(list.listId, list);
      return { ...s, lists };
    });

  const addList = useCallback(
    async (name: string, groupId?: number): Promise<TaskList | null> => {
      if (!mailbox?.id) {
        setError("There is no mailbox to keep the list in.");
        return null;
      }
      try {
        const list = await api.addTaskList(mailbox.id, { name, federationId: uuidv7(), groupId });
        putList(list);
        return list;
      } catch (err) {
        fail(err, `The list "${name}" could not be made.`);
        return null;
      }
    },
    [api, mailbox, fail],
  );

  const editList = useCallback(
    (list: TaskList, changes: TaskListInput) => {
      setState((s) => {
        const current = s.lists.get(list.listId);
        if (!current) return s;
        const lists = new Map(s.lists);
        lists.set(list.listId, { ...current, ...(changes as Partial<TaskList>) });
        return { ...s, lists };
      });
      api.editTaskList(list.listId, changes).then(putList, (err: unknown) =>
        fail(err, `The list "${list.name}" could not be changed.`),
      );
    },
    [api, fail],
  );

  const deleteList = useCallback(
    (list: TaskList) => {
      setState((s) => {
        const lists = new Map(s.lists);
        lists.delete(list.listId);
        const tasks = new Map([...s.tasks].filter(([, t]) => t.listId !== list.listId));
        return { ...s, lists, tasks };
      });
      api.deleteTaskList(list.listId).then(
        () => {},
        (err: unknown) => fail(err, `The list "${list.name}" could not be removed.`),
      );
    },
    [api, fail],
  );

  const addMember = useCallback(
    async (list: TaskList, email: string): Promise<boolean> => {
      try {
        const answer = await api.addTaskListMember(list.listId, email);
        if (answer.list) putList(answer.list);
        return answer.added;
      } catch (err) {
        setError(describe(err, `${email} could not be added.`));
        return false;
      }
    },
    [api],
  );

  const removeMember = useCallback(
    async (list: TaskList, email: string) => {
      try {
        await api.removeTaskListMember(list.listId, email);
        putList({
          ...list,
          members: list.members.filter((m) => m.email.toLowerCase() !== email.toLowerCase()),
          isShared: list.members.length > 2,
        });
        void poll();
      } catch (err) {
        setError(describe(err, `${email} could not be removed.`));
      }
    },
    [api, poll],
  );

  const addGroup = useCallback(
    async (name: string): Promise<TaskGroup | null> => {
      try {
        const group = await api.addTaskGroup(user.customerId, name);
        setState((s) => ({ ...s, groups: new Map(s.groups).set(group.groupId, group) }));
        return group;
      } catch (err) {
        fail(err, `The group "${name}" could not be made.`);
        return null;
      }
    },
    [api, user.customerId, fail],
  );

  const editGroup = useCallback(
    (group: TaskGroup, changes: { name?: string; position?: number; collapsed?: boolean }) => {
      setState((s) => ({ ...s, groups: new Map(s.groups).set(group.groupId, { ...group, ...changes }) }));
      api.editTaskGroup(group.groupId, changes).then(
        (saved) => setState((s) => ({ ...s, groups: new Map(s.groups).set(saved.groupId, saved) })),
        (err: unknown) => fail(err, `The group "${group.name}" could not be changed.`),
      );
    },
    [api, fail],
  );

  const deleteGroup = useCallback(
    (group: TaskGroup) => {
      setState((s) => {
        const groups = new Map(s.groups);
        groups.delete(group.groupId);
        const lists = new Map(s.lists);
        for (const [id, l] of lists) if (l.groupId === group.groupId) lists.set(id, { ...l, groupId: 0 });
        return { ...s, groups, lists };
      });
      api.deleteTaskGroup(group.groupId).then(
        () => {},
        (err: unknown) => fail(err, `The group "${group.name}" could not be removed.`),
      );
    },
    [api, fail],
  );

  const lists = useMemo(() => [...state.lists.values()], [state.lists]);
  const groups = useMemo(() => [...state.groups.values()], [state.groups]);
  const tasks = useMemo(() => [...state.tasks.values()], [state.tasks]);
  const myAddresses = useMemo(() => mailbox?.addresses ?? new Set<string>(), [mailbox]);
  const clearError = useCallback(() => setError(""), []);
  const sync = useCallback(() => void poll(), [poll]);

  return {
    status,
    lists,
    groups,
    tasks,
    mailboxId: mailbox?.id ?? null,
    myAddresses,
    error,
    clearError,
    sync,
    addTask,
    updateTask,
    setDone,
    deleteTask,
    addList,
    editList,
    deleteList,
    addMember,
    removeMember,
    addGroup,
    editGroup,
    deleteGroup,
  };
}
