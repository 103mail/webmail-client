import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Drawer,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  ListSubheader,
  Snackbar,
  Typography,
  lighten,
  useTheme,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import TaskAltIcon from "@mui/icons-material/TaskAlt";
import { useSession } from "../auth/AuthContext";
import type { Data, Section, Task, TaskGroup, TaskList, View } from "../tasks/model";
import {
  ALL,
  ASSIGNED,
  COMPLETED,
  IMPORTANT,
  MY_DAY,
  PLANNED,
  count,
  dateOf,
  isSmart,
  reposition,
  search as searchTasks,
  show,
  smartName,
  suggestions,
  themeColor,
} from "../tasks/model";
import { playChime, useTaskSettings } from "../tasks/settings";
import { knownCategories } from "../tasks/categories";
import { useTaskStore } from "../tasks/useTaskStore";
import { useReminders } from "../tasks/useReminders";
import { TaskSidebar } from "./tasks/TaskSidebar";
import type { SidebarEntry, SidebarItem } from "./tasks/TaskSidebar";
import { TaskSettingsDialog } from "./tasks/TaskSettingsDialog";
import { TaskListPane } from "./tasks/TaskListPane";
import { TaskDetail } from "./tasks/TaskDetail";
import { ShareDialog } from "./tasks/ShareDialog";
import { NameDialog } from "./tasks/NameDialog";

const SIDEBAR_WIDTH = 280;
const DETAIL_WIDTH = 360;

export interface TasksHeaderState {
  title: string;
  onBack?: () => void;
}

interface TasksViewProps {
  layout: "mobile" | "medium" | "large";
  /** Whether the section is on screen, which the back button only acts on then. */
  active: boolean;
  onHeaderChange?: (state: TasksHeaderState) => void;
  onAccountClick?: () => void;
  onSettingsClick?: () => void;
}

type MobilePane = "lists" | "tasks" | "detail";

type DialogState =
  | { kind: "newList" }
  | { kind: "newGroup" }
  | { kind: "renameList"; list: TaskList }
  | { kind: "renameGroup"; group: TaskGroup }
  | { kind: "share"; list: TaskList }
  | { kind: "deleteList"; list: TaskList }
  | { kind: "suggestions" }
  | { kind: "settings" }
  | null;

// The smart lists have no row on the server, so how they are sorted is kept
// in this browser.
const SMART_VIEWS_KEY = "webmail:tasks:smart-views";
const NO_VIEW: View = { sortBy: "", sortReverse: false, hideCompleted: false };

function readSmartViews(): Record<string, View> {
  try {
    return JSON.parse(window.localStorage.getItem(SMART_VIEWS_KEY) ?? "{}") as Record<string, View>;
  } catch {
    return {};
  }
}

const byPosition = <T extends { position: number }>(key: (x: T) => number) => (a: T, b: T) =>
  a.position - b.position || key(a) - key(b);

export function TasksView({ layout, active, onHeaderChange, onAccountClick, onSettingsClick }: TasksViewProps) {
  const { user } = useSession();
  const store = useTaskStore();
  const [selected, setSelected] = useState<string>(MY_DAY);
  const [query, setQuery] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<MobilePane>("lists");
  const [dialog, setDialog] = useState<DialogState>(null);
  const [smartViews, setSmartViews] = useState<Record<string, View>>(readSmartViews);
  const [settings, changeSettings] = useTaskSettings();
  const dark = useTheme().palette.mode === "dark";
  // A list's colour, lighter on a dark background so that it can be read.
  const colorOf = useCallback(
    (list: TaskList) => (dark ? lighten(themeColor(list.theme), 0.35) : themeColor(list.theme)),
    [dark],
  );

  // The day changes at midnight under an open tab, and My Day with it.
  const [today, setToday] = useState(() => dateOf(new Date()));
  useEffect(() => {
    const timer = window.setInterval(() => setToday(dateOf(new Date())), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const options = useMemo(
    () => ({
      today,
      dueTodayInMyDay: settings.dueTodayInMyDay,
      starredOnTop: settings.starredOnTop,
      myAddresses: store.myAddresses,
    }),
    [today, settings.dueTodayInMyDay, settings.starredOnTop, store.myAddresses],
  );

  /* ── lists in sidebar order ── */

  // The default list, where tasks added in a smart list go, as To Do has.
  // The server makes it, named Tasks, and marks it (ADR 25).
  const defaultList = useMemo(() => store.lists.find((l) => l.isOwner && l.isDefault) ?? null, [store.lists]);

  const { entries, ordered } = useMemo(() => {
    const others = store.lists.filter((l) => l.listId !== defaultList?.listId);
    const groups = [...store.groups].sort(byPosition((g) => g.groupId));
    const groupIds = new Set(groups.map((g) => g.groupId));
    const top: SidebarEntry[] = [
      ...others.filter((l) => !groupIds.has(l.groupId)).map((list) => ({ kind: "list" as const, list })),
      ...groups.map((group) => ({
        kind: "group" as const,
        group,
        lists: others.filter((l) => l.groupId === group.groupId).sort(byPosition((l) => l.listId)),
      })),
    ].sort((a, b) => {
      const pa = a.kind === "list" ? a.list.position : a.group.position;
      const pb = b.kind === "list" ? b.list.position : b.group.position;
      const ia = a.kind === "list" ? a.list.listId : a.group.groupId;
      const ib = b.kind === "list" ? b.list.listId : b.group.groupId;
      return pa - pb || ia - ib;
    });
    const ordered: TaskList[] = defaultList ? [defaultList] : [];
    for (const e of top) {
      if (e.kind === "list") ordered.push(e.list);
      else ordered.push(...e.lists);
    }
    return { entries: top, ordered };
  }, [store.lists, store.groups, defaultList]);

  const data: Data = useMemo(() => ({ tasks: store.tasks, lists: ordered }), [store.tasks, ordered]);
  const listById = useMemo(() => new Map(store.lists.map((l) => [l.listId, l])), [store.lists]);
  const listNames = useMemo(() => new Map(store.lists.map((l) => [l.listId, l.name])), [store.lists]);

  // A list that went away, deleted, left or unshared, is not left selected.
  useEffect(() => {
    if (!isSmart(selected) && store.status === "ready" && !listById.has(Number(selected))) {
      setSelected(MY_DAY);
    }
  }, [selected, listById, store.status]);

  /* ── what is shown ── */

  const currentList = isSmart(selected) ? null : listById.get(Number(selected)) ?? null;
  const view: View = currentList
    ? { sortBy: currentList.sortBy || "", sortReverse: currentList.sortReverse, hideCompleted: currentList.hideCompleted }
    : smartViews[selected] ?? NO_VIEW;
  const searching = query.trim() !== "";
  const sections: Section[] = useMemo(
    () => (searching ? searchTasks(data, query, false) : show(data, selected, view, options)),
    // view is rebuilt each render; its fields are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, query, searching, selected, view.sortBy, view.sortReverse, view.hideCompleted, options],
  );
  const counter = useCallback((id: string) => count(data, id, options), [data, options]);

  // The smart lists the settings show. My Day is always there, and an empty
  // one that is open stays until another is chosen.
  const showSmart = useCallback(
    (id: string) => {
      const shown =
        id === MY_DAY ||
        (id === IMPORTANT && settings.showImportant) ||
        (id === PLANNED && settings.showPlanned) ||
        (id === ASSIGNED && settings.showAssigned) ||
        (id === ALL && settings.showAll) ||
        (id === COMPLETED && settings.showCompleted);
      if (!shown || !settings.autoHideEmpty || id === MY_DAY || id === selected) return shown;
      return id === COMPLETED ? store.tasks.some((t) => t.isDone) : counter(id) > 0;
    },
    [settings, selected, store.tasks, counter],
  );

  const title = searching
    ? `Searching for "${query.trim()}"`
    : currentList
      ? currentList.name
      : smartName(selected);
  const subtitle =
    !searching && selected === MY_DAY
      ? new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })
      : undefined;

  const selectedTask = useMemo(
    () => store.tasks.find((t) => t.federationId === selectedKey) ?? null,
    [store.tasks, selectedKey],
  );

  /* ── navigation ── */

  const mobile = layout === "mobile";

  const goBack = useCallback(() => {
    history.back();
  }, []);

  // On a phone each level is a page of its own, and the back button goes up
  // one level, as it does in the mail section.
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const state = e.state as { tasksPane?: MobilePane } | null;
      const pane = state?.tasksPane ?? "lists";
      setMobilePane(pane);
      if (pane !== "detail") setSelectedKey(null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const push = (pane: MobilePane) => {
    setMobilePane(pane);
    history.pushState({ tasksPane: pane }, "");
  };

  const selectView = (id: string) => {
    setSelected(id);
    setQuery("");
    setSelectedKey(null);
    if (mobile) push("tasks");
  };

  const selectTask = useCallback(
    (task: Task) => {
      setSelectedKey(task.federationId);
      if (mobile && mobilePane !== "detail") {
        setMobilePane("detail");
        history.pushState({ tasksPane: "detail" }, "");
      }
    },
    [mobile, mobilePane],
  );

  const closeDetail = () => {
    if (mobile && mobilePane === "detail") goBack();
    else setSelectedKey(null);
  };

  const onSearch = (q: string) => {
    setQuery(q);
    if (mobile && q && mobilePane === "lists") push("tasks");
  };

  useEffect(() => {
    if (!active) return;
    if (mobile && mobilePane !== "lists") {
      const back = mobilePane === "detail" ? (currentList?.name ?? (searching ? "Search" : smartName(selected))) : "Tasks";
      onHeaderChange?.({ title: back, onBack: goBack });
    } else {
      onHeaderChange?.({ title: "Tasks" });
    }
  }, [active, mobile, mobilePane, currentList?.name, selected, searching, onHeaderChange, goBack]);

  /* ── changes ── */

  const setView = (changes: Partial<View>) => {
    if (currentList) {
      store.editList(currentList, changes);
      return;
    }
    setSmartViews((all) => {
      const next = { ...all, [selected]: { ...(all[selected] ?? NO_VIEW), ...changes } };
      try {
        window.localStorage.setItem(SMART_VIEWS_KEY, JSON.stringify(next));
      } catch {
        /* kept for this page only */
      }
      return next;
    });
  };

  // A task added in a smart list goes to the default list, with what puts it
  // in the smart list it was added in, as To Do does.
  const targetList = currentList ?? defaultList;
  // As in To Do, Assigned to me has no field to add a task.
  const canAdd = !searching && selected !== COMPLETED && selected !== ASSIGNED && targetList !== null;
  const addTask = (title: string) => {
    if (!targetList) return;
    // First or last in the manual order of the list, as the settings say.
    const inList = store.tasks.filter((t) => t.listId === targetList.listId).map((t) => t.position);
    const position =
      inList.length === 0 ? 0 : settings.addOnTop ? Math.min(...inList) - 1 : Math.max(...inList) + 1;
    store.addTask(targetList.listId, {
      title,
      position,
      myDay: selected === MY_DAY ? today : undefined,
      isImportant: selected === IMPORTANT ? true : undefined,
      dueDate: selected === PLANNED ? today : undefined,
    });
  };

  const toggleDone = useCallback(
    (task: Task) => {
      if (!task.isDone && settings.completionSound) playChime();
      store.setDone(task, !task.isDone);
    },
    [store, settings.completionSound],
  );

  // A dragged task gets a position between its new neighbours, which is one
  // change; ties between positions can make more.
  const reorderTask = useCallback(
    (task: Task, order: Task[]) => {
      const changes = reposition(
        order.map((t) => ({ key: t.federationId, position: t.position })),
        task.federationId,
      );
      for (const t of order) {
        const position = changes.get(t.federationId);
        if (position !== undefined) store.updateTask(t, { position });
      }
    },
    [store],
  );

  // The same for a list or group in the sidebar. A list's position counts in
  // its group, or among the groups and lists at the top (todo4win's sidebar).
  const reorderSide = (moved: SidebarItem, groupId: number, order: SidebarItem[]) => {
    const keyOf = (x: SidebarItem) => (x.kind === "list" ? `l${x.list.listId}` : `g${x.group.groupId}`);
    const movedKey = keyOf(moved);
    const changes = reposition(
      order.map((x) => ({ key: keyOf(x), position: x.kind === "list" ? x.list.position : x.group.position })),
      movedKey,
    );
    for (const x of order) {
      const position = changes.get(keyOf(x));
      if (x.kind === "group") {
        if (position !== undefined) store.editGroup(x.group, { position });
      } else if (keyOf(x) === movedKey && x.list.groupId !== groupId) {
        store.editList(x.list, { groupId, ...(position !== undefined && { position }) });
      } else if (position !== undefined) {
        store.editList(x.list, { position });
      }
    }
  };
  const toggleImportant = useCallback(
    (task: Task) => store.updateTask(task, { isImportant: !task.isImportant }),
    [store],
  );

  const nameOf = useCallback(
    (email: string) => {
      const lower = email.toLowerCase();
      if (store.myAddresses.has(lower)) return "you";
      for (const l of store.lists) {
        const m = (l.members ?? []).find((x) => x.email.toLowerCase() === lower);
        if (m?.name) return m.name;
      }
      return email;
    },
    [store.myAddresses, store.lists],
  );

  // The assignee's name as the task's list has it, else the address.
  const assigneeName = useCallback(
    (task: Task) => {
      if (!task.assignee) return "";
      const lower = task.assignee.toLowerCase();
      const m = (listById.get(task.listId)?.members ?? []).find((x) => x.email.toLowerCase() === lower);
      return m?.name || task.assignee;
    },
    [listById],
  );

  // What the category picker offers: the defaults and every name in use.
  const categories = useMemo(() => knownCategories(store.tasks.flatMap((t) => t.categories)), [store.tasks]);

  const openFromReminder = useCallback(
    (task: Task) => {
      setSelected(String(task.listId));
      setQuery("");
      setSelectedKey(task.federationId);
      if (mobile) {
        setMobilePane("detail");
        history.pushState({ tasksPane: "detail" }, "");
      }
    },
    [mobile],
  );
  const reminder = useReminders(
    user.customerId,
    store.tasks,
    store.status === "ready",
    settings.reminders,
    openFromReminder,
  );

  /* ── pieces ── */

  const sidebar = (
    <TaskSidebar
      entries={entries}
      defaultList={defaultList}
      selected={selected}
      count={counter}
      onSelect={selectView}
      search={query}
      onSearch={onSearch}
      onNewList={() => setDialog({ kind: "newList" })}
      onNewGroup={() => setDialog({ kind: "newGroup" })}
      onToggleGroup={(g) => store.editGroup(g, { collapsed: !g.collapsed })}
      onRenameGroup={(group) => setDialog({ kind: "renameGroup", group })}
      onUngroup={(g) => store.deleteGroup(g)}
      showSettingsAccount={mobile}
      onAccountClick={onAccountClick}
      onSettingsClick={onSettingsClick}
      showSmart={showSmart}
      colorOf={colorOf}
      onTaskSettings={() => setDialog({ kind: "settings" })}
      onReorder={reorderSide}
    />
  );

  const emptyText = searching
    ? "Nothing found."
    : selected === MY_DAY
      ? "Focus on your day. Add tasks you want to do today."
      : selected === COMPLETED
        ? "No completed tasks yet."
        : selected === PLANNED
          ? "Tasks with a due date or a reminder show up here."
          : selected === IMPORTANT
            ? "Star tasks to find them here."
            : selected === ASSIGNED
              ? "Tasks assigned to you in shared lists show up here."
              : "No tasks yet.";

  const listPane = (
    <TaskListPane
      viewId={searching ? "search" : selected}
      title={title}
      subtitle={subtitle}
      list={searching ? null : currentList}
      isDefaultList={currentList !== null && currentList.listId === defaultList?.listId}
      searching={searching}
      sections={sections}
      listNames={currentList && !searching ? null : listNames}
      assigneeName={assigneeName}
      today={today}
      view={view}
      canSort={!searching && selected !== COMPLETED}
      canAdd={canAdd}
      groups={store.groups}
      selectedKey={selectedKey}
      onSelect={selectTask}
      onToggleDone={toggleDone}
      onToggleImportant={toggleImportant}
      onAdd={addTask}
      onView={setView}
      onRename={() => currentList && setDialog({ kind: "renameList", list: currentList })}
      onShare={() => currentList && setDialog({ kind: "share", list: currentList })}
      onDelete={() => {
        if (!currentList) return;
        if (settings.confirmDelete) setDialog({ kind: "deleteList", list: currentList });
        else store.deleteList(currentList);
      }}
      onMoveToGroup={(groupId) => currentList && store.editList(currentList, { groupId })}
      onSuggestions={selected === MY_DAY && !searching ? () => setDialog({ kind: "suggestions" }) : undefined}
      emptyText={emptyText}
      titleColor={currentList && !searching ? colorOf(currentList) : undefined}
      onTheme={(theme) => currentList && store.editList(currentList, { theme })}
      canReorder={!searching && view.sortBy === "" && (currentList !== null || selected === MY_DAY)}
      starredOnTop={settings.starredOnTop}
      onReorder={reorderTask}
    />
  );

  const detail = selectedTask && (
    <TaskDetail
      key={selectedTask.federationId}
      task={selectedTask}
      list={listById.get(selectedTask.listId)}
      lists={ordered}
      today={today}
      nameOf={nameOf}
      categories={categories}
      confirmDelete={settings.confirmDelete}
      onChange={(changes) => store.updateTask(selectedTask, changes)}
      onToggleDone={() => toggleDone(selectedTask)}
      onDelete={() => {
        store.deleteTask(selectedTask);
        closeDetail();
      }}
      onClose={closeDetail}
    />
  );

  const shareList = dialog?.kind === "share" ? listById.get(dialog.list.listId) ?? dialog.list : null;

  const dialogs = (
    <>
      {dialog?.kind === "newList" && (
        <NameDialog
          title="New list"
          label="Name"
          initial="Untitled list"
          action="Create"
          onClose={() => setDialog(null)}
          onSave={(name) => {
            setDialog(null);
            void store.addList(name).then((list) => list && selectView(String(list.listId)));
          }}
        />
      )}
      {dialog?.kind === "newGroup" && (
        <NameDialog
          title="New group"
          label="Name"
          initial="Untitled group"
          action="Create"
          onClose={() => setDialog(null)}
          onSave={(name) => {
            setDialog(null);
            void store.addGroup(name);
          }}
        />
      )}
      {dialog?.kind === "renameList" && (
        <NameDialog
          title="Rename list"
          label="Name"
          initial={dialog.list.name}
          action="Save"
          onClose={() => setDialog(null)}
          onSave={(name) => {
            store.editList(dialog.list, { name });
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "renameGroup" && (
        <NameDialog
          title="Rename group"
          label="Name"
          initial={dialog.group.name}
          action="Save"
          onClose={() => setDialog(null)}
          onSave={(name) => {
            store.editGroup(dialog.group, { name });
            setDialog(null);
          }}
        />
      )}
      {shareList && (
        <ShareDialog
          list={shareList}
          myAddresses={store.myAddresses}
          onAdd={(email) => store.addMember(shareList, email)}
          onRemove={(email) => store.removeMember(shareList, email)}
          onLeave={() => {
            setDialog(null);
            store.deleteList(shareList);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "deleteList" && (
        <Dialog open onClose={() => setDialog(null)}>
          <DialogTitle>{dialog.list.isOwner ? "Delete list" : "Leave list"}</DialogTitle>
          <DialogContent>
            <Typography>
              {dialog.list.isOwner
                ? `"${dialog.list.name}" and its tasks will be deleted${dialog.list.isShared ? " for everyone it is shared with" : ""}. This cannot be undone.`
                : `You will no longer see "${dialog.list.name}". It goes on for its other members.`}
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDialog(null)}>Cancel</Button>
            <Button
              color="error"
              variant="contained"
              onClick={() => {
                store.deleteList(dialog.list);
                setDialog(null);
              }}
            >
              {dialog.list.isOwner ? "Delete" : "Leave"}
            </Button>
          </DialogActions>
        </Dialog>
      )}
      {dialog?.kind === "settings" && (
        <TaskSettingsDialog settings={settings} onChange={changeSettings} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "suggestions" && (
        <SuggestionsDialog
          sections={suggestions(data, today, new Date())}
          listNames={listNames}
          onAdd={(task) => store.updateTask(task, { myDay: today })}
          onClose={() => setDialog(null)}
        />
      )}
      <Snackbar
        open={Boolean(store.error)}
        autoHideDuration={8000}
        onClose={store.clearError}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        sx={{ bottom: mobile ? { xs: 72 } : undefined }}
      >
        <Alert severity="error" onClose={store.clearError}>
          {store.error}
        </Alert>
      </Snackbar>
      <Snackbar
        open={Boolean(reminder.inPage)}
        autoHideDuration={60_000}
        onClose={(_e, reason) => {
          if (reason !== "clickaway") reminder.dismiss();
        }}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert
          severity="info"
          onClose={reminder.dismiss}
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => {
                if (reminder.inPage) openFromReminder(reminder.inPage);
                reminder.dismiss();
              }}
            >
              Open
            </Button>
          }
        >
          Reminder: {reminder.inPage?.title}
        </Alert>
      </Snackbar>
    </>
  );

  if (store.status === "loading") {
    return (
      <Box sx={{ display: "flex", flexGrow: 1, alignItems: "center", justifyContent: "center" }}>
        <CircularProgress />
      </Box>
    );
  }
  if (store.status === "unavailable" || store.status === "error") {
    return (
      <Box sx={{ display: "flex", flexGrow: 1, alignItems: "center", justifyContent: "center", p: 3 }}>
        <Box sx={{ textAlign: "center", color: "text.secondary" }}>
          <TaskAltIcon sx={{ fontSize: 64, mb: 1 }} />
          <Typography>
            {store.status === "unavailable"
              ? "Tasks are not available on this server yet."
              : "Your tasks could not be loaded."}
          </Typography>
          {store.status === "error" && (
            <Button sx={{ mt: 1 }} onClick={store.sync}>
              Try again
            </Button>
          )}
        </Box>
      </Box>
    );
  }

  if (mobile) {
    return (
      <Box sx={{ flexGrow: 1, minWidth: 0, display: "flex", flexDirection: "column", height: "100%" }}>
        {mobilePane === "lists" && sidebar}
        {mobilePane === "tasks" && listPane}
        {mobilePane === "detail" && (detail ?? listPane)}
        {dialogs}
      </Box>
    );
  }

  return (
    <Box sx={{ display: "flex", flexGrow: 1, minHeight: 0, height: "100%" }}>
      <Box
        sx={{
          width: SIDEBAR_WIDTH,
          flexShrink: 0,
          borderRight: 1,
          borderColor: "divider",
          bgcolor: "background.paper",
          overflow: "hidden",
        }}
      >
        {sidebar}
      </Box>
      <Box sx={{ flexGrow: 1, minWidth: 0, bgcolor: "background.default" }}>{listPane}</Box>
      {layout === "large" ? (
        detail && (
          <Box sx={{ width: DETAIL_WIDTH, flexShrink: 0, borderLeft: 1, borderColor: "divider" }}>{detail}</Box>
        )
      ) : (
        <Drawer
          anchor="right"
          open={Boolean(detail)}
          onClose={() => setSelectedKey(null)}
          sx={{
            "& .MuiDrawer-paper": {
              width: DETAIL_WIDTH,
              mt: { xs: "56px", sm: "64px" },
              height: { xs: "calc(100% - 56px)", sm: "calc(100% - 64px)" },
            },
          }}
        >
          {detail}
        </Drawer>
      )}
      {dialogs}
    </Box>
  );
}

// What the light bulb of My Day offers: tasks left over from an earlier My
// Day, overdue, due soon, or recently added.
function SuggestionsDialog({
  sections,
  listNames,
  onAdd,
  onClose,
}: {
  sections: Section[];
  listNames: Map<number, string>;
  onAdd: (task: Task) => void;
  onClose: () => void;
}) {
  const [added, setAdded] = useState<Set<string>>(() => new Set());
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Suggestions</DialogTitle>
      <DialogContent sx={{ px: 1 }}>
        {sections.length === 0 && (
          <Typography color="textSecondary" sx={{ px: 2 }}>
            Nothing to suggest right now.
          </Typography>
        )}
        {sections.map((s) => (
          <List
            key={s.title}
            dense
            subheader={<ListSubheader disableSticky>{s.title}</ListSubheader>}
          >
            {s.tasks.map((t) => (
              <ListItem
                key={t.federationId}
                disablePadding
                secondaryAction={
                  <IconButton
                    edge="end"
                    aria-label={`add ${t.title} to My Day`}
                    disabled={added.has(t.federationId)}
                    onClick={() => {
                      onAdd(t);
                      setAdded((a) => new Set(a).add(t.federationId));
                    }}
                  >
                    <AddIcon />
                  </IconButton>
                }
              >
                <ListItemButton
                  disabled={added.has(t.federationId)}
                  onClick={() => {
                    onAdd(t);
                    setAdded((a) => new Set(a).add(t.federationId));
                  }}
                >
                  <ListItemText primary={t.title} secondary={listNames.get(t.listId)} />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        ))}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Done</Button>
      </DialogActions>
    </Dialog>
  );
}

