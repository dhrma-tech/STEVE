import { headers } from "next/headers";
import { API_ERROR_CODES, errorResponse, type ApiErrorCode } from "@/lib/api/responses";
import { AuthError, ForbiddenError } from "@/lib/auth/session";
import { isAppError } from "@/lib/utils/error";
import { RateLimitError } from "@/lib/security/rate-limit";
import { log, reportError } from "@/lib/observability/log";

function normalizeCode(code: string | undefined, status: number): ApiErrorCode {
  if (code && (API_ERROR_CODES as readonly string[]).includes(code)) return code as ApiErrorCode;
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  if (status === 422 || status === 400) return "VALIDATION_ERROR";
  if (status === 403) return "FORBIDDEN";
  if (status === 401) return "UNAUTHENTICATED";
  return "INTERNAL";
}

/** The request id the proxy (src/proxy.ts) assigned (x-request-id), when called inside a request. */
export async function currentRequestId(): Promise<string | null> {
  try {
    return (await headers()).get("x-request-id");
  } catch {
    return null; // outside a request (tests calling a handler directly, scripts)
  }
}

/**
 * Turn any thrown value into the API error envelope. Known errors keep their status and code; anything else is a 500
 * whose details are logged (with the request id) and, in production, never shown to the caller.
 */
export async function routeError(error: unknown) {
  const requestId = await currentRequestId();
  if (error instanceof RateLimitError) {
    const response = errorResponse("RATE_LIMITED", error.message, 429, error.details, requestId);
    response.headers.set("Retry-After", String(error.retryAfterSeconds));
    return response;
  }
  if (error instanceof AuthError) return errorResponse("UNAUTHENTICATED", error.message, 401, undefined, requestId);
  if (error instanceof ForbiddenError) return errorResponse("FORBIDDEN", error.message, 403, undefined, requestId);
  if (isAppError(error)) {
    const status = error.statusCode;
    if (status >= 500) log.error("request failed", { requestId, error });
    return errorResponse(normalizeCode(error.code, status), error.message, status, error.details, requestId);
  }
  if (error instanceof SyntaxError) {
    return errorResponse("VALIDATION_ERROR", "The request body is not valid JSON.", 422, undefined, requestId);
  }

  void reportError(error, { requestId: requestId ?? undefined, kind: "request" });
  const isPrisma = !!error && typeof error === "object" && "code" in error && typeof error.code === "string" && error.code.startsWith("P");
  const message =
    process.env.NODE_ENV === "production" || isPrisma
      ? "Something went wrong on our side. Try again; if it keeps happening, share the request id with support."
      : error instanceof Error
        ? error.message
        : "An unexpected error occurred.";
  return errorResponse("INTERNAL", message, 500, undefined, requestId);
}
