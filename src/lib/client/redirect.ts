/** A same-site path only: no scheme, no protocol-relative `//host`, no backslash (`/\host`), no control characters. */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null;
  // eslint-disable-next-line no-control-regex
  return /[\u0000-\u001f]/.test(next) ? null : next;
}
