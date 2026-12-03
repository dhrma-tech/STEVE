/**
 * Application errors carry an HTTP status and an API error code; `routeError` (src/lib/api/route-errors.ts) turns
 * them into the standard `{ error: { code, message, details, requestId } }` envelope.
 */

export type ErrorDetails = Record<string, unknown> | undefined;

export class AppError extends Error {
  constructor(
    public message: string,
    public statusCode: number = 500,
    public code?: string,
    public details?: ErrorDetails
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/** 422 VALIDATION_ERROR with zod's flattened issues as details. */
export class ValidationError extends AppError {
  constructor(message: string, details?: ErrorDetails) {
    super(message, 422, "VALIDATION_ERROR", details);
    this.name = "ValidationError";
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not found.") {
    super(message, 404, "NOT_FOUND");
    this.name = "NotFoundError";
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: ErrorDetails) {
    super(message, 409, "CONFLICT", details);
    this.name = "ConflictError";
  }
}
