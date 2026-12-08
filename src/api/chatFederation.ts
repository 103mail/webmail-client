// What the client can tell about a chat that crosses Domains (RFC 14).
//
// The API says nothing about federation directly. What it does give is the
// addresses, from which the Domain follows, and the notices a Domain's
// mailer-daemon writes into the sender's own chat when a message did not
// arrive (server internal/chat/receive.go, bounceText).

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
