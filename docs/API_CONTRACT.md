# STEVE API contract

> Source of truth for the frontend. Types and validation live in **`src/contracts/`** (zod schemas + inferred types +
> `createApiClient()`); this document explains them. The frontend imports from `@/contracts` and never redefines a
> shape. `tests/api/contract-doc.test.ts` fails if a route file is missing from this document.

## 1. Conventions

| Topic | Rule |
|---|---|
| Base | Same origin, JSON, `credentials: same-origin`. Tenant routes live under `/api/orgs/:orgId`. |
| Auth | Session cookie `steve_session` (HMAC, 30-day max age enforced server-side, revocable). Public API `/api/v1` uses `Authorization: Bearer stv_…` keys. |
| Roles | owner, admin, member, billing, viewer. **R** = any member · **W** = writer (not viewer) · **A** = owner/admin. |
| Success | `{ "data": T }` with 200 (201 for creates). |
| Errors | `{ "error": { "code", "message", "details"?, "requestId"? } }`. Codes and statuses: `UNAUTHENTICATED` 401 · `FORBIDDEN` 403 · `NOT_FOUND` 404 · `VALIDATION_ERROR` 422 (`details = { fieldErrors, formErrors }`) · `CONFLICT` 409 · `RATE_LIMITED` 429 (+`Retry-After`) · `BUDGET_EXCEEDED` 429 · `AGENTS_PAUSED` 503 · `NOT_CONFIGURED` 501 · `INTERNAL` 500 (message hidden in production). |
| Order of checks | session → membership/role → body/query validation → rate limit → work. A caller without a valid cookie gets 401 from the proxy (`src/proxy.ts`) before any handler runs. |
| Request id | Every response has `x-request-id`; error bodies repeat it as `requestId`. Send your own `x-request-id` (8–128 chars `[A-Za-z0-9._-]`) to correlate. |
| Pagination | Cursor: `?limit=1..100&cursor=<opaque>` → `{ items: T[], nextCursor: string \| null }`, newest first. |
| Dates | ISO 8601 strings. Money in cents (`number`, may be fractional for model spend). |
| Rate limits | Buckets `auth` (per IP), `run_start` (per org: runs, plans, chat sends, setup), `upload`, `approval` (per user), `api_read`/`api_write` (per API key), `hook`. Configure with `RATE_LIMIT_<BUCKET>=<n>/<seconds>`. |

## 2. Domain types (`src/contracts/domain.ts`)

| Type | What it is | Key fields |
|---|---|---|
| `User` | The signed-in person | `id, email, name, avatarUrl, isGuest` |
| `Session` | Who is signed in | `user \| null, companies: CompanySummary[], activeCompanyId, guestSignInEnabled, githubSignInEnabled` |
| `Company` | The startup (organization) | `id, name, slug, role, status: onboarding\|active, description, stage, businessPlanArtifactId, agentsPaused, createdAt` |
| `Department` | One of eight | `id, slug, name, description, mission, deliverables[], agents[], settings {modelTier, effort, maxTurns, dailyBudgetCents}, stats {activeRuns, waitingRuns, artifactsToReview, spentTodayCents}` |
| `Agent` | A department agent or system agent | `id, slug, name, role, department, status, isDefault, isSystem, permissionMode, model, modelTier, skills[], tools[{name, risk}]` |
| `RunSummary` | One agent execution | `id, sessionId, rootRunId, parentRunId, depth, kind, status, waitingFor, title, agent, department, taskId, planId, planStepId, costCents, tokensIn, tokensOut, turns, toolCalls, pendingApprovals, childCount, summary, error, createdAt, startedAt, finishedAt` |
| `RunDetail` | Run with its trace | `RunSummary + request, output, handoff, mode, model {id, tier}, toolCallList: ToolCall[], children: RunSummary[], approvals: Approval[], artifacts: Artifact[], lastEventSeq, canCancel, canRetry` |
| `ToolCall` | A call rebuilt from the event log | `seq, tool, risk, input, status: running\|waiting_approval\|succeeded\|failed\|denied, output, approvalId, startedAt, finishedAt` |
| `StoredRunEvent` | One trace entry (= step) | `seq, at, event: RunEventPayload` (see §4) |
| `Handoff` | Structured result of delegated/plan work | `status: done\|blocked\|failed\|needs_input, summary, artifacts[{type, ref, title}], findings[], nextSteps[], openQuestions[], confidence?, costCents` |
| `Artifact` | A reviewable output | `id, kind: document\|file\|report\|link\|pr\|deployment\|post\|email\|record\|task, title, summary, ref, fileId, mimeType, runId, rootRunId, taskId, planId, department, agent, reviewStatus: pending_review\|accepted\|changes_requested\|not_required, reviewNote, reviewedAt, version, createdAt, updatedAt` |
| `ArtifactDetail` | Artifact with content | `Artifact + content (text ≤ 1 MB or null), versions[{version, createdAt, sizeBytes}]` |
| `Approval` | Inbox item | `id, kind: tool\|question, status, toolName, summary, risk, alwaysAsk, batchable, payload, agent, runId, sessionId, createdAt, expiresAt, decidedAt, decisionScope, answer` |
| `Plan` / `PlanStep` / `PlanSummary` | Chief of Staff plans | see `planSchema`; steps carry owner, dependencies, acceptance criteria, review result, handoff |
| `Thread` / `Message` | Cofounder conversations | `Message.sender: user\|assistant\|agent\|system, body, runId, status` |
| `Usage` (cost records) | Model spend | `from, to, totalCents, totalTokens, todayCents, dailyBudgetCents, byDay[], byDepartment[], byAgent[], byModel[]` |
| `Overview` | Home | `company, counts {activeRuns, waitingForYou, approvals, questions, plansToReview, artifactsToReview, memoriesToReview}, spend, departments[], activeRuns[], recentArtifacts[], plans[], model {configured, provider}` |

**Run lifecycle.** `queued → running → (waiting_approval | waiting_children) → running … → completed | failed | cancelled`.
`waitingFor` tells why a run is parked: `approval` (a tool call needs a decision), `input` (an agent asked a question),
`children` (delegated runs are working). Terminal statuses never change.

**Run kinds.** `task` (a person asked) · `delegation` (an agent handed work) · `consult` (read-only question between
agents) · `plan` (Chief of Staff planning) · `plan_node` (a plan step) · `review` (Reviewer) · `plan_report` · `briefing`.

## 3. Core endpoints (typed in `src/contracts`, used by the new UI)

### Auth and session

| Method & path | Auth | Request | Response |
|---|---|---|---|
| `GET /api/auth/session` | none | — | `Session` (user null when signed out) |
| `POST /api/auth/sandbox-login` | none · 404 when disabled · rate `auth` | `guestSignInRequest {displayName, email}` | `Session`, sets cookie |
| `GET /api/auth/github` | none | — | 302 to GitHub (when configured) |
| `GET /api/auth/github/callback` | OAuth state | — | 302 into the app, sets cookie |
| `POST /api/auth/logout` | none | `logoutRequest {everywhere?}` | `{ok, everywhere}`; `everywhere` revokes all cookies |

### Companies

| Method & path | Auth | Request | Response |
|---|---|---|---|
| `POST /api/orgs` | user | `createCompanyRequest {name, description?}` | 201 `Company` (caller is owner) |
| `GET /api/orgs/:orgId` | R | — | `Company` |
| `PATCH /api/orgs/:orgId` | A | `updateCompanyRequest {name?, description?, stage?}` | `Company` |
| `POST /api/orgs/:orgId/setup` | A · rate `run_start` | `setupCompanyRequest {description, customer?, problem?, monetization?, stage?}` | `{company: Company, planSource: "model"\|"template"}` — writes the business plan (artifact), creates 8 departments and agents; repeatable |
| `GET /api/orgs/:orgId/overview` | R | — | `Overview` |
| `GET /api/orgs/:orgId/usage?days=1..90` | R | `usageQuery` | `Usage` |

### Departments and agents

| Method & path | Auth | Request | Response |
|---|---|---|---|
| `GET /api/orgs/:orgId/departments` | R | — | `Department[]` |
| `GET /api/orgs/:orgId/departments/:idOrSlug` | R | — | `Department` |
| `PATCH /api/orgs/:orgId/departments/:idOrSlug` | A | `updateDepartmentRequest {modelTier?, effort?, maxTurns?, dailyBudgetCents?}` | `Department` |
| `GET /api/orgs/:orgId/agents` | R | — | `Agent[]` |
| `GET /api/orgs/:orgId/agents/:idOrSlug` | R | — | `Agent` |
| `PATCH /api/orgs/:orgId/agents/:agentId` | A | `updateAgentRequest {permissionMode?, model?, modelTier?, skills?}` | `Agent` |

### Runs (work)

| Method & path | Auth | Request | Response |
|---|---|---|---|
| `GET /api/orgs/:orgId/runs` | R | `listRunsQuery {limit, cursor, status?, state?: active\|finished, kind?, department?, agentId?, planId?, rootOnly=true}` | `Page<RunSummary>` |
| `POST /api/orgs/:orgId/runs` | W · rate `run_start` | `startRunRequest {instruction, agentId? \| department?, title?}` | 201 `RunSummary` (creates the task and the run) · 409 setup missing · 429 `BUDGET_EXCEEDED` · 503 `AGENTS_PAUSED` |
| `GET /api/orgs/:orgId/runs/:runId` | R | — | `RunDetail` |
| `GET /api/orgs/:orgId/runs/:runId/events?after&limit` | R | `runEventsQuery` | `{events: StoredRunEvent[], lastSeq, hasMore}` |
| `GET /api/orgs/:orgId/runs/:runId/stream` | R | `Last-Event-ID` or `?after=` | SSE `RunStreamMessage` (§4) |
| `POST /api/orgs/:orgId/runs/:runId/cancel` | W | — | `RunSummary` · 409 when finished |
| `POST /api/orgs/:orgId/runs/:runId/retry` | W · rate `run_start` | `retryRunRequest {message?}` | 201 `RunSummary` (new run) · 409 unless a finished top-level task run |
| `POST /api/orgs/:orgId/runs/:runId/comments` | W | `runCommentRequest {body}` | 201 `{messageId}` |
| `GET /api/orgs/:orgId/stream` | R | `Last-Event-ID` (cursor) | SSE `ActivityMessage` (§4) |

### Approvals and questions

| Method & path | Auth | Request | Response |
|---|---|---|---|
| `GET /api/orgs/:orgId/approvals` | R | — | `{items: Approval[], role}` (pending tool calls and questions) |
| `POST /api/orgs/:orgId/approvals/:approvalId/decide` | W · rate `approval` | `decideApprovalRequest {action: approve\|deny, scope: once\|run\|always, editedInput?, note?}` | `{approved, scopeApplied}` · 409 already decided / run ended · 403 `always` needs admin · 422 edit raises risk |
| `POST /api/orgs/:orgId/approvals/batch` | W · rate `approval` | `{approvalIds: string[1..50]}` | `{approved: string[], skipped: {id, reason}[]}` (comms, spend, destructive are skipped) |
| `POST /api/orgs/:orgId/agent-questions/:approvalId/answer` | W · rate `approval` | `answerQuestionRequest {answer}` | `{answered: true}` · 409 |
| `GET /api/orgs/:orgId/agent-questions` | R | — | open questions (legacy shape; use `/approvals`) |
| `GET /api/approvals/one-tap?token=` | signed one-time token | — | `OneTapPreview` for the confirmation page; reads only; 422 with a message when the link is invalid or expired |
| `POST /api/approvals/one-tap` | signed one-time token | `{token, action}` | decision result (email links) |

### Plans (goals)

| Method & path | Auth | Request | Response |
|---|---|---|---|
| `GET /api/orgs/:orgId/plans` | R | — | `{plans: PlanSummary[]}` |
| `POST /api/orgs/:orgId/plans` | W · rate `run_start` | `createPlanRequest {goal, context?, roadmapItemId?, autoApprove?}` | 201 `{plan: Plan, sessionId}` (planning run's session) |
| `GET /api/orgs/:orgId/plans/:planId` | R | — | `{plan: Plan}` |
| `PATCH /api/orgs/:orgId/plans/:planId` | W | `{nodes: [{id, title?, description?, agentId?, acceptanceCriteria?, dependsOn?, review?, remove?}]}` (only while `proposed`) | `{plan: Plan}` |
| `POST /api/orgs/:orgId/plans/:planId/approve` | W | — | `{plan: Plan}` · 409 not proposed |
| `POST /api/orgs/:orgId/plans/:planId/cancel` | W | — | `{plan: Plan}` |
| `POST /api/orgs/:orgId/plans/:planId/nodes/:nodeId/retry` | W | — | `{plan: Plan}` |
| `POST /api/orgs/:orgId/plans/:planId/nodes/:nodeId/reassign` | W | `{agentId}` | `{plan: Plan}` |

### Artifacts (outputs to review)

| Method & path | Auth | Request | Response |
|---|---|---|---|
| `GET /api/orgs/:orgId/artifacts` | R | `listArtifactsQuery {limit, cursor, reviewStatus?, kind?, department?, runId?, planId?, q?}` | `Page<Artifact>` |
| `GET /api/orgs/:orgId/artifacts/:artifactId` | R | — | `ArtifactDetail` |
| `POST /api/orgs/:orgId/artifacts/:artifactId/review` | W · rate `approval` | `reviewArtifactRequest {decision: accept, note?} \| {decision: request_changes, note}` | `{artifact: ArtifactDetail, followUpRunId}` — request_changes starts a run for the same agent with the note |

### Conversations (Cofounder)

| Method & path | Auth | Request | Response |
|---|---|---|---|
| `GET /api/orgs/:orgId/conversations` | R | — | `Thread[]` |
| `POST /api/orgs/:orgId/conversations` | W | `createThreadRequest {title?}` | 201 `Thread` |
| `GET /api/orgs/:orgId/conversations/:threadId/messages` | R | — | `Message[]` |
| `POST /api/orgs/:orgId/conversations/:threadId/messages` | W · rate `run_start` | `sendMessageRequest {body, page?}`; `page = {kind, path, entityId?}` is the screen the founder has open (looked up server-side, company-scoped); `/run <department> <instruction>` and `/goal <outcome>` start work | SSE `ConversationStreamMessage` (§4); `Message.planId` set when `/goal` started a plan |

### Health and operations

| Method & path | Auth | Response |
|---|---|---|
| `GET /api/health` | none | `{ok, status, checkedAt, components {database, workers, queue}}`; 503 when the database is down |
| `POST /api/internal/worker/tick` | `Bearer WORKER_TICK_SECRET` (404 when unset) | drains due jobs for ~50 s (serverless hosts) |

## 4. Streams (`src/contracts/streams.ts`)

**Run stream** `GET /api/orgs/:orgId/runs/:runId/stream` — each message: `id: <seq>` and `data: RunStreamMessage`:

- `{type: "connected", runId, lastSeq}` first;
- `{type: "event", runId, seq, at, event}` for every log entry after the resume point, strictly ordered by `seq` (1, 2, 3 … with no gaps);
- `{type: "end", runId, status}` once the run is finished and every event was sent; the server then closes.

Reconnect with `Last-Event-ID` (EventSource does it) or `?after=<seq>`: delivery resumes after that seq, no duplicates.
Keep-alive comments every 15 s. Delegated work runs as separate child runs: `delegate_start.childRunId` names the
stream to open. Events written by other server or worker processes arrive within ~0.5 s (LISTEN/NOTIFY or polling).

**Run event payloads** (`runEventSchema`, discriminated by `type`): `status {status, waitingFor, reason?}` ·
`text_delta {delta}` (model text, batched ~4/s) · `tool_call {tool, input}` · `tool_result {tool, output, success}` ·
`approval_required {tool, input, approvalId, risk?, summary?, reason?}` · `question_asked {approvalId, question, context?, options?}` ·
`question_answered {approvalId, answer, status}` · `delegate_start {childAgentSlug, childSessionId, childRunId?, kind?, objective?}` ·
`delegate_done {childAgentSlug, output, childSessionId?, status?, summary?, costCents?}` · `limit_reached {limit, message}` ·
`model_usage {modelId, requestedModelId, tier, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, costCents, toolCalls[], latencyMs}` ·
`injection_suspected {tool, excerpt}` · `artifact {artifactId, kind, title}` · `done {output}` · `error {message}`.
`approval_required`, `question_asked` and `limit_reached` raised by a delegated run are also copied to every ancestor.
`artifact` events always precede `done`.

**Activity stream** `GET /api/orgs/:orgId/stream` — `ActivityMessage`: `connected {cursor}` · `run {run: RunSummary}` ·
`artifact {artifact}` · `plan {plan: PlanSummary}` · `inbox {pendingApprovals, pendingQuestions}`. At-least-once and
coalesced (a client keeps the latest state per id); polled every second; resume with `Last-Event-ID`.

**Conversation reply** (response body of `POST …/conversations/:threadId/messages`) — `user_message {message}` → `delta {text}`* →
`message {message}` or `error {code, message}` → `end`.

## 5. Supported auxiliary endpoints (stable; typed in `src/contracts` when a screen needs them)

Shapes are defined by the zod schemas in each route file and the functions they call.

| Area | Endpoints |
|---|---|
| Memory | Typed in `src/contracts` (`Memory`, `CreateMemoryRequest`, `UpdateMemoryRequest`; client `api.memory`). `GET /api/orgs/:orgId/memory?status&scope&q` → `{memories, scopes}` (R) · `POST` `{scope="org", key, value}` → 201/200 `{memory, replaced}` (W) · `PATCH /memory/:memoryId` `{value?, key?, scope?, approve?}` (W) · `DELETE /memory/:memoryId` (W) |
| Knowledge | `GET /api/orgs/:orgId/knowledge/search?q&limit` → `{hits}` (R) · `GET /api/orgs/:orgId/search?q&types` → `{groups}` (R, command palette) |
| Agent policy | `GET /api/orgs/:orgId/settings/agent-policy?agentId` (R) · `PATCH` `{agentId?, departmentId?, agentsPaused?, perRunBudgetCents?, dailyBudgetCents?, autoApprove?, alwaysAsk?}` (A) · `GET /settings/agent-controls` (R) · types `AgentPolicyView`, `PolicyRecord`, `UpdateAgentPolicyRequest`; client `api.settings.policy / updatePolicy` |
| Data settings | `GET/PATCH /api/orgs/:orgId/settings/data` `{retentionDays?: 7\|30\|90\|365\|null, redactPii?}` (A) |
| Mission metrics | `GET /api/orgs/:orgId/mission` (R, run trees) · `GET /mission/health?days` (R, success rate, p50/p95, cost, cache, approvals wait) |
| Briefings | `GET /api/orgs/:orgId/briefings` → `{briefings}` (R) · `POST` → 201 `{briefingId, status}` (W) |
| Audit | `GET /api/orgs/:orgId/audit?before&limit&action` → `{entries}` (A) |
| Automations (A) | `GET /api/orgs/:orgId/automations` · `POST /automations/schedules`, `PATCH/DELETE /schedules/:id`, `POST /schedules/:id/run` · `POST /automations/triggers`, `PATCH/DELETE /triggers/:id`, `POST /triggers/:id/rotate` · `POST /automations/channels`, `PATCH/DELETE /channels/:id`, `POST /channels/:id/test` · `POST /automations/api-keys`, `DELETE /api-keys/:id` (schemas in `src/lib/automations/schemas.ts`) |
| Integrations | Typed in `src/contracts` (`Integration`, `ConnectIntegrationRequest`; client `api.integrations`). `GET /api/orgs/:orgId/integrations` → `{sandboxEnabled, integrations: Integration[]}` (R) · `GET /integrations/:provider` → `Integration` (R) · `POST /integrations/:provider/connect` `{credentials, settings}` → `Integration` (A; credentials stored encrypted, never returned; URL settings must be public https) · `POST /integrations/:provider/disconnect` (A) · `POST /integrations/:provider/check` (A; calls the provider read-only) · `GET /integrations/:provider/oauth` (A, 302) · `GET /api/oauth/:provider/callback`. **Mode** is derived, never stored: `live` (credentials), `sandbox` (no credentials, outside production or `INTEGRATIONS_SANDBOX=on`: actions recorded, nothing sent), `off`. |
| Settings | `GET/PATCH /settings/organization`, `POST /settings/organization/context-import`, `GET/PATCH /settings/preferences`, `GET/PATCH /settings/notifications` |
| Files | `GET/POST /api/orgs/:orgId/files`, `GET/PATCH /files/:fileId`, `POST /files/:fileId/archive`, `GET /files/:fileId/preview`, `POST /files/:fileId/versions`, `GET/POST /api/orgs/:orgId/folders`, `PATCH /folders/:folderId` |
| Tasks | `GET/POST /api/orgs/:orgId/tasks`, `GET/PATCH /tasks/:taskId`, `POST /tasks/:taskId/start`, `POST /tasks/:taskId/cancel`, `POST /tasks/:taskId/comments`, `POST /tasks/:taskId/attachments`, `POST /tasks/:taskId/subtasks`, `PATCH /tasks/:taskId/subtasks/:subtaskId`, `POST /tasks/:taskId/approvals`, `PATCH /tasks/:taskId/approvals/:approvalId` |
| Inbox (notifications) | `GET /api/orgs/:orgId/inbox`, `POST /inbox/:notificationId/read`, `POST /inbox/read-all` |
| Billing | `GET /api/orgs/:orgId/billing`, `GET /billing/usage`, `POST /billing/upgrade` `{plan, confirmed}` (501 `NOT_CONFIGURED` in production: no payment collection yet) |
| Inbound | `POST /api/hooks/:token` (signed per source; see `src/lib/automations/inbound.ts`) |
| Public API (`Bearer stv_…`) | `GET/POST /api/v1/runs` (`{agent, instruction}` or `{goal}`), `GET /api/v1/runs/:runId`, `GET /api/v1/runs/:runId/events?after`, `GET /api/v1/plans/:planId` |

## 6. Legacy endpoints (served the old UI; removed in Phase B0)

Not part of the contract. Do not build on them.

- `/api/onboarding/profile` (GET PUT PATCH), `/api/questions/submit`, `/api/pricing/calculate`
- `/api/orgs/:orgId/describe`, `/api/orgs/:orgId/questions/:questionKey/answer`, `/api/orgs/:orgId/questions/decide-all`, `/api/orgs/:orgId/business-plan`, `/api/orgs/:orgId/activate-departments` (all replaced by `/setup`)
- `/api/orgs/:orgId/design-onboarding`, `/api/orgs/:orgId/design-onboarding/vibe`, `/api/orgs/:orgId/design-onboarding/references`, `/api/orgs/:orgId/design-onboarding/generate`, `/api/orgs/:orgId/design-onboarding/approve`, `/api/orgs/:orgId/design-onboarding/skip`
- `/api/orgs/:orgId/canvas`, `/api/orgs/:orgId/canvas/view-state`
- `/api/orgs/:orgId/roadmap`, `/api/orgs/:orgId/roadmap/items/:itemId`, `/api/orgs/:orgId/roadmap/items/:itemId/complete`, `/api/orgs/:orgId/roadmap/items/:itemId/launch`
- `/api/orgs/:orgId/chat/threads`, `/api/orgs/:orgId/chat/threads/:threadId`, `/api/orgs/:orgId/chat/threads/:threadId/messages`, `/api/orgs/:orgId/chat/threads/:threadId/messages/stream` (replaced by `/conversations`)
- `/api/orgs/:orgId/departments/:departmentId/context`
- `/api/orgs/:orgId/sessions/:sessionId`, `/api/orgs/:orgId/sessions/:sessionId/actions`, `/api/orgs/:orgId/sessions/:sessionId/scratchpad`
- `POST /api/orgs/:orgId/agents` and `/api/orgs/:orgId/agents/:agentId/launch` (use `POST /runs`)
- Removed 2026-12-04 (fabricated states, no UI): `/settings/ai`, `/settings/env-files`, `/settings/secrets`, `/settings/inbox` (+ `/domains`, `/agent-addresses`), `/settings/support`, `/settings/advanced` (+ `/import-supabase`, `/switch-repo`), `/settings/preferences/avatar`, `/integrations/postiz` (+ `/channels`)
- `/api/orgs/:orgId/agents/:agentId/sessions/:sessionId/approve`, `/api/orgs/:orgId/agents/:agentId/sessions/:sessionId/stream` (use the run routes)
