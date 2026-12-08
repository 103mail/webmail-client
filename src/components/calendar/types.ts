export type CalendarViewKind =
  | "day"
  | "3day"
  | "week5"
  | "week7"
  | "month"
  | "agenda";

import type { ApiMeeting } from "../../api/types";

export interface CalendarEvent {
  /** Unique per occurrence: the meeting id and the occurrence together, since
      every occurrence of a series has the same meeting id. */
  id: string;
  meetingId?: string;
  occurrence?: string;
  accountEmail: string;
  title: string;
  start: Date;
  end: Date;
  location?: string;
  description?: string;
  allDay?: boolean;
  color: string;
  /** The meeting or this occurrence of it is cancelled, or you were removed. */
  cancelled?: boolean;
  /** The occurrence as the API listed it, for the dialog. */
  meeting?: ApiMeeting;
}
