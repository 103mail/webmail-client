import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Divider,
  Drawer,
  Snackbar,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import {
  format,
  addDays,
  addMonths,
  startOfMonth,
  startOfWeek,
  endOfWeek,
  isSameMonth,
} from "date-fns";
import { useSession } from "../auth/AuthContext";
import { useAccounts, useCalendars, useMeetings } from "../api/hooks";
import type { MailAccount } from "../types";
import { AccountsPanel } from "./calendar/AccountsPanel";
import { AgendaView } from "./calendar/AgendaView";
import { EventEditDialog } from "./calendar/EventEditDialog";
import type { ChangeScope, EventFormData } from "./calendar/EventEditDialog";
import { ApiError } from "../api/client";
import type { ApiMeeting, MeetingChange, WillAttend } from "../api/types";
import { MonthView } from "./calendar/MonthView";
import { TimeGridView } from "./calendar/TimeGridView";
import type { CalendarEvent, CalendarViewKind } from "./calendar/types";
import { rangeForView } from "./calendar/utils";
import { MAILBOX_COLORS, FALLBACK_COLOR } from "../mailboxColors";

const ACCOUNTS_PANEL_WIDTH = 240;
const RAIL_WIDTH = 60;

export interface CalendarHeaderState {
  title: string;
  view: CalendarViewKind;
  availableViews: CalendarViewKind[];
  onView: (v: CalendarViewKind) => void;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
}

interface CalendarViewProps {
  drawerOpen: boolean;
  onDrawerClose: () => void;
  layout: "mobile" | "medium" | "large";
  onHeaderChange?: (state: CalendarHeaderState) => void;
  onAccountClick?: () => void;
  onSettingsClick?: () => void;
  /* Bumped when settings changed a mailbox, whose name and colour the
     calendars carry, so they are read again. */
  mailboxesVersion?: number;
}

// A calendar is a mailbox (see calendar.ListCalendars), and its colour is the
// mailbox colour, which the API gives by name.

// What saving the dialog changes in a meeting, or null for nothing. A change
// to one occurrence of a series names it and may only move or rename it; a
// change to the whole meeting may not move a series, whose first start the
// listing does not give (see EventEditDialog).
function meetingChange(meeting: ApiMeeting, data: EventFormData, scope: ChangeScope): MeetingChange | null {
  const isSeries = meeting.repeat !== null;
  const forOccurrence = isSeries && scope === "occurrence";
  const change: MeetingChange = {};
  if (data.title !== meeting.title) change.title = data.title;
  if (data.description !== meeting.description) change.descriptionHtml = data.description;
  if (!(isSeries && scope === "meeting")) {
    // An all-day meeting ends at the midnight after its last day, and the
    // dialog ends it at 23:59 on that day, so those are compared by day.
    const start = new Date(meeting.startTime);
    const end = new Date(meeting.endTime);
    const allDay = data.allDay && meeting.isAllDay;
    const same = (a: Date, b: Date) => (allDay ? ymd(a) === ymd(b) : a.getTime() === b.getTime());
    if (!same(data.start, start)) change.startTime = data.start.toISOString();
    if (!same(data.end, allDay ? lastDay(end) : end)) change.endTime = data.end.toISOString();
  }
  if (!forOccurrence && data.allDay !== meeting.isAllDay) change.isAllDay = data.allDay;
  if (Object.keys(change).length === 0) return null;
  if (forOccurrence) change.occurrence = meeting.occurrence;
  return change;
}

// The day an all-day event ends on, for one that ends at the midnight after.
function lastDay(end: Date): Date {
  const midnight = end.getHours() === 0 && end.getMinutes() === 0;
  return midnight ? new Date(end.getTime() - 60_000) : end;
}

function meetingError(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.status === 403) return "Only the organizer can change this meeting.";
  if (err instanceof ApiError && err.status === 400) return `${fallback} The server did not accept the change.`;
  return err instanceof Error ? err.message : fallback;
}

function occurrenceId(meetingId: number, occurrence: string): string {
  return occurrence ? `${meetingId}@${occurrence}` : String(meetingId);
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function CalendarView({ drawerOpen, onDrawerClose, layout, onHeaderChange, onAccountClick, onSettingsClick, mailboxesVersion = 0 }: CalendarViewProps) {
  const theme = useTheme();
  const isMd = useMediaQuery(theme.breakpoints.up("md"));
  const { api } = useSession();
  const { data: mailboxData, reload: reloadMailboxes } = useAccounts();
  const { data: apiCalendars, reload: reloadCalendars } = useCalendars();
  const seenMailboxesVersion = useRef(mailboxesVersion);
  useEffect(() => {
    if (seenMailboxesVersion.current === mailboxesVersion) return;
    seenMailboxesVersion.current = mailboxesVersion;
    reloadMailboxes();
    reloadCalendars();
  }, [mailboxesVersion, reloadMailboxes, reloadCalendars]);
  const [saveError, setSaveError] = useState("");

  const availableViews = useMemo<CalendarViewKind[]>(() => {
    if (!isMd) return ["day", "3day", "month", "agenda"];
    if (layout === "large") return ["week7", "month", "agenda"];
    return ["week5", "week7", "month", "agenda"];
  }, [isMd, layout]);

  const [view, setView] = useState<CalendarViewKind>(() =>
    isMd ? "week7" : "3day",
  );
  const [anchor, setAnchor] = useState<Date>(new Date());
  // The panel toggles calendars by label, so the label has to be unique. It is
  // the mailbox's sender address, falling back to the calendar's own name.
  const calendarsByLabel = useMemo(() => {
    const byId = new Map(mailboxData.mailboxes.map((m) => [m.mailboxId, m]));
    const seen = new Map<string, { id: number; color: string }>();
    for (const calendar of apiCalendars) {
      const mailbox = byId.get(calendar.mailboxId);
      let label = mailbox?.senderEmail || mailbox?.name || calendar.name;
      if (seen.has(label)) label = `${label} (${calendar.name})`;
      seen.set(label, {
        id: calendar.calendarId,
        color: MAILBOX_COLORS[calendar.color] ?? FALLBACK_COLOR,
      });
    }
    return seen;
  }, [apiCalendars, mailboxData.mailboxes]);

  const accounts = useMemo<MailAccount[]>(
    () => [...calendarsByLabel.keys()].map((email) => ({ email, folders: [] })),
    [calendarsByLabel],
  );
  const accountColors = useMemo<Record<string, string>>(() => {
    const colors: Record<string, string> = {};
    for (const [label, calendar] of calendarsByLabel) colors[label] = calendar.color;
    return colors;
  }, [calendarsByLabel]);

  const [enabledAccounts, setEnabledAccounts] = useState<Set<string>>(() => new Set());
  // Calendars arrive after first render, and a calendar the user has not seen
  // yet starts enabled. Ones they switched off stay off.
  const known = useRef<Set<string>>(new Set());
  useEffect(() => {
    const fresh = [...calendarsByLabel.keys()].filter((label) => !known.current.has(label));
    if (fresh.length === 0) return;
    fresh.forEach((label) => known.current.add(label));
    setEnabledAccounts((prev) => new Set([...prev, ...fresh]));
  }, [calendarsByLabel]);
  const [editDialog, setEditDialog] = useState<{ start: Date; end: Date; title?: string; location?: string; description?: string; allDay?: boolean; accountEmail?: string; editId?: string; meeting?: ApiMeeting } | null>(null);

  // If the view becomes unavailable on breakpoint change, fall back.
  const gridDayCounts: Record<string, number> = { day: 1, "3day": 3, week5: 5, week7: 7 };
  useEffect(() => {
    if (!availableViews.includes(view)) {
      const currentDays = gridDayCounts[view];
      if (currentDays) {
        const gridViews = availableViews.filter((v) => v in gridDayCounts);
        if (gridViews.length > 0) {
          // Sizing down: current has more days → pick most days available
          // Sizing up: current has fewer days → pick fewest days available
          const pick = currentDays > gridDayCounts[gridViews[0]]
            ? gridViews[gridViews.length - 1]
            : gridViews[0];
          setView(pick);
          return;
        }
      }
      setView(availableViews[0]);
    }
  }, [availableViews, view]);

  const enabledCalendarIds = useMemo(
    () =>
      [...calendarsByLabel.entries()]
        .filter(([label]) => enabledAccounts.has(label))
        .map(([, calendar]) => calendar.id),
    [calendarsByLabel, enabledAccounts],
  );

  // One request per visible window, widened by a week each side so stepping to
  // the next view does not blank the grid while it loads. untilDate is
  // exclusive.
  const [rangeFrom, rangeUntil] = useMemo(() => {
    const base =
      view === "month" ? startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 }) : anchor;
    const span = view === "month" ? 42 : view === "agenda" ? 14 : 7;
    return [ymd(addDays(base, -7)), ymd(addDays(base, span + 7))];
  }, [view, anchor]);

  const { data: meetingsByDate, reload: reloadMeetings } = useMeetings(
    enabledCalendarIds,
    rangeFrom,
    rangeUntil,
  );

  // The server answers a map of day to meetings, so a meeting spanning days is
  // repeated under each. Keyed by occurrence to collapse those back into one
  // event: the occurrences of a series share a meeting id, so the id alone
  // would collapse the whole series into one.
  const events = useMemo<CalendarEvent[]>(() => {
    const labelById = new Map(
      [...calendarsByLabel.entries()].map(([label, calendar]) => [calendar.id, label]),
    );
    const byId = new Map<string, CalendarEvent>();
    for (const meetings of Object.values(meetingsByDate)) {
      for (const meeting of meetings) {
        const label = labelById.get(meeting.calendarId) ?? "";
        const id = occurrenceId(meeting.meetingId, meeting.occurrence);
        byId.set(id, {
          id,
          meetingId: String(meeting.meetingId),
          occurrence: meeting.occurrence,
          cancelled: meeting.status === "cancelled" || undefined,
          meeting,
          accountEmail: label,
          title: meeting.title,
          start: new Date(meeting.startTime),
          end: new Date(meeting.endTime),
          description: meeting.description || undefined,
          allDay: meeting.isAllDay || undefined,
          color: accountColors[label] ?? FALLBACK_COLOR,
        });
      }
    }
    return [...byId.values()];
  }, [meetingsByDate, calendarsByLabel, accountColors]);

  const handleCreateEvent = useCallback((start: Date, end: Date) => {
    setEditDialog({ start, end });
  }, []);

  const handleCreateAllDay = useCallback((startDay: Date, endDay: Date) => {
    const start = new Date(startDay);
    start.setHours(0, 0, 0, 0);
    const end = new Date(endDay);
    end.setHours(23, 59, 0, 0);
    setEditDialog({ start, end, allDay: true });
  }, []);

  const handleSelectEvent = useCallback((ev: CalendarEvent) => {
    setEditDialog({
      start: ev.start,
      end: ev.allDay ? lastDay(ev.end) : ev.end,
      title: ev.title,
      location: ev.location,
      description: ev.description,
      allDay: ev.allDay,
      accountEmail: ev.accountEmail,
      editId: ev.id,
      meeting: ev.meeting,
    });
  }, []);

  // The occurrence open in the dialog as last listed, so that what the dialog
  // shows follows a reload after a change made from it.
  const openMeeting = useMemo(() => {
    if (!editDialog?.editId) return undefined;
    return events.find((e) => e.id === editDialog.editId)?.meeting ?? editDialog.meeting;
  }, [events, editDialog]);

  // Runs a change to a meeting and reloads, reporting a refusal in words.
  // The server answers false, not an error, for a meeting that is no longer
  // there to change.
  const changeMeeting = useCallback(
    (work: Promise<boolean>, failure: string) => {
      setSaveError("");
      void work.then(
        (ok) => {
          if (!ok) setSaveError(failure);
          reloadMeetings();
        },
        (err: unknown) => setSaveError(meetingError(err, failure)),
      );
    },
    [reloadMeetings],
  );

  const handleSaveEvent = useCallback(
    (data: EventFormData, scope: ChangeScope) => {
      setSaveError("");
      // A change to an existing meeting is a new revision of it, sent to every
      // attendee, so only what actually changed is sent.
      const meeting = openMeeting;
      if (meeting) {
        const change = meetingChange(meeting, data, scope);
        if (change) {
          changeMeeting(api.editMeeting(meeting.meetingId, change), "The meeting could not be changed.");
        }
        setEditDialog(null);
        return;
      }
      const calendar = calendarsByLabel.get(data.accountEmail);
      if (!calendar) {
        setSaveError("Pick a calendar to put this meeting in.");
        return;
      }
      void api
        .addMeeting(calendar.id, {
          title: data.title,
          startTime: data.start.toISOString(),
          endTime: data.end.toISOString(),
          // Stored in UTC with the display zone alongside it (ADR 8).
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
          attendees: data.attendees,
          isAllDay: data.allDay,
          descriptionHtml: data.description,
        })
        .then(
          () => {
            setEditDialog(null);
            reloadMeetings();
          },
          (err: unknown) =>
            setSaveError(err instanceof Error ? err.message : "Could not create the meeting."),
        );
    },
    [api, openMeeting, calendarsByLabel, reloadMeetings, changeMeeting],
  );

  const handleSetStatus = useCallback(
    (status: "confirmed" | "cancelled", scope: ChangeScope) => {
      const meeting = openMeeting;
      if (!meeting) return;
      changeMeeting(
        api.editMeeting(meeting.meetingId, {
          status,
          occurrence: scope === "occurrence" && meeting.repeat ? meeting.occurrence : undefined,
        }),
        status === "cancelled" ? "The meeting could not be cancelled." : "The meeting could not be restored.",
      );
      setEditDialog(null);
    },
    [api, openMeeting, changeMeeting],
  );

  // Inviting and removing are each a revision of their own, made at once
  // rather than on save, as the API has them. The dialog stays open and shows
  // the meeting as reloaded.
  const handleAddAttendee = useCallback(
    (email: string) => {
      if (!openMeeting) return;
      changeMeeting(
        api.addAttendee(openMeeting.meetingId, email),
        `${email} cannot be invited: there is no such address, or its Domain does not do calendar. Your inbox has the details.`,
      );
    },
    [api, openMeeting, changeMeeting],
  );

  const handleRemoveAttendee = useCallback(
    (email: string) => {
      if (!openMeeting) return;
      changeMeeting(api.removeAttendee(openMeeting.meetingId, email), `${email} could not be removed.`);
    },
    [api, openMeeting, changeMeeting],
  );

  // An answer for this occurrence of a series names it; one for a single
  // meeting, or for every occurrence, does not.
  const handleAnswer = useCallback(
    (willAttend: WillAttend, scope: ChangeScope) => {
      if (!openMeeting) return;
      const occurrence = scope === "occurrence" && openMeeting.repeat ? openMeeting.occurrence : undefined;
      changeMeeting(api.setRsvp(openMeeting.meetingId, willAttend, occurrence), "Your answer could not be saved.");
    },
    [api, openMeeting, changeMeeting],
  );

  // The address a calendar's meetings are shown to is its mailbox's.
  const selfEmail = useMemo(
    () => mailboxData.mailboxes.find((m) => m.mailboxId === openMeeting?.calendarId)?.senderEmail,
    [mailboxData.mailboxes, openMeeting?.calendarId],
  );

  const handleDeleteEvent = useCallback(() => {
    const meetingId = openMeeting?.meetingId;
    if (!meetingId) {
      setEditDialog(null);
      return;
    }
    void api.deleteMeeting(meetingId).then(
      () => {
        setEditDialog(null);
        reloadMeetings();
      },
      (err: unknown) =>
        setSaveError(err instanceof Error ? err.message : "Could not delete the meeting."),
    );
  }, [api, openMeeting?.meetingId, reloadMeetings]);

  const toggleAccount = (email: string) => {
    setEnabledAccounts((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  };

  const gridDays =
    view === "day" || view === "3day" || view === "week5" || view === "week7"
      ? rangeForView(view, anchor)
      : [];

  const title = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const needsYear = !isMd ? ((d: Date) => d.getFullYear() !== currentYear) : () => true;
    const M = isMd ? "MMMM" : "MMM"; // full month on tablet/desktop, abbreviated on mobile
    const Ms = isMd ? "MMM" : "MMM"; // short month (always abbreviated for multi-month ranges)
    if (view === "month") {
      return format(anchor, `${M} yyyy`);
    }
    if (view === "agenda") {
      return format(anchor, needsYear(anchor) ? `${M} d, yyyy` : `${M} d`);
    }
    if (gridDays.length === 1) {
      return format(gridDays[0], needsYear(gridDays[0]) ? `${M} d, yyyy` : `${M} d`);
    }
    const first = gridDays[0];
    const last = gridDays[gridDays.length - 1];
    const showYear = needsYear(first) || needsYear(last);
    if (isSameMonth(first, last)) {
      return `${format(first, `${M} d`)}-${format(last, showYear ? "d, yyyy" : "d")}`;
    }
    return `${format(first, `${Ms} d`)}-${format(last, showYear ? `${Ms} d, yyyy` : `${Ms} d`)}`;
  }, [view, anchor, gridDays, isMd]);

  const step = view === "week5" || view === "week7" ? 7 : gridDays.length;
  const goPrev = useCallback(() => {
    if (view === "month") setAnchor((a) => addMonths(a, -1));
    else if (view === "agenda") setAnchor((a) => addDays(a, -14));
    else setAnchor((a) => addDays(a, -step));
  }, [view, step]);
  const goNext = useCallback(() => {
    if (view === "month") setAnchor((a) => addMonths(a, 1));
    else if (view === "agenda") setAnchor((a) => addDays(a, 14));
    else setAnchor((a) => addDays(a, step));
  }, [view, step]);
  const goToday = useCallback(() => setAnchor(new Date()), []);

  useEffect(() => {
    onHeaderChange?.({
      title,
      view,
      availableViews,
      onView: setView,
      onPrev: goPrev,
      onNext: goNext,
      onToday: goToday,
    });
  }, [onHeaderChange, title, view, availableViews, goPrev, goNext, goToday]);

  const openDay = (d: Date) => {
    setAnchor(d);
    setView(isMd ? "week7" : "day");
  };

  // The month view spans the month's weeks, so filter events to that range
  // to keep month-view rendering cheap.
  const monthEvents = useMemo(() => {
    if (view !== "month") return events;
    const first = startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 });
    const last = endOfWeek(addDays(first, 41), { weekStartsOn: 1 });
    return events.filter((e) => e.end >= first && e.start <= last);
  }, [events, anchor, view]);

  const body = (() => {
    if (view === "month")
      return (
        <MonthView anchor={anchor} events={monthEvents} onSelectDay={openDay} onSelectEvent={handleSelectEvent} />
      );
    if (view === "agenda")
      return <AgendaView anchor={anchor} events={events} onSelectEvent={handleSelectEvent} />;
    return <TimeGridView days={gridDays} events={events} onCreateEvent={handleCreateEvent} onCreateAllDay={handleCreateAllDay} onSelectEvent={handleSelectEvent} />;
  })();

  const main = (
    <Box sx={{ flexGrow: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>{body}</Box>
  );

  const accountsPanel = (
    <AccountsPanel
      accounts={accounts}
      colors={accountColors}
      enabled={enabledAccounts}
      onToggle={toggleAccount}
      showSettingsAccount={layout === "mobile"}
      onAccountClick={onAccountClick}
      onSettingsClick={onSettingsClick}
    />
  );

  const errorBar = saveError ? (
    <Snackbar
      open
      autoHideDuration={8000}
      onClose={() => setSaveError("")}
      anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
    >
      <Alert severity="error" onClose={() => setSaveError("")}>{saveError}</Alert>
    </Snackbar>
  ) : null;

  const eventDialog = editDialog && (
    <EventEditDialog
      key={editDialog.editId ?? "new"}
      open
      initialStart={editDialog.start}
      initialEnd={editDialog.end}
      initialTitle={editDialog.title}
      initialLocation={editDialog.location}
      initialDescription={editDialog.description}
      initialAllDay={editDialog.allDay}
      initialAccountEmail={editDialog.accountEmail}
      accounts={accounts.map((a) => ({ email: a.email, color: accountColors[a.email] ?? "#607d8b" }))}
      onClose={() => setEditDialog(null)}
      meeting={openMeeting}
      onSave={handleSaveEvent}
      onDelete={editDialog.editId ? handleDeleteEvent : undefined}
      onSetStatus={handleSetStatus}
      onAddAttendee={handleAddAttendee}
      onRemoveAttendee={handleRemoveAttendee}
      onAnswer={handleAnswer}
      selfEmail={selfEmail}
    />
  );

  if (layout === "large") {
    return (
      <Box sx={{ display: "flex", flexGrow: 1, minHeight: 0 }}>
        <Box
          sx={{
            width: ACCOUNTS_PANEL_WIDTH,
            flexShrink: 0,
            borderRight: `1px solid ${theme.palette.divider}`,
            overflow: "auto",
            bgcolor: "background.paper",
          }}
        >
          {accountsPanel}
          <Divider />
        </Box>
        <Box sx={{ flexGrow: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>{main}</Box>
        {eventDialog}
        {errorBar}
      </Box>
    );
  }

  return (
    <>
      <Drawer
        variant="temporary"
        open={drawerOpen}
        onClose={onDrawerClose}
        sx={{
          "& .MuiDrawer-paper": {
            width: ACCOUNTS_PANEL_WIDTH,
            mt: { xs: "56px", sm: "64px" },
            height: { xs: "calc(100% - 56px)", sm: "calc(100% - 64px)" },
            ...(layout === "medium" && { ml: `${RAIL_WIDTH}px` }),
          },
        }}
        slotProps={{ backdrop: { onClick: onDrawerClose } }}
      >
        {accountsPanel}
      </Drawer>
      {main}
      {eventDialog}
      {errorBar}
    </>
  );
}
