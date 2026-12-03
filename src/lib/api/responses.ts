import { NextResponse } from "next/server";

/** Every error code the API returns. Mirrored in `src/contracts/common.ts` (`apiErrorCodeSchema`). */
export type ApiErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "BUDGET_EXCEEDED"
  | "AGENTS_PAUSED"
  | "NOT_CONFIGURED"
  | "INTERNAL";

export const API_ERROR_CODES: readonly ApiErrorCode[] = [
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "VALIDATION_ERROR",
  "CONFLICT",
  "RATE_LIMITED",
  "BUDGET_EXCEEDED",
  "AGENTS_PAUSED",
  "NOT_CONFIGURED",
  "INTERNAL"
];

export function dataResponse<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ data }, init);
}

export function errorResponse(code: ApiErrorCode, message: string, status = 400, details?: unknown, requestId?: string | null) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        details,
        ...(requestId ? { requestId } : {})
      }
    },
    { status, headers: requestId ? { "x-request-id": requestId } : undefined }
  );
}
