import { useState } from "react";
import {
  Alert,
  AppBar,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CloseIcon from "@mui/icons-material/Close";
import DeleteIcon from "@mui/icons-material/Delete";
import EventBusyIcon from "@mui/icons-material/EventBusy";
import EventAvailableIcon from "@mui/icons-material/EventAvailable";
import { format } from "date-fns";
import type { ApiMeeting, WillAttend } from "../../api/types";
import { MeetingAttendees } from "./MeetingAttendees";

interface AccountOption {
  email: string;
  color: string;
}

export interface EventFormData {
  title: string;
  start: Date;
  end: Date;
  location: string;
  description: string;
  allDay: boolean;
  accountEmail: string;
  /** Who to invite, for a new meeting. An existing one invites at once. */
  attendees: string[];
}

// What a change to a series applies to: the occurrence that was opened, or
// the meeting as a whole. A single meeting is always the whole meeting.
export type ChangeScope = "occurrence" | "meeting";

interface EventEditDialogProps {
  open: boolean;
  initialStart: Date;
  initialEnd: Date;
  initialTitle?: string;
  initialLocation?: string;
  initialDescription?: string;
  initialAllDay?: boolean;
  initialAccountEmail?: string;
  accounts?: AccountOption[];
  /** The occurrence opened, when it is an existing meeting. */
  meeting?: ApiMeeting;
  onClose: () => void;
  onSave: (data: EventFormData, scope: ChangeScope) => void;
  onDelete?: () => void;
  /** Cancels or restores the meeting or the occurrence; organizer only. */
  onSetStatus?: (status: "confirmed" | "cancelled", scope: ChangeScope) => void;
  /** Invite or remove someone at once, as a new revision; organizer only. */
  onAddAttendee?: (email: string) => void;
  onRemoveAttendee?: (email: string) => void;
  /** Answer the occurrence, or the whole meeting; anyone but the organizer. */
  onAnswer?: (willAttend: WillAttend, scope: ChangeScope) => void;
  /** The address the meeting is shown to. */
  selfEmail?: string;
}

function toTimeInput(d: Date) {
  return format(d, "HH:mm");
}

function toDateInput(d: Date) {
  return format(d, "yyyy-MM-dd");
}

const TIME_SLOTS = (() => {
  const slots: string[] = [];
  for (let h = 0; h < 24; h++) {
    for (let m = 0; m < 60; m += 15) {
      slots.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
    }
  }
  slots.push("24:00");
  return slots;
})();

function timeToMinutes(t: string) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

function formatDuration(minutes: number) {
  if (minutes <= 0) return "";
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (m === 0) return `${h}h`;
  return `${h}:${String(m).padStart(2, "0")}h`;
}

function minutesToTime(m: number) {
  const clamped = Math.max(0, Math.min(24 * 60, m));
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

export function EventEditDialog({ open, initialStart, initialEnd, initialTitle, initialLocation, initialDescription, initialAllDay, initialAccountEmail, accounts: accountOptions, meeting, onClose, onSave, onDelete, onSetStatus, onAddAttendee, onRemoveAttendee, onAnswer, selfEmail }: EventEditDialogProps) {
  const theme = useTheme();
  // Only the organizer changes a meeting (RFC 15.4); everyone else sees it.
  const readOnly = meeting !== undefined && !meeting.isOrganizer;
  const isSeries = meeting?.repeat != null;
  const [scope, setScope] = useState<ChangeScope>(isSeries ? "occurrence" : "meeting");
  // The time of a whole series is its first start, which the listing does not
  // give, so a series is moved one occurrence at a time. All-day, the time
  // zone and the rule belong to the whole meeting and not to an occurrence.
  const timeLocked = readOnly || (isSeries && scope === "meeting");
  const allDayLocked = readOnly || (isSeries && scope === "occurrence");
  const cancelled = meeting?.status === "cancelled";
  // The organizer attends their own meeting and does not answer it, and a
  // cancelled one, which is also what someone removed sees, takes no answer.
  const canAnswer = readOnly && !cancelled && onAnswer !== undefined;
  const ownEntry = meeting?.attendees.find((a) => a.email.toLowerCase() === selfEmail?.toLowerCase());
  const [newAttendees, setNewAttendees] = useState<string[]>([]);
  const attendees = meeting
    ? meeting.attendees
    : newAttendees.map((email) => ({ email, willAttend: null, revision: 0, answeredAt: null, outdated: false }));
  const heading = !meeting ? "New Event" : readOnly ? "Event" : "Edit Event";
  const fullScreen = !useMediaQuery(theme.breakpoints.up("md"));
  const [title, setTitle] = useState(initialTitle ?? "");
  const [date, setDate] = useState(toDateInput(initialStart));
  const [endDate, setEndDate] = useState(toDateInput(initialEnd));
  const [startTime, setStartTime] = useState(toTimeInput(initialStart));
  const [endTime, setEndTime] = useState(() => {
    const startMin = timeToMinutes(toTimeInput(initialStart));
    const endMin = timeToMinutes(toTimeInput(initialEnd));
    return String(endMin <= startMin ? endMin + 24 * 60 : endMin);
  });
  const [allDay, setAllDay] = useState(initialAllDay ?? false);
  const [accountEmail, setAccountEmail] = useState(initialAccountEmail ?? accountOptions?.[0]?.email ?? "");
  const [location, setLocation] = useState(initialLocation ?? "");
  const [description, setDescription] = useState(initialDescription ?? "");

  const handleStartChange = (newStart: string) => {
    const duration = Number(endTime) - timeToMinutes(startTime);
    setStartTime(newStart);
    setEndTime(String(timeToMinutes(newStart) + duration));
  };

  const handleEndChange = (newEnd: string) => {
    setEndTime(newEnd);
  };

  const endSlots = (() => {
    const startMin = timeToMinutes(startTime);
    const slots: { value: string; label: string; dur: number }[] = [];
    for (let offset = 15; offset <= 720; offset += 15) {
      const totalMin = startMin + offset;
      const wrapped = totalMin % (24 * 60);
      const time = minutesToTime(wrapped);
      const label = `${time} (${formatDuration(offset)})`;
      slots.push({ value: String(totalMin), label, dur: offset });
    }
    return slots;
  })();

  const handleSave = () => {
    const [sy, sm, sd] = date.split("-").map(Number);
    const [sh, smi] = startTime.split(":").map(Number);
    const endAbsMin = Number(endTime);
    const endDays = Math.floor(endAbsMin / (24 * 60));
    const endMinOfDay = endAbsMin % (24 * 60);
    let start: Date;
    let end: Date;
    if (allDay) {
      start = new Date(sy, sm - 1, sd, 0, 0, 0, 0);
      const [ey, em, ed] = endDate.split("-").map(Number);
      end = new Date(ey, em - 1, ed, 23, 59, 0, 0);
    } else {
      start = new Date(sy, sm - 1, sd, sh, smi);
      end = new Date(sy, sm - 1, sd + endDays, Math.floor(endMinOfDay / 60), endMinOfDay % 60);
    }
    onSave({ title: title || "(No title)", start, end, location, description, allDay, accountEmail, attendees: newAttendees }, scope);
    onClose();
  };

  const statusButton = meeting && onSetStatus && !readOnly && (
    <Button
      color={cancelled ? "primary" : "error"}
      startIcon={cancelled ? <EventAvailableIcon /> : <EventBusyIcon />}
      onClick={() => { onSetStatus(cancelled ? "confirmed" : "cancelled", scope); onClose(); }}
    >
      {cancelled ? "Restore" : "Cancel"} {isSeries ? (scope === "occurrence" ? "this occurrence" : "all occurrences") : "meeting"}
    </Button>
  );

  // Deleting takes the meeting off your own calendar only: it is not an
  // answer, and the next change by the organizer brings it back (RFC 15.7).
  const deleteLabel = meeting ? "Remove from my calendar" : "Discard";

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth fullScreen={fullScreen}>
      {fullScreen ? (
        <AppBar position="static" elevation={1}>
          <Toolbar>
            <IconButton edge="start" color="inherit" onClick={onClose} sx={{ mr: 1 }}>
              <ArrowBackIcon />
            </IconButton>
            <Typography variant="h6" sx={{ flexGrow: 1 }}>
              {heading}
            </Typography>
            {onDelete && (
              <Tooltip title={deleteLabel}>
                <IconButton color="inherit" aria-label={deleteLabel} onClick={() => { onDelete(); onClose(); }}>
                  <DeleteIcon />
                </IconButton>
              </Tooltip>
            )}
            {!readOnly && <Button color="inherit" onClick={handleSave}>Save</Button>}
          </Toolbar>
        </AppBar>
      ) : (
        <DialogTitle sx={{ mt: 1, display: "flex", alignItems: "center", gap: 1, pr: 2 }}>
          <Box sx={{ flexGrow: 1 }}>{heading}</Box>
          {onDelete && (
            <Tooltip title={deleteLabel}>
              <IconButton aria-label={deleteLabel} onClick={() => { onDelete(); onClose(); }} sx={{ mr: 1 }}>
                <DeleteIcon />
              </IconButton>
            </Tooltip>
          )}
          <IconButton onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
      )}
      <DialogContent>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2, mt: 1 }}>
          {cancelled && (
            <Alert severity="warning">
              {isSeries ? "This occurrence is cancelled." : "This meeting is cancelled."}
            </Alert>
          )}
          {meeting && (readOnly || meeting.repeatText) && (
            <Typography variant="body2" color="text.secondary">
              {readOnly && `Organized by ${meeting.organizerName || meeting.organizerEmail}`}
              {readOnly && meeting.repeatText && " · "}
              {meeting.repeatText && `Repeats ${meeting.repeatText}`}
            </Typography>
          )}
          {isSeries && (!readOnly || canAnswer) && (
            <ToggleButtonGroup
              exclusive
              size="small"
              value={scope}
              onChange={(_, next: ChangeScope | null) => next && setScope(next)}
              aria-label={readOnly ? "what the answer applies to" : "what the change applies to"}
            >
              <ToggleButton value="occurrence" sx={{ textTransform: "none", px: 1.5 }}>This occurrence</ToggleButton>
              <ToggleButton value="meeting" sx={{ textTransform: "none", px: 1.5 }}>All occurrences</ToggleButton>
            </ToggleButtonGroup>
          )}
          <TextField
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus={!readOnly}
            disabled={readOnly}
            fullWidth
          />
          {accountOptions && accountOptions.length > 1 && (
            <TextField
              label="Account"
              select
              value={accountEmail}
              onChange={(e) => setAccountEmail(e.target.value)}
              // A meeting stays in the calendar it was made in.
              disabled={meeting !== undefined}
              fullWidth
            >
              {accountOptions.map((a) => (
                <MenuItem key={a.email} value={a.email}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Box sx={{ width: 12, height: 12, borderRadius: "50%", bgcolor: a.color, flexShrink: 0 }} />
                    {a.email}
                  </Box>
                </MenuItem>
              ))}
            </TextField>
          )}
          <Box sx={{ display: "flex", gap: 2, alignItems: "center" }}>
            <TextField
              label={allDay ? "Start date" : "Date"}
              type="date"
              value={date}
              onChange={(e) => { setDate(e.target.value); if (endDate < e.target.value) setEndDate(e.target.value); }}
              disabled={timeLocked}
              fullWidth
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <FormControlLabel
              control={<Checkbox checked={allDay} disabled={allDayLocked} onChange={(e) => setAllDay(e.target.checked)} />}
              label="All day"
              sx={{ whiteSpace: "nowrap" }}
            />
          </Box>
          {allDay ? (
            <Box sx={{ display: "flex", gap: 2, alignItems: "center" }}>
              <TextField
                label="End date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                disabled={timeLocked}
                fullWidth
                slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: date } }}
              />
              <Box sx={{ whiteSpace: "nowrap", visibility: "hidden" }}>
                <FormControlLabel
                  control={<Checkbox />}
                  label="All day"
                />
              </Box>
            </Box>
          ) : (
            <Box sx={{ display: "flex", gap: 2 }}>
              <TextField
                label="Start"
                select
                value={startTime}
                onChange={(e) => handleStartChange(e.target.value)}
                disabled={timeLocked}
                fullWidth
              >
                {TIME_SLOTS.map((t) => (
                  <MenuItem key={t} value={t}>{t}</MenuItem>
                ))}
              </TextField>
              <TextField
                label="End"
                select
                value={endTime}
                onChange={(e) => handleEndChange(e.target.value)}
                disabled={timeLocked}
                fullWidth
              >
                {endSlots.map((s) => (
                  <MenuItem key={s.value} value={s.value}>{s.label}</MenuItem>
                ))}
              </TextField>
            </Box>
          )}
          {isSeries && !readOnly && scope === "meeting" && (
            <Typography variant="caption" color="text.secondary" sx={{ mt: -1 }}>
              The time of a series is changed one occurrence at a time.
            </Typography>
          )}
          <TextField
            label="Location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            disabled={readOnly}
            fullWidth
          />
          <TextField
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={readOnly}
            fullWidth
            multiline
            minRows={3}
          />
          {canAnswer && meeting && (
            <Box>
              <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 0.5 }}>
                {isSeries && scope === "meeting" ? "Your answer for all occurrences" : "Your answer"}
              </Typography>
              <ToggleButtonGroup
                exclusive
                size="small"
                color="primary"
                value={meeting.willAttend}
                onChange={(_, next: WillAttend | null) => next && onAnswer?.(next, scope)}
                aria-label="your answer"
              >
                <ToggleButton value="yes" sx={{ textTransform: "none", px: 2 }}>Yes</ToggleButton>
                <ToggleButton value="maybe" sx={{ textTransform: "none", px: 2 }}>Maybe</ToggleButton>
                <ToggleButton value="no" sx={{ textTransform: "none", px: 2 }}>No</ToggleButton>
              </ToggleButtonGroup>
              {ownEntry?.outdated && (
                <Typography variant="caption" color="warning.main" sx={{ display: "block", mt: 0.5 }}>
                  You answered before the meeting last changed.
                </Typography>
              )}
            </Box>
          )}
          <MeetingAttendees
            attendees={attendees}
            organizerEmail={meeting?.organizerEmail}
            selfEmail={selfEmail}
            canManage={!readOnly}
            onAdd={(email) => (meeting ? onAddAttendee?.(email) : setNewAttendees((a) => [...a, email]))}
            onRemove={(email) =>
              meeting ? onRemoveAttendee?.(email) : setNewAttendees((a) => a.filter((e) => e !== email))
            }
          />
          {fullScreen && statusButton && <Box>{statusButton}</Box>}
        </Box>
      </DialogContent>
      {!fullScreen && (statusButton || !readOnly) && (
        <DialogActions sx={{ px: 3, mt: -.5, mb: 1.5 }}>
          {statusButton}
          <Box sx={{ flexGrow: 1 }} />
          {!readOnly && <Button variant="contained" onClick={handleSave}>Save</Button>}
        </DialogActions>
      )}
    </Dialog>
  );
}
