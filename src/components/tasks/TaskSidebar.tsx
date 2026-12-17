import { useMemo, useState } from "react";
import {
  Box,
  Divider,
  IconButton,
  InputAdornment,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import WbSunnyOutlinedIcon from "@mui/icons-material/WbSunnyOutlined";
import StarBorderIcon from "@mui/icons-material/StarBorder";
import EventNoteOutlinedIcon from "@mui/icons-material/EventNoteOutlined";
import AllInclusiveIcon from "@mui/icons-material/AllInclusive";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutlined";
import HomeOutlinedIcon from "@mui/icons-material/HomeOutlined";
import FormatListBulletedIcon from "@mui/icons-material/FormatListBulleted";
import PeopleOutlineIcon from "@mui/icons-material/PeopleOutlined";
import AddIcon from "@mui/icons-material/Add";
import SearchIcon from "@mui/icons-material/Search";
import CloseIcon from "@mui/icons-material/Close";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import CreateNewFolderOutlinedIcon from "@mui/icons-material/CreateNewFolderOutlined";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import MoreHorizIcon from "@mui/icons-material/MoreHoriz";
import SettingsIcon from "@mui/icons-material/Settings";
import AccountCircleIcon from "@mui/icons-material/AccountCircle";
import TuneIcon from "@mui/icons-material/Tune";
import PersonOutlineIcon from "@mui/icons-material/PersonOutlined";
import type { TaskGroup, TaskList } from "../../tasks/model";
import { ALL, ASSIGNED, COMPLETED, IMPORTANT, MY_DAY, PLANNED } from "../../tasks/model";
import type { DragSort } from "./useDragSort";
import { useDragSort } from "./useDragSort";

export type SidebarEntry =
  | { kind: "list"; list: TaskList }
  | { kind: "group"; group: TaskGroup; lists: TaskList[] };

/** A list or a group, as dragged in the sidebar. */
export type SidebarItem = { kind: "list"; list: TaskList } | { kind: "group"; group: TaskGroup };

// A row of the sidebar that can be dragged: a list, at the top or in a
// group (parent), or a group's own row.
interface DragRow {
  key: string;
  item: SidebarItem;
  parent: number;
  expanded: boolean;
}

interface TaskSidebarProps {
  entries: SidebarEntry[];
  defaultList: TaskList | null;
  selected: string;
  count: (id: string) => number;
  onSelect: (id: string) => void;
  search: string;
  onSearch: (query: string) => void;
  onNewList: () => void;
  onNewGroup: () => void;
  onToggleGroup: (group: TaskGroup) => void;
  onRenameGroup: (group: TaskGroup) => void;
  onUngroup: (group: TaskGroup) => void;
  showSettingsAccount?: boolean;
  onAccountClick?: () => void;
  onSettingsClick?: () => void;
  /** Whether a smart list is shown, by the settings. */
  showSmart: (id: string) => boolean;
  /** The colour of a list's icon. */
  colorOf: (list: TaskList) => string;
  onTaskSettings: () => void;
  /** An item was dragged into groupId (0 for none); order is its new place among the others there. */
  onReorder: (moved: SidebarItem, groupId: number, order: SidebarItem[]) => void;
}

interface DragProps {
  drag?: DragSort;
  dragKey?: string;
  dragging?: boolean;
  dropLine?: "before" | "after";
}

const dropShadow = (line: "before" | "after" | undefined) =>
  line === "before"
    ? "inset 0 3px 0 0 var(--drop-color)"
    : line === "after"
      ? "inset 0 -3px 0 0 var(--drop-color)"
      : undefined;

const SMART = [
  { id: MY_DAY, name: "My Day", icon: <WbSunnyOutlinedIcon /> },
  { id: IMPORTANT, name: "Important", icon: <StarBorderIcon /> },
  { id: PLANNED, name: "Planned", icon: <EventNoteOutlinedIcon /> },
  { id: ASSIGNED, name: "Assigned to me", icon: <PersonOutlineIcon /> },
  { id: ALL, name: "All", icon: <AllInclusiveIcon /> },
  { id: COMPLETED, name: "Completed", icon: <CheckCircleOutlineIcon /> },
];

function Row({
  icon,
  name,
  count,
  selected,
  onClick,
  indent = false,
  shared = false,
  color,
  drag,
  dragKey,
  dragging = false,
  dropLine,
}: {
  icon: React.ReactNode;
  name: string;
  count: number;
  selected: boolean;
  onClick: () => void;
  indent?: boolean;
  shared?: boolean;
  color?: string;
} & DragProps) {
  return (
    <ListItem disablePadding>
      <ListItemButton
        ref={drag && dragKey ? (el: HTMLDivElement | null) => drag.register(dragKey, el) : undefined}
        onPointerDown={drag && dragKey ? (e) => drag.pointerDown(dragKey, e) : undefined}
        selected={selected}
        onClick={onClick}
        sx={{
          minHeight: 48,
          pl: indent ? 4 : 2,
          opacity: dragging ? 0.5 : 1,
          boxShadow: dropShadow(dropLine),
          WebkitTouchCallout: "none",
        }}
      >
        <ListItemIcon sx={{ minWidth: 40, color: color ?? (selected ? "primary.main" : undefined) }}>{icon}</ListItemIcon>
        <ListItemText primary={name} slotProps={{ primary: { noWrap: true } }} />
        {shared && (
          <Tooltip title="Shared list">
            <PeopleOutlineIcon fontSize="small" sx={{ color: "text.secondary", mx: 0.5 }} aria-label="shared" />
          </Tooltip>
        )}
        {count > 0 && (
          <Typography variant="body2" color="textSecondary" sx={{ ml: 1 }}>
            {count}
          </Typography>
        )}
      </ListItemButton>
    </ListItem>
  );
}

export function TaskSidebar({
  entries,
  defaultList,
  selected,
  count,
  onSelect,
  search,
  onSearch,
  onNewList,
  onNewGroup,
  onToggleGroup,
  onRenameGroup,
  onUngroup,
  showSettingsAccount = false,
  onAccountClick,
  onSettingsClick,
  showSmart,
  colorOf,
  onTaskSettings,
  onReorder,
}: TaskSidebarProps) {
  const [groupMenu, setGroupMenu] = useState<{ anchor: HTMLElement; group: TaskGroup } | null>(null);

  // The rows that can be dragged, in the order they are on screen. The
  // default list stays first and is not one of them.
  const rows = useMemo(() => {
    const out: DragRow[] = [];
    for (const e of entries) {
      if (e.kind === "list") {
        out.push({ key: `l${e.list.listId}`, item: e, parent: 0, expanded: false });
        continue;
      }
      out.push({ key: `g${e.group.groupId}`, item: { kind: "group", group: e.group }, parent: 0, expanded: !e.group.collapsed });
      if (e.group.collapsed) continue;
      for (const list of e.lists) {
        out.push({ key: `l${list.listId}`, item: { kind: "list", list }, parent: e.group.groupId, expanded: false });
      }
    }
    return out;
  }, [entries]);
  const keys = useMemo(() => rows.map((r) => r.key), [rows]);

  // Where a list dropped before rows[index] goes: into the group of the row
  // below it, or else of the row above it, or of an open group right above.
  const target = (index: number): number => {
    const below = rows[index];
    const above = rows[index - 1];
    if (below?.parent) return below.parent;
    if (above?.parent) return above.parent;
    if (above?.item.kind === "group" && above.expanded) return above.item.group.groupId;
    return 0;
  };

  const [drag, dragState] = useDragSort({
    keys,
    enabled: !search && rows.length > 0,
    // A group goes between the top rows, not into another group.
    clamp: (key, index) => {
      if (!key.startsWith("g")) return index;
      const below = rows[index];
      if (below?.parent) return rows.findIndex((r) => r.item.kind === "group" && r.item.group.groupId === below.parent);
      return index;
    },
    onDrop: (key, index) => {
      const moved = rows.find((r) => r.key === key);
      if (!moved) return;
      const groupId = moved.item.kind === "group" ? 0 : target(index);
      const below = rows[index];
      const order = rows.filter((r) => r.key !== key && r.parent === groupId);
      const at = below && below.parent === groupId ? order.indexOf(below) : order.length;
      order.splice(at < 0 ? order.length : at, 0, moved);
      onReorder(
        moved.item,
        groupId,
        order.map((r) => r.item),
      );
    },
  });
  const dragProps = (key: string): DragProps => ({
    drag: rows.length > 1 ? drag : undefined,
    dragKey: key,
    dragging: dragState.key === key,
    dropLine:
      dragState.index === null
        ? undefined
        : keys[dragState.index] === key
          ? "before"
          : dragState.index === keys.length && keys[keys.length - 1] === key
            ? "after"
            : undefined,
  });

  const listRow = (list: TaskList, indent = false) => (
    <Row
      key={list.listId}
      icon={<FormatListBulletedIcon />}
      name={list.name}
      count={count(String(list.listId))}
      selected={!search && selected === String(list.listId)}
      onClick={() => onSelect(String(list.listId))}
      indent={indent}
      shared={list.isShared}
      color={colorOf(list)}
      {...dragProps(`l${list.listId}`)}
    />
  );

  return (
    <Box
      sx={{ display: "flex", flexDirection: "column", height: "100%", "--drop-color": (t) => t.palette.primary.main }}
    >
      <Box sx={{ p: 1.5, pb: 1 }}>
        <TextField
          size="small"
          fullWidth
          placeholder="Search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onSearch("");
          }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
              endAdornment: search ? (
                <InputAdornment position="end">
                  <IconButton size="small" aria-label="clear search" onClick={() => onSearch("")}>
                    <CloseIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            },
          }}
        />
      </Box>
      <Box sx={{ flexGrow: 1, overflow: "auto" }}>
        <List disablePadding>
          {SMART.filter((s) => showSmart(s.id)).map((s) => (
            <Row
              key={s.id}
              icon={s.icon}
              name={s.name}
              count={s.id === COMPLETED ? 0 : count(s.id)}
              selected={!search && selected === s.id}
              onClick={() => onSelect(s.id)}
            />
          ))}
          {defaultList && (
            <Row
              icon={<HomeOutlinedIcon />}
              name={defaultList.name}
              count={count(String(defaultList.listId))}
              selected={!search && selected === String(defaultList.listId)}
              onClick={() => onSelect(String(defaultList.listId))}
              shared={defaultList.isShared}
              color={colorOf(defaultList)}
            />
          )}
        </List>
        <Divider sx={{ my: 1 }} />
        <List disablePadding>
          {entries.map((entry) =>
            entry.kind === "list" ? (
              listRow(entry.list)
            ) : (
              <Box key={`g${entry.group.groupId}`}>
                <ListItem
                  disablePadding
                  secondaryAction={
                    <IconButton
                      edge="end"
                      aria-label={`${entry.group.name} options`}
                      onClick={(e) => setGroupMenu({ anchor: e.currentTarget, group: entry.group })}
                    >
                      <MoreHorizIcon fontSize="small" />
                    </IconButton>
                  }
                >
                  <ListItemButton
                    ref={(el: HTMLDivElement | null) => drag.register(`g${entry.group.groupId}`, el)}
                    onPointerDown={rows.length > 1 ? (e) => drag.pointerDown(`g${entry.group.groupId}`, e) : undefined}
                    sx={{
                      minHeight: 48,
                      opacity: dragState.key === `g${entry.group.groupId}` ? 0.5 : 1,
                      boxShadow: dropShadow(dragProps(`g${entry.group.groupId}`).dropLine),
                      WebkitTouchCallout: "none",
                    }}
                    onClick={() => onToggleGroup(entry.group)}
                  >
                    <ListItemIcon sx={{ minWidth: 40 }}>
                      <FolderOutlinedIcon />
                    </ListItemIcon>
                    <ListItemText primary={entry.group.name} slotProps={{ primary: { noWrap: true } }} />
                    {entry.group.collapsed ? <ChevronRightIcon /> : <ExpandMoreIcon />}
                  </ListItemButton>
                </ListItem>
                {!entry.group.collapsed && entry.lists.map((list) => listRow(list, true))}
              </Box>
            ),
          )}
        </List>
      </Box>
      <Divider />
      <Box sx={{ display: "flex", alignItems: "center" }}>
        <ListItemButton onClick={onNewList} sx={{ minHeight: 52 }}>
          <ListItemIcon sx={{ minWidth: 40 }}>
            <AddIcon color="primary" />
          </ListItemIcon>
          <ListItemText primary="New list" slotProps={{ primary: { color: "primary" } }} />
        </ListItemButton>
        <Tooltip title="New group">
          <IconButton aria-label="new group" onClick={onNewGroup}>
            <CreateNewFolderOutlinedIcon />
          </IconButton>
        </Tooltip>
        <Tooltip title="Tasks settings">
          <IconButton aria-label="tasks settings" onClick={onTaskSettings} sx={{ mr: 1 }}>
            <TuneIcon />
          </IconButton>
        </Tooltip>
      </Box>
      {showSettingsAccount && (
        <List disablePadding>
          <ListItem disablePadding>
            <ListItemButton onClick={onSettingsClick}>
              <ListItemIcon>
                <SettingsIcon />
              </ListItemIcon>
              <ListItemText primary="Settings" />
            </ListItemButton>
          </ListItem>
          <ListItem disablePadding>
            <ListItemButton onClick={onAccountClick}>
              <ListItemIcon>
                <AccountCircleIcon />
              </ListItemIcon>
              <ListItemText primary="Account" />
            </ListItemButton>
          </ListItem>
        </List>
      )}
      <Menu anchorEl={groupMenu?.anchor} open={Boolean(groupMenu)} onClose={() => setGroupMenu(null)}>
        <MenuItem
          onClick={() => {
            if (groupMenu) onRenameGroup(groupMenu.group);
            setGroupMenu(null);
          }}
        >
          Rename group
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (groupMenu) onUngroup(groupMenu.group);
            setGroupMenu(null);
          }}
        >
          Ungroup lists
        </MenuItem>
      </Menu>
    </Box>
  );
}
