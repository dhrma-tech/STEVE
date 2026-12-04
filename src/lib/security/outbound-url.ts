import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { ValidationError } from "@/lib/utils/error";

/**
 * Outbound URLs that people configure (webhook channels, integration API URLs) must point at the public internet,
 * never at the server's own network (audit F-13: blind SSRF). Checked when the URL is saved and again before each
 * delivery, because DNS can change after the check.
 *
 * Development may use http://localhost for local testing; production may not.
 */

function isPrivateV4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number) as [number, number, number, number];
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224 // multicast and reserved
  );
}

function isPrivateV6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::" || lower === "::1") return true;
  if (lower.startsWith("::ffff:")) return isPrivateV4(lower.slice(7));
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(lower);
}

export function isPrivateAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return isPrivateV4(ip);
  if (version === 6) return isPrivateV6(ip);
  return true;
}

export class UnsafeUrlError extends ValidationError {
  constructor(message: string) {
    super(message, { fieldErrors: { url: [message] } });
    this.name = "UnsafeUrlError";
  }
}

/** Parse and check a URL; throws UnsafeUrlError (422) when it is not a public http(s) address. */
export async function assertPublicUrl(
  raw: string,
  options: { env?: NodeJS.ProcessEnv; resolve?: (host: string) => Promise<string[]> } = {}
): Promise<URL> {
  const env = options.env ?? process.env;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new UnsafeUrlError("That is not a valid URL.");
  }
  const dev = env.NODE_ENV !== "production";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const local = host === "localhost" || host.endsWith(".localhost") || (isIP(host) > 0 && isPrivateAddress(host));
  if (dev && local) return url;
  if (url.protocol !== "https:") throw new UnsafeUrlError("The URL must start with https://.");
  if (url.username || url.password) throw new UnsafeUrlError("The URL must not contain a user name or password.");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    throw new UnsafeUrlError("The URL must point at a public address.");
  }
  const addresses = isIP(host)
    ? [host]
    : await (options.resolve ?? (async (name: string) => (await lookup(name, { all: true })).map((entry) => entry.address)))(host).catch(() => {
        throw new UnsafeUrlError("That host name does not resolve.");
      });
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    throw new UnsafeUrlError("The URL must point at a public address, not a private or internal network.");
  }
  return url;
}
