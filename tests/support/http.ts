/**
 * Calling route handlers directly in tests, with a cookie jar standing in for the browser.
 *
 * In a test file:
 *   vi.mock("next/headers", async () => (await import("../support/next-headers")).nextHeadersMock);
 *   import { call, signInAs, signOut } from "../support/http";
 *
 *   signInAs(userId);
 *   const res = await call(POST, { body: { title: "x" }, params: { orgId } });
 *   expect(res.status).toBe(201);
 */
import { signPayload, sessionCookieName } from "@/lib/auth/session";
import { cookieJar, requestState } from "./next-headers";

const jar = cookieJar;

/** Act as this user (a freshly signed session cookie, optionally issued at another time). */
export function signInAs(userId: string, issuedAt = Date.now()) {
  jar.set(sessionCookieName, signPayload({ userId, issuedAt }));
}

export function signOut() {
  jar.clear();
}

export function sessionCookie(): string | undefined {
  return jar.get(sessionCookieName);
}

export type CallResult<T = unknown> = { status: number; headers: Headers; body: T; raw: Response };

type Handler = (request: Request, context: { params: Promise<never> }) => Promise<Response> | Response;

/** Invoke a route handler the way Next does and decode its JSON (or return the raw Response for streams). */
export async function call<T = { data?: unknown; error?: { code: string; message: string; details?: unknown } }>(
  handler: Handler,
  options: { method?: string; path?: string; query?: Record<string, string>; body?: unknown; params?: Record<string, string>; headers?: Record<string, string> } = {}
): Promise<CallResult<T>> {
  const url = new URL(options.path ?? "/api/test", "http://localhost:3000");
  for (const [key, value] of Object.entries(options.query ?? {})) url.searchParams.set(key, value);
  const headers = new Headers({ "content-type": "application/json", "x-request-id": "test-request-0001", ...(options.headers ?? {}) });
  const cookie = jar.get(sessionCookieName);
  if (cookie) headers.set("cookie", `${sessionCookieName}=${cookie}`);
  requestState.headers = headers;
  const method = options.method ?? (options.body === undefined ? "GET" : "POST");
  const request = new Request(url, {
    method,
    headers,
    body: options.body === undefined || method === "GET" ? undefined : typeof options.body === "string" ? options.body : JSON.stringify(options.body)
  });
  const raw = await handler(request, { params: Promise.resolve(options.params ?? {}) as Promise<never> });
  const type = raw.headers.get("content-type") ?? "";
  const body = (type.includes("application/json") ? await raw.clone().json() : null) as T;
  return { status: raw.status, headers: raw.headers, body, raw };
}

/** Read an SSE response until `until` returns true (or the stream ends / times out). Returns the parsed events. */
export async function readSse(
  response: Response,
  until: (events: Array<{ id?: number; data: Record<string, unknown> }>) => boolean,
  timeoutMs = 15_000
): Promise<Array<{ id?: number; data: Record<string, unknown> }>> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const events: Array<{ id?: number; data: Record<string, unknown> }> = [];
  let buffer = "";
  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline) {
      const chunk = await Promise.race([
        reader.read(),
        new Promise<{ done: true; value: undefined }>((resolve) => setTimeout(() => resolve({ done: true, value: undefined }), Math.max(1, deadline - Date.now())))
      ]);
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      let index: number;
      while ((index = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        let id: number | undefined;
        let data = "";
        for (const line of block.split("\n")) {
          if (line.startsWith("id: ")) id = Number(line.slice(4));
          else if (line.startsWith("data: ")) data += line.slice(6);
        }
        if (data) events.push({ id, data: JSON.parse(data) as Record<string, unknown> });
      }
      if (until(events)) break;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return events;
}
