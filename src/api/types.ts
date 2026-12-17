// The wire shapes of webmail-server, mirroring ../webmail/web/openapi/v1/.
//
// These are what the API actually returns. They are deliberately kept separate
// from the UI types in ../types.ts, which the components speak: ids are numbers
// here and strings there, and a thread carries its messages there but not here.
// api/adapt.ts is the only place the two meet.

export interface Party {
  email: string;
  name: string;
}

/* ── auth ── */

export interface ApiUser {
  userId: number;
  customerId: number;
  email: string;
  name: string;
}

export interface ApiToken {
  name: string;
  value: string;
}

/* ── email ── */

export interface ApiMailbox {
  mailboxId: number;
  name: string;
  color: string;
  /** Threads in the mailbox, or only the matching ones when searched. */
  threadCount: number;
  unreadCount: number;
  isDefault: boolean;
  isShared: boolean;
  senderEmail: string;
  senderName: string;
}

export interface ApiFolder {
  folderId: number;
  name: string;
  /** Threads in the folder, or only the matching ones when searched. */
  threadCount: number;
  unreadCount: number;
  isDefault: boolean;
}

export interface ApiThread {
  threadId: number;
  subject: string;
  summary: string;
  unreadCount: number;
  /** Messages in the thread, or only those matching when the listing is searched. */
  messageCount: number;
  subscribers: Party[];
  attachmentCount: number;
  updatedAt: string;
}

export interface ApiAttachmentRef {
  attachmentId: number;
  fileName: string;
  mimeType: string;
  fileSize: number;
}

export interface ApiMessage {
  messageId: number;
  senderEmail: string;
  senderName: string;
  recipients: Party[];
  body: string;
  sentAt: string;
  readAt: string | null;
  attachments: ApiAttachmentRef[];
}

export interface ApiAttachment {
  fileName: string;
  mimeType: string;
  fileSize: number;
  fileData: string; // base64
}

export interface ApiContact {
  contactId: number;
  email: string;
  name: string;
}

/* ── calendar ── */

export interface ApiCalendar {
  calendarId: number;
  mailboxId: number;
  name: string;
  color: string;
  isShared: boolean;
}

export type WillAttend = "yes" | "no" | "maybe";

// One occurrence of a meeting as the caller sees it. Every occurrence of a
// series has the same meetingId, so meetingId and occurrence together are
// what tell two of them apart (RFC 15.6).
export interface ApiMeeting {
  meetingId: number;
  /** The start this occurrence has by the meeting's rule, which an answer
      or a change for it names. A single meeting has one, its own start. */
  occurrence: string;
  calendarId: number;
  title: string;
  startTime: string;
  endTime: string;
  timeZone: string;
  isAllDay: boolean;
  organizerEmail: string;
  organizerName: string;
  description: string;
  /** The caller's own answer for this occurrence. */
  willAttend: WillAttend | null;
  /** Cancelled when the meeting or this occurrence is, and for someone the
      organizer removed. */
  status: "confirmed" | "cancelled";
  /** The revision shown; every change by the organizer is a new one. */
  revision: number;
  /** True when the caller has not answered or written this revision. */
  unseen: boolean;
  /** True when the caller organizes the meeting and so can change it. */
  isOrganizer: boolean;
  /** The rule of a series as RFC 15.6 writes it, or null for one meeting. */
  repeat: ApiRepeat | null;
  repeatText: string;
  attendees: ApiAttendee[];
  documents: ApiDocumentRef[];
  // The server does the day-view overlap arithmetic, so the client does not
  // have to. See internal/calendar/layout.go.
  widthFraction: number;
  horizontalPosition: number;
}

export interface ApiRepeat {
  frequency: string;
  interval?: number;
  count?: number;
  until?: string;
  weekdays?: string[];
  month_days?: number[];
}

// An invited address and its answer for this occurrence. The organizer is
// listed too, always as yes.
export interface ApiAttendee {
  email: string;
  willAttend: WillAttend | null;
  /** The revision the answer was given to. */
  revision: number;
  answeredAt: string | null;
  /** True when the answer was given to an earlier revision of the meeting. */
  outdated: boolean;
}

export interface ApiDocumentRef {
  documentId: number;
  fileName: string;
  mimeType: string;
  fileSize: number;
}

// What PUT /calendar/meeting/{id} changes, as a new revision, for the
// organizer only. With occurrence it changes that occurrence alone, and then
// only status, title, descriptionHtml, startTime and endTime may be given.
export interface MeetingChange {
  occurrence?: string;
  status?: "confirmed" | "cancelled";
  title?: string;
  descriptionHtml?: string;
  startTime?: string;
  endTime?: string;
  timeZone?: string;
  isAllDay?: boolean;
  repeatRule?: string;
}

// GET /calendar/meeting/{ids} answers a map of YYYY-MM-DD to that day's
// meetings, with every day in the range present even when empty.
export type ApiMeetingsByDate = Record<string, ApiMeeting[]>;

export interface NewMeeting {
  title: string;
  startTime: string;
  endTime: string;
  timeZone: string;
  attendees: string[];
  isAllDay?: boolean;
  repeatRule?: string;
  descriptionHtml?: string;
}

/* ── chat ── */

export interface ApiParticipantRef {
  email: string;
  name: string;
  role: "creator" | "admin" | "member";
}

export interface ApiChat {
  chatId: number;
  type: "direct" | "group";
  name: string | null;
  unreadCount: number;
  muted: boolean;
  notificationPreference: "all" | "mentions_only" | "none";
  participants: ApiParticipantRef[];
  createdAt: string;
  /** When the newest message was sent, or empty for a chat with none. */
  lastMessageAt: string;
  /** The newest message, for the list preview, or null for a chat with none. */
  lastMessage: ApiMessagePreview | null;
}

export interface ApiMessagePreview {
  senderEmail: string;
  senderName: string;
  body: string;
  createdAt: string;
  attachmentCount: number;
  deliveryStatus: ApiDeliveryStatus | null;
}

export interface ApiChatParticipant {
  participantId: number;
  email: string;
  name: string;
  role: "creator" | "admin" | "member";
  status: "online" | "offline" | "away";
  joinedAt: string;
  leftAt: string | null;
}

export interface ApiDeliveryStatus {
  sent: number;
  delivered: number;
  read: number;
}

export interface ApiChatMessage {
  messageId: number;
  senderEmail: string;
  senderName: string;
  body: string;
  bodyHtml: string;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  attachments: ApiAttachmentRef[];
  deliveryStatus: ApiDeliveryStatus | null;
}

export interface ApiChatSession {
  clientId: string;
  expiresAt: string;
}

export interface ApiPresence {
  userId: number;
  status: "online" | "offline" | "away";
  lastActivityAt: string;
}

export interface ApiTyping {
  userId: number;
  userName: string;
  startedAt: string;
  expiresAt: string;
}

/* ── requests carrying files ── */

export interface UploadAttachment {
  fileName: string;
  mimeType: string;
  fileData: string; // base64, no data: prefix
}

/* ── task ── */

// The task shapes live with the rules that read them (src/tasks/model.ts),
// which imports nothing so that it can be checked on its own.
import type {
  Repeat as ApiTaskRepeat,
  Step as ApiStep,
  Task as ApiTask,
  TaskGroup as ApiTaskGroup,
  TaskList as ApiTaskList,
  SortBy as ApiSortBy,
} from "../tasks/model";
export type {
  Repeat as ApiTaskRepeat,
  Step as ApiStep,
  Task as ApiTask,
  TaskGroup as ApiTaskGroup,
  TaskList as ApiTaskList,
  SortBy as ApiSortBy,
} from "../tasks/model";

export interface ApiTaskChanges {
  cursor: number;
  more: boolean;
  lists: ApiTaskList[] | null;
  groups: ApiTaskGroup[] | null;
  tasks: ApiTask[] | null;
}

// The fields of POST and PUT /task/task. Only those given change.
export interface TaskInput {
  title?: string;
  note?: string;
  isImportant?: boolean;
  isDone?: boolean;
  dueDate?: string | null;
  repeat?: ApiTaskRepeat | null;
  steps?: ApiStep[];
  position?: number;
  myDay?: string | null;
  remindAt?: string | null;
  /** Replaces the whole set. */
  categories?: string[];
  /** A member of the list, or null for nobody. */
  assignee?: string | null;
  changedAt?: string;
  federationId?: string;
  listId?: number;
}

export interface TaskListInput {
  name?: string;
  federationId?: string;
  groupId?: number;
  position?: number;
  theme?: number;
  sortBy?: ApiSortBy;
  sortReverse?: boolean;
  hideCompleted?: boolean;
}
