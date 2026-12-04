"use client";

import { createApiClient, ApiError } from "@/contracts/client";

/** The one API client the app uses (same origin, cookie session). */
export const api = createApiClient();
export { ApiError };

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}
