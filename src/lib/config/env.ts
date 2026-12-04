import { z } from "zod";

/**
 * Every setting STEVE reads from the environment, checked in one place.
 *
 * `checkEnv()` runs when the web server starts (src/instrumentation.ts) and when a standalone worker starts. In
 * production a missing or malformed required value stops the process with a list of every problem; in development the
 * same problems are printed as warnings so a fresh clone still starts. Modules keep reading `process.env` directly for
 * their own defaults; this schema is the contract and the fail-fast gate, documented in `.env.example`.
 */

const blankToUndefined = (value: unknown) => (typeof value === "string" && value.trim() === "" ? undefined : value);
const optionalString = z.preprocess(blankToUndefined, z.string().trim().optional());
const positiveInt = z.preprocess(blankToUndefined, z.coerce.number().int().positive().optional());
const nonNegativeInt = z.preprocess(blankToUndefined, z.coerce.number().int().min(0).optional());
const flag = z.preprocess(blankToUndefined, z.enum(["0", "1", "true", "false", "on", "off"]).optional());
const oneOf = <T extends [string, ...string[]]>(values: T) =>
  z.preprocess((value) => (typeof blankToUndefined(value) === "string" ? String(value).trim().toLowerCase() : undefined), z.enum(values).optional());

const PLACEHOLDER_SECRETS = new Set(["replace-me-for-provider-mode"]);

export const envSchema = z.object({
  NODE_ENV: oneOf(["development", "test", "production"]),
  DATABASE_URL: z.preprocess(
    blankToUndefined,
    z.string().regex(/^postgres(ql)?:\/\//, "must be a postgresql:// connection string").optional()
  ),
  PRISMA_POOL_MAX: positiveInt,
  NEXT_PUBLIC_APP_URL: z.preprocess(blankToUndefined, z.string().url().optional()),
  AUTH_SECRET: optionalString,
  ANTHROPIC_API_KEY: optionalString,
  OPENAI_API_KEY: optionalString,

  AGENTS_PAUSED: flag,
  AGENT_RUN_BUDGET_CENTS: positiveInt,
  AGENT_DAILY_BUDGET_CENTS: positiveInt,
  AGENT_MAX_DEPTH: nonNegativeInt,
  AGENT_MAX_STEPS: positiveInt,
  AGENT_MAX_TOOL_CALLS: positiveInt,
  APPROVAL_TIMEOUT_MINUTES: positiveInt,
  AGENT_TOOL_TIMEOUT_MS: positiveInt,
  MODEL_RETRY_BASE_MS: nonNegativeInt,
  AGENT_WORKER: oneOf(["inline", "external", "off"]),
  AGENT_WORKER_CONCURRENCY: positiveInt,
  AGENT_QUEUE: oneOf(["db", "pg-boss"]),
  PG_NOTIFY: oneOf(["on", "off"]),
  WORKER_TICK_SECRET: optionalString,
  TRIGGER_MAX_PER_HOUR: positiveInt,
  LOG_LEVEL: oneOf(["debug", "info", "warn", "error"]),
  LOG_FORMAT: oneOf(["json", "pretty"]),
  SECRETS_MASTER_KEYS: optionalString,
  SECRETS_ENCRYPTION_KEY: optionalString,
  ALLOW_GLOBAL_TOOL_CREDENTIALS: flag,
  ENABLE_SANDBOX_LOGIN: flag,
  DAILY_BRIEFINGS: oneOf(["on", "off"]),
  BRIEFING_HOUR: nonNegativeInt,
  INTEGRATIONS_SANDBOX: oneOf(["on", "off", "1", "0", "true", "false"]),
  OLLAMA_URL: z.preprocess(blankToUndefined, z.string().url().optional()),
  DEMO_MODEL: oneOf(["scripted"])
});

export type EnvIssue = { variable: string; message: string };

/** Problems with the environment: schema errors, and the values production cannot run without. */
export function envIssues(env: NodeJS.ProcessEnv = process.env): EnvIssue[] {
  const issues: EnvIssue[] = [];
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) issues.push({ variable: String(issue.path[0] ?? "?"), message: issue.message });
  }

  if (env.NODE_ENV === "production") {
    const required = (variable: string, message: string) => {
      if (!env[variable]?.trim()) issues.push({ variable, message });
    };
    required("DATABASE_URL", "is required in production (a postgresql:// URL)");
    required("NEXT_PUBLIC_APP_URL", "is required in production (the public https URL, used in links and OAuth redirects)");
    required("ANTHROPIC_API_KEY", "is required in production: every agent run, chat reply and plan uses Claude");
    const secret = env.AUTH_SECRET?.trim() ?? "";
    if (!secret || PLACEHOLDER_SECRETS.has(secret) || secret.length < 32) {
      issues.push({ variable: "AUTH_SECRET", message: "must be a random value of at least 32 characters in production" });
    }
    if (env.DEMO_MODEL?.trim()) {
      issues.push({ variable: "DEMO_MODEL", message: "the scripted demo model is for development only; unset it in production" });
    }
  }
  return issues;
}

export class EnvError extends Error {
  constructor(public readonly issues: EnvIssue[]) {
    super(`STEVE cannot start, the environment is not valid:\n${issues.map((i) => `  - ${i.variable} ${i.message}`).join("\n")}`);
    this.name = "EnvError";
  }
}

/**
 * Throw (production) or warn (elsewhere) about environment problems. Returns the issues found.
 */
export function checkEnv(env: NodeJS.ProcessEnv = process.env, warn: (message: string) => void = console.warn): EnvIssue[] {
  const issues = envIssues(env);
  if (issues.length === 0) return issues;
  if (env.NODE_ENV === "production") throw new EnvError(issues);
  warn(`[config] ${issues.length} environment issue(s):\n${issues.map((i) => `  - ${i.variable} ${i.message}`).join("\n")}`);
  return issues;
}
