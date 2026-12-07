# STEVE — Status

> **Latest: navigation rework (floating sidebar, five places, Cofounder panel), 2026-12-07 — §H.** Full audit and fixes, 2026-12-04 — see `docs/AUDIT_REPORT.md` and §G. Audit: 2026-12-03 (Phase A, Step 1). **Updated at the Phase A exit, 2026-12-03** — see §E for what changed and §D
> for what is still open. **Phase B (new UI) state, 2026-12-04: see §F.** Older reports (`PROJECT_STATUS_REPORT.md`, `MASTER_GAP_REPORT.md`, `checkpoint-*.md`)
> describe earlier work and are kept in `docs/archive/` for history only.

Legend for status: **Complete** (runs end to end, tested) · **Partial** (works, with a named gap) · **Stub** (returns
fixed/fabricated data) · **Missing** · **Broken**.

---

## A. Architecture map

### A.1 Layout

Single Next.js 16 app (App Router, Turbopack), TypeScript 6, pnpm. Not a monorepo.

| Path | What it is |
|---|---|
| `src/app/api/**` | 140 route handlers (REST + SSE). `orgs/[orgId]/**` is the tenant-scoped API; `v1/**` is the public API (API keys); `hooks/[token]` inbound webhooks; `internal/worker/tick` serverless worker. |
| `src/app/page.tsx`, `sign-in`, `start`, `approve/[token]`, `c/[companyId]/**` | The Phase B UI (see §F). The legacy UI was deleted in B0 and is kept only as the git tag `ui-legacy-archive`. |
| `src/ui/**`, `src/features/**`, `src/lib/client/**` | UI primitives, composites (Orbit, trace, composer, shell), and the browser data layer (React Query + activity stream). |
| `src/lib/agents/**` | The agent engine: run service, step machine, queue, worker, tools, policy, plans (Chief of Staff), evals. |
| `src/lib/ai/**` | Model tiers and routing (Anthropic first-class, OpenAI pinnable, Ollama local opt-in). |
| `src/lib/<domain>/data.ts` | Domain services used by routes (tasks, chat, files, departments, roadmap, settings, integrations, billing, mission, canvas). |
| `src/lib/security/**` | Vault (envelope AES-256-GCM), rate limits (Postgres windows), audit, retention, PII redaction. |
| `src/lib/automations/**` | Schedules (cron), triggers (signed inbound hooks), outbound channels (Slack/webhook), public API keys. |
| `src/lib/memory`, `src/lib/knowledge` | Org memory with scopes + revisions; Postgres full-text knowledge search. |
| `src/worker/index.ts` | Standalone worker entry (`pnpm worker`). |
| `src/instrumentation.ts` | Starts an inline worker inside the Next server (`AGENT_WORKER=inline`, default). |
| `prisma/` | Schema (40 models), 7 migrations (Postgres baseline 2026-10-01 onward), seed, SQLite importer. |
| `tests/` | Vitest global setup: one embedded Postgres per test run, one cloned database per test file. |
| `scripts/` | Local Postgres, live evals, backups, secret rotation. |

### A.2 Runtime and services

| Concern | Choice |
|---|---|
| Runtime | Node 22+ (dev box: Node 24.11), Next 16.2.6, React 19.2 |
| DB / ORM | PostgreSQL (embedded Postgres 18 for dev/tests, CI Postgres 17) via Prisma 7.8 + `@prisma/adapter-pg` |
| Queue / jobs | `Job` table claimed with `FOR UPDATE SKIP LOCKED` (default) or pg-boss (`AGENT_QUEUE=pg-boss`); LISTEN/NOTIFY wake-ups |
| Workers | Inline in the web server, standalone `pnpm worker`, or `POST /api/internal/worker/tick` for serverless |
| Auth | Stateless HMAC-signed cookie `steve_session` (30 days). GitHub OAuth; "sandbox login" (guest founder) in dev or when OAuth is unset |
| Roles | owner, admin, member, billing, viewer (viewer read-only on agent work) |
| LLM providers | Anthropic (`@anthropic-ai/sdk` 0.100): tiers planner `claude-opus-5-5`, worker `claude-sonnet-5-5`, triage `claude-haiku-4-5`. OpenAI pinnable per agent. Ollama local (no tools) for plain chat and two onboarding generators |
| External tools | GitHub, Vercel, Stripe, Supabase, Postiz, Resend email, Plain support, PostHog, Sentry, Apify, Brave search (DuckDuckGo fallback) |
| Observability | `log.ts` structured logs (JSON in prod) with run/session/org/job ids; Sentry via `SENTRY_DSN`; `/api/health` |

### A.3 Request flow

```
client ──HTTP──▶ route handler (src/app/api/...)
                  │ requireUser / requireOrgMember / requireOrgWriter / requireOrgAdmin (cookie) · API key for /v1
                  │ zod parse · enforceRateLimit(bucket, key)
                  ▼
           domain service (src/lib/<domain>/data.ts)
                  │ e.g. createTask(executeMode=now) / startTask / launchAgent / roadmap launch / chat /run / plan approve
                  ▼
           startAgentRun()  (src/lib/agents/run-service.ts — the only way to run an agent)
                  │ kill switch · org pause · daily caps (org, department, agent) · Task→running · TaskSession · Run row
                  ▼
           enqueueAdvance(runId) ──▶ Job table ──▶ Worker (inline | pnpm worker | tick route)
                                                    │ claim (SKIP LOCKED) · lease · retries with backoff
                                                    ▼
                                         advanceRun(runId)  (engine/advance.ts, one step per job)
                                          ├─ model turn: runModelTurn (engine/models.ts) → text_delta / model_usage events
                                          └─ tool slots: validate (zod) → policy decide → approval? → execute (timeout) → tool_result
                                                    │ every event appended to RunEvent (seq) + NOTIFY
                                                    ▼
client ◀──SSE── GET .../sessions/:sessionId/stream  (replays RunEvent from Last-Event-ID, then tails)
```

### A.4 Departments

- Eight departments: engineering, marketing, sales, design, support, operations, finance, legal.
- **Defined** in `src/lib/onboarding/definitions.ts` (name, description, colour, icon) and `src/data/departments.ts` (context tabs, launch prompt, cover). **Registered** per org by `activateOrganization()` (`src/lib/onboarding/activation.ts`): one `Department` row and one default `Agent` (`<slug>-default`, mode `review_required`) each, with integration skill keys: engineering (github, vercel, supabase, monitoring), marketing (postiz), sales (email, apify), finance (stripe), support (support inbox); design, operations, legal get the always-on tools only.
- **Prompted** by `buildPrompt()` (`src/lib/agents/prompt.ts`): a specific prompt for engineering, one generic prompt for the other seven (design adds a brand-kit JSON block). Org business plan + brand kit, department context, ranked memory, team directory, collaboration guide and the untrusted-data rule are appended in `prepareState()`.
- **Orchestrated** by system agents: Chief of Staff (plans goals into a DAG, `propose_plan`), Reviewer (checks steps against acceptance criteria), plus delegation between department agents (`delegate_agent`, `delegate_many`, `ask_agent`).

### A.5 Tool-use loop

| Part | Where | How |
|---|---|---|
| Registry | `tools/registry.ts` | 17 always-on tools + integration tools gated by skill keys; kind-specific subsets (consult/plan/review/report are read-only). 44 tools total. |
| Risk | `policy/risk.ts` | Every tool classified: read, write_internal, destructive, external_write, external_comms, spend, delegate. Unlisted = external_write. |
| Validation | `tools/validate.ts` | Zod built from each tool's JSON schema; invalid input goes back to the model, never executed. |
| Policy | `policy/engine.ts` | Pure allow/ask/deny from tool + args + agent mode (+ grants, rules, taint). Comms and spend always ask. |
| Approvals | `policy/approvals.ts` | Durable `Approval` rows (once / this run / always for agent), edit-and-approve, expiry, one-tap signed links. Answer wakes the run via the queue. |
| Execution | `tool-executor.ts` | Timeout (`AGENT_TOOL_TIMEOUT_MS`), output redaction + size cap, idempotency/repeat guard for outside effects, audit row per call. |
| Retries | `engine/models.ts`, `engine/queue.ts` | Model: quick retries, per-provider circuit breaker, tier fallback model, server-side refusal fallback. Step: job retries with exponential backoff (max 5). |
| Limits | `policy/limits.ts`, `run-scope.ts` | Tree-wide max depth 3, steps 60, tool calls 100, budget 200¢/run, 1000¢/org/day; per-agent 20 turns; dept/agent daily caps. |
| Memory / context | `memory/store.ts`, `engine/models.ts` | Ranked, bounded memory injected per run; old tool output trimmed (or cleared server-side for thinking-bound models). No rolling summarisation. |
| Handoff | `engine/handoff.ts` | `finish_run` with zod-validated handoff (status, summary, artifacts, findings, next steps, questions). Children run as their own runs; parent waits in `waiting_children`. `delegate_start`/`delegate_done` events. |
| Injection defence | `policy/injection.ts` | Outside content screened and wrapped as untrusted; run is tainted (no auto-approvals); system prompt states tool output is data. |

---

## B. Feature inventory

| Feature | Location | Status | Evidence | What's left |
|---|---|---|---|---|
| Auth: GitHub OAuth | `api/auth/github*`, `lib/auth/github-provider.ts` | Partial | Code path exists; never exercised (no client id/secret) | Needs `GITHUB_CLIENT_ID/SECRET`; verify live |
| Auth: guest/sandbox login | `api/auth/sandbox-login`, `lib/auth/policy.ts` | Complete | Off in prod when OAuth set; tests | — |
| Sessions | `lib/auth/session.ts` | Partial | HMAC cookie, 30-day cookie maxAge | `issuedAt` is never checked server-side: a copied cookie never expires; no revocation on logout |
| User / org / membership model | `prisma/schema.prisma` | Complete | Roles + viewer enforcement, tenant isolation static test | Invites have no API |
| Startup (company) creation | `api/orgs`, `describe`, `questions/*`, `business-plan`, `activate-departments` | Partial | Org + 8 departments + agents + roadmap created | **Business plan is a string template, not a model call**; fake progress "actions" arrays in responses; 5-call sequence is UI-driven |
| Engineering dept | prompt, github/vercel/supabase/monitoring tools | Partial | Tools real (need keys); evals | Prompt asks for a markdown essay instead of doing the work with tools / saving artifacts |
| Marketing dept | postiz tools | Partial | Evals | Generic prompt; no artifact contract |
| Sales dept | email (Resend), apify | Partial | Evals; email always asks approval | Generic prompt |
| Design dept | always-on tools + brand-kit extraction | Partial | Brand Kit.json extracted from final text | Generic prompt; extraction is text-scraping |
| Support dept | Plain support tools | Partial | Evals | Generic prompt |
| Operations dept | always-on tools only | Partial | Evals | Generic prompt; no deliverable contract |
| Finance dept | Stripe tools (spend → always ask) | Partial | Evals | Generic prompt |
| Legal dept | always-on tools only | Partial | Evals | Generic prompt; no disclaimer/deliverable contract |
| Agent engine core | `lib/agents/engine/*` | Complete | 390 tests incl. crash recovery, leases, fan-out, limits | Never run against a real model (no key in any session so far) |
| Run lifecycle | `engine/types.ts` | Complete | queued → running → waiting_approval / waiting_children → completed / failed / cancelled | No `status` event on transitions (UI must poll the run); "waiting for input" (questions) shares `waiting_approval` |
| Tools (44) | `lib/agents/tools/*` | Partial | Integration tools call real APIs and return "not configured" without keys | **`read_file`/`write_file`/`list_files`/`delete_file` use the OS temp dir: agent output files are invisible to users and lost on restart/another instance** |
| Plans (Chief of Staff) | `lib/agents/plans/*` | Complete | `plans.test.ts` golden scenario | People as step owners not supported |
| Streaming / realtime | `.../sessions/:sessionId/stream` | Partial | SSE from durable log, Last-Event-ID resume, heartbeats | Stream is keyed by session, not run; no org-wide live stream (UI polls Mission Control) |
| Persistence of runs/outputs | `Run`, `RunEvent`, `TaskSession`, chat | Complete | Replayable event log | — |
| Artifacts | — | **Missing** | Outputs are scattered: run output text, task chat message, handoff `artifacts[]` refs, temp-dir files | First-class `Artifact` (typed, linked to run/task/department, reviewable) |
| Memory | `lib/memory/*`, `memory_*` tools | Complete | `memory.test.ts` | Embeddings deferred (full-text) |
| Knowledge search | `lib/knowledge/*` | Complete | `knowledge.test.ts` | Full-text only |
| Cost & token tracking | `model_usage` events, `UsageRecord`, `pricing.ts` | Partial | Per-turn cost, per-tree usage row | **Billing usage fabricates `sandbox-*` usage records on first read** (`billing/data.ts ensureUsageRecords`) |
| Error handling | `api/route-errors.ts` | Partial | Typed codes | Validation errors return 400 in some routes and 422 in others; several routes validate before auth (401 hidden behind 422); unknown errors leak `error.message` |
| Rate limiting | `security/rate-limit.ts` | Complete | Postgres windows, `Retry-After` | — |
| Background jobs | `engine/worker.ts`, `queue.ts` | Complete | Sweeper, schedules, retention, briefings | — |
| Schedules / triggers / channels / public API | `lib/automations/*`, `api/v1`, `api/hooks` | Complete | `automations.test.ts` | — |
| File handling | `lib/files/data.ts` | Partial | Text content kept as `previewText` (24k cap) in `metadataJson` | No blob storage (S3 env exists, unused); binaries are metadata only |
| Chat (Cofounder) | `lib/chat/*`, `lib/ai/sandbox-chat.ts` | **Stub** | Plain replies call local Ollama, otherwise a fixed "offline" message | Route through the provider adapter; `/run` command works |
| Settings | `lib/settings/data.ts` | Partial | Most sections persist | Env-file "pushed_to_vercel_sandbox" is fabricated; AI model options use legacy ids |
| Integrations | `lib/integrations/*` | Complete (sandbox) / Unverified (live) | Mode derived from credentials: live / sandbox (actions recorded, nothing sent) / off; Settings → Integrations | Live calls need each provider's key (2026-12-04) |
| Billing (STEVE subscription) | `lib/billing/data.ts` | **Stub** | Fake `cus_sandbox_*` / `sub_sandbox_*` ids on upgrade | Needs Stripe keys; must not fabricate |
| Approvals inbox | `api/orgs/:id/approvals*` | Complete | Batch, edit & approve, one-tap | — |
| Mission control / health metrics | `lib/mission/*`, `observability/run-metrics.ts` | Complete | Tests | Metrics computed on read |
| Briefings | `lib/briefings/*` | Complete | Tests | — |
| Audit log / retention / PII | `lib/security/*` | Complete | `security.test.ts` | — |
| Secrets vault + rotation | `security/vault.ts`, `scripts/secrets-rotate.ts` | Complete | Tests | KMS seam only |
| API surface | 140 routes | Partial | Consistent `{data}` / `{error:{code,message,details}}` envelope | No shared contract types; responses are ad-hoc shapes with JSON-string fields; legacy UI-only routes (canvas view-state, design onboarding, referrals...) |
| Shared types for frontend | — | **Missing** | — | One zod contract module + typed client |
| Seeds | `prisma/seed.ts` | Partial | Creates a sandbox founder + org + departments + roadmap | Does not exercise any department or run |
| Tests | 33 files, 390 tests | Partial | All pass (81 s) | No HTTP route tests (only a static auth scan); no end-to-end API test |
| Env config | `.env.example` | Partial | Most vars documented | Missing `OLLAMA_URL`, `COLAB_API_URL`, `ENABLE_SANDBOX_LOGIN`, `DAILY_BRIEFINGS`; no central validation at startup |
| Deployment config | `.github/workflows/ci.yml`, `docs/runbook.md` | Partial | CI: typecheck, lint:ci, test, build | **`pnpm build` fails without `DATABASE_URL`** (Prisma client built at import); no deploy doc for web + worker |
| Health endpoint | `api/health` | Complete | DB, workers, queue | — |
| Request ids | — | Missing | Logs carry run/job ids, not request ids | `x-request-id` through API logs |

---

## C. Health check (2026-12-03, Windows 11, Node 24.11.1, pnpm 10.23)

| Command | Result |
|---|---|
| `pnpm install --frozen-lockfile` | ✅ 2 m 3 s |
| `pnpm typecheck` | ✅ exit 0 (17 s) |
| `pnpm lint` (`--max-warnings=0`) | ❌ exit 1: 0 errors, **53 warnings**, all unused vars in 13 legacy UI files (`src/components/{canvas,chat,integrations,marketing,onboarding,side-panel,tasks}`) |
| `pnpm lint:ci` | ✅ (errors only) |
| `pnpm test` | ✅ 33 files, 390 tests, 81.6 s (embedded Postgres) |
| `pnpm build` (no `DATABASE_URL`) | ❌ "DATABASE_URL is not set" while collecting page data for `/api/ai/chat` — Prisma client is constructed at module load |

**Code hygiene**
- TODO/FIXME/HACK: none.
- `console.*` in backend: 24 (should go through `log.ts`). Commented empty catches: 7 (all intentional "ignore malformed JSON").
- Dead/legacy: `src/lib/ai/model-router.ts` `MODEL_MAP` keeps `*-sandbox` ids; `src/lib/design/tokens.ts`, `src/lib/z-index.ts` are UI-only; `/api/health/colab`, `/api/ai/chat` (Ollama tester), `/test` page; `artifacts/` holds dev logs and screenshots in git.
- Duplicated logic: two error helpers (`lib/utils/error.ts createErrorResponse` vs `api/route-errors.ts routeError`); three places build "task chat thread if missing".
- Unused deps (backend view): `better-sqlite3` (only the one-off SQLite importer), `@ffmpeg-installer/ffmpeg`, `fluent-ffmpeg` (no imports), `react-rnd`/`@xyflow/react`/`framer-motion` (legacy UI only).
- Circular imports: none found that break; `engine/advance.ts` ↔ `plans/*` cross-import through wake modules (by design).

**Security pass**
- Secrets in code: none (only fake keys inside redaction tests).
- Auth on routes: every `orgs/[orgId]` route checks membership directly or in its service (static test). Ordering bug: some routes parse/validate (and rate-limit) before checking auth.
- Session cookie has no server-side expiry or revocation (see B).
- Input validation: zod on all mutating core routes; a few GET query params are unvalidated strings (safe: Prisma parameterises).
- Prompt injection: tool outputs screened and wrapped; policy decides on tool+args only; red-team tests pass.
- Unsafe tool execution: no shell/eval tools. File tools are path-traversal guarded but write to the host temp dir.
- CORS: none configured (same-origin only) — correct for cookie auth. Public API uses bearer keys.
- Rate limits: auth, run start, uploads, approvals, public API, hooks. Chat model calls share `run_start`.
- Build-time: production build needs a DB URL (see C).

**Environment variables** (all read by code)
Required in production: `DATABASE_URL`, `AUTH_SECRET` (≥32 chars), `ANTHROPIC_API_KEY` (for any agent work), `NEXT_PUBLIC_APP_URL`.
Optional: everything else in `.env.example`. Missing from `.env.example`: `OLLAMA_URL`, `COLAB_API_URL`, `ENABLE_SANDBOX_LOGIN`, `DAILY_BRIEFINGS`.

---

## D. Gap list

| # | Pri | Gap | Effort |
|---|---|---|---|
| G1 | P0 | Agent file tools write to the host temp dir; outputs are lost and never reach the user | M |
| G2 | P0 | No first-class `Artifact` (typed outputs linked to run/task/department, reviewable) | M |
| G3 | P0 | No shared API contract (zod + types + client) for the new frontend | L |
| G4 | P0 | `pnpm build` fails without `DATABASE_URL` | S |
| G5 | P0 | `pnpm lint` fails (53 warnings) | S |
| G6 | P0 | Cofounder chat is a stub (local Ollama or a fixed offline message) | M |
| G7 | P0 | Business plan generation is a template; fake progress arrays in onboarding responses | M |
| G8 | P0 | Billing usage fabricates `sandbox-*` usage records; upgrade fabricates Stripe ids | S |
| G9 | P0 | No end-to-end API test; no route-level integration tests | L |
| G10 | P0 | Seed does not exercise any department; no demo that runs all 8 | M |
| G11 | P0 | Backend imports UI-side `src/data/*` catalogs (blocks deleting the old UI) | S |
| G12 | P1 | Department prompts: 7 of 8 share one generic "write an essay" prompt; no deliverable contract or tool guidance | M |
| G13 | P1 | Run-centric API: no paginated run list, no start-work endpoint independent of tasks, stream keyed by session, no org live stream, no `status` events | M |
| G14 | P1 | Session expiry not enforced server-side | S |
| G15 | P1 | Validation status 400 vs 422; validation before auth; raw error messages leak on 500 | S |
| G16 | P1 | No central env validation / fail-fast at startup; `.env.example` gaps | S |
| G17 | P1 | No request id through API logs; 24 `console.*` calls in backend | S |
| G18 | P1 | Integrations seeded as `sandbox`; env-file "pushed_to_vercel_sandbox" fabricated | S |
| G19 | P1 | Per-department model configuration (only per-agent) | S |
| G20 | P1 | Single-shot model calls (chat, business plan) bypass the provider adapter and cost tracking | M |
| G21 | P1 | Backend README (setup, env, run, test, deploy web + worker) | S |
| G22 | P2 | Blob storage (S3) for binary uploads | M |
| G23 | P2 | Embeddings / pgvector for knowledge search | M |
| G24 | P2 | Rolling summarisation of very long runs | M |
| G25 | P2 | People as plan-step owners; invites API | M |
| G26 | P2 | Live eval run against the real model (needs key) | S |
| G27 | P2 | Real Stripe subscription billing for STEVE itself (needs keys) | M |
| G28 | P2 | Remove unused deps (`fluent-ffmpeg`, `@ffmpeg-installer/ffmpeg`) and root clutter (checkpoints, old reports, `artifacts/`) | S |

**External dependencies (not code):** Anthropic API key for any real agent work; GitHub OAuth app; Stripe, Vercel,
Supabase, Postiz, Resend, Plain, PostHog, Sentry, Apify, Brave keys per integration. All tools already return a clear
"not configured" message without them.

---

## E. Phase A result (backend completion)

### Gap list status

| # | Gap | Status |
|---|---|---|
| G1 | Agent file tools wrote to the host temp dir | **Closed.** Tools read/write versioned workspace files in Postgres (`src/lib/files/workspace.ts`); writes register artifacts |
| G2 | No Artifact model | **Closed.** `Artifact` table, registration from files, reports and handoffs; list/detail/review API; request-changes starts a follow-up run |
| G3 | No shared contract | **Closed.** `src/contracts` (zod, types, typed client) + `docs/API_CONTRACT.md`; a test fails if a route is undocumented |
| G4 | Build needed a database | **Closed.** Lazy Prisma client; `pnpm build` passes with no `DATABASE_URL` |
| G5 | Lint warnings | **Closed.** `pnpm lint` exit 0 (legacy UI files carry a file-level disable until deleted in B0) |
| G6 | Chat was an Ollama stub | **Closed.** `/conversations` streams Claude replies through the adapter with company context; `/run`, `/goal` start work |
| G7 | Template business plan, fake progress arrays | **Closed.** `POST /setup` writes the plan with the model (template only without a key, labelled); legacy onboarding routes marked for removal |
| G8 | Billing fabricated usage and Stripe ids | **Closed.** No fabricated rows or ids; plan change is `NOT_CONFIGURED` in production |
| G9 | No route or e2e tests | **Closed.** Route matrix (every route: 401 / 403 / no 500 on junk), core-route happy paths, runs+artifacts, e2e flow |
| G10 | Seed exercised no department | **Closed.** `pnpm db:seed` builds the demo startup through the API services; `pnpm demo` runs a goal through all 8 departments (verified: 8/8 steps, 2 reviews passed, 17 artifacts, 21 s with the scripted model) |
| G11 | Backend imported UI catalogs | **Closed.** Moved to `src/server/catalog`; charters in `src/server/departments` |
| G12 | Generic department prompts | **Closed.** One charter per department (mission, deliverables with paths, how to work, quality bar) drives every prompt |
| G13 | Run-centric API and realtime | **Closed.** `GET/POST /runs`, detail with tool calls, events page, run SSE (resume by seq), company activity SSE, `status` and `artifact` events |
| G14 | Session expiry/revocation | **Closed.** Server-side 30-day max age; logout `everywhere` revokes |
| G15 | 400 vs 422, validation before auth, leaked 500s | **Closed.** 422 everywhere, membership before parsing (22 routes fixed, verified by the matrix), 500 messages hidden in production |
| G16 | Env validation | **Closed.** `src/lib/config/env.ts` at server and worker start; `.env.example` complete |
| G17 | Request ids / console logging | **Closed.** `x-request-id` on every response and error; backend logs structured |
| G18 | Fake integration/env statuses | **Closed.** Integrations start `not_connected`; env-file status no longer claims a Vercel push |
| G19 | Per-department model config | **Closed.** `Department.modelTier/effort/maxTurns` applied by the engine (no temperature: rejected by current models) |
| G20 | Single-shot calls bypassed the adapter | **Closed.** `completeText` uses tiers, retries, circuit breaker, refusal fallback and records usage |
| G21 | Backend README | **Closed.** `docs/BACKEND.md` |
| G22–G27 | Blob storage, embeddings, rolling summaries, people as plan owners/invites, live eval run, STEVE subscription billing | **Deferred** (Post-v1 in `docs/BACKEND_PLAN.md`) |
| G28 | Unused deps / clutter | **Partly closed.** Root clutter archived, `artifacts/` removed. `fluent-ffmpeg`, `@ffmpeg-installer/ffmpeg` stay until B0 removes the UI that ships video assets |

### Still stubbed, mocked or unproven (honest list)

- **No real model has run yet.** Every run in tests and the demo used the scripted model at the HTTP boundary. With
  `ANTHROPIC_API_KEY` set the same code path calls Claude; prompts, tool use and costs need a live check (`pnpm demo`,
  `pnpm eval:live`).
- Scripted-model costs are real prices applied to fixed token counts (1200 in / 300 out per turn): demo spend is illustrative.
- External tools (GitHub, Vercel, Stripe, Supabase, Postiz, Resend, Plain, PostHog, Sentry, Apify) are real API
  clients exercised only against stand-ins; each needs credentials to verify live.
- GitHub OAuth sign-in has never been exercised (no client id/secret).
- Binary uploads store metadata only (no blob storage); text files up to 1 MB live in Postgres.
- ~~Legacy UI routes~~ — removed in B0 (see §F).

---

## F. Phase B — new UI (2026-12-04)

Docs: `docs/UX_STRATEGY.md` (users, jobs, IA, screen inventory, flows) and `docs/DESIGN_SYSTEM.md` ("paper and
instrument": Newsreader / Geist / Geist Mono, warm paper palette with one rust accent, the Orbit).

### Built and checked

| Screen | Route | State |
|---|---|---|
| Landing | `/` | **Complete** |
| Sign in (guest; GitHub when configured) | `/sign-in` | **Complete** (GitHub button untested: no OAuth app) |
| Start (create + one-call setup) | `/start` | **Complete** |
| One-tap approval confirm | `/approve/:token` | **Partial** — page and `GET /api/approvals/one-tap` built; not covered by E2E (needs an emailed token) |
| Today | `/c/:id` | **Complete** |
| Inbox (keyboard, hold-to-confirm, edit & approve, questions, batch) | `/c/:id/inbox` | **Partial** — renders and passes axe; deciding a real pending approval is not in E2E yet (the seed has none pending) |
| Work list, run trace (live SSE, filters, virtualised past 150 rows, stop, retry, notes) | `/c/:id/work[/:runId]` | **Complete** (E2E hands off work and watches the trace finish) |
| Plans, plan (review/approve, step graph, retry/reassign, report) | `/c/:id/plans[/:planId]` | **Partial** — renders; approve/retry/reassign not in E2E |
| Outputs, reader (accept / request changes) | `/c/:id/outputs[/:artifactId]` | **Partial** — renders; review actions not in E2E |
| Canvas (the Orbit, full page, live) | `/c/:id/canvas` | **Complete** |
| Team (department list), department (charter, tools, inline settings) | `/c/:id/team[/:slug]` | **Complete** for display; settings saving not in E2E |
| Cofounder (threads, streamed replies) | `/c/:id/cofounder[/:threadId]` | **Partial** — renders; sending a message not in E2E |
| Settings (company, pause, budgets, what asks first, theme, sign out) | `/c/:id/settings` | **Partial** — renders; saves not in E2E |
| Usage (spend per day, by department/agent/model) | `/c/:id/settings/usage` | **Complete** |

Checks: `pnpm test:e2e` (Playwright, 5 tests) runs against a live app: every workspace screen in light and dark with
no console errors, no hydration warnings and no serious/critical axe (WCAG 2.1 AA) violations; 375 px width with no
horizontal scroll; Ctrl+K palette and G-key jumps (they work but are no longer shown anywhere in the UI); a real hand-off streamed to completion (scripted model).
Unit tests cover the trace model, plan layering and number formatting.

### Not built or not proven

- **Integrations and memory settings have no screen.** Their APIs are not in `src/contracts` yet; `/c/:id/settings/integrations`
  and `/settings/memory` (still linked from the OAuth callback and search) say so plainly instead of 404ing.
- No custom brand mark: the browser icon is the default. Department glyphs are drawn in `src/features/department-glyph.tsx`.
- Live presence (other people's cursors) is not built; the Orbit's markers show agents, not people.
- Mutations on approvals, plans, outputs, settings and conversations are wired to the typed client and typecheck, but
  only the run hand-off is exercised end to end.

### Local running notes (Windows)

- Turbopack's PostCSS child process can die with `0xc0000142` when `pnpm dev` is started from a non-console background
  shell; started from a normal terminal (or a detached `cmd`), it works.
- `next dev --webpack` does not work: webpack also bundles `instrumentation.ts` for the edge runtime, which pulls in `pg`.
  The project is Turbopack-only.
- E2E: `pnpm db:local`, `pnpm db:seed`, `DEMO_MODEL=scripted pnpm dev`, then `E2E_BASE_URL=http://localhost:3000 pnpm test:e2e`.
- `pnpm db:local` started detached (no terminal) can exit silently; the worker then logs `claim failed` (ECONNREFUSED) twice a
  second. Run Postgres as a service instead: `node_modules/.pnpm/@embedded-postgres+windows-x64@*/node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe start -D .pgdata -o "-p 54320" -w` (stop with `pg_ctl stop -D .pgdata`).
- `pnpm start` (production) refuses to boot without `ANTHROPIC_API_KEY`; without a key, run `DEMO_MODEL=scripted pnpm dev`.



---

## G. Audit and fixes (2026-12-04)

Full report with evidence: `docs/AUDIT_REPORT.md`. Summary of what changed:

- **Security:** guest sign-in can no longer open someone else's account; `/api/auth/github` without OAuth signs nobody in;
  GitHub sign-in never merges guest rows; security headers (CSP, frame-ancestors, nosniff, HSTS); `next` 16.4.6 and
  `zod` 4.6.7 (critical/high advisories); SSRF guard on configured URLs; company creation rate limited.
- **Multi-agent proof:** `pnpm demo` now consults, delegates and passes an approval gate, and fails unless it does; the
  end-to-end API test and the Playwright suite approve a gated email through the Inbox.
- **Integrations:** live / sandbox / off, derived from credentials; sandbox actions are recorded and visible; legacy
  settings routes with fabricated state removed.
- **UI:** Settings → Integrations and Settings → Memory; learned facts on Today; sandbox tag in the trace; duplicate
  outputs removed; every screen checked in light and dark, 360/375 px, axe, reduced motion.
- **Engine:** turn texts are separate paragraphs; edited approvals validated; grants only after the winning answer;
  UTF-8 test and local databases.

### Still unverified (needs keys)

- A real model run (`ANTHROPIC_API_KEY`): every run so far used the scripted model at the HTTP boundary.
- Live mode of the ten integrations (each provider's key); GitHub OAuth sign-in (an OAuth app).

---

## H. Navigation rework (2026-12-07)

The workspace is five places plus a Cofounder panel (see `docs/UX_STRATEGY.md` §Navigation model):

| Screen | Route | State |
|---|---|---|
| Floating sidebar (desktop) | every `/c/:id` screen | **Complete** — hidden until the pointer reaches the left edge; menus hold it open; keyboard and Escape; E2E `tests/e2e/sidebar.spec.ts` |
| Home (was Today + Plans) | `/c/:id` (`#plans`) | **Complete** — plans list moved here; `/plans` redirects |
| Work (Runs + Outputs tabs) | `/c/:id/work[?tab=outputs]` | **Complete** — `/outputs` redirects with its filters; readers unchanged at `/work/:runId`, `/outputs/:artifactId` |
| Canvas | — | **Removed** (the Orbit stays on the landing page) |
| Cofounder panel | every `/c/:id` screen | **Complete** for page context, staying open across pages, command buttons and in-app links (E2E with the scripted model); **unverified** with a real model (no key) |

Backend: `sendMessageRequest.page` (optional) → `describePage()` in `src/lib/conversation/service.ts` loads the run,
output, plan or department for that company only (test: another company's view of the same id reveals nothing), plus
links to plans and outputs in the company brief. `Message.planId` added.

Not done: Cofounder cannot act on a page beyond starting work and navigating (no approving, accepting outputs or
editing settings for you; outward actions keep the Inbox hold by design). No live presence.
