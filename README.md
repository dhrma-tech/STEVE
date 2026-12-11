<p align="center">
  <a href="#run-locally">
    <img src="docs/readme/hero.webp" alt="Steve: the word Steve and the line Eight AI departments run the startup. You approve what leaves., next to a screenshot of the Inbox with an email waiting for the founder's approval." width="100%">
  </a>
</p>

<h1 align="center">Steve</h1>

<p align="center">
  <b>Eight AI departments run the startup. You approve what leaves.</b><br>
  <a href="#run-locally"><b>Run the demo →</b></a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#limits">Limits</a>
</p>

<p align="center">
  <img alt="Next.js + Prisma" src="https://img.shields.io/badge/Next.js-Prisma_+_Postgres-e8833a?style=flat-square&labelColor=141414">
  <img alt="Claude agents" src="https://img.shields.io/badge/agents-Claude-e8833a?style=flat-square&labelColor=141414">
  <img alt="8 departments" src="https://img.shields.io/badge/departments-8-e8833a?style=flat-square&labelColor=141414">
  <img alt="Status: in development" src="https://img.shields.io/badge/status-in_development-8a8f98?style=flat-square">
</p>

<!-- product-summary:start -->
Steve is a multi-agent operating system for running a startup: **8** AI departments (engineering, marketing, sales, design, support, operations, finance, legal) on a durable tool-use engine. A Chief of Staff plans goals across departments, agents delegate to and consult each other, and anything that leaves the company (emails, payments, deploys, posts) waits for the founder's approval. It runs locally with an embedded Postgres and a scripted demo model, so you can try it without an API key.
<!-- product-summary:end -->

![Steve: the Inbox with a Sales Agent request to send an email to a prospect, showing exactly what it will do, with Hold to approve and Deny buttons.](docs/readme/screenshot-main.webp)

## What it does

| Feature | What you get |
| --- | --- |
| **Eight departments** | Engineering, marketing, sales, design, support, operations, finance and legal, each an agent you can hand work to. |
| **Chief of Staff** | Plans goals across departments; agents delegate to and consult each other. |
| **Approval gate** | Emails, payments, deploys and posts wait in the Inbox, showing exactly what will be sent, until you approve or deny. |
| **Runs you can read** | Every run shows its thinking, tool calls, handoffs, decisions, cost and tokens, and produces outputs you review and accept. |
| **Cofounder** | A chat that knows the company, the plan and what departments are doing, and can start work and hand it to a department. |
| **Integrations** | Resend, Stripe and others, per company in Settings. Without keys they run in **sandbox** outside production: actions are recorded, nothing is sent. |
| **Memory** | Company memory managed under Settings and used in agent runs. |

## Screens

<table>
  <tr>
    <td width="50%"><img src="docs/readme/screenshot-canvas.webp" alt="Canvas: the company at a glance, eight departments arranged in a ring around the company mark."></td>
    <td width="50%"><img src="docs/readme/screenshot-department.webp" alt="Marketing department: a hand-off box, recent work with costs, outputs waiting for review and per-department model settings."></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/readme/screenshot-run.webp" alt="A finished run, Email our first prospect a short intro, with its step timeline, an approval request, cost, tokens and outputs."></td>
    <td width="50%"><img src="docs/readme/screenshot-cofounder.webp" alt="Cofounder: Think it through with your cofounder, with suggested questions about the week, the business plan and the team."></td>
  </tr>
</table>

## Run locally

Needs Node.js 22 or newer and pnpm 10. Postgres 16+, or the embedded one below (no install needed).

```bash
git clone https://github.com/dhrma-tech/Steve.git
cd Steve
pnpm install                 # also generates the Prisma client
cp .env.example .env.local   # everything is optional in development
pnpm db:local                # terminal 1: embedded Postgres on :54320 (UTF-8, data in .pgdata/)
pnpm db:migrate              # terminal 2: apply prisma/migrations
pnpm db:seed                 # demo founder + "Northwind Analytics" with eight departments and a business plan
pnpm dev                     # web + inline worker; without a key: DEMO_MODEL=scripted pnpm dev
```

Then open http://localhost:3000 and sign in as a guest with `founder@northwind.demo` to open the seeded company. Hand work to a department from Today, approve outward actions in the Inbox, read and accept outputs, and manage integrations and memory under Settings.

`pnpm demo` runs one goal through all eight departments (planning, a consult, a delegation, an email approval gate and reviewed outputs) and exits non-zero unless all happen. `pnpm worker` starts optional extra workers; they coordinate through Postgres.

Every variable is listed and explained in `.env.example` and validated at server and worker start ([`src/lib/config/env.ts`](src/lib/config/env.ts)); in production a missing or invalid required value stops the process.

| Variable | Needed | What for |
| --- | --- | --- |
| `DATABASE_URL` | always | Postgres connection string |
| `AUTH_SECRET` | production (32+ chars) | signs session cookies |
| `NEXT_PUBLIC_APP_URL` | production | links in emails, OAuth redirects |
| `ANTHROPIC_API_KEY` | production; real work | every agent run. Without it in development, `DEMO_MODEL=scripted` answers with clearly labelled demo output |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | optional | GitHub sign-in (otherwise guest sign-in) |
| Integration keys (`RESEND_API_KEY`, `STRIPE_SECRET_KEY`, …) or per company in Settings → Integrations | optional | live integrations; sandboxed without them (`INTEGRATIONS_SANDBOX=on\|off`) |

<details>
<summary>Tests</summary>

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

</details>

## How it works

A Chief of Staff turns a goal into a plan across departments. Each department is an agent on a durable tool-use engine backed by Postgres job queues (pg-boss), so runs survive restarts and several workers can share the load. Tools that act outside the company are policy-gated: the run pauses, an approval lands in the founder's Inbox, and the action runs only after approval.

| Layer | Tech |
| --- | --- |
| Web | Next.js, React, Tailwind CSS, Radix UI, TanStack Query |
| Agents | Anthropic SDK (Claude), tool-use engine with policy limits and evals in `src/lib/agents` |
| Data | Postgres via Prisma, pg-boss for jobs, embedded Postgres for local dev and tests |
| Tests | Vitest, Playwright + axe |

Further reading:

- Audit, findings and what was fixed: [`docs/AUDIT_REPORT.md`](docs/AUDIT_REPORT.md)
- Backend details (architecture, environment, workers, deploy): [`docs/BACKEND.md`](docs/BACKEND.md)
- API contract (the UI builds only against it): [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md), types in `src/contracts`
- Design system and UX: [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md), [`docs/UX_STRATEGY.md`](docs/UX_STRATEGY.md)
- State and decisions: [`docs/STATUS.md`](docs/STATUS.md), [`docs/DECISIONS.md`](docs/DECISIONS.md)

## Deploy

1. Create a Postgres database (UTF-8), set `DATABASE_URL`, and run `pnpm db:migrate` on every release.
2. Set `AUTH_SECRET`, `NEXT_PUBLIC_APP_URL` and `ANTHROPIC_API_KEY` (plus GitHub OAuth for real sign-in).
3. Web: `pnpm build && pnpm start` on any Node host, or Vercel.
4. Workers: keep the inline worker (single server), or run `pnpm worker` processes with `AGENT_WORKER=external` on the web, or on serverless call `POST /api/internal/worker/tick` every minute with `Authorization: Bearer $WORKER_TICK_SECRET`.
5. Health: `GET /api/health`. Backups: `pnpm db:backup`. Secret rotation: `pnpm secrets:rotate`. Runbook: `docs/runbook.md`.

Production refuses the scripted demo model, and guest sign-in is off once GitHub OAuth is configured (`ENABLE_SANDBOX_LOGIN=1` keeps it on for a staging server).

## Limits

- Still in development and not deployed: there is no public demo, so run it locally.
- Real agent work needs an Anthropic API key and costs money per run; the scripted demo model is for development only.
- On Windows the embedded Postgres can start with the WIN1252 encoding instead of UTF-8. `pnpm db:local` warns when that happens: stop Postgres, move `.pgdata` aside and run `pnpm db:local` again, then `db:migrate` and `db:seed`.
- Screenshots in this README come from `docs/audit-screens/after/`, taken against the seeded demo company.

## Credits

Built by **Dharmaraj Aparadh** ([@dhrma-tech](https://github.com/dhrma-tech)).

## License

No license has been chosen yet: all rights reserved until the owner adds one.
