# STEVE — Audit report

> Audit date: 2026-12-04 · Branch `phase-b-ui` at `5efa4d1` · Windows 11, Node 24.11.1, pnpm 10.23 ·
> Auditor: staff engineer / QA / security review in one pass. Every claim below cites a file:line, a command or its output.
> Status legend: **Working** · **Partial** · **Stub** · **Mocked** · **Broken** · **Missing**.
> Section 9 (Phase 2) records what was fixed; the findings table carries a **Before → After** status for every item.

---

## 0. Executive summary

**Verdict on "is STEVE a working multi-agent OS?" — before: _Partially._** The engine is real, not scripted: a durable
model → tool → result loop persisted step by step (`src/lib/agents/engine/advance.ts:370-501`), explicit typed delegation
to other departments as child runs (`advance.ts:796-926`), a pure policy engine that parks risky calls in the database
until a human answers (`policy/engine.ts`, `advance.ts:515-552`), per-tenant scoped memory injected into later runs
(`advance.ts:229-259`), budgets, step limits, leases, retries and cancellation, all covered by 416 passing tests. Eight
departments ran a goal end to end on a fresh database (`pnpm demo`: 8/8 steps, 17 artifacts). **But** (1) no real model has
ever run (no `ANTHROPIC_API_KEY` in any session) — every run used the scripted model at the HTTP boundary; (2) the demo
never exercised delegation or an approval gate; (3) "integrations in sandbox or live mode" was not true — without keys every
integration tool just returned "not configured"; and (4) two critical auth holes let anyone take over an account.

**After Phase 2: _Yes, with one honest caveat._** On a fresh clone and database the demo plans a goal across all eight departments, consults, delegates, parks an email on an approval gate until the founder approves it, and persists every step, artifact and cost (§9.2). The caveat: no real model or live third-party API has run, because no keys were available.

**Top 10 problems found**

1. **F-01 Critical** — guest sign-in takes over any account, including GitHub users, by typing their email (probe: `200 user=victim@corp.example`).
2. **F-02 Critical** — `GET /api/auth/github` without OAuth signs every visitor into one shared account (probe: "two anonymous visitors share user: true") and redirects to a deleted page.
3. **F-03** — the seed demo has no delegation and no approval gate; the exit-gate scenario was never run.
4. **F-04 High** — no security headers anywhere; the one-tap approval page can be framed (clickjacking an approval) and leaks its token via Referer.
5. **F-05 High** — runtime dependencies with high advisories: `next@16.2.6`, `zod@4.4.3`.
6. **F-06** — GitHub sign-in lands on `/login` and `/questions` (deleted pages) and merges guest accounts by email (pre-account takeover).
7. **F-07/F-08** — integrations have no sandbox mode; reading the integrations API fabricates "sandbox" rows with fake URLs (`https://cofounder.example`).
8. **F-09/F-10** — the new UI has no Integrations or Memory screen; proposed memories can never be reviewed, so the learning loop dead-ends.
9. **F-11** — every department step yields two outputs to review ("18 outputs to review" for 8 deliverables).
10. **F-12** — the E2E suite does not cover approving a gated action, and its main screen test times out (waits for `networkidle` with SSE open).

**Readiness (0–10), before → after**

| Area | Before | After | Note |
|---|---|---|---|
| Backend | 7 | 9 | Durable, tested; fabricated integration records removed |
| Agents (engine + departments) | 7 | 8 | Real loop, consult, delegation and an approval gate proven in the demo and E2E; capped at 8 until a real model runs (needs key) |
| Security | 3 | 8.5 | Two criticals and four highs closed and re-probed (§9.1); CSP keeps unsafe-inline scripts |
| API | 8 | 9 | Every route auth-first; matrix + IDOR probes pass |
| UI/UX | 6.5 | 8.5 | Integrations and Memory screens, clearer sandbox/approval state, no duplicate outputs, 12/12 browser tests, axe clean |
| Tests | 7 | 9 | 416 → 437 tests; Playwright 5 → 12 incl. approval gate, plan approval, memory, cofounder, reduced motion |
| Ops | 6 | 8.5 | Fresh clone installs and passes; UTF-8 databases; headers; env documented and validated |

---

## 1. Architecture map

### 1.1 Layout

| Path | What it is |
|---|---|
| `src/app/api/**` | 116 route files (REST + SSE). `orgs/[orgId]/**` is the tenant API, `v1/**` the public API (API keys), `hooks/[token]` signed inbound webhooks, `internal/worker/tick` serverless worker. |
| `src/app/{page,sign-in,start,approve,c}` | The new UI (Phase B). `c/[companyId]/**`: Today, Inbox, Work (+ run trace), Plans (+ plan), Outputs (+ reader), Canvas, Team (+ department), Cofounder, Settings (+ usage). |
| `src/ui`, `src/features`, `src/lib/client` | Primitives, composites (Orbit, trace timeline, composer, shell) and the browser data layer (React Query + one activity SSE). |
| `src/contracts` | zod request schemas, domain types, stream event types and the typed fetch client: the only types the UI imports. |
| `src/lib/agents/**` | The engine: `run-service.ts` (only way to start a run), `engine/` (advance step machine, queue, pg-boss adapter, worker, run store, handoff), `policy/` (risk, decide, approvals, limits, injection, sanitize), `tools/` (15 tool modules, 44 tools), `plans/` (Chief of Staff, Reviewer, scheduler). |
| `src/lib/ai` | One Anthropic client factory, model tiers (planner `claude-opus-5-5`, worker `claude-sonnet-5-5`, triage `claude-haiku-4-5`), `completeText` adapter, scripted HTTP transport for dev/tests. |
| `src/lib/<domain>` | Services used by routes: companies, conversation, artifacts, files, memory, knowledge, mission, settings, integrations, billing, automations, briefings, security. |
| `src/server` | Department charters and catalogs (backend-only), demo seed/goal driver. |
| `src/worker/index.ts`, `src/instrumentation.ts` | Standalone worker (`pnpm worker`) and the inline worker started inside `next dev/start`. |
| `prisma/` | 48 models, 8 migrations, seed. |
| `tests/` | Vitest global setup (embedded Postgres, one cloned DB per file), API route tests, Playwright E2E. |

### 1.2 Runtime and services

Node 22+ · Next 16.2 (Turbopack, App Router) · React 19.2 · Prisma 7.8 + `@prisma/adapter-pg` on PostgreSQL ·
queue: `Job` table claimed `FOR UPDATE SKIP LOCKED` (or pg-boss) with LISTEN/NOTIFY wake-ups · auth: HMAC-signed
stateless cookie `steve_session` (30 days, server-side max age, per-user revocation), GitHub OAuth or guest sign-in ·
roles owner/admin/member/billing/viewer · LLM: Anthropic first-class, OpenAI pinnable per agent, Ollama local (no tools) ·
external APIs: GitHub, Vercel, Stripe, Supabase, Postiz, Resend, Plain, PostHog, Sentry, Apify, Brave/DuckDuckGo ·
observability: structured `log.ts` with run/session/org/request ids, Sentry envelope, `/api/health`.

### 1.3 Request flow

```
browser ─▶ middleware (request id; 401 for tenant API without a valid cookie; /c → /sign-in)
        ─▶ route handler: requireOrgMember/Writer/Admin → zod parse (422) → rate limit → service
        ─▶ startAgentRun (run-service.ts): kill switch, org pause, daily caps → Task/TaskSession/Run rows → enqueueAdvance
        ─▶ Job table ─▶ Worker.claim ─▶ advanceRun(runId) one step per job, under a lease
             model turn (engine/models.ts) → text_delta/model_usage events
             tool slots: validate (zod from JSON schema) → policy decide → approval? (park) → execute (timeout, redaction) → tool_result
             delegate_*: child Run rows (parent waits in waiting_children) → delegate_start/delegate_done
        ─▶ RunEvent (seq) + NOTIFY ─▶ GET /runs/:id/stream (SSE, resume by Last-Event-ID) and /orgs/:id/stream (activity)
```

### 1.4 Data model

48 models, 100 `@@index`/`@@unique` declarations, 132 `organizationId` references. **Tenancy boundary:** `Organization`;
every tenant row carries `organizationId` and every service query filters on it (verified by the cross-tenant probe in §5).
Core relations: `Organization 1─* Department 1─* Agent`; `Task 1─* TaskSession 1─* Run (tree via parentRunId/rootRunId) 1─* RunEvent`;
`Run *─1 Plan 1─* PlanNode`; `Approval *─1 TaskSession/Agent/AgentAction`; `Artifact *─1 Run/Task/Plan/Department/File`;
`OrgMemory 1─* OrgMemoryRevision`; `Integration 1─* IntegrationEvent/Secret`; `Job` (queue), `RateLimitBucket`, `WorkerHeartbeat`,
`AuditLog`, `UsageRecord`. Key indexes: `RunEvent(runId, seq)` unique, `Run(parentRunId, parentSlotId)` unique (idempotent
children), `Artifact(organizationId, dedupeKey)` unique, `Job(type, key)` queue indexes, `Approval(organizationId, status)`.

---

## 2. Health check (fresh clone state, fresh database)

| Command | Result (before) |
|---|---|
| `pnpm typecheck` | ✅ exit 0, 11 s |
| `pnpm lint` (`--max-warnings=0`) | ✅ exit 0, 55 s |
| `pnpm test` | ✅ **39 files, 416 tests passed**, 133 s (embedded Postgres) |
| `pnpm build` (no `DATABASE_URL` exported) | ✅ compiled; ⚠ `The "middleware" file convention is deprecated. Please use "proxy" instead.` |
| `prisma validate` | ✅ `The schema at prisma\schema.prisma is valid` |
| `pnpm db:migrate` on a brand-new cluster (`initdb` in scratch, port 54331) | ✅ 8 migrations applied, 3 s |
| `pnpm db:seed` | ✅ company + 8 departments; ⚠ prints `business plan written (model)` although the scripted model wrote it (F-21) |
| `pnpm demo` | ✅ `Plan completed: 8/8 steps done … Artifacts from this plan: 17`; ⚠ `brand kit extraction failed … companyName key not found` (F-22); no delegation, no approval (F-03) |
| `pnpm test:e2e` (dev server on the fresh DB) | ❌ 4 passed, **1 failed**: "every workspace screen…" — `Test timeout of 120000ms exceeded` (F-12) |
| `pnpm audit` | ❌ 118 advisories: 6 critical, 44 high, 60 moderate, 8 low. Runtime: `next@16.2.6` (fix ≥16.2.11), `zod@4.4.3` (≥4.6.6), `postcss/sharp` via next. Dev-only: `cross-spawn` (eslint), `vite` (vitest), `hono/effect/mysql2/fast-uri` (prisma CLI) (F-05, F-25) |

**Code hygiene.** TODO/FIXME/HACK: **none** (`grep -rn "TODO\|FIXME\|HACK\|XXX" src prisma scripts tests` → empty).
`console.*` only in the logger, the worker entry and env warnings. Legacy model ids `claude-sonnet-sandbox` remain as
preference defaults (`src/lib/auth/sandbox.ts:35`, `github-provider.ts:59`, `settings/data.ts:14`) (F-23). Flag
`ORCHESTRATOR_V2` (`agents/flags.ts:10`) is read nowhere else: dead code.

**Env vars read vs documented.** Read but not in `.env.example`: `BRIEFING_HOUR`, `SENTRY_ENVIRONMENT`, `ORCHESTRATOR_V2`
(dead), `EVAL_LIVE`/`EVAL_REPORT` (script-only). Documented but no feature: `STRIPE_WEBHOOK_SECRET` (only in the redaction
list) (F-24). Scripts load `.env` only (`scripts/load-env.ts`), so a `.env.local`-only setup runs `pnpm worker`/`seed`/`demo`
without its database URL (F-19).

**Legacy UI.** `src/components`, `src/styles`, `src/data`, `src/app/(marketing)`, `src/app/org`: all absent
(`ls` → "No such file or directory"; `git ls-files | grep -E "^(src/components|src/styles|src/data|src/app/\(marketing\)|src/app/org/)"` → empty).
Legacy deps `framer-motion`, `react-rnd`, `@xyflow/react`, `fluent-ffmpeg`: not in `package.json`, not imported.
Remaining legacy *routes inside code*: redirects to `/login` and `/questions` (F-06).

---

## 3. Is it truly a multi-agent OS?

| Capability | Before | Evidence |
|---|---|---|
| Agent loop (model → tool → result → next) | **Working** (scripted model only) | `advance.ts:370-480` one model turn per job, tool calls stored as `state.pending` slots, `stepPending` executes them and feeds `tool_result`s back (`advance.ts:484-501`); `advance.test.ts` "does the work in steps, each written to the database before the next begins". Not hard-coded: the transcript is built from real tool results; the scripted transport only replaces the network. |
| 8 departments (prompt, tools, outputs) | **Working** | Charters `src/server/departments`, prompt `agents/prompt.ts`; skill-gated tools `tools/registry.ts:79-119`; demo wrote one workspace file per department (`engineering/technical-plan.md` … `legal/launch-checklist.md`). |
| Delegation | **Working in tests, absent from demo** | `delegate_agent/delegate_many/ask_agent` create child `Run` rows with `parentRunId`, budget share, depth/cycle checks (`advance.ts:796-926`); `delegation-protocol.test.ts` "fans out to three departments that run at the same time". Demo brain never delegates (`src/lib/ai/demo-transport.ts` `defaultBrain`). |
| Multi-department orchestration | **Working** | Chief of Staff `propose_plan` → plan DAG → scheduler (`plans/scheduler.ts`) → Reviewer; `pnpm demo` 8/8 steps, 2 reviews passed. |
| Approval gates | **Working in tests, absent from demo** | `policy/engine.ts` (comms/spend always ask, no grant can waive), `advance.ts:515-552` parks in DB; tests "gives the model a 'denied' result and never sends when the human says no", "asks about email even in trusted mode". Bypass attempts in §5: no bypass found through tool output, delegation (child mode is stricter-of), or edit-and-approve (risk cannot increase, `approval-inbox.ts:105-112`). Gap: edited args skip schema validation (F-15). |
| Memory | **Working, but no UI to review proposals** | Scoped (`company`/`department`/`agent`) and ranked into every run (`advance.ts:229-259`); `memory.test.ts` 7 tests; findings become `proposed` memories (`memory/learning.ts:31`) that no screen can accept (F-10). |
| Run lifecycle | **Working** | `queued → running → waiting_approval/waiting_children → completed/failed/cancelled` with a `status` event per transition (`advance.ts:1027-1036`); cancel mid-run incl. descendants (`advance.ts:1176-1212`); job retries with exponential backoff (`worker.test.ts` "doubles from one second and caps at thirty"); tool timeout (`tool-executor.ts` `toolTimeoutMs`); max steps/tool calls/depth/budget (`policy/limits.ts`, tests "stops at the step limit", "stops when the budget is spent"). |
| Concurrency | **Working** | Leases (`run-store.test.ts` "gives a contended run to exactly one of many workers"), SKIP LOCKED queue, per-file DB isolation in tests; two-tenant probe (§5) shows no bleed. |
| 14 tool modules | **Partial** | 15 modules / 44 tools; schemas validated (`tools/validate.ts`); every tool classified (`policy/risk.ts`, test asserts). **No sandbox mode**: without keys they return "X not configured" (`tools/email.ts:15`) (F-07). Live mode unverified (needs keys). |
| Real model | **Unverified** | No `ANTHROPIC_API_KEY` available. Blocker for live verification (F-17). |

---

## 4. API surface

116 route files; the route matrix (`tests/api/route-matrix.test.ts`) imports every handler and asserts: no session → 401
(or the route's own credential check), non-member → 403 on every `/orgs/:orgId` route, member with junk body → never 5xx.
Happy paths: `core-routes.test.ts`, `runs-and-artifacts.test.ts`, `tests/e2e/startup-flow.test.ts`. The full per-route
table (method, path, auth, ownership, validation, response) is `docs/API_CONTRACT.md`; `contract-doc.test.ts` fails if a
route is missing from it.

Live HTTP probe against the running app (`node probe.mjs`, two guest founders, two companies):

| Request (as founder A) | Status |
|---|---|
| `GET /orgs/{A}/runs/{B's run}` · `/events` · `POST cancel` · `retry` · `comments` | 404 ×5 |
| `GET /orgs/{A}/artifacts/{B's artifact}` · `POST …/review` | 404 ×2 |
| `PATCH /orgs/{A}/departments/{B's department}` | 404 |
| `GET /orgs/{B}/runs/{id}` · `GET /orgs/{B}/overview` | 403 ×2 |

No IDOR found. Rate limits exist on auth, run start, plans, setup, approvals, uploads, chat messages, hooks and the public
API; **not** on company creation (F-14).

---

## 5. Security review

| ID | Severity | Issue | Exploit scenario | Evidence |
|---|---|---|---|---|
| F-01 | **Critical** | Guest sign-in upserts the user **by email** and sets a session | In any deployment where guest sign-in is on (dev, or production without GitHub OAuth — the documented local deploy), `POST /api/auth/sandbox-login {"email":"ceo@victim.com"}` returns a session for the victim's account, including GitHub users, and flips them to `isSandbox:true` | `src/lib/auth/sandbox.ts:13`; probe: `guest sign-in with a GitHub user's email: 200 user=victim-…@corp.example` |
| F-02 | **Critical** | `GET /api/auth/github` with no OAuth app signs the caller into one shared user `sandbox-founder@example.com`, ignoring the guest-login policy | Every visitor (or a cross-site `<img src=/api/auth/github>` login-CSRF) shares one account and sees every company it created | `src/app/api/auth/github/route.ts:34-45`; probe: `307 → /questions; two anonymous visitors share user: true` |
| F-04 | **High** | No security headers (CSP, frame-ancestors, nosniff, referrer policy, HSTS) | Frame `/approve/<token>` on an attacker page and trick the founder into clicking "Approve" (clickjacking an email send or Stripe charge); the token also leaks to any third-party resource via `Referer` | probe: `x-frame-options=MISSING; content-security-policy=MISSING …` |
| F-05 | **High** | Vulnerable runtime deps | Known advisories in `next@16.2.6` and `zod@4.4.3` reachable from request handling | `pnpm audit` |
| F-06 | **High** | GitHub OAuth links an existing **guest** account by email | Attacker creates a guest account with the victim's email and keeps its cookie; when the victim later signs in with GitHub, the guest row becomes the victim's real account and the attacker's old cookie still works | `src/lib/auth/github-provider.ts:16-37` (no session revocation) |
| F-13 | Medium | Outbound URLs set by admins are not checked against internal addresses | An org admin points a webhook channel at `https://10.0.0.5/…` or the Postiz/Plain `apiUrl` at an internal host: blind SSRF from the server | `automations/channels.ts:103-114` (https only), `tools/postiz.ts:10`, `tools/support.ts:11`, `settings/data.ts:679` |
| F-14 | Medium | Company creation is not rate limited and each company has its own daily model budget | A guest creates hundreds of companies to multiply the daily LLM spend cap | `src/app/api/orgs/route.ts` (no `enforceRateLimit`) |
| F-15 | Low | Edit-and-approve arguments are not schema-validated | A malformed edit reaches the tool's `execute` (fails inside the tool rather than going back to the person) | `advance.ts:537-541`, `approval-inbox.ts:105-116` |
| F-16 | Low | "For this run"/"always" grant is written before the approval's compare-and-set | Two people answer at once: the deny wins the CAS but the losing approve already added a grant | `policy/approvals.ts:121-140` |
| F-25 | Low | Dev-tool advisories (eslint `cross-spawn`, vitest `vite`, prisma CLI `hono`) | Not shipped to production; affects developer machines/CI only | `pnpm audit` |
| F-26 | Ops | P1 | Fresh clone does not typecheck: Prisma 7 no longer generates the client on install | `pnpm typecheck` → 441 errors after a reinstall | `postinstall: prisma generate` | S | Found in Phase 2 → **Fixed** (`ae68af7`) |
| F-27 | Data | P1 | Test and `db:local` Postgres clusters on Windows default to WIN1252: any "→", emoji or CJK in agent output fails the step | `DriverAdapterError … has no equivalent in encoding "WIN1252"` in the e2e test | `initdb --encoding=UTF8 --locale=C`; template DB UTF-8; db:local warns on non-UTF-8 | S | Found in Phase 2 → **Fixed** (`c53d901`) |
| F-28 | Agents | P1 | Run output glued turns together ("…approves it.Working on…") | screenshot `after/approval-run-done.png` (first run) | `joinTurnText` | S | Found in Phase 2 → **Fixed** (`bb71e7b`; unit test) |
| F-29 | Ops | P1 | `pnpm install --frozen-lockfile` failed on a clean clone after the vite override | clone log: "vite (lockfile ^8.4.1, manifest ^8.3.3)" | Remove the override (vite is a direct dev dep) | S | Found in Phase 2 → **Fixed** (`38f6c64`) |
| F-30 | Data | P2 | Legacy `companyQuestions`/`integrationProviders` catalog (unused) | grep: no references | Removed | S | Found in Phase 2 → **Fixed** (`53985dd`) |
| F-31 | UX | P2 | OAuth *integration* callback errors land on `/?oauth_error=…`, which the landing page does not show | `src/app/api/oauth/[provider]/callback/route.ts:28-46` | Send errors to Settings → Integrations (needs the org id from the encrypted state) | S | **Deferred**: needs a provider OAuth app to exercise; the unauthenticated case now goes to `/sign-in` |

**Checked and fine:** tenant isolation (probe §4); SQL injection (Prisma parameterises; the two raw queries in
`run-store.ts`/`queue.ts` use bound parameters); XSS (React escaping, `react-markdown` without raw HTML); CSRF (cookies
`SameSite=Lax`, JSON APIs, no state-changing GET except F-02); open redirect (`/sign-in?next=` only accepts paths — checked
in `sign-in.tsx`); prompt injection (tool output screened and wrapped as untrusted data, runs tainted → no auto-approval,
policy decides on tool + args only; `engine/safety.test.ts` 5 red-team tests); secrets (none in git; vault AES-256-GCM;
outputs redacted, `policy/sanitize.ts`); CORS (none: same-origin cookie API, bearer keys for `/v1`); session expiry and
revocation enforced server-side (`session.ts:203-206`, `:72`).

---

## 6. Frontend, UI and UX (before)

Screens captured in `docs/audit-screens/before/` (desktop light + dark, 375 px mobile) by Playwright against the dev
server on the fresh database.

| Screen | Loads | Real data | States | Notes |
|---|---|---|---|---|
| Landing, Sign in | ✅ | n/a | ✅ | axe clean |
| Start (setup) | ✅ | ✅ | ✅ | template fallback labelled |
| Today | ✅ | ✅ | ✅ | "18 outputs to review" inflated by duplicates (F-11) |
| Inbox | ✅ | ✅ | empty only | approving a gated action never exercised (F-12); demo never creates one (F-03) |
| Work / run trace | ✅ | ✅ live SSE | ✅ | good: filters, cost, outputs, notes |
| Plans / plan | ✅ | ✅ | ✅ | approve/retry not in E2E |
| Outputs / reader | ✅ | ✅ | ✅ | duplicates: each step lists the file and a "report" restating it (F-11) |
| Canvas | ✅ | ✅ | ✅ | the Orbit; honours reduced motion |
| Team / department | ✅ | ✅ | ✅ | |
| Cofounder | ✅ | ✅ | ✅ | sending not in E2E |
| Settings / usage | ✅ | ✅ | ✅ | **Integrations and Memory missing**: "not in this version of the app yet" (F-09, F-10) |

Console errors: none in the passing tests. axe: no serious/critical issues on the screens reached. Mobile: no horizontal
scroll at 375 px; bottom bar works. Design system: consistent tokens (`globals.css`), type and spacing across screens;
nothing off-system found on existing screens. Legacy UI: none (see §2).

---

## 7. Findings

Severity: **P0** blocks a working end-to-end product or is a security hole · **P1** needed for a professional v1 · **P2** refinement.
Status column: **Before → After** (Phase 2 result).

| ID | Area | Sev | Finding | Evidence | Fix plan | Effort | Status |
|---|---|---|---|---|---|---|---|
| F-01 | Security | P0 | Guest sign-in takes over any account by email | §5 | Never match a non-guest user; resume a guest only with the guest's own device token (or in development) | S | Open → **Fixed** (`3726191`; `tests/api/auth-security.test.ts`; probe: 409) |
| F-02 | Security | P0 | `/api/auth/github` without OAuth = shared account + legacy redirect | §5 | Redirect to `/sign-in?error=github_not_configured`; no session | S | Open → **Fixed** (`3726191`; probe: 307 → `/sign-in?error=github_not_configured`, no cookie) |
| F-03 | Agents | P0 | Demo has no delegation and no approval gate | `demo-transport.ts` | Demo brain: marketing consults design (`ask_agent`), sales delegates to support, sales sends an email (approval gate); demo approves it; test asserts it | M | Open → **Fixed** (`c53d901`; `pnpm demo`: delegations 1 · consults 1 · approvals 1) |
| F-04 | Security | P0 | No security headers; one-tap approval frameable | §5 | Headers in `next.config.ts` (CSP, frame-ancestors none, nosniff, referrer no-referrer on approve, HSTS in prod) | S | Open → **Fixed** (`ae68af7`; `tests/api/security-headers.test.ts`; curl shows CSP/XFO/nosniff) |
| F-05 | Security | P0 | Runtime deps with high advisories | `pnpm audit` | Upgrade `next` ≥16.2.11, `zod` ≥4.6.6 (+ `eslint-config-next`), re-run all gates | S | Open → **Fixed** (`ae68af7`; next 16.4.6, zod 4.6.7; `pnpm audit`: 0 critical, 1 high dev-only) |
| F-06 | Security/Auth | P1 | GitHub flow redirects to deleted pages; guest→GitHub merge by email | `session.ts:222`, `github-provider.ts:16` | Destinations `/sign-in`, `/start`, `/c/:id`; never merge a guest row by email (free its email instead) | S | Open → **Fixed** (`3726191`; GitHub never merges guests; lands on `/sign-in`, `/start`, `/c/:id`) |
| F-07 | Integrations | P1 | No sandbox mode for integration tools | `tools/email.ts:15` | One `integrationMode()`; without keys outside production, write tools record a labelled sandbox action (`IntegrationEvent`) and reads say "sandbox: nothing connected" | M | Open → **Fixed** (`0cbf1bc`; `tests/api/integrations.test.ts`) |
| F-08 | Integrations | P1 | Reading integrations fabricates "sandbox" rows with fake URLs | `integrations/data.ts:30-48,346-379` | Rows start `not_connected` with empty config; status derived from real credentials | S | Open → **Fixed** (`0cbf1bc`, `53985dd`; migration `20261204000000_integration_truth`) |
| F-09 | UI | P1 | No Integrations screen | `settings/[section]/page.tsx` | Contract types + Settings → Integrations (mode, connect key, check, disconnect, recent sandbox actions) | M | Open → **Fixed** (`b691cad`; E2E opens Email and sees "Sandbox: not sent") |
| F-10 | UI/Agents | P1 | No Memory screen; proposed memories never reviewable | `memory/learning.ts:31` | Contract + Settings → Memory (accept/reject proposals, edit, delete) | M | Open → **Fixed** (`b691cad`; E2E accepts and teaches a fact) |
| F-11 | UX/Data | P1 | Duplicate outputs per step | screenshot `today-light.png` | A run's report needs no separate review when the run produced documents; Today counts deliverables | S | Open → **Fixed** (`c53d901`; Today: 10 to review = 8 deliverables + plan report + business plan, was 18) |
| F-12 | Tests | P1 | No E2E for approving a gated action; main E2E times out | Playwright output | Drop `networkidle`; add E2E: hand off → approval in Inbox → hold to approve → run finishes; memory and integrations screens | M | Open → **Fixed** (`bb71e7b`, `81c98a7`; Playwright: approval gate, plan approval, memory, cofounder) |
| F-13 | Security | P1 | Blind SSRF via admin-set URLs | §5 | `assertPublicUrl()` (scheme + DNS → reject private/loopback/link-local) for channels and integration URLs | S | Open → **Fixed** (`0cbf1bc`; `assertPublicUrl` tests: private, link-local, IPv6 ULA, mapped v4 refused) |
| F-14 | Security | P1 | Company creation not rate limited | §5 | `company_create` bucket per user | S | Open → **Fixed** (`0cbf1bc`; 429 after the limit, test) |
| F-15 | Agents | P2 | Edited approval args not schema-validated | §5 | Validate edits against the tool schema in `decideApproval` | S | Open → **Fixed** (`78136e2`; approvals.test "edit and approve") |
| F-16 | Agents | P2 | Grant written before the approval CAS | §5 | Write grants after the CAS succeeds | S | Open → **Fixed** (`78136e2`; approvals.test "racing answers") |
| F-17 | Agents | P2 | No real model run | no key | Needs `ANTHROPIC_API_KEY`: `pnpm demo`, `pnpm eval:live` | S | Open → **Deferred — blocker:** needs `ANTHROPIC_API_KEY` |
| F-18 | Integrations | P2 | Live mode of 10 integrations unverified | no keys | Needs each provider's key | M | Open → **Deferred — blocker:** needs provider keys; sandbox verified |
| F-19 | Ops | P2 | Scripts ignore `.env.local` | `scripts/load-env.ts` | Load `.env.local` then `.env` | S | Open → **Fixed** (`78136e2`) |
| F-20 | Ops | P2 | Deprecated `middleware.ts` convention | build log | Rename to `src/proxy.ts` (`export function proxy`) | S | Open → **Fixed** (`ae68af7`; build has no deprecation warning) |
| F-21 | Ops | P2 | Seed says "model" for the scripted model | seed output | `planSource: "demo"` when scripted | S | Open → **Fixed** (`c53d901`; seed prints "scripted demo model") |
| F-22 | Agents | P2 | Demo design run fails brand-kit extraction | demo log | Demo design deliverable includes a brand-kit JSON block | S | Open → **Fixed** (`c53d901`; demo logs "brand kit saved", no warning) |
| F-23 | Hygiene | P2 | Legacy `*-sandbox` model ids as defaults; dead `ORCHESTRATOR_V2` flag | §2 | Default `null` (use tiers); delete the flag | S | Open → **Fixed** (`0cbf1bc`, `78136e2`; legacy model ids and dead flag removed) |
| F-24 | Ops | P2 | `.env.example` gaps | §2 | Add `BRIEFING_HOUR`, `SENTRY_ENVIRONMENT`; drop unused `STRIPE_WEBHOOK_SECRET` | S | Open → **Fixed** (`78136e2`; new vars validated in `env.ts`) |
| F-25 | Security | P2 | Dev-tool advisories | `pnpm audit` | `pnpm.overrides` for patched transitive versions where compatible | S | Open → **Partly fixed** (`ae68af7`: 6 critical/44 high → 0/1). Deferred: `deepmerge-ts` <8 inside the Prisma CLI needs a major bump of a Prisma dependency; dev-time only |

---

## 8. Blockers (need something only the founder can give)

- `ANTHROPIC_API_KEY` — to verify the real model end to end (F-17).
- Provider keys (GitHub, Vercel, Stripe test, Supabase, Postiz, Resend, Plain, PostHog, Sentry, Apify, Brave) — to verify live mode (F-18).
- A GitHub OAuth app (`GITHUB_CLIENT_ID/SECRET`) — to exercise GitHub sign-in in a browser.

---

## 9. Phase 2 — fixes and re-test

Thirteen commits on `phase-b-ui` after `5efa4d1` (`git log 5efa4d1..HEAD`). Every fix has a test that fails on the old code
(the auth tests were run against the stashed old code: 6/6 failed) and passes now.

### 9.1 Re-test results (after)

| Check | Before | After |
|---|---|---|
| Security probe (same script, live server) | takeover `200`; GitHub route shares one account; no headers | takeover **409**; GitHub route **307 → `/sign-in?error=github_not_configured`, no session**; CSP, `X-Frame-Options: DENY`, nosniff, referrer policy (HSTS is production-only); cross-tenant 404/403 unchanged |
| `pnpm demo` on a brand-new database | 8/8 steps, no delegation, no approval | 8/8 steps, **delegations 1 · consults 1 · approvals answered 1 · sandbox actions 1**, exit 0 only if all happen |
| `pnpm test` | 39 files / 416 tests | **43 files / 437 tests**, fresh clone |
| `pnpm test:e2e` (Playwright + axe) | 4/5, main screen test timed out | **12/12** |
| `pnpm audit` | 6 critical · 44 high | **0 critical · 1 high** (`deepmerge-ts` in the Prisma CLI, dev-only, deferred) |
| Outputs to review on Today after the demo | 18 (each step twice) | 10 (8 deliverables + plan report + business plan) |

### 9.2 Multi-agent verdict (after)

**Yes — STEVE is a working multi-agent OS, proven end to end against the scripted model at the HTTP boundary.** On a
fresh database `pnpm demo` and `tests/e2e/startup-flow.test.ts` show: the Chief of Staff plans a goal into an
eight-department DAG; each department's agent runs its own tool loop and writes a versioned deliverable; Marketing
consults Design (`ask_agent` → a read-only child run); Sales delegates to Support (`delegate_agent` → a child run with
its own budget share, `parentRunId`, depth 1) and asks to email a prospect; that run parks in `waiting_approval` until
the founder approves in the Inbox (browser: hold to approve), then the email runs as a recorded sandbox send; the
Reviewer passes two steps; Sales' finding becomes a proposed memory the founder accepts in Settings → Memory; every
step, tool call, token count and cost is in `RunEvent`/`UsageRecord` and replays over SSE.

**The honest caveat:** no real model has run (no `ANTHROPIC_API_KEY`), and no integration has run live (no provider
keys). The code path is the same with a key — the SDK, stream parser, engine and persistence are exercised unchanged —
but prompt quality, real tool use and real costs are unverified until a key is set (`pnpm demo`, `pnpm eval:live`).

### 9.3 Exit gate

| Gate | Result | Evidence |
|---|---|---|
| Typecheck, lint, tests and build pass from a fresh clone and a fresh database | ✅ | `git clone` → `pnpm install --frozen-lockfile` → typecheck rc=0 → lint rc=0 (0 warnings) → `pnpm test` **43 files, 437 tests passed** → `pnpm build` ✓ → new UTF-8 database → migrate → seed → demo rc=0 |
| Seed demo runs all 8 departments with delegation, an approval gate and persisted artifacts | ✅ | `Plan completed: 8/8 steps done … Artifacts from this plan: 17 … Delegations: 1 · consults: 1 · approvals answered: 1 · sandbox actions recorded: 1` |
| No P0 or P1 finding open; every deferral has a reason | ✅ | §7: all P0/P1 Fixed; deferred: F-17/F-18 (keys), F-25 remainder (major bump in Prisma CLI, dev-only), F-31 (needs an OAuth app) |
| No Critical or High security issue open | ✅ | F-01, F-02 (Critical), F-04, F-05, F-06 (High) fixed and re-probed; the remaining `pnpm audit` high is a dev-time Prisma CLI dependency, not shipped |
| Every page works in the browser, no console errors, desktop and mobile, light and dark, screenshots | ✅ | Playwright **12/12**: 13 workspace screens + run, output and plan pages in light and dark; 11 screens at 360 and 375 px with no horizontal scroll; `docs/audit-screens/after/` (51 screenshots) |
| Zero legacy UI files (grep proof) | ✅ | `ls src/components src/styles src/data src/app/(marketing) src/app/org` → no such file; tracked legacy files: 0; imports of `@/components|styles|data`: 0; legacy deps: 0; redirects to `/login`, `/questions`: 0 |
| axe: no serious accessibility issues | ✅ | every screen in both themes, the Inbox with a pending approval, the proposed plan; two issues found and fixed in the final pass (run stats `definition-list`, Memory `link-in-text-block`) |
| Before and after for every finding; readiness re-graded | ✅ | §7 Status column, §0 table |
| README covers setup, env, run, test and deploy | ✅ | `README.md` |

### 9.4 What I changed in the UI

- **New:** Settings → Integrations (mode per service, connect with keys that are never shown again, check, disconnect,
  what agents did including sandbox records) and Settings → Memory (accept or reject learned facts, edit, forget, teach).
- **Clearer agent activity:** sandbox calls tagged "Sandbox · not sent" in the trace; learned facts on Today; outputs
  no longer doubled; run output keeps turns apart; OAuth errors shown on sign-in.
- **Fixed:** two axe violations, unknown settings sections 404 instead of a placeholder, sign-out uses a full reload
  helper, `next` param hardened. Design system untouched: new screens use the existing tokens, `Page`/`Section`,
  `StatePill`, `Field`, `Segmented`, `Dialog` and `HoldButton` primitives.

### 9.5 Blockers (need the founder)

1. `ANTHROPIC_API_KEY` — to verify real model behaviour, tool use and cost (`pnpm demo`, `pnpm eval:live`).
2. Provider keys (or OAuth apps) for GitHub, Vercel, Stripe (test key), Supabase, Postiz, Resend, Plain, PostHog, Sentry,
   Apify — to move integrations from sandbox to live and run "Check connection" against each.
3. A GitHub OAuth app (`GITHUB_CLIENT_ID/SECRET`) — to exercise GitHub sign-in in a browser.

### 9.6 Local environment note

On this machine Windows reserved ports 54327–54426 after a resume (`netsh interface ipv4 show excludedportrange`), which
stopped a scratch Postgres on 54331; the project default (`pnpm db:local`, 54320) is outside that range.
