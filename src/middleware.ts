import { type NextRequest, NextResponse } from "next/server";
import { getAuthSecret } from "@/lib/auth/secret";

/**
 * Runs before every request:
 *  1. Assigns a request id (`x-request-id`, or the caller's own if it sent a sane one). Route handlers read it from the
 *     request headers, error bodies include it, and every response carries it back.
 *  2. Refuses tenant API calls without a valid session cookie with 401 before any handler parses the body, so
 *     unauthenticated callers never see validation details. Handlers still do the full check (user exists, cookie not
 *     revoked, membership and role).
 *  3. Legacy UI theming header (removed with the legacy UI in Phase B0).
 */

const SESSION_COOKIE = "steve_session";
const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const PROTECTED_API_PREFIXES = ["/api/orgs", "/api/onboarding", "/api/ai", "/api/questions"];

const ALWAYS_LIGHT = ["/login", "/onboarding", "/questions", "/pricing", "/resources", "/how-to", "/privacy-policy", "/terms", "/terms-of-service", "/docs", "/referrals"];

function isAlwaysLight(pathname: string): boolean {
  if (pathname === "/") return true;
  return ALWAYS_LIGHT.some((prefix) => pathname === prefix || pathname.startsWith(prefix + "/"));
}

function requestIdFrom(request: NextRequest): string {
  const given = request.headers.get("x-request-id");
  if (given && /^[A-Za-z0-9._-]{8,128}$/.test(given)) return given;
  return crypto.randomUUID();
}

function base64url(bytes: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Same check as `verifyPayload` in src/lib/auth/session.ts, with Web Crypto so it runs in any runtime. */
async function hasValidSessionCookie(request: NextRequest): Promise<boolean> {
  const value = request.cookies.get(SESSION_COOKIE)?.value;
  if (!value) return false;
  const [encoded, signature] = value.split(".");
  if (!encoded || !signature) return false;
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(getAuthSecret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const expected = base64url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded)));
    if (expected.length !== signature.length) return false;
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
    if (diff !== 0) return false;
    const payload = JSON.parse(atob(encoded.replace(/-/g, "+").replace(/_/g, "/"))) as { userId?: unknown; issuedAt?: unknown };
    if (typeof payload.userId !== "string" || typeof payload.issuedAt !== "number") return false;
    return Date.now() - payload.issuedAt <= SESSION_MAX_AGE_MS;
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const requestId = requestIdFrom(request);

  if (PROTECTED_API_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix + "/"))) {
    if (!(await hasValidSessionCookie(request))) {
      return NextResponse.json(
        { error: { code: "UNAUTHENTICATED", message: "Authentication required", requestId } },
        { status: 401, headers: { "x-request-id": requestId } }
      );
    }
  }

  const forwarded = new Headers(request.headers);
  forwarded.set("x-request-id", requestId);
  const response = NextResponse.next({ request: { headers: forwarded } });
  response.headers.set("x-request-id", requestId);

  if (!pathname.startsWith("/api/")) {
    const preference = request.cookies.get("theme-preference")?.value;
    response.headers.set("x-theme", isAlwaysLight(pathname) ? "light" : preference === "dark" ? "dark" : "light");
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|.*\\..*).*)"]
};
