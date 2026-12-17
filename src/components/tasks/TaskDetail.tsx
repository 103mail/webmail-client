import { useState } from "react";
import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  InputBase,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import RadioButtonUncheckedIcon from "@mui/icons-material/RadioButtonUnchecked";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import StarBorderIcon from "@mui/icons-material/StarBorder";
import StarIcon from "@mui/icons-material/Star";
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import WbSunnyOutlinedIcon from "@mui/icons-material/WbSunnyOutlined";
import NotificationsNoneIcon from "@mui/icons-material/NotificationsNone";
import EventOutlinedIcon from "@mui/icons-material/EventOutlined";
import RepeatIcon from "@mui/icons-material/Repeat";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import FormatListBulletedIcon from "@mui/icons-material/FormatListBulleted";
import LocalOfferOutlinedIcon from "@mui/icons-material/LocalOfferOutlined";
import PersonOutlineIcon from "@mui/icons-material/PersonOutlined";
import type { Repeat, RepeatUnit, Step, Task, TaskList, Weekday } from "../../tasks/model";
import {
  WEEKDAYS,
  addDays,
  at,
  daily,
  dateOf,
  dayStart,
  dueText,
  inMyDay,
  laterToday,
  monthly,
  nextWeek,
  remindText,
  repeatChange,
  repeatText,
  timeText,
  uuidv7,
  weekdays,
  weekly,
  yearly,
} from "../../tasks/model";
import type { TaskInput } from "../../api/types";
import { askNotificationPermission } from "../../tasks/useReminders";
import { MAX_CATEGORIES, sameCategory, validCategory } from "../../tasks/categories";
import { CategoryLabel, useCategoryColor } from "./CategoryLabel";
import { NameDialog } from "./NameDialog";

interface TaskDetailProps {
  task: Task;
  list: TaskList | undefined;
  /** Lists the task can be moved to. */
  lists: TaskList[];
  today: string;
  /** A display name for an address, "you" for the customer's own. */
  nameOf: (email: string) => string;
  /** The categories to pick from: the defaults and those on the user's tasks. */
  categories: string[];
  /** Asks before deleting, as the settings say. */
  confirmDelete: boolean;
  onChange: (changes: TaskInput) => void;
  onToggleDone: () => void;
  onDelete: () => void;
  onClose: () => void;
}

const SHORT_DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayName = (d: string) => SHORT_DAY[dayStart(d).getDay()];

function sinceText(iso: string, today: string): string {
  if (!iso) return "";
  const t = new Date(iso);
  const d = dateOf(t);
  if (d === today) return `today at ${timeText(t)}`;
  if (d === addDays(today, -1)) return "yesterday";
  return `on ${dueText(d, today)}`;
}

function localInput(t: Date): string {
  return `${dateOf(t)}T${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
}

export function TaskDetail({
  task,
  list,
  lists,
  today,
  nameOf,
  categories,
  confirmDelete: ask,
  onChange,
  onToggleDone,
  onDelete,
  onClose,
}: TaskDetailProps) {
  const [title, setTitle] = useState(task.title);
  const [note, setNote] = useState(task.note);
  const [newStep, setNewStep] = useState("");
  const [dueAnchor, setDueAnchor] = useState<HTMLElement | null>(null);
  const [remindAnchor, setRemindAnchor] = useState<HTMLElement | null>(null);
  const [repeatAnchor, setRepeatAnchor] = useState<HTMLElement | null>(null);
  const [listAnchor, setListAnchor] = useState<HTMLElement | null>(null);
  const [categoryAnchor, setCategoryAnchor] = useState<HTMLElement | null>(null);
  const [assignAnchor, setAssignAnchor] = useState<HTMLElement | null>(null);
  const [picker, setPicker] = useState<"due" | "remind" | "repeat" | "category" | null>(null);
  const colorOf = useCategoryColor();
  const [confirmDelete, setConfirmDelete] = useState(false);

  // What is typed is kept while the task changes underneath, from another
  // member or the next poll; it is sent when the field is left.
  const [seenTitle, setSeenTitle] = useState(task.title);
  if (task.title !== seenTitle) {
    setSeenTitle(task.title);
    setTitle(task.title);
  }
  const [seenNote, setSeenNote] = useState(task.note);
  if (task.note !== seenNote) {
    setSeenNote(task.note);
    setNote(task.note);
  }

  const commitTitle = () => {
    const t = title.trim();
    if (!t) setTitle(task.title);
    else if (t !== task.title) onChange({ title: t });
  };
  const commitNote = () => {
    if (note !== task.note) onChange({ note });
  };

  const setSteps = (steps: Step[]) => onChange({ steps });
  const addStep = () => {
    const t = newStep.trim();
    if (!t) return;
    setSteps([...task.steps, { id: uuidv7(), title: t, isDone: false }]);
    setNewStep("");
  };

  const setRemind = (t: Date | null) => {
    if (t) askNotificationPermission();
    onChange({ remindAt: t ? t.toISOString() : null });
  };
  const setRepeat = (r: Repeat | null) => onChange(repeatChange(task, r, today));

  const now = new Date();
  const later = laterToday(now);
  const tomorrow9 = at(addDays(today, 1), 9);
  const nextWeekDay = nextWeek(today);
  const nextWeek9 = at(nextWeekDay, 9);
  const myDay = inMyDay(task, today);
  const overdue = Boolean(task.dueDate) && !task.isDone && task.dueDate! < today;

  const created = task.createdBy ? `Created by ${nameOf(task.createdBy)} ${sinceText(task.createdAt, today)}` : "";
  const changed =
    task.changedBy && task.changedAt !== task.createdAt
      ? `Changed by ${nameOf(task.changedBy)} ${sinceText(task.changedAt, today)}`
      : "";
  const otherLists = lists.filter((l) => l.listId !== task.listId);

  // A category is put on the task or taken off; a new one goes last.
  const hasCategory = (name: string) => task.categories.some((c) => sameCategory(c, name));
  const toggleCategory = (name: string) => {
    if (hasCategory(name)) onChange({ categories: task.categories.filter((c) => !sameCategory(c, name)) });
    else if (task.categories.length < MAX_CATEGORIES) onChange({ categories: [...task.categories, name] });
  };
  const addCategory = (typed: string) => {
    const name = categories.find((c) => sameCategory(c, typed)) ?? typed;
    if (!hasCategory(name) && validCategory(name) && task.categories.length < MAX_CATEGORIES) {
      onChange({ categories: [...task.categories, name] });
    }
  };

  // A task in a shared list can be assigned to one of its members.
  const members = list?.isShared ? (list.members ?? []) : [];
  const assignee = task.assignee
    ? (members.find((m) => m.email.toLowerCase() === task.assignee) ?? { email: task.assignee, name: "" })
    : null;

  const card = (children: React.ReactNode) => (
    <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, mb: 1.5, bgcolor: "background.paper", overflow: "hidden" }}>
      {children}
    </Box>
  );

  const option = (
    icon: React.ReactNode,
    text: string,
    active: boolean,
    onClick: (e: React.MouseEvent<HTMLElement>) => void,
    onClear?: () => void,
    sub?: string,
    color?: string,
  ) => (
    <Box sx={{ display: "flex", alignItems: "center" }}>
      <ListItemButton onClick={onClick} sx={{ minHeight: 52, color: active ? color ?? "primary.main" : "text.secondary" }}>
        <ListItemIcon sx={{ minWidth: 40, color: "inherit" }}>{icon}</ListItemIcon>
        <ListItemText primary={text} secondary={sub} slotProps={{ primary: { sx: { color: "inherit" } } }} />
      </ListItemButton>
      {onClear && (
        <IconButton aria-label={`remove ${text.toLowerCase()}`} onClick={onClear} sx={{ mr: 0.5 }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      )}
    </Box>
  );

  const remind = task.remindAt ? remindText(new Date(task.remindAt), today) : null;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%", bgcolor: "action.hover" }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", px: 1, pt: 1 }}>
        <Tooltip title="Close details">
          <IconButton aria-label="close details" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </Tooltip>
      </Box>
      <Box sx={{ flexGrow: 1, overflow: "auto", px: 1.5, pb: 2 }}>
        {card(
          <>
            <Box sx={{ display: "flex", alignItems: "flex-start", p: 0.5 }}>
              <IconButton
                aria-label={task.isDone ? "mark as not completed" : "mark as completed"}
                onClick={onToggleDone}
                sx={{ color: task.isDone ? "primary.main" : "text.secondary" }}
              >
                {task.isDone ? <CheckCircleIcon /> : <RadioButtonUncheckedIcon />}
              </IconButton>
              <InputBase
                multiline
                fullWidth
                value={title}
                onChange={(e) => setTitle(e.target.value.replace(/\n/g, ""))}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    (e.target as HTMLElement).blur();
                  }
                }}
                sx={{
                  fontSize: 18,
                  fontWeight: 600,
                  py: 1,
                  textDecoration: task.isDone ? "line-through" : "none",
                }}
                slotProps={{ input: { "aria-label": "title" } }}
              />
              <IconButton
                aria-label={task.isImportant ? "remove importance" : "mark as important"}
                onClick={() => onChange({ isImportant: !task.isImportant })}
                sx={{ color: task.isImportant ? "primary.main" : "text.secondary" }}
              >
                {task.isImportant ? <StarIcon /> : <StarBorderIcon />}
              </IconButton>
            </Box>
            {task.steps.map((step, i) => (
              <StepRow
                key={step.id}
                step={step}
                onToggle={() => setSteps(task.steps.map((s, j) => (j === i ? { ...s, isDone: !s.isDone } : s)))}
                onRename={(t) => setSteps(task.steps.map((s, j) => (j === i ? { ...s, title: t } : s)))}
                onDelete={() => setSteps(task.steps.filter((_, j) => j !== i))}
              />
            ))}
            <Box sx={{ display: "flex", alignItems: "center", px: 0.5, pb: 0.5 }}>
              <IconButton aria-label="add step" onClick={addStep} sx={{ color: "primary.main" }}>
                <AddIcon />
              </IconButton>
              <InputBase
                fullWidth
                placeholder={task.steps.length > 0 ? "Next step" : "Add step"}
                value={newStep}
                onChange={(e) => setNewStep(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addStep();
                }}
                slotProps={{ input: { enterKeyHint: "done", "aria-label": "add step" } }}
              />
            </Box>
          </>,
        )}

        {card(
          option(
            <WbSunnyOutlinedIcon />,
            myDay ? "Added to My Day" : "Add to My Day",
            myDay,
            () => onChange({ myDay: myDay ? null : today }),
            myDay ? () => onChange({ myDay: null }) : undefined,
          ),
        )}

        {card(
          <>
            {option(
              <NotificationsNoneIcon />,
              remind ? remind[0] : "Remind me",
              Boolean(remind),
              (e) => setRemindAnchor(e.currentTarget),
              remind ? () => setRemind(null) : undefined,
              remind?.[1],
            )}
            <Divider />
            {option(
              <EventOutlinedIcon />,
              task.dueDate ? `Due ${dueText(task.dueDate, today)}` : "Add due date",
              Boolean(task.dueDate),
              (e) => setDueAnchor(e.currentTarget),
              task.dueDate ? () => onChange({ dueDate: null }) : undefined,
              undefined,
              overdue ? "error.main" : undefined,
            )}
            <Divider />
            {option(
              <RepeatIcon />,
              task.repeat ? repeatText(task.repeat) : "Repeat",
              Boolean(task.repeat),
              (e) => setRepeatAnchor(e.currentTarget),
              task.repeat ? () => onChange({ repeat: null }) : undefined,
            )}
          </>,
        )}

        {card(
          <>
            <ListItemButton
              onClick={(e) => setCategoryAnchor(e.currentTarget)}
              sx={{ minHeight: 52, color: task.categories.length > 0 ? "primary.main" : "text.secondary" }}
            >
              <ListItemIcon sx={{ minWidth: 40, color: "inherit" }}>
                <LocalOfferOutlinedIcon />
              </ListItemIcon>
              {task.categories.length > 0 ? (
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, py: 0.5 }}>
                  {task.categories.map((c) => (
                    <CategoryLabel key={c} name={c} />
                  ))}
                </Box>
              ) : (
                <ListItemText primary="Pick a category" slotProps={{ primary: { sx: { color: "inherit" } } }} />
              )}
            </ListItemButton>
            {members.length > 0 && <Divider />}
            {members.length > 0 &&
              option(
                <PersonOutlineIcon />,
                assignee ? `Assigned to ${assignee.name || assignee.email}` : "Assign to",
                Boolean(assignee),
                (e) => setAssignAnchor(e.currentTarget),
                assignee ? () => onChange({ assignee: null }) : undefined,
              )}
          </>,
        )}

        {otherLists.length > 0 &&
          card(
            option(
              <FormatListBulletedIcon />,
              list ? list.name : "List",
              false,
              (e) => setListAnchor(e.currentTarget),
              undefined,
              "Move to another list",
            ),
          )}

        {card(
          <InputBase
            multiline
            fullWidth
            minRows={3}
            placeholder="Add note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={commitNote}
            sx={{ p: 1.5, fontSize: 14 }}
            slotProps={{ input: { "aria-label": "note" } }}
          />,
        )}
      </Box>
      <Divider />
      <Box sx={{ display: "flex", alignItems: "center", px: 1, py: 0.5, bgcolor: "background.paper" }}>
        <Box sx={{ flexGrow: 1, minWidth: 0, textAlign: "center" }}>
          <Typography variant="caption" color="textSecondary" component="div" noWrap>
            {changed || created || (task.taskId ? "" : "Saving...")}
          </Typography>
          {changed && created && (
            <Typography variant="caption" color="textSecondary" component="div" noWrap>
              {created}
            </Typography>
          )}
        </Box>
        <Tooltip title="Delete task">
          <IconButton aria-label="delete task" onClick={() => (ask ? setConfirmDelete(true) : onDelete())}>
            <DeleteOutlineIcon />
          </IconButton>
        </Tooltip>
      </Box>

      <Menu anchorEl={remindAnchor} open={Boolean(remindAnchor)} onClose={() => setRemindAnchor(null)}>
        {dateOf(later) === today && (
          <MenuItem onClick={() => { setRemindAnchor(null); setRemind(later); }}>
            Later today ({timeText(later)})
          </MenuItem>
        )}
        <MenuItem onClick={() => { setRemindAnchor(null); setRemind(tomorrow9); }}>
          Tomorrow ({dayName(addDays(today, 1))}, {timeText(tomorrow9)})
        </MenuItem>
        <MenuItem onClick={() => { setRemindAnchor(null); setRemind(nextWeek9); }}>
          Next week ({dayName(nextWeekDay)}, {timeText(nextWeek9)})
        </MenuItem>
        <Divider />
        <MenuItem onClick={() => { setRemindAnchor(null); setPicker("remind"); }}>Pick a date and time</MenuItem>
        {task.remindAt && <Divider />}
        {task.remindAt && (
          <MenuItem onClick={() => { setRemindAnchor(null); setRemind(null); }}>Remove reminder</MenuItem>
        )}
      </Menu>

      <Menu anchorEl={dueAnchor} open={Boolean(dueAnchor)} onClose={() => setDueAnchor(null)}>
        <MenuItem onClick={() => { setDueAnchor(null); onChange({ dueDate: today }); }}>
          Today ({dayName(today)})
        </MenuItem>
        <MenuItem onClick={() => { setDueAnchor(null); onChange({ dueDate: addDays(today, 1) }); }}>
          Tomorrow ({dayName(addDays(today, 1))})
        </MenuItem>
        <MenuItem onClick={() => { setDueAnchor(null); onChange({ dueDate: nextWeekDay }); }}>
          Next week ({dayName(nextWeekDay)})
        </MenuItem>
        <Divider />
        <MenuItem onClick={() => { setDueAnchor(null); setPicker("due"); }}>Pick a date</MenuItem>
        {task.dueDate && <Divider />}
        {task.dueDate && (
          <MenuItem onClick={() => { setDueAnchor(null); onChange({ dueDate: null }); }}>Remove due date</MenuItem>
        )}
      </Menu>

      <Menu anchorEl={repeatAnchor} open={Boolean(repeatAnchor)} onClose={() => setRepeatAnchor(null)}>
        {[daily(), weekdays(), weekly(), monthly(), yearly()].map((r) => (
          <MenuItem
            key={repeatText(r)}
            selected={repeatText(task.repeat) === repeatText(r)}
            onClick={() => {
              setRepeatAnchor(null);
              setRepeat(r);
            }}
          >
            {repeatText(r)}
          </MenuItem>
        ))}
        <Divider />
        <MenuItem onClick={() => { setRepeatAnchor(null); setPicker("repeat"); }}>Custom</MenuItem>
        {task.repeat && <Divider />}
        {task.repeat && (
          <MenuItem onClick={() => { setRepeatAnchor(null); setRepeat(null); }}>Never repeat</MenuItem>
        )}
      </Menu>

      <Menu anchorEl={listAnchor} open={Boolean(listAnchor)} onClose={() => setListAnchor(null)}>
        {otherLists.map((l) => (
          <MenuItem
            key={l.listId}
            onClick={() => {
              setListAnchor(null);
              onChange({ listId: l.listId });
            }}
          >
            {l.name}
          </MenuItem>
        ))}
      </Menu>

      <Menu anchorEl={categoryAnchor} open={Boolean(categoryAnchor)} onClose={() => setCategoryAnchor(null)}>
        {categories.map((c) => {
          const checked = hasCategory(c);
          return (
            <MenuItem
              key={c}
              dense
              disabled={!checked && task.categories.length >= MAX_CATEGORIES}
              onClick={() => toggleCategory(c)}
            >
              <Checkbox
                size="small"
                checked={checked}
                tabIndex={-1}
                disableRipple
                sx={{ p: 0, mr: 1, color: colorOf(c), "&.Mui-checked": { color: colorOf(c) } }}
              />
              {c}
            </MenuItem>
          );
        })}
        <Divider />
        <MenuItem
          disabled={task.categories.length >= MAX_CATEGORIES}
          onClick={() => {
            setCategoryAnchor(null);
            setPicker("category");
          }}
        >
          New category...
        </MenuItem>
      </Menu>

      <Menu anchorEl={assignAnchor} open={Boolean(assignAnchor)} onClose={() => setAssignAnchor(null)}>
        {members.map((m) => (
          <MenuItem
            key={m.email}
            selected={m.email.toLowerCase() === task.assignee}
            onClick={() => {
              setAssignAnchor(null);
              onChange({ assignee: m.email.toLowerCase() });
            }}
          >
            <ListItemText primary={m.name || m.email} secondary={m.name ? m.email : undefined} />
          </MenuItem>
        ))}
        {task.assignee && <Divider />}
        {task.assignee && (
          <MenuItem
            onClick={() => {
              setAssignAnchor(null);
              onChange({ assignee: null });
            }}
          >
            Remove assignment
          </MenuItem>
        )}
      </Menu>

      {picker === "category" && (
        <NameDialog
          title="New category"
          label="Name"
          initial=""
          action="Add"
          onClose={() => setPicker(null)}
          onSave={(name) => {
            setPicker(null);
            addCategory(name);
          }}
        />
      )}
      {picker === "due" && (
        <DateDialog
          title="Pick a date"
          type="date"
          initial={task.dueDate || today}
          onClose={() => setPicker(null)}
          onSave={(v) => {
            setPicker(null);
            onChange({ dueDate: v });
          }}
        />
      )}
      {picker === "remind" && (
        <DateDialog
          title="Pick a date and time"
          type="datetime-local"
          initial={localInput(task.remindAt ? new Date(task.remindAt) : tomorrow9)}
          onClose={() => setPicker(null)}
          onSave={(v) => {
            setPicker(null);
            setRemind(new Date(v));
          }}
        />
      )}
      {picker === "repeat" && (
        <RepeatDialog
          initial={task.repeat}
          onClose={() => setPicker(null)}
          onSave={(r) => {
            setPicker(null);
            setRepeat(r);
          }}
        />
      )}
      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)}>
        <DialogTitle>Delete task</DialogTitle>
        <DialogContent>
          <Typography>
            "{task.title}" will be deleted{list?.isShared ? " for everyone who shares this list" : ""}. This cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              setConfirmDelete(false);
              onDelete();
            }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

function StepRow({
  step,
  onToggle,
  onRename,
  onDelete,
}: {
  step: Step;
  onToggle: () => void;
  onRename: (title: string) => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState(step.title);
  const [seen, setSeen] = useState(step.title);
  if (step.title !== seen) {
    setSeen(step.title);
    setTitle(step.title);
  }
  const commit = () => {
    const t = title.trim();
    if (!t) setTitle(step.title);
    else if (t !== step.title) onRename(t);
  };
  return (
    <Box sx={{ display: "flex", alignItems: "center", px: 0.5 }}>
      <IconButton
        aria-label={step.isDone ? "mark step as not completed" : "mark step as completed"}
        onClick={onToggle}
        sx={{ color: step.isDone ? "primary.main" : "text.secondary" }}
      >
        {step.isDone ? <CheckCircleIcon fontSize="small" /> : <RadioButtonUncheckedIcon fontSize="small" />}
      </IconButton>
      <InputBase
        fullWidth
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLElement).blur();
        }}
        sx={{
          fontSize: 14,
          textDecoration: step.isDone ? "line-through" : "none",
          color: step.isDone ? "text.secondary" : "text.primary",
        }}
        slotProps={{ input: { "aria-label": "step" } }}
      />
      <IconButton aria-label="delete step" onClick={onDelete} size="small" sx={{ mr: 0.5 }}>
        <CloseIcon fontSize="small" />
      </IconButton>
    </Box>
  );
}

function DateDialog({
  title,
  type,
  initial,
  onClose,
  onSave,
}: {
  title: string;
  type: "date" | "datetime-local";
  initial: string;
  onClose: () => void;
  onSave: (value: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <Dialog open onClose={onClose}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <TextField
          type={type}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          fullWidth
          margin="dense"
          autoFocus
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!value} onClick={() => onSave(value)}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

const UNITS: RepeatUnit[] = ["day", "week", "month", "year"];
// Monday first, as To Do lists them.
const DAY_ORDER: Weekday[] = ["mo", "tu", "we", "th", "fr", "sa", "su"];

function RepeatDialog({
  initial,
  onClose,
  onSave,
}: {
  initial: Repeat | null;
  onClose: () => void;
  onSave: (r: Repeat) => void;
}) {
  const [every, setEvery] = useState(String(initial?.every ?? 1));
  const [unit, setUnit] = useState<RepeatUnit>(initial?.unit ?? "week");
  const [days, setDays] = useState<Set<Weekday>>(() => new Set(initial?.weekdays ?? []));
  const n = Math.max(1, Math.min(999, Number(every) || 1));
  return (
    <Dialog open onClose={onClose}>
      <DialogTitle>Repeat</DialogTitle>
      <DialogContent>
        <Box sx={{ display: "flex", gap: 1, alignItems: "center", mt: 1 }}>
          <Typography>Every</Typography>
          <TextField
            type="number"
            size="small"
            value={every}
            onChange={(e) => setEvery(e.target.value)}
            slotProps={{ htmlInput: { min: 1, max: 999 } }}
            sx={{ width: 90 }}
          />
          <TextField select size="small" value={unit} onChange={(e) => setUnit(e.target.value as RepeatUnit)}>
            {UNITS.map((u) => (
              <MenuItem key={u} value={u}>
                {n > 1 ? `${u}s` : u}
              </MenuItem>
            ))}
          </TextField>
        </Box>
        {unit === "week" && (
          <Box sx={{ display: "flex", flexWrap: "wrap", mt: 1 }}>
            {DAY_ORDER.map((d) => (
              <FormControlLabel
                key={d}
                label={SHORT_DAY[WEEKDAYS.indexOf(d)]}
                control={
                  <Checkbox
                    checked={days.has(d)}
                    onChange={() =>
                      setDays((s) => {
                        const next = new Set(s);
                        if (next.has(d)) next.delete(d);
                        else next.add(d);
                        return next;
                      })
                    }
                  />
                }
              />
            ))}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          onClick={() =>
            onSave({
              every: n,
              unit,
              weekdays: unit === "week" && days.size > 0 ? DAY_ORDER.filter((d) => days.has(d)) : undefined,
            })
          }
        >
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

