import type { z } from "zod";
import { ValidationError } from "@/lib/utils/error";

/**
 * Read and validate a JSON body. A missing or malformed body is validated as `{}`, so required fields report what is
 * missing instead of a parse error. Throws ValidationError (422) with zod's flattened issues.
 */
export async function parseJson<S extends z.ZodType>(request: Request, schema: S, message = "The request body is invalid."): Promise<z.infer<S>> {
  const body = await request.json().catch(() => ({}));
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) throw new ValidationError(message, flatten(parsed.error));
  return parsed.data;
}

/** Validate the query string (`?a=1&b=2`; repeated keys become arrays). */
export function parseQuery<S extends z.ZodType>(request: Request, schema: S, message = "The query parameters are invalid."): z.infer<S> {
  const params = new URL(request.url).searchParams;
  const raw: Record<string, string | string[]> = {};
  for (const key of new Set(params.keys())) {
    const values = params.getAll(key);
    raw[key] = values.length > 1 ? values : values[0]!;
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ValidationError(message, flatten(parsed.error));
  return parsed.data;
}

function flatten(error: z.ZodError): Record<string, unknown> {
  const fieldErrors: Record<string, string[]> = {};
  const formErrors: string[] = [];
  for (const issue of error.issues) {
    if (issue.path.length === 0) formErrors.push(issue.message);
    else (fieldErrors[issue.path.join(".")] ??= []).push(issue.message);
  }
  return { fieldErrors, formErrors };
}
