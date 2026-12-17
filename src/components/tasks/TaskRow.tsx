import { memo } from "react";
import { Box, IconButton, ListItemButton, Tooltip, Typography } from "@mui/material";
import RadioButtonUncheckedIcon from "@mui/icons-material/RadioButtonUnchecked";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import StarBorderIcon from "@mui/icons-material/StarBorder";
import StarIcon from "@mui/icons-material/Star";
import WbSunnyOutlinedIcon from "@mui/icons-material/WbSunnyOutlined";
import EventOutlinedIcon from "@mui/icons-material/EventOutlined";
import RepeatIcon from "@mui/icons-material/Repeat";
import NotificationsNoneIcon from "@mui/icons-material/NotificationsNone";
import StickyNote2OutlinedIcon from "@mui/icons-material/StickyNote2Outlined";
import PersonOutlineIcon from "@mui/icons-material/PersonOutlined";
import type { Task } from "../../tasks/model";
import { dueText, inMyDay, stepsDone } from "../../tasks/model";
import type { DragSort } from "./useDragSort";
import { CategoryLabel } from "./CategoryLabel";

interface TaskRowProps {
  task: Task;
  today: string;
  /** The list's name, shown in the smart lists. */
  listName?: string;
  /** The name of the member the task is assigned to, if any. */
  assigneeName?: string;
  /** Says "My Day" on the row, which the My Day list leaves out. */
  showMyDay: boolean;
  selected: boolean;
  onSelect: (task: Task) => void;
  onToggleDone: (task: Task) => void;
  onToggleImportant: (task: Task) => void;
  /** Set where the task can be dragged to another place. */
  drag?: DragSort;
  /** This task is being dragged. */
  dragging?: boolean;
  /** Where a dragged task would go, shown as a line. */
  dropLine?: "before" | "after";
}

const sep = <Box component="span" sx={{ mx: 0.5 }}>•</Box>;

export const TaskRow = memo(function TaskRow({
  task,
  today,
  listName,
  assigneeName,
  showMyDay,
  selected,
  onSelect,
  onToggleDone,
  onToggleImportant,
  drag,
  dragging = false,
  dropLine,
}: TaskRowProps) {
  const parts: React.ReactNode[] = [];
  if (listName) parts.push(<span key="list">{listName}</span>);
  if (showMyDay && inMyDay(task, today)) {
    parts.push(
      <Box key="myday" component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.25 }}>
        <WbSunnyOutlinedIcon sx={{ fontSize: 14 }} />
        My Day
      </Box>,
    );
  }
  if (task.steps.length > 0) {
    parts.push(<span key="steps">{`${stepsDone(task)} of ${task.steps.length}`}</span>);
  }
  if (task.dueDate) {
    const overdue = !task.isDone && task.dueDate < today;
    const isToday = !task.isDone && task.dueDate === today;
    parts.push(
      <Box
        key="due"
        component="span"
        sx={{
          display: "inline-flex",
          alignItems: "center",
          gap: 0.25,
          color: overdue ? "error.main" : isToday ? "primary.main" : undefined,
        }}
      >
        <EventOutlinedIcon sx={{ fontSize: 14 }} />
        {overdue ? `Overdue, ${dueText(task.dueDate, today)}` : dueText(task.dueDate, today)}
        {task.repeat && <RepeatIcon sx={{ fontSize: 14, ml: 0.25 }} aria-label="repeats" />}
      </Box>,
    );
  } else if (task.repeat) {
    parts.push(<RepeatIcon key="repeat" sx={{ fontSize: 14 }} aria-label="repeats" />);
  }
  if (task.remindAt && !task.isDone) {
    parts.push(<NotificationsNoneIcon key="remind" sx={{ fontSize: 14 }} aria-label="reminder" />);
  }
  if (task.note.trim()) {
    parts.push(<StickyNote2OutlinedIcon key="note" sx={{ fontSize: 14 }} aria-label="note" />);
  }
  if (assigneeName) {
    parts.push(
      <Box key="assignee" component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.25 }}>
        <PersonOutlineIcon sx={{ fontSize: 14 }} aria-label="assigned to" />
        {assigneeName}
      </Box>,
    );
  }
  if (task.categories.length > 0) {
    parts.push(
      <Box key="categories" component="span" sx={{ display: "inline-flex", flexWrap: "wrap", gap: 0.5 }}>
        {task.categories.map((c) => (
          <CategoryLabel key={c} name={c} />
        ))}
      </Box>,
    );
  }

  return (
    <ListItemButton
      ref={drag ? (el: HTMLDivElement | null) => drag.register(task.federationId, el) : undefined}
      selected={selected}
      onClick={() => onSelect(task)}
      onPointerDown={drag ? (e) => drag.pointerDown(task.federationId, e) : undefined}
      sx={{
        minHeight: 56,
        px: 0.5,
        py: 0.25,
        borderRadius: 1,
        mb: 0.5,
        bgcolor: "background.paper",
        boxShadow: (t) =>
          [
            `0 0 0 1px ${t.palette.divider}`,
            dropLine === "before" && `0 -4px 0 -1px ${t.palette.primary.main}`,
            dropLine === "after" && `0 4px 0 -1px ${t.palette.primary.main}`,
          ]
            .filter(Boolean)
            .join(", "),
        alignItems: "center",
        opacity: dragging ? 0.5 : 1,
        WebkitTouchCallout: "none",
      }}
    >
      <Tooltip title={task.isDone ? "Mark as not completed" : "Mark as completed"}>
        <IconButton
          aria-label={task.isDone ? "mark as not completed" : "mark as completed"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleDone(task);
          }}
          sx={{
            color: task.isDone ? "primary.main" : "text.secondary",
          }}
        >
          {task.isDone ? <CheckCircleIcon /> : <RadioButtonUncheckedIcon />}
        </IconButton>
      </Tooltip>
      <Box sx={{ flexGrow: 1, minWidth: 0, py: 0.5 }}>
        <Typography
          sx={{
            fontSize: 15,
            wordBreak: "break-word",
            textDecoration: task.isDone ? "line-through" : "none",
            color: task.isDone ? "text.secondary" : "text.primary",
          }}
        >
          {task.title}
        </Typography>
        {parts.length > 0 && (
          <Typography
            component="div"
            variant="caption"
            sx={{ color: "text.secondary", display: "flex", alignItems: "center", flexWrap: "wrap" }}
          >
            {parts.flatMap((p, i) => (i === 0 ? [p] : [<span key={`s${i}`}>{sep}</span>, p]))}
          </Typography>
        )}
      </Box>
      <Tooltip title={task.isImportant ? "Remove importance" : "Mark as important"}>
        <IconButton
          aria-label={task.isImportant ? "remove importance" : "mark as important"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleImportant(task);
          }}
          sx={{ color: task.isImportant ? "primary.main" : "text.secondary" }}
        >
          {task.isImportant ? <StarIcon /> : <StarBorderIcon />}
        </IconButton>
      </Tooltip>
    </ListItemButton>
  );
});
