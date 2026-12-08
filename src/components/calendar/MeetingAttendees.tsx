import { useState } from "react";
import {
  Avatar,
  Box,
  Button,
  Chip,
  IconButton,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import { format } from "date-fns";
import type { ApiAttendee, WillAttend } from "../../api/types";

const ANSWER: Record<WillAttend, { label: string; color: "success" | "error" | "warning" }> = {
  yes: { label: "Yes", color: "success" },
  no: { label: "No", color: "error" },
  maybe: { label: "Maybe", color: "warning" },
};

// An answer as a chip. One given to an earlier revision still counts, but
// the meeting has changed since, so it is drawn outlined and says so.
export function AnswerChip({ attendee }: { attendee: Pick<ApiAttendee, "willAttend" | "outdated" | "answeredAt"> }) {
  if (!attendee.willAttend) {
    return <Chip size="small" variant="outlined" label="No answer" />;
  }
  const answer = ANSWER[attendee.willAttend];
  const chip = (
    <Chip
      size="small"
      color={answer.color}
      variant={attendee.outdated ? "outlined" : "filled"}
      label={attendee.outdated ? `${answer.label} · outdated` : answer.label}
    />
  );
  if (!attendee.outdated) return chip;
  const when = attendee.answeredAt ? ` on ${format(new Date(attendee.answeredAt), "MMM d, HH:mm")}` : "";
  return (
    <Tooltip title={`Answered${when}, before the meeting last changed`}>
      {chip}
    </Tooltip>
  );
}

function initials(email: string) {
  const parts = email.replace(/@.*$/, "").split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface MeetingAttendeesProps {
  /** Who is invited, with their answers for the occurrence shown. A new
      meeting has no answers yet. */
  attendees: ApiAttendee[];
  organizerEmail?: string;
  /** The address the meeting is shown to, to mark as you. */
  selfEmail?: string;
  /** Whether the viewer can invite and remove, which is the organizer's. */
  canManage: boolean;
  onAdd: (email: string) => void;
  onRemove: (email: string) => void;
}

export function MeetingAttendees({ attendees, organizerEmail, selfEmail, canManage, onAdd, onRemove }: MeetingAttendeesProps) {
  const [address, setAddress] = useState("");
  const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address.trim());
  const add = () => {
    const email = address.trim().toLowerCase();
    if (!valid || attendees.some((a) => same(a.email, email))) return;
    onAdd(email);
    setAddress("");
  };
  const counts = attendees.reduce(
    (n, a) => (a.willAttend ? { ...n, [a.willAttend]: n[a.willAttend] + 1 } : n),
    { yes: 0, no: 0, maybe: 0 } as Record<WillAttend, number>,
  );

  return (
    <Box>
      <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 0.5 }}>
        {attendees.length === 0
          ? "No attendees"
          : `${attendees.length} attendee${attendees.length === 1 ? "" : "s"}`}
        {organizerEmail && attendees.length > 0 && ` · ${counts.yes} yes, ${counts.maybe} maybe, ${counts.no} no`}
      </Typography>
      {attendees.map((a) => {
        const isOrganizer = same(a.email, organizerEmail);
        return (
          <Box key={a.email} sx={{ display: "flex", alignItems: "center", gap: 1, py: 0.5 }}>
            <Avatar sx={{ width: 28, height: 28, fontSize: 12 }}>{initials(a.email)}</Avatar>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography variant="body2" noWrap>
                {a.email}
                {same(a.email, selfEmail) && " (you)"}
              </Typography>
              {isOrganizer && (
                <Typography variant="caption" color="text.secondary">Organizer</Typography>
              )}
            </Box>
            {organizerEmail && <AnswerChip attendee={a} />}
            {canManage && !isOrganizer && (
              <Tooltip title="Remove">
                <IconButton size="small" aria-label={`remove ${a.email}`} onClick={() => onRemove(a.email)}>
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
          </Box>
        );
      })}
      {canManage && (
        <Box sx={{ display: "flex", gap: 1, alignItems: "center", mt: 1 }}>
          <TextField
            size="small"
            label="Invite by address"
            type="email"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            fullWidth
          />
          <Button startIcon={<PersonAddIcon />} onClick={add} disabled={!valid}>
            Invite
          </Button>
        </Box>
      )}
    </Box>
  );
}
