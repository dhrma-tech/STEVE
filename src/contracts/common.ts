import { z } from "zod";

/**
 * Shapes shared by every endpoint: ids, timestamps, the response envelope, errors and pagination.
 *
 * Every successful response is `{ data: T }`. Every failure is `{ error: { code, message, details?, requestId? } }`
 * with the HTTP status listed per code below. Lists that can grow use cursor pagination:
 * `?limit=<1..100>&cursor=<opaque>` → `{ items: T[], nextCursor: string | null }`.
 */

export const idSchema = z.string().min(1);
export const isoDateSchema = z.string().datetime({ offset: true });
export const nullableIsoDate = isoDateSchema.nullable();
/** Money is always cents (may be fractional for model spend estimates). */
export const centsSchema = z.number();

export const apiErrorCodeSchema = z.enum([
  "UNAUTHENTICATED", // 401 no or invalid session / API key
  "FORBIDDEN", // 403 not a member, or the role may not do this
  "NOT_FOUND", // 404
  "VALIDATION_ERROR", // 422 body or query failed validation; details = { fieldErrors, formErrors }
  "CONFLICT", // 409 the resource is in a state that does not allow this
  "RATE_LIMITED", // 429 with Retry-After
  "BUDGET_EXCEEDED", // 429 a daily or per-run agent budget is used up
  "AGENTS_PAUSED", // 503 the kill switch or the org's pause is on
  "NOT_CONFIGURED", // 501 a provider this needs has no credentials
  "INTERNAL" // 500
]);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: apiErrorCodeSchema,
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string().optional()
  })
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;

export const dataEnvelope = <T extends z.ZodType>(schema: T) => z.object({ data: schema });

export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().min(1).optional()
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const pageSchema = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), nextCursor: z.string().nullable() });
export type Page<T> = { items: T[]; nextCursor: string | null };

export const roleSchema = z.enum(["owner", "admin", "member", "billing", "viewer"]);
export type Role = z.infer<typeof roleSchema>;

export const okSchema = z.object({ ok: z.literal(true) });
