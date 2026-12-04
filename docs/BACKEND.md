# STEVE backend

Next.js 16 route handlers + a durable agent engine on Postgres. One codebase runs the web API and the workers.

## Setup

Requirements: Node 22+, pnpm 10. Postgres 16+ (or the embedded one below).

```bash
pnpm install
cp .env.example .env          # fill in what you have; everything is optional in development
pnpm db:local                 # terminal 1: embedded Postgres on :54320 (data in .pgdata/)
pnpm db:migrate               # apply prisma/migrations
pnpm db:seed                  # demo founder + "Northwind Analytics" with its 8 departments
pnpm dev                      # http://localhost:3000 — the web server also runs an inline worker
```

`pnpm demo` gives the demo startup a goal ("Prepare our public launch") that the Chief of Staff plans across all eight
departments, approves it and drives a worker until every step is done, printing the steps, reviews, artifacts and spend.
With `ANTHROPIC_API_KEY` it uses Claude; without it (development only) it uses the scripted model, which answers at the
HTTP boundary and labels everything it writes as demo output.

## Environment

All variables are listed in `.env.example` and validated by `src/lib/config/env.ts` at server and worker start.
In production a missing or invalid required value stops the process with a list of every problem.

| Required in production | Why |
|---|---|
| `DATABASE_URL` | Postgres (Supabase: use the session pooler or a direct connection for workers) |
| `AUTH_SECRET` | ≥ 32 random chars; signs session cookies |
| `NEXT_PUBLIC_APP_URL` | public URL for links and OAuth redirects |
| `ANTHROPIC_API_KEY` | every agent run, plan, chat reply and business plan |

Common optional settings: `AGENT_WORKER=inline|external|off`, `AGENT_WORKER_CONCURRENCY`, `WORKER_TICK_SECRET`,
`AGENT_QUEUE=db|pg-boss`, `PG_NOTIFY=on|off`, budgets (`AGENT_RUN_BUDGET_CENTS`, `AGENT_DAILY_BUDGET_CENTS`), limits
(`AGENT_MAX_DEPTH`, `AGENT_MAX_STEPS`, `AGENT_MAX_TOOL_CALLS`), model tiers (`MODEL_PLANNER`, `MODEL_WORKER`,
`MODEL_TRIAGE` and `_EFFORT` / `_FALLBACK`), `SECRETS_MASTER_KEYS`, `SENTRY_DSN`, `LOG_LEVEL`, `LOG_FORMAT`,
`RATE_LIMIT_<BUCKET>`, integration OAuth client ids, `INTEGRATIONS_SANDBOX=on|off`. Tools for GitHub, Vercel, Stripe,
Supabase, Postiz, Resend, Plain, PostHog, Sentry and Apify read each company's credentials from the vault (Settings →
Integrations). Without them an integration runs in **sandbox** (the default outside production): every action an
agent takes through it is recorded and shown under Settings → Integrations, nothing is sent, and the result the agent
gets says so. With `INTEGRATIONS_SANDBOX=off` (the production default) a tool without credentials answers "not
configured". Approval gates apply the same way in every mode.

## Run

| Process | Command | Notes |
|---|---|---|
| Web + inline worker | `pnpm build && pnpm start` | default `AGENT_WORKER=inline` |
| Web only | `AGENT_WORKER=external pnpm start` | then run workers separately |
| Worker | `pnpm worker` | any number; they coordinate through Postgres (`SKIP LOCKED`, leases) |
| Serverless | cron `POST /api/internal/worker/tick` with `Authorization: Bearer $WORKER_TICK_SECRET` every minute | drains for ~50 s |

Health: `GET /api/health` (database, workers, queue). Logs are JSON in production with `requestId`, `runId`,
`sessionId`, `orgId`, `jobId`.

## Test

```bash
pnpm typecheck
pnpm lint            # --max-warnings=0
pnpm test            # Vitest; starts an embedded Postgres, one cloned database per test file
pnpm build           # needs no database
```

Test layout: engine and library tests next to the code (`src/**/*.test.ts`); API tests in `tests/api` (route matrix:
every route's auth and junk-input behaviour; core-route happy paths; runs and artifacts); the end-to-end flow in
`tests/e2e/startup-flow.test.ts`. The model is replaced either by a scripted SDK module (engine tests) or, for API and
e2e tests, at the HTTP boundary by `src/lib/ai/demo-transport.ts`. `TEST_DATABASE_URL` points tests at a Postgres
superuser URL instead (CI). Live evals against the real model: `pnpm eval:live` (needs a key).

## Deploy

1. Postgres: create the database, set `DATABASE_URL`, run `pnpm db:migrate` (Prisma `migrate deploy`) on each release.
2. Web: any Node host or Vercel. Set the required variables. `pnpm build` then `pnpm start`.
3. Workers: on a long-running host run `pnpm worker` (and set `AGENT_WORKER=external` on the web) — or keep the inline
   worker on a single server — or on serverless use the tick route with a scheduler.
4. Behind a transaction pooler (PgBouncer) set `PG_NOTIFY=off`.
5. Backups: `pnpm db:backup` (pg_dump with rotation). Secret rotation: `pnpm secrets:rotate`. Runbook: `docs/runbook.md`.

## Code map

| Path | What |
|---|---|
| `src/contracts/` | API contract: zod schemas, types, typed client (`docs/API_CONTRACT.md`) |
| `src/app/api/` | Route handlers (auth → validate → service → DTO) |
| `src/lib/runs`, `src/lib/artifacts`, `src/lib/companies`, `src/lib/conversation`, `src/lib/views` | Core services behind the contract |
| `src/lib/dto/` | Row → contract mappers (batched, no N+1) |
| `src/lib/agents/engine/` | Durable step machine: run store, queue, worker, models adapter, handoffs |
| `src/lib/agents/tools/`, `policy/` | 44 tools, risk table, policy engine, approvals, limits, injection screening |
| `src/lib/agents/plans/` | Chief of Staff planning, scheduler, Reviewer |
| `src/lib/ai/` | Model tiers, Anthropic client factory, single-shot completion, scripted transport |
| `src/server/departments/charters.ts` | What each department does and delivers (drives its prompt) |
| `src/lib/files/workspace.ts` | Versioned workspace files agents read and write |
| `src/lib/security/` | Vault, rate limits, audit, retention, PII redaction |
| `src/lib/automations/` | Schedules, triggers, outbound channels, public API keys |
