import { useCallback, useMemo, useState } from "react";
import {
  Box,
  Button,
  Chip,
  Collapse,
  IconButton,
  InputBase,
  List,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import RadioButtonUncheckedIcon from "@mui/icons-material/RadioButtonUnchecked";
import SwapVertIcon from "@mui/icons-material/SwapVert";
import MoreHorizIcon from "@mui/icons-material/MoreHoriz";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import CloseIcon from "@mui/icons-material/Close";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import PersonAddAltOutlinedIcon from "@mui/icons-material/PersonAddAltOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import LogoutIcon from "@mui/icons-material/Logout";
import VisibilityOffOutlinedIcon from "@mui/icons-material/VisibilityOffOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import LightbulbOutlinedIcon from "@mui/icons-material/LightbulbOutlined";
import PaletteOutlinedIcon from "@mui/icons-material/PaletteOutlined";
import CheckIcon from "@mui/icons-material/Check";
import type { Section, SortBy, Task, TaskGroup, TaskList, View } from "../../tasks/model";
import { LIST_THEMES, MY_DAY, SORT_NAMES } from "../../tasks/model";
import { TaskRow } from "./TaskRow";
import { useDragSort } from "./useDragSort";

interface TaskListPaneProps {
  viewId: string;
  title: string;
  subtitle?: string;
  /** The real list shown, or null for a smart list or a search. */
  list: TaskList | null;
  isDefaultList: boolean;
  searching: boolean;
  sections: Section[];
  /** List names by listId, shown on the rows of smart lists and searches. */
  listNames: Map<number, string> | null;
  /** The name of the member a task is assigned to, or "" for nobody. */
  assigneeName: (task: Task) => string;
  today: string;
  view: View;
  canSort: boolean;
  canAdd: boolean;
  groups: TaskGroup[];
  selectedKey: string | null;
  onSelect: (task: Task) => void;
  onToggleDone: (task: Task) => void;
  onToggleImportant: (task: Task) => void;
  onAdd: (title: string) => void;
  onView: (changes: Partial<View>) => void;
  onRename: () => void;
  onShare: () => void;
  onDelete: () => void;
  onMoveToGroup: (groupId: number) => void;
  onSuggestions?: () => void;
  emptyText: string;
  /** The colour of the title, for a list with a theme. */
  titleColor?: string;
  onTheme: (theme: number) => void;
  /** Whether the open tasks are in their manual order and can be dragged. */
  canReorder: boolean;
  /** Starred tasks are kept on top, so a task stays among those like it. */
  starredOnTop: boolean;
  /** A task was dragged: order is the open tasks it was moved among, in their new order. */
  onReorder: (task: Task, order: Task[]) => void;
}

const SORTS = Object.entries(SORT_NAMES) as [Exclude<SortBy, "">, string][];

export function TaskListPane(props: TaskListPaneProps) {
  const {
    viewId,
    title,
    subtitle,
    list,
    isDefaultList,
    searching,
    sections,
    listNames,
    assigneeName,
    today,
    view,
    canSort,
    canAdd,
    groups,
    selectedKey,
    onSelect,
    onToggleDone,
    onToggleImportant,
    onAdd,
    onView,
    onRename,
    onShare,
    onDelete,
    onMoveToGroup,
    onSuggestions,
    emptyText,
    titleColor,
    onTheme,
    canReorder,
    starredOnTop,
    onReorder,
  } = props;
  const [draft, setDraft] = useState("");
  const [sortAnchor, setSortAnchor] = useState<HTMLElement | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [groupAnchor, setGroupAnchor] = useState<HTMLElement | null>(null);
  const [themeAnchor, setThemeAnchor] = useState<HTMLElement | null>(null);
  // Folded sections, by view and title, for as long as the page is open.
  const [folded, setFolded] = useState<Set<string>>(() => new Set());

  const add = () => {
    const title = draft.trim();
    if (!title) return;
    onAdd(title);
    setDraft("");
  };

  // Only the open tasks can be dragged, and not into the Completed section.
  const open = canReorder ? sections.find((s) => s.title === "" && !s.completed) : undefined;
  const openTasks = useMemo(() => open?.tasks ?? [], [open]);
  const keys = useMemo(() => openTasks.map((t) => t.federationId), [openTasks]);
  // With starred tasks on top, a task can only move among those like it.
  const block = useCallback(
    (key: string) => {
      const task = openTasks.find((t) => t.federationId === key);
      if (!task || !starredOnTop) return [0, openTasks.length];
      const first = openTasks.findIndex((t) => t.isImportant === task.isImportant);
      let last = first;
      while (last < openTasks.length && openTasks[last].isImportant === task.isImportant) last++;
      return [first, last];
    },
    [openTasks, starredOnTop],
  );
  const [drag, dragState] = useDragSort({
    keys,
    enabled: canReorder && keys.length > 1,
    clamp: (key, index) => {
      const [first, last] = block(key);
      return Math.max(first, Math.min(index, last));
    },
    onDrop: (key, index) => {
      const [first, last] = block(key);
      const task = openTasks.find((t) => t.federationId === key);
      if (!task) return;
      const order = openTasks.slice(first, last);
      const from = order.indexOf(task);
      order.splice(from, 1);
      order.splice(index - first - (index - first > from ? 1 : 0), 0, task);
      onReorder(task, order);
    },
  });
  const dropLineOf = (key: string): "before" | "after" | undefined => {
    if (dragState.index === null) return undefined;
    if (keys[dragState.index] === key) return "before";
    if (dragState.index === keys.length && keys[keys.length - 1] === key) return "after";
    return undefined;
  };

  const hasTasks = sections.some((s) => s.tasks.length > 0);
  const showHideCompleted = !searching && viewId !== "completed" && viewId !== "planned" && viewId !== "important";

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%", minWidth: 0 }}>
      <Box sx={{ px: { xs: 1.5, sm: 3 }, pt: 2, pb: 1, display: "flex", alignItems: "flex-start", gap: 1 }}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography variant="h5" sx={{ fontWeight: 600, wordBreak: "break-word", color: titleColor }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="body2" color="textSecondary">
              {subtitle}
            </Typography>
          )}
          {list?.isShared && (
            <Typography variant="caption" color="textSecondary">
              {list.isOwner ? "Shared by you" : `Shared by ${list.ownerName || list.ownerEmail}`}
            </Typography>
          )}
        </Box>
        {onSuggestions && (
          <Tooltip title="Suggestions">
            <IconButton aria-label="suggestions" onClick={onSuggestions}>
              <LightbulbOutlinedIcon />
            </IconButton>
          </Tooltip>
        )}
        {list && (
          <Tooltip title="Share list">
            <IconButton aria-label="share list" onClick={onShare}>
              <PersonAddAltOutlinedIcon />
            </IconButton>
          </Tooltip>
        )}
        {canSort && (
          <Tooltip title="Sort">
            <IconButton aria-label="sort" onClick={(e) => setSortAnchor(e.currentTarget)}>
              <SwapVertIcon />
            </IconButton>
          </Tooltip>
        )}
        {(list || showHideCompleted) && (
          <Tooltip title="List options">
            <IconButton aria-label="list options" onClick={(e) => setMenuAnchor(e.currentTarget)}>
              <MoreHorizIcon />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {view.sortBy && canSort && (
        <Box sx={{ px: { xs: 1.5, sm: 3 }, pb: 1 }}>
          <Chip
            size="small"
            label={view.sortBy === "title" ? "Sorted alphabetically" : `Sorted by ${SORT_NAMES[view.sortBy].toLowerCase()}`}
            icon={view.sortReverse ? <ArrowUpwardIcon /> : <ArrowDownwardIcon />}
            onClick={() => onView({ sortReverse: !view.sortReverse })}
            onDelete={() => onView({ sortBy: "", sortReverse: false })}
            deleteIcon={<CloseIcon aria-label="clear sort" />}
          />
        </Box>
      )}

      {canAdd && (
        <Box sx={{ px: { xs: 1, sm: 2.5 }, pb: 1 }}>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              minHeight: 52,
              px: 0.5,
              borderRadius: 1,
              bgcolor: "action.hover",
            }}
          >
            <IconButton aria-label="add task" onClick={add} sx={{ color: "primary.main" }}>
              {draft ? <RadioButtonUncheckedIcon /> : <AddIcon />}
            </IconButton>
            <InputBase
              placeholder="Add a task"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") add();
                if (e.key === "Escape") setDraft("");
              }}
              sx={{ flexGrow: 1, fontSize: 15 }}
              slotProps={{ input: { enterKeyHint: "done", "aria-label": "add a task" } }}
            />
            {draft && (
              <Button size="small" onClick={add}>
                Add
              </Button>
            )}
          </Box>
        </Box>
      )}

      <Box sx={{ flexGrow: 1, overflow: "auto", px: { xs: 1, sm: 2.5 }, pt: 0.5, pb: 10 }}>
        {!hasTasks && (
          <Typography color="textSecondary" sx={{ textAlign: "center", mt: 6 }}>
            {emptyText}
          </Typography>
        )}
        {sections.map((section) => {
          if (section.tasks.length === 0) return null;
          const key = `${viewId}:${section.listId ?? ""}:${section.title}`;
          const isFolded = folded.has(key);
          const foldable = section.title !== "";
          return (
            <Box key={key} sx={{ mb: 1 }}>
              {foldable && (
                <Button
                  size="small"
                  color="inherit"
                  onClick={() =>
                    setFolded((f) => {
                      const next = new Set(f);
                      if (next.has(key)) next.delete(key);
                      else next.add(key);
                      return next;
                    })
                  }
                  startIcon={isFolded ? <ChevronRightIcon /> : <ExpandMoreIcon />}
                  sx={{ textTransform: "none", fontWeight: 600, my: 0.5, minHeight: 40 }}
                >
                  {section.title}
                  <Box component="span" sx={{ ml: 1, color: "text.secondary", fontWeight: 400 }}>
                    {section.tasks.length}
                  </Box>
                </Button>
              )}
              <Collapse in={!isFolded} unmountOnExit>
                <List disablePadding>
                  {section.tasks.map((task) => (
                    <TaskRow
                      key={task.federationId}
                      task={task}
                      today={today}
                      listName={listNames && section.listId === undefined ? listNames.get(task.listId) : undefined}
                      assigneeName={assigneeName(task) || undefined}
                      showMyDay={viewId !== MY_DAY}
                      selected={selectedKey === task.federationId}
                      onSelect={onSelect}
                      onToggleDone={onToggleDone}
                      onToggleImportant={onToggleImportant}
                      drag={section === open && keys.length > 1 ? drag : undefined}
                      dragging={dragState.key === task.federationId}
                      dropLine={section === open ? dropLineOf(task.federationId) : undefined}
                    />
                  ))}
                </List>
              </Collapse>
            </Box>
          );
        })}
      </Box>

      <Menu anchorEl={sortAnchor} open={Boolean(sortAnchor)} onClose={() => setSortAnchor(null)}>
        {SORTS.map(([value, name]) => (
          <MenuItem
            key={value}
            selected={view.sortBy === value}
            onClick={() => {
              onView({ sortBy: value, sortReverse: false });
              setSortAnchor(null);
            }}
          >
            {name}
          </MenuItem>
        ))}
      </Menu>

      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>
        {list && list.isOwner && !isDefaultList && (
          <MenuItem
            onClick={() => {
              setMenuAnchor(null);
              onRename();
            }}
          >
            <ListItemIcon>
              <EditOutlinedIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>Rename list</ListItemText>
          </MenuItem>
        )}
        {list && (
          <MenuItem
            onClick={() => {
              setMenuAnchor(null);
              onShare();
            }}
          >
            <ListItemIcon>
              <PersonAddAltOutlinedIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>{list.isOwner ? "Share list" : "Members"}</ListItemText>
          </MenuItem>
        )}
        {list && (
          <MenuItem onClick={(e) => setThemeAnchor(e.currentTarget)}>
            <ListItemIcon>
              <PaletteOutlinedIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>Theme</ListItemText>
            <ChevronRightIcon fontSize="small" />
          </MenuItem>
        )}
        {list && !isDefaultList && groups.length > 0 && (
          <MenuItem onClick={(e) => setGroupAnchor(e.currentTarget)}>
            <ListItemIcon>
              <FolderOutlinedIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>Move list to</ListItemText>
            <ChevronRightIcon fontSize="small" />
          </MenuItem>
        )}
        {showHideCompleted && (
          <MenuItem
            onClick={() => {
              setMenuAnchor(null);
              onView({ hideCompleted: !view.hideCompleted });
            }}
          >
            <ListItemIcon>
              {view.hideCompleted ? <VisibilityOutlinedIcon fontSize="small" /> : <VisibilityOffOutlinedIcon fontSize="small" />}
            </ListItemIcon>
            <ListItemText>{view.hideCompleted ? "Show completed tasks" : "Hide completed tasks"}</ListItemText>
          </MenuItem>
        )}
        {list && !isDefaultList && (
          <MenuItem
            onClick={() => {
              setMenuAnchor(null);
              onDelete();
            }}
            sx={{ color: "error.main" }}
          >
            <ListItemIcon sx={{ color: "inherit" }}>
              {list.isOwner ? <DeleteOutlineIcon fontSize="small" /> : <LogoutIcon fontSize="small" />}
            </ListItemIcon>
            <ListItemText>{list.isOwner ? "Delete list" : "Leave list"}</ListItemText>
          </MenuItem>
        )}
      </Menu>

      <Menu
        anchorEl={themeAnchor}
        open={Boolean(themeAnchor)}
        onClose={() => setThemeAnchor(null)}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {LIST_THEMES.map((theme, i) => (
          <MenuItem
            key={theme.name}
            selected={(list?.theme ?? 0) === i}
            onClick={() => {
              setThemeAnchor(null);
              setMenuAnchor(null);
              onTheme(i);
            }}
          >
            <ListItemIcon>
              <Box
                sx={{
                  width: 20,
                  height: 20,
                  borderRadius: "50%",
                  bgcolor: theme.color,
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {(list?.theme ?? 0) === i && <CheckIcon sx={{ fontSize: 14 }} />}
              </Box>
            </ListItemIcon>
            <ListItemText>{theme.name}</ListItemText>
          </MenuItem>
        ))}
      </Menu>

      <Menu
        anchorEl={groupAnchor}
        open={Boolean(groupAnchor)}
        onClose={() => setGroupAnchor(null)}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {list && list.groupId !== 0 && (
          <MenuItem
            onClick={() => {
              setGroupAnchor(null);
              setMenuAnchor(null);
              onMoveToGroup(0);
            }}
          >
            No group
          </MenuItem>
        )}
        {groups
          .filter((g) => g.groupId !== list?.groupId)
          .map((g) => (
            <MenuItem
              key={g.groupId}
              onClick={() => {
                setGroupAnchor(null);
                setMenuAnchor(null);
                onMoveToGroup(g.groupId);
              }}
            >
              {g.name}
            </MenuItem>
          ))}
      </Menu>
    </Box>
  );
}
