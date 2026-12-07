# STEVE

A multi-agent operating system for running a startup: eight AI departments (engineering, marketing, sales, design,
support, operations, finance, legal) on a durable tool-use engine. A Chief of Staff plans goals across departments,
agents delegate to and consult each other, and anything that leaves the company (emails, payments, deploys, posts)
waits for the founder's approval.

- Audit, findings and what was fixed: [`docs/AUDIT_REPORT.md`](docs/AUDIT_REPORT.md)
- Backend details (architecture, environment, workers, deploy): [`docs/BACKEND.md`](docs/BACKEND.md)
- API contract (the UI builds only against it): [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md), types in `src/contracts`
- Design system and UX: [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md), [`docs/UX_STRATEGY.md`](docs/UX_STRATEGY.md)
- State and decisions: [`docs/STATUS.md`](docs/STATUS.md), [`docs/DECISIONS.md`](docs/DECISIONS.md)

## Setup

Requirements: Node 22+ and pnpm 10. Postgres 16+, or the embedded one below (no install needed).

```bash
pnpm install                 # also generates the Prisma client
cp .env.example .env.local   # everything is optional in development
pnpm db:local                # terminal 1: embedded Postgres on :54320 (UTF-8, data in .pgdata/)
pnpm db:migrate              # apply prisma/migrations
pnpm db:seed                 # demo founder + "Northwind Analytics" with eight departments and a business plan
```

## Environment

Every variable is listed and explained in `.env.example` and validated at server and worker start
(`src/lib/config/env.ts`); in production a missing or invalid required value stops the process.

| Variable | Needed | What for |
|---|---|---|
| `DATABASE_URL` | always | Postgres connection string |
| `AUTH_SECRET` | production (≥ 32 chars) | signs session cookies |
| `NEXT_PUBLIC_APP_URL` | production | links in emails, OAuth redirects |
| `ANTHROPIC_API_KEY` | production; real work | every agent run. Without it in development, `DEMO_MODEL=scripted` answers with clearly labelled demo output |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | optional | GitHub sign-in (otherwise guest sign-in) |
| Integration keys (`RESEND_API_KEY`, `STRIPE_SECRET_KEY`, …) or per company in Settings → Integrations | optional | live integrations. Without them integrations run in **sandbox** outside production: actions are recorded, nothing is sent (`INTEGRATIONS_SANDBOX=on\|off`) |

## Run

```bash
pnpm demo                    # one goal through all eight departments: planning, a consult, a delegation,
                             # an email approval gate and reviewed outputs; exits non-zero unless all happen
pnpm dev                     # http://localhost:3000 (web + inline worker); without a key: DEMO_MODEL=scripted pnpm dev
pnpm worker                  # optional extra workers (they coordinate through Postgres)
```

Sign in as a guest with `founder@northwind.demo` to open the seeded company. Hand work to a department from Today,
approve outward actions in the Inbox, read and accept outputs, and manage integrations and memory under Settings.

## Test

```bash
pnpm typecheck
pnpm lint                    # zero warnings
pnpm test                    # Vitest: engine, policy, routes (auth / tenant / junk input), end-to-end API flow
pnpm build                   # needs no database
pnpm verify                  # typecheck + lint + test in one go
pnpm eval                    # agent evals (src/lib/agents/evals)

# Browser end to end (Playwright + axe), against a running app on a seeded database:
pnpm db:migrate && pnpm db:seed && pnpm demo
DEMO_MODEL=scripted pnpm dev
E2E_BASE_URL=http://localhost:3000 pnpm test:e2e
```

`pnpm test` starts its own embedded Postgres; set `TEST_DATABASE_URL` (a superuser URL) to use an existing server (CI).

## Deploy

1. Create a Postgres database (UTF-8), set `DATABASE_URL`, and run `pnpm db:migrate` on every release.
2. Set `AUTH_SECRET`, `NEXT_PUBLIC_APP_URL` and `ANTHROPIC_API_KEY` (plus GitHub OAuth for real sign-in).
3. Web: `pnpm build && pnpm start` on any Node host, or Vercel.
4. Workers: keep the inline worker (single server), or run `pnpm worker` processes with `AGENT_WORKER=external` on the
   web, or on serverless call `POST /api/internal/worker/tick` every minute with `Authorization: Bearer $WORKER_TICK_SECRET`.
5. Health: `GET /api/health`. Backups: `pnpm db:backup`. Secret rotation: `pnpm secrets:rotate`. Runbook: `docs/runbook.md`.

Production refuses the scripted demo model, and guest sign-in is off once GitHub OAuth is configured
(`ENABLE_SANDBOX_LOGIN=1` keeps it on for a staging server).
