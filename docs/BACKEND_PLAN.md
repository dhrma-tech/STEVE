# Backend completion plan (Phase A)

Sized for ~3–4 days. Ordered: P0 first, then P1. Each milestone ends with typecheck, lint, tests and a commit.
Gap ids (G#) refer to `docs/STATUS.md` §D.

## M0 — Hygiene and build safety (G4, G5, G11, G14, G15, G16, G17, G28)

**Scope**
- Lazy Prisma client so `next build` never needs a database; `databaseUrl()` only runs on first query.
- Fix the 53 lint warnings (legacy UI unused vars) so `pnpm lint` is clean.
- Move backend-used catalogs out of `src/data` into `src/server/catalog/` (departments, roadmap, tasks, agents, pricing); `src/data` keeps UI-only copy.
- Central env schema (`src/lib/config/env.ts`, zod): validated at server start (instrumentation) and worker start; production fails fast with a list of what is missing/invalid. `.env.example` completed.
- Sessions: server-side max age on `issuedAt` (30 d) and a per-user `sessionsValidAfter` so logout revokes every cookie issued before it.
- Error envelope: one `parseJson(request, schema)` helper (422 `VALIDATION_ERROR`), auth before validation everywhere, 500s never leak raw messages in production, `requestId` on every error.
- `x-request-id` assigned in middleware, echoed on responses, carried into logs; backend `console.*` → `log`.
- Archive root clutter (checkpoints, old reports, `artifacts/`) into `docs/archive/`; drop unused ffmpeg deps.

**Acceptance:** `pnpm build` passes with no `DATABASE_URL`; `pnpm lint` exit 0; an old cookie after logout is rejected; a production start with no `AUTH_SECRET` exits with a clear message.
**Tests:** env schema unit tests; session expiry/revocation tests; request-id test.

## M1 — Shared contract (G3)

**Scope:** `src/contracts/` — zod schemas + inferred types for every domain object the UI reads (User, Company, Membership, Department, Agent, Run, RunEvent/Step, ToolCall, Artifact, Approval, Plan, PlanStep, Thread, Message, Memory, Usage/CostRecord), every request body of the core API, error envelope, pagination, stream events. `src/lib/dto/` maps Prisma rows → contract shapes (no JSON strings leak out). `src/contracts/client.ts`: a typed fetch client the frontend uses.
**Acceptance:** core routes parse requests with contract schemas and return DTOs that satisfy the response schemas (asserted in route tests).

## M2 — Persistent workspace files and Artifacts (G1, G2)

**Scope**
- `File.contentText` / `FileVersion.contentText` (text bodies up to 1 MB in Postgres) — migration.
- Agent file tools (`write_file`, `read_file`, `list_files`, `delete_file`) work on the org's workspace files under `Runs/<task>` folders; every write is a new version.
- `Artifact` model: kind (document, file, link, pr, deployment, post, email, record, task, report), title, ref, fileId, runId, rootRunId, taskId, departmentId, agentId, summary, review status (`pending_review` | `accepted` | `changes_requested`), reviewer, timestamps. Created by: write_file (document), finish_run handoff artifacts, root/plan-step run completion (report), brand kit extraction.
- API: `GET /artifacts` (cursor pagination, filters), `GET /artifacts/:id` (with content), `POST /artifacts/:id/review` (accept / request changes → changes start a follow-up run with the feedback).
**Acceptance:** a scripted run that calls `write_file` and `finish_run` leaves a File with content, versions and Artifacts visible through the API.

## M3 — Run API and realtime (G13)

**Scope**
- `POST /runs` start work without pre-creating a task (`{ instruction, agentId? | departmentId? }` → task + run).
- `GET /runs` cursor-paginated list (status, department, agent, kind, root-only), no N+1 (batched agent/department lookups).
- `GET /runs/:id` returns the contract `RunDetail` with derived `waitingFor` (`approval` | `input` | `children` | null), steps and tool calls reconstructed from the event log.
- `GET /runs/:id/events?after=` page; `GET /runs/:id/stream` SSE keyed by run (optionally `?tree=1` merges descendants).
- `status` event appended on every status transition; `artifact` event when an artifact is created.
- `GET /stream` org activity SSE (run status changes, approvals, artifacts, plan changes) with resume cursor.
**Acceptance:** reconnecting with `Last-Event-ID` yields no gaps or duplicates; list endpoint issues a constant number of queries.

## M4 — One provider adapter for every model call (G6, G7, G19, G20)

**Scope**
- `src/lib/ai/complete.ts`: single-shot streamed completion through the same Anthropic path (tiers, effort, retries, circuit breaker, refusal fallback, pricing → `UsageRecord`).
- Cofounder chat uses it (streamed), with company context; Ollama only when an agent/org explicitly opts into the local model.
- Company setup: `POST /api/orgs/:orgId/setup` (description + answers → model-written business plan → activate departments) in one call; template plan only as a labelled dev fallback without a key. Remove fabricated `actions` arrays.
- Per-department model settings: `Department.modelTier`, `Department.effort`, `Department.maxTurns` (temperature is not accepted by the current Claude models; effort is the control — see DECISIONS).
- Billing: stop fabricating usage and Stripe ids; usage = real records; plan change returns `BILLING_NOT_CONFIGURED` without Stripe keys (dev may switch plans, labelled). Integrations seeded as `not_connected`, not `sandbox`.
**Acceptance:** with a scripted HTTP model, chat streams tokens and records usage; setup writes a plan file from model output.

## M5 — The eight departments (G12)

**Scope:** `src/server/departments/charters.ts`: per department — mission, deliverables (artifact kinds and file paths), tool guidance, approval expectations, quality bar, handoff contract. `buildPrompt` uses the charter for all eight; engineering keeps tool-first work. Design writes `Brand Kit.json` with `write_file` (extraction from text stays as a fallback). Legal adds the not-legal-advice rule.
**Acceptance:** prompt snapshot tests per department; each department's scripted scenario produces at least one persisted artifact.

## M6 — Demo seed and end-to-end test (G9, G10)

**Scope**
- `pnpm db:seed` creates a demo founder + demo startup ("Northwind Analytics") with all 8 departments.
- `pnpm demo`: runs a goal through the Chief of Staff touching all 8 departments with real persistence; with `ANTHROPIC_API_KEY` it uses Claude, without it a **clearly labelled scripted model** (dev only, refused when `NODE_ENV=production`).
- `tests/e2e/startup-flow.test.ts`: sign in → create company → setup → start a multi-department goal → approve plan → stream progress over SSE → assert runs, events, artifacts, files, usage. The LLM is mocked only at the HTTP boundary (`fetch` to `api.anthropic.com` returns scripted SSE).

## M7 — Route integration tests (G9)

**Scope:** `tests/api/` harness that calls route handlers directly with a signed cookie. A table of every route: unauthenticated → 401, non-member → 403 (org routes), invalid body → 422 (mutating routes with a body). Happy-path tests for every core route (auth, orgs/setup, departments, agents, runs, events/stream, approvals, plans, artifacts, chat, files, memory, usage, settings).

## M8 — Docs (G21)

`docs/API_CONTRACT.md` (generated tables + hand-written sections, checked by a test that every route file is listed), `docs/STATUS.md` final, `docs/BACKEND.md` (setup, env, run, test, deploy web + worker), DECISIONS.

---

## Post-v1 (deferred, written down)

- Blob storage (S3/R2) for binary uploads; today text bodies are stored in Postgres and binaries as metadata only.
- Embeddings + pgvector for knowledge search (full-text today).
- Rolling summarisation for very long runs (trimming + server-side clearing today).
- People as plan-step owners; member invites API; role editor.
- Real Stripe subscription billing for STEVE itself.
- Live eval run with a real key (`pnpm eval:live`); nightly workflow exists.
- Slack-native approvals, mobile push, WhatsApp.
- Triage tier on Claude Haiku 5.5 after an eval comparison.
