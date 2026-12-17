// What can be said about lists and tasks without a screen: dates, repeating,
// the smart lists, sorting, search and suggestions. The server stores tasks
// and leaves all of this to the client (server ADR 25), so it follows
// todo4win's store package, which works like Microsoft To Do, rule for rule.
//
// This file imports nothing, so that it can be checked on its own.

/* ── wire shapes (task.yaml) ── */

export type RepeatUnit = "day" | "week" | "month" | "year";
export type Weekday = "su" | "mo" | "tu" | "we" | "th" | "fr" | "sa";

export interface Repeat {
  every: number;
  unit: RepeatUnit;
  /** For weeks: the days it falls on. None means the same day each week. */
  weekdays?: Weekday[];
}

export interface Step {
  id: string;
  title: string;
  isDone: boolean;
}

export interface Member {
  email: string;
  name: string;
}

export type SortBy = "" | "importance" | "due" | "myday" | "title" | "created";

export interface TaskList {
  listId: number;
  mailboxId: number;
  federationId: string;
  name: string;
  ownerEmail: string;
  ownerName: string;
  isOwner: boolean;
  isShared: boolean;
  // isDefault marks the owner's default list, Tasks, which the server makes.
  isDefault: boolean;
  members: Member[];
  revision: number;
  groupId: number;
  position: number;
  theme: number;
  sortBy: SortBy;
  sortReverse: boolean;
  hideCompleted: boolean;
  createdAt: string;
  deleted?: boolean;
}

export interface TaskGroup {
  groupId: number;
  name: string;
  position: number;
  collapsed: boolean;
  deleted?: boolean;
}

export interface Task {
  /** 0 while the task is only here and its POST has not been answered. */
  taskId: number;
  listId: number;
  federationId: string;
  title: string;
  note: string;
  isImportant: boolean;
  isDone: boolean;
  doneAt: string | null;
  /** YYYY-MM-DD, a day without a zone. */
  dueDate: string | null;
  repeat: Repeat | null;
  steps: Step[];
  position: number;
  /** The day the task was added to My Day. */
  myDay: string | null;
  myDayAt: string | null;
  remindAt: string | null;
  /** The task's categories, in the order they were put on it. */
  categories: string[];
  /** The lowercase address of the member the task is assigned to. */
  assignee: string | null;
  createdAt: string;
  createdBy: string;
  changedAt: string;
  changedBy: string;
  deleted?: boolean;
}

/* ── ids ── */

// A UUIDv7: 48 bits of milliseconds, then random bits with the version and
// variant set. The server takes it as the federationId of a new list or task.
export function uuidv7(now = Date.now()): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let ms = now;
  for (let i = 5; i >= 0; i--) {
    bytes[i] = ms % 256;
    ms = Math.floor(ms / 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/* ── dates ── */

// A day is "YYYY-MM-DD" in the local time zone, and the empty string is no
// day. Days compare as strings.

export function dateOf(t: Date): string {
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

/** The start of the day, local time. */
export function dayStart(d: string): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day);
}

export function addDays(d: string, n: number): string {
  const t = dayStart(d);
  return dateOf(new Date(t.getFullYear(), t.getMonth(), t.getDate() + n));
}

/** 0 is Sunday, as Date.getDay. */
export function weekdayOf(d: string): number {
  return dayStart(d).getDay();
}

export const WEEKDAYS: Weekday[] = ["su", "mo", "tu", "we", "th", "fr", "sa"];

export const daily = (): Repeat => ({ every: 1, unit: "day" });
export const weekly = (): Repeat => ({ every: 1, unit: "week" });
export const monthly = (): Repeat => ({ every: 1, unit: "month" });
export const yearly = (): Repeat => ({ every: 1, unit: "year" });
export const weekdays = (): Repeat => ({ every: 1, unit: "week", weekdays: ["mo", "tu", "we", "th", "fr"] });

function sortedDays(r: Repeat): number[] {
  const days = (r.weekdays ?? []).map((w) => WEEKDAYS.indexOf(w)).filter((i) => i >= 0);
  return [...new Set(days)].sort((a, b) => a - b);
}

export function isWeekdays(r: Repeat | null): boolean {
  return r !== null && r.every === 1 && r.unit === "week" && sortedDays(r).join() === "1,2,3,4,5";
}

// Adds months and keeps the day, or the last day of a month that is shorter:
// January 31 is followed by February 28.
function addMonths(d: string, n: number): string {
  const t = dayStart(d);
  const first = new Date(t.getFullYear(), t.getMonth() + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return dateOf(new Date(first.getFullYear(), first.getMonth(), Math.min(t.getDate(), last)));
}

/** The next date of a repetition after d. */
export function nextDate(r: Repeat, d: string): string {
  const every = Math.max(r.every, 1);
  switch (r.unit) {
    case "week": {
      const days = sortedDays(r);
      if (days.length === 0) return addDays(d, 7 * every);
      // A later day in the same week, else the first day of the week every
      // weeks later. Weeks start on Sunday, as in To Do.
      const wd = weekdayOf(d);
      for (const x of days) {
        if (x > wd) return addDays(d, x - wd);
      }
      return addDays(d, -wd + 7 * every + days[0]);
    }
    case "month":
      return addMonths(d, every);
    case "year":
      return addMonths(d, 12 * every);
    default:
      return addDays(d, every);
  }
}

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Daily", "Weekdays", "Every 2 weeks on Mon, Thu". */
export function repeatText(r: Repeat | null): string {
  if (r === null) return "";
  if (isWeekdays(r)) return "Weekdays";
  const names: Record<RepeatUnit, [string, string]> = {
    day: ["Daily", "day"],
    week: ["Weekly", "week"],
    month: ["Monthly", "month"],
    year: ["Yearly", "year"],
  };
  const n = names[r.unit] ?? names.day;
  let s = r.every > 1 ? `Every ${r.every} ${n[1]}s` : n[0];
  if (r.unit === "week" && (r.weekdays?.length ?? 0) > 0) {
    s += " on " + sortedDays(r).map((d) => SHORT_DAYS[d]).join(", ");
  }
  return s;
}

/** The sections of the Planned list. */
export const BUCKETS = ["Earlier", "Today", "Tomorrow", "This week", "Later"] as const;
export type Bucket = (typeof BUCKETS)[number];

/** This week is up to and including Saturday; Sunday starts Later. */
export function bucketOf(d: string, today: string): Bucket {
  if (d < today) return "Earlier";
  if (d === today) return "Today";
  if (d === addDays(today, 1)) return "Tomorrow";
  if (d <= addDays(today, 6 - weekdayOf(today))) return "This week";
  return "Later";
}

/** "Today", "Tomorrow", "Yesterday", or "Fri, Dec 18", with the year when it is not this year. */
export function dueText(d: string, today: string): string {
  if (d === today) return "Today";
  if (d === addDays(today, 1)) return "Tomorrow";
  if (d === addDays(today, -1)) return "Yesterday";
  const t = dayStart(d);
  const s = `${SHORT_DAYS[t.getDay()]}, ${SHORT_MONTHS[t.getMonth()]} ${t.getDate()}`;
  return t.getFullYear() !== dayStart(today).getFullYear() ? `${s}, ${t.getFullYear()}` : s;
}

/** "9:00 AM". */
export function timeText(t: Date): string {
  const h = t.getHours() % 12 || 12;
  return `${h}:${String(t.getMinutes()).padStart(2, "0")} ${t.getHours() < 12 ? "AM" : "PM"}`;
}

/** What the detail pane says about a reminder: "Remind me at 9:00 AM" and "Today". */
export function remindText(t: Date, today: string): [string, string] {
  return [`Remind me at ${timeText(t)}`, dueText(dateOf(t), today)];
}

/** The Monday of next week, as in To Do. */
export function nextWeek(today: string): string {
  let n = (8 - weekdayOf(today)) % 7;
  if (n === 0) n = 7;
  return addDays(today, n);
}

/** The next whole hour after now plus three hours, as in To Do ("Later today 4:00 PM"). */
export function laterToday(now: Date): Date {
  const hour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours());
  return new Date(hour.getTime() + (hour.getTime() === now.getTime() ? 3 : 4) * 3600_000);
}

/** The time on day d at h:m, local time. */
export function at(d: string, h: number, m = 0): Date {
  const t = dayStart(d);
  return new Date(t.getFullYear(), t.getMonth(), t.getDate(), h, m);
}

/* ── tasks ── */

export function stepsDone(t: Task): number {
  return t.steps.filter((s) => s.isDone).length;
}

export function inMyDay(t: Task, today: string): boolean {
  return t.myDay === today;
}

/** Whether the task is assigned to one of the addresses, which are lowercase. */
export function isAssignedTo(t: Task, addresses: ReadonlySet<string> | undefined): boolean {
  return Boolean(t.assignee) && Boolean(addresses?.has(t.assignee!.toLowerCase()));
}

/** A due date or a reminder puts a task in Planned. */
export function isPlanned(t: Task): boolean {
  return Boolean(t.dueDate) || Boolean(t.remindAt);
}

/** The due date, or else the day of the reminder. */
export function plannedDate(t: Task): string {
  if (t.dueDate) return t.dueDate;
  if (t.remindAt) return dateOf(new Date(t.remindAt));
  return "";
}

/** The fields a new task copies from one that repeats, as todo4win's SetDone has them. */
export interface NextInstance {
  title: string;
  note: string;
  isImportant: boolean;
  dueDate: string;
  repeat: Repeat;
  steps: Step[];
  remindAt: string | null;
  position: number;
  categories: string[];
  assignee: string | null;
}

// Completing a repeating task makes the next one: a task like it, due on the
// next date of the repetition, with its steps open again. The done one stops
// repeating. Returns null for a task that does not repeat.
export function nextInstance(t: Task, now: Date, newId: () => string = uuidv7): NextInstance | null {
  if (t.repeat === null) return null;
  const today = dateOf(now);
  const base = t.dueDate || today;
  let due = nextDate(t.repeat, base);
  // A task that was overdue goes to the next date after today, not to a date
  // that is gone already.
  while (due <= today && t.dueDate && t.dueDate < today) due = nextDate(t.repeat, due);
  let remindAt: string | null = null;
  if (t.remindAt) {
    const delta = dayStart(due).getTime() - dayStart(base).getTime();
    // Whole days, so a change of daylight saving time keeps the hour.
    const r = new Date(t.remindAt);
    const days = Math.round(delta / 86400_000);
    remindAt = new Date(r.getFullYear(), r.getMonth(), r.getDate() + days, r.getHours(), r.getMinutes()).toISOString();
  }
  return {
    title: t.title,
    note: t.note,
    isImportant: t.isImportant,
    dueDate: due,
    repeat: { ...t.repeat, weekdays: t.repeat.weekdays ? [...t.repeat.weekdays] : undefined },
    steps: t.steps.map((s) => ({ id: newId(), title: s.title, isDone: false })),
    remindAt,
    position: t.position,
    categories: [...t.categories],
    assignee: t.assignee,
  };
}

/* ── smart lists ── */

export const MY_DAY = "myday";
export const IMPORTANT = "important";
export const PLANNED = "planned";
export const ASSIGNED = "assigned";
export const ALL = "all";
export const COMPLETED = "completed";
export const SMART_IDS = [MY_DAY, IMPORTANT, PLANNED, ASSIGNED, ALL, COMPLETED] as const;

export function isSmart(id: string): boolean {
  return (SMART_IDS as readonly string[]).includes(id);
}

export function smartName(id: string): string {
  return (
    {
      myday: "My Day",
      important: "Important",
      planned: "Planned",
      assigned: "Assigned to me",
      all: "All",
      completed: "Completed",
    }[id] ?? ""
  );
}

export const SORT_NAMES: Record<Exclude<SortBy, "">, string> = {
  importance: "Importance",
  due: "Due date",
  myday: "Added to My Day",
  title: "Alphabetically",
  created: "Creation date",
};

export interface View {
  sortBy: SortBy;
  sortReverse: boolean;
  hideCompleted: boolean;
}

export interface Options {
  today: string;
  /** Shows the open tasks that are due today in My Day. */
  dueTodayInMyDay: boolean;
  /** Puts important tasks first. */
  starredOnTop: boolean;
  /** The user's own addresses, lowercase, for Assigned to me. */
  myAddresses?: ReadonlySet<string>;
}

/** To Do's defaults. */
export function defaultOptions(now = new Date()): Options {
  return { today: dateOf(now), dueTodayInMyDay: true, starredOnTop: true };
}

export interface Section {
  /** Empty for the open tasks of a list. */
  title: string;
  tasks: Task[];
  /** The Completed section, which can be folded. */
  completed: boolean;
  /** Set for a section that is one list (in All and Completed). */
  listId?: number;
}

/** What the views need besides the tasks: the lists in sidebar order. */
export interface Data {
  tasks: Task[];
  /** The default list first, then the others in the order of the sidebar. */
  lists: TaskList[];
}

// The id of a real list in the views is its listId as a string.
function inView(t: Task, id: string, o: Options): boolean {
  switch (id) {
    case MY_DAY:
      return inMyDay(t, o.today) || (o.dueTodayInMyDay && t.dueDate === o.today);
    case IMPORTANT:
      return t.isImportant;
    case PLANNED:
      return isPlanned(t);
    case ASSIGNED:
      return isAssignedTo(t, o.myAddresses);
    case ALL:
      return true;
    case COMPLETED:
      return false;
  }
  return String(t.listId) === id;
}

/** The open tasks of a list or smart list, as the sidebar counts them. */
export function count(d: Data, id: string, o: Options): number {
  return d.tasks.filter((t) => !t.isDone && inView(t, id, o)).length;
}

const cmp = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);
const boolCmp = (a: boolean, b: boolean) => (a === b ? 0 : a ? 1 : -1);
const time = (s: string | null) => (s ? new Date(s).getTime() : 0);

/** The manual order: by position, and equal positions by federationId (task.yaml). */
export function manualOrder(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => cmp(a.position, b.position) || cmp(a.federationId, b.federationId));
}

/* ── moving by hand ── */

export interface Placed {
  key: string;
  position: number;
}

// The new positions after one item was moved to its place in order, as
// todo4win's positions() works them out: the items on a longest increasing
// run of positions keep theirs, and the others get one between their
// neighbours. The moved item never keeps its own, so a move between two items
// with different positions changes one position: the moved item's, which
// goes to the midpoint. Ties, as two clients can make, change more. Returns
// only the positions that change.
export function reposition(order: Placed[], moved: string): Map<string, number> {
  const old = order.map((p) => (p.key === moved || !Number.isFinite(p.position) ? NaN : p.position));
  const keep = increasing(old);
  const out = new Map<string, number>();
  let prev = -Infinity;
  for (let i = 0; i < order.length; i++) {
    if (keep[i]) {
      prev = old[i];
      continue;
    }
    let next = Infinity;
    for (let j = i + 1; j < order.length; j++) {
      if (keep[j]) {
        next = old[j];
        break;
      }
    }
    // A moved item whose position still fits where it went keeps it.
    const own = order[i].position;
    if (order[i].key === moved && own > prev && own < next) {
      prev = own;
      continue;
    }
    let p: number;
    if (prev === -Infinity && next === Infinity) p = 0;
    else if (prev === -Infinity) p = next - 1;
    else if (next === Infinity) p = prev + 1;
    else p = (prev + next) / 2;
    if (!(p > prev && p < next)) {
      // Halved until floats ran out: number them all again.
      const all = new Map<string, number>();
      order.forEach((x, k) => {
        if (x.position !== k) all.set(x.key, k);
      });
      return all;
    }
    if (p !== order[i].position) out.set(order[i].key, p);
    prev = p;
  }
  return out;
}

// Marks a longest strictly increasing run of the positions that are not NaN.
function increasing(pos: number[]): boolean[] {
  const n = pos.length;
  const length = new Array<number>(n).fill(0);
  const from = new Array<number>(n).fill(-1);
  let best = -1;
  for (let i = 0; i < n; i++) {
    if (Number.isNaN(pos[i])) continue;
    length[i] = 1;
    for (let j = 0; j < i; j++) {
      if (!Number.isNaN(pos[j]) && pos[j] < pos[i] && length[j] + 1 > length[i]) {
        length[i] = length[j] + 1;
        from[i] = j;
      }
    }
    if (best < 0 || length[i] > length[best]) best = i;
  }
  const keep = new Array<boolean>(n).fill(false);
  for (let i = best; i >= 0; i = from[i]) keep[i] = true;
  return keep;
}

function sortTasks(tasks: Task[], v: View, o: Options): Task[] {
  let f: ((a: Task, b: Task) => number) | null = null;
  switch (v.sortBy) {
    case "importance":
      f = (a, b) => boolCmp(b.isImportant, a.isImportant);
      break;
    case "due":
      // Tasks without a due date go last, also in reverse.
      f = (a, b) => {
        if ((a.dueDate ?? "") === (b.dueDate ?? "")) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return cmp(a.dueDate, b.dueDate);
      };
      break;
    case "myday":
      f = (a, b) => cmp(time(b.myDayAt), time(a.myDayAt));
      break;
    case "title":
      f = (a, b) => cmp(a.title.toLowerCase(), b.title.toLowerCase());
      break;
    case "created":
      f = (a, b) => cmp(time(b.createdAt), time(a.createdAt));
      break;
  }
  let out = tasks;
  if (f !== null) {
    const g = f;
    const h = v.sortReverse
      ? (a: Task, b: Task) => (v.sortBy === "due" && !a.dueDate !== !b.dueDate ? g(a, b) : -g(a, b))
      : g;
    out = [...out].sort(h);
  }
  if (o.starredOnTop) out = [...out].sort((a, b) => boolCmp(b.isImportant, a.isImportant));
  return out;
}

const byDoneAt = (a: Task, b: Task) => cmp(time(b.doneAt), time(a.doneAt));

/** The sections of a list or smart list. */
export function show(d: Data, id: string, v: View, o: Options): Section[] {
  const ordered = manualOrder(d.tasks);
  const open: Task[] = [];
  const done: Task[] = [];
  for (const t of ordered) {
    if (!t.isDone && inView(t, id, o)) open.push(t);
    else if (t.isDone && id === ASSIGNED && isAssignedTo(t, o.myAddresses)) done.push(t);
    else if (t.isDone && id === MY_DAY && (inMyDay(t, o.today) || (o.dueTodayInMyDay && t.dueDate === o.today))) done.push(t);
    else if (t.isDone && (id === COMPLETED || id === ALL || String(t.listId) === id)) done.push(t);
  }
  let sorted = sortTasks(open, v, o);
  done.sort(byDoneAt);

  switch (id) {
    case PLANNED: {
      // Sections by date, each in date order; no completed tasks.
      if (v.sortBy === "") {
        sorted = [...sorted].sort((a, b) => cmp(plannedDate(a), plannedDate(b)));
      }
      const out: Section[] = [];
      for (const b of BUCKETS) {
        const ts = sorted.filter((t) => bucketOf(plannedDate(t), o.today) === b);
        if (ts.length > 0) out.push({ title: b, tasks: ts, completed: false });
      }
      return out;
    }
    case ALL: {
      const out = byList(d, sorted, false);
      if (done.length > 0 && !v.hideCompleted) out.push({ title: "Completed", tasks: done, completed: true });
      return out;
    }
    case COMPLETED:
      return byList(d, done, true);
    case IMPORTANT:
      return [{ title: "", tasks: sorted, completed: false }];
  }
  const out: Section[] = [{ title: "", tasks: sorted, completed: false }];
  if (done.length > 0 && !v.hideCompleted) out.push({ title: "Completed", tasks: done, completed: true });
  return out;
}

// Cuts tasks into a section per list, in the order of the sidebar.
function byList(d: Data, tasks: Task[], completed: boolean): Section[] {
  const out: Section[] = [];
  for (const l of d.lists) {
    const ts = tasks.filter((t) => t.listId === l.listId);
    if (ts.length > 0) out.push({ title: l.name, tasks: ts, listId: l.listId, completed });
  }
  return out;
}

// Finds the tasks whose title, note, steps, categories or list name contain all words of
// the query, case ignored. The open ones come first, then a Completed section.
export function search(d: Data, query: string, hideCompleted: boolean): Section[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const names = new Map(d.lists.map((l) => [l.listId, l.name.toLowerCase()]));
  const open: Task[] = [];
  const done: Task[] = [];
  for (const t of manualOrder(d.tasks)) {
    let text = `${t.title}\n${t.note}`.toLowerCase();
    for (const s of t.steps) text += "\n" + s.title.toLowerCase();
    for (const c of t.categories) text += "\n" + c.toLowerCase();
    text += "\n" + (names.get(t.listId) ?? "");
    if (!words.every((w) => text.includes(w))) continue;
    (t.isDone ? done : open).push(t);
  }
  const out: Section[] = [{ title: "", tasks: open, completed: false }];
  if (done.length > 0 && !hideCompleted) out.push({ title: "Completed", tasks: done.sort(byDoneAt), completed: true });
  return out;
}

// The tasks My Day suggests, in sections: left over from an earlier My Day,
// overdue, due soon, and recently added. A task is in one section only, and
// never when it is in My Day already.
export function suggestions(d: Data, today: string, now: Date): Section[] {
  const seen = new Set<string>();
  const ordered = manualOrder(d.tasks);
  const out: Section[] = [];
  const pick = (title: string, ok: (t: Task) => boolean, less?: (a: Task, b: Task) => number) => {
    let ts = ordered.filter((t) => !t.isDone && !seen.has(t.federationId) && !inMyDay(t, today) && ok(t));
    if (less) ts.sort(less);
    if (title === "Recently added") ts = ts.slice(0, 10);
    ts.forEach((t) => seen.add(t.federationId));
    if (ts.length > 0) out.push({ title, tasks: ts, completed: false });
  };
  const byDue = (a: Task, b: Task) => cmp(a.dueDate ?? "", b.dueDate ?? "");
  const yesterday = addDays(today, -1);
  pick("Yesterday", (t) => t.myDay === yesterday);
  pick("Earlier", (t) => Boolean(t.myDay) && t.myDay! < yesterday);
  pick("Overdue", (t) => Boolean(t.dueDate) && t.dueDate! < today, byDue);
  pick("Upcoming", (t) => Boolean(t.dueDate) && t.dueDate! >= today && t.dueDate! <= addDays(today, 7), byDue);
  pick(
    "Recently added",
    (t) => now.getTime() - time(t.createdAt) < 7 * 86400_000,
    (a, b) => cmp(time(b.createdAt), time(a.createdAt)),
  );
  return out;
}

/** The reminders due at now that were not shown yet, by the key reminderKey gives. */
export function dueReminders(tasks: Task[], now: Date, shown: Set<string>): Task[] {
  return tasks.filter(
    (t) => !t.isDone && t.remindAt && !shown.has(reminderKey(t)) && new Date(t.remindAt).getTime() <= now.getTime(),
  );
}

/** A reminder is a task at a time: moving the reminder makes it a new one. */
export function reminderKey(t: Task): string {
  return `${t.federationId}@${t.remindAt}`;
}

// Setting a repetition on a task without a due date makes it due today, as
// in To Do, or on the first day of the repetition from today on.
export function repeatChange(t: Task, r: Repeat | null, today: string): { repeat: Repeat | null; dueDate?: string } {
  if (r === null || t.dueDate) return { repeat: r };
  let due = today;
  if (r.unit === "week" && (r.weekdays?.length ?? 0) > 0 && !sortedDays(r).includes(weekdayOf(today))) {
    due = nextDate(r, today);
  }
  return { repeat: r, dueDate: due };
}

/* ── list themes ── */

// The colours a list can have, as todo4win's listThemes; the index is the
// list's theme on the server. The first is the default of a new list.
export const LIST_THEMES = [
  { name: "Blue", color: "#2564cf" },
  { name: "Purple", color: "#8764b8" },
  { name: "Pink", color: "#c239b3" },
  { name: "Red", color: "#d13438" },
  { name: "Orange", color: "#ca5010" },
  { name: "Green", color: "#498205" },
  { name: "Teal", color: "#038387" },
  { name: "Slate", color: "#4a5f7a" },
  { name: "Gray", color: "#69797e" },
] as const;

export function themeColor(theme: number): string {
  return LIST_THEMES[Math.max(0, Math.min(Math.trunc(theme) || 0, LIST_THEMES.length - 1))].color;
}
