// What the client can tell about a chat that crosses Domains (RFC 14).
//
// The API says nothing about federation directly. What it does give is the
// addresses, from which the Domain follows, and the notices a Domain's
// mailer-daemon writes into the sender's own chat when a message did not
// arrive (server internal/chat/receive.go, bounceText). Those notices are
// prose, so reading them here is best effort: anything that does not match is
// still shown as a notice, just not summarised.

export function domainOf(address: string): string {
  const at = address.lastIndexOf("@");
  return at < 0 ? "" : address.slice(at + 1).toLowerCase();
}

// A Domain's mailer-daemon is never a member and never a person: what it
// writes is a notice about delivery (RFC 6.5, 14.1).
export function isMailerDaemon(address: string): boolean {
  const at = address.lastIndexOf("@");
  return at > 0 && address.slice(0, at).toLowerCase() === "mailer-daemon";
}

// Whether an address is on another Domain than the ones this user is on. The
// client cannot ask which Domains its Server hosts, so the Domains of the
// user's own addresses stand in for them. A Server hosting several Domains
// therefore looks federated between them, which only errs towards hiding
// what the server would refuse anyway.
export function isRemote(address: string, localDomains: ReadonlySet<string>): boolean {
  if (!address.includes("@") || isMailerDaemon(address)) return false;
  return !localDomains.has(domainOf(address));
}

// A chat with members on other Domains cannot have its messages changed: the
// change cannot be carried to them (RFC 14.6). The server checks everyone who
// was ever in the chat, while the client sees only who is in it now, so a
// notice from mailer-daemon, which only a chat with members elsewhere gets,
// and the senders of its messages count as well.
export function hasRemoteMembers(
  addresses: Iterable<string>,
  localDomains: ReadonlySet<string>,
): boolean {
  for (const address of addresses) {
    if (isMailerDaemon(address) || isRemote(address, localDomains)) return true;
  }
  return false;
}

export type NoticeKind =
  /** Not delivered, and the recipients are no longer in the chat. */
  | "refused"
  /** Not delivered, for a reason that does not drop them. */
  | "failed"
  /** Not delivered yet: their Domain did not answer, and it will be retried. */
  | "pending";

export interface ChatNotice {
  kind: NoticeKind;
  recipients: string[];
  domain: string;
  status?: number;
  code?: string;
}

const UNDELIVERED =
  /^Your message could not be delivered to (.+?) \((\S+) answered (\d+) ?([^)]*)\)\.( They are not in this chat\.)?/;
const NOT_YET = /^Your message has not reached (.+?) yet: (\S+) did not answer\./;

function addresses(list: string): string[] {
  return list.split(",").map((a) => a.trim().toLowerCase()).filter(Boolean);
}

// Reads a mailer-daemon notice as the server words it, or null when it is
// worded some other way.
export function parseChatNotice(body: string): ChatNotice | null {
  const undelivered = UNDELIVERED.exec(body);
  if (undelivered) {
    return {
      kind: undelivered[5] ? "refused" : "failed",
      recipients: addresses(undelivered[1]),
      domain: undelivered[2].toLowerCase(),
      status: Number(undelivered[3]),
      code: undelivered[4].trim() || undefined,
    };
  }
  const notYet = NOT_YET.exec(body);
  if (notYet) {
    return { kind: "pending", recipients: addresses(notYet[1]), domain: notYet[2].toLowerCase() };
  }
  return null;
}

// Why a notice's recipients cannot be reached, in words.
export function noticeReason(notice: ChatNotice): string {
  switch (notice.code) {
    case "unsupported_kind":
    case "unsupported_version":
      return `${notice.domain} does not do chat`;
    case "unknown_recipient":
      return `no such address at ${notice.domain}`;
  }
  if (notice.kind === "pending") return `${notice.domain} is not answering`;
  return notice.code ? `${notice.domain} answered ${notice.code}` : `${notice.domain} refused it`;
}

export interface Unreachable {
  address: string;
  reason: string;
}

// Who a chat's notices say cannot be reached and are not back in it since.
// A refused recipient is dropped from the chat by the server, so one who is a
// participant again was added back later and is not listed. The newest notice
// for an address wins.
export function unreachableMembers(
  notices: { body: string }[],
  participants: Iterable<string>,
): Unreachable[] {
  const current = new Set([...participants].map((p) => p.toLowerCase()));
  const out = new Map<string, Unreachable>();
  for (const { body } of notices) {
    const notice = parseChatNotice(body);
    if (!notice || notice.kind !== "refused") continue;
    for (const address of notice.recipients) {
      if (current.has(address)) continue;
      out.delete(address);
      out.set(address, { address, reason: noticeReason(notice) });
    }
  }
  return [...out.values()];
}
