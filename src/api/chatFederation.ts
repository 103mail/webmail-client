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
