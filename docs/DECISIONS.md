# Decisions (Phase A / Phase B, from 2026-12-03)

Earlier decisions (DECISION-01…63, orchestration phases 0–10) are in `docs/archive/DECISIONS-legacy.md` and
`MULTI-AGENT-ORCHESTRATION-PLAN.md`. Format: date — decision — reason.

| Date | Decision | Reason |
|---|---|---|
| 2026-12-03 | Keep the stack (Next 16, Prisma 7 + Postgres, Job-table queue, Anthropic SDK). | The engine is durable and well tested (390 tests); replacing anything would cost days for no product gain. |
| 2026-12-03 | Phase A adds a new, typed core API alongside existing routes; routes that only served the legacy UI are marked legacy and removed in Phase B0. | Lets the old UI keep compiling until it is deleted, while the new UI builds only against the contract. |
| 2026-12-03 | Contract lives in `src/contracts` (zod + inferred types + fetch client); DTO mappers in `src/lib/dto`. | One source for request validation, response shapes and frontend types; no JSON-string columns leak to clients. |
| 2026-12-03 | Agent file tools write to the org's workspace files in Postgres (text ≤ 1 MB, versioned) instead of the host temp dir. | Outputs must persist, be reviewable and work across instances; binary blob storage is post-v1. |
| 2026-12-03 | First-class `Artifact` table with review status. | "Review and approve outputs" needs one list of typed outputs per run, department and company. |
| 2026-12-03 | Run statuses stay as they are; the API derives `waitingFor` (approval / input / children). | Avoids a risky engine migration; a question (`ask_user`) and a tool approval both park the run in `waiting_approval` already. |
| 2026-12-03 | No temperature setting per department; per-department `modelTier`, `effort` and `maxTurns` instead. | Claude Opus 5.5 / Sonnet 5.5 reject `temperature`; `output_config.effort` is the supported control. |
| 2026-12-03 | Demo and E2E use a scripted model only when no key is present, and it is refused in production. | Exit gate needs a run through all 8 departments without a paid key; the fallback is labelled and cannot ship on the main path. |
| 2026-12-03 | Validation errors are always 422 `VALIDATION_ERROR`; auth is checked before body parsing. | One predictable error contract; unauthenticated callers learn nothing about payload shapes. |
| 2026-12-03 | Sessions stay stateless cookies, plus a server-side max age and a per-user revocation timestamp. | Fixes never-expiring cookies and logout without adding a session table lookup per request beyond the user row already loaded. |
| 2026-12-03 | Core routes that the new UI needs changed their response shapes to the contract in place (runs/:id, departments, agents, approvals, session, orgs); no `/v2` prefix. | One API to maintain; the only consumer of the old shapes is the legacy UI being deleted. |
| 2026-12-03 | The scripted model sits at the HTTP boundary (a `fetch` for the Anthropic SDK), not as an SDK mock, for the demo and API/e2e tests. | Exercises the real SDK stream parser, engine and persistence; the only fake is the network. |
| 2026-12-03 | Artifacts are registered before the run's `done` event; finalize re-registers idempotently. | Live streams end at `done` and must see every artifact event; the repair path still covers crashes. |
| 2026-12-03 | Run streams are per run (no merged tree stream); `delegate_start` carries `childRunId`. | Keeps one ordered `seq` per stream and exact resume semantics. |
| 2026-12-03 | Activity stream polls the database every second (at-least-once, coalesced) rather than a new pub/sub. | Works across processes with no new infrastructure; lists only need latest state. |
| 2026-12-03 | Removed `/api/ai/chat`, `/api/health/ollama`, `/api/health/colab`, `/orgs/:id/idea`, `/orgs/:id/branding`. | Ollama/Colab-only legacy generators replaced by setup and conversations through the provider adapter. |
| 2026-12-03 | Billing for STEVE's own plans returns `NOT_CONFIGURED` in production instead of faking Stripe ids. | No payment collection exists yet; fabricated ids would corrupt billing state. |
| 2026-12-03 | Engineering keeps no special prompt: every department uses one prompt template driven by its charter. | Consistent tool-first behaviour; the charter holds what differs. |
| 2026-12-03 | An expired run lease is never re-extended by its old holder. | Fixes a takeover race found by a load-sensitive crash-recovery test. |
| 2026-12-03 | Vitest runs at most 4 files in parallel with 30 s hook timeouts. | Each file clones a Postgres database; more starved the embedded cluster on a laptop. |
| 2026-12-04 | Legacy UI deleted, tagged `ui-legacy-archive`; backend links built in one place (`src/lib/links`) on `/c/:companyId/…`. | Clean slate for Phase B; one place to change when routes move. |
| 2026-12-04 | Visual direction "paper and instrument": Newsreader + Geist, warm paper neutrals, one rust accent reserved for action and live state. | Calm for reading finished work, precise for live agent activity; colour carries state only. |
| 2026-12-04 | The Orbit (eight departments on a ring with live agent markers) is the one decorative element, and every mark is live data. | A memorable signature that never lies about what is happening. |
| 2026-12-04 | Risky approvals (contacts people, spends, deletes, external changes, always-ask) need press-and-hold; nothing outward happens on a single click or key. | A deliberate pause before irreversible actions. |
| 2026-12-04 | Pages under `/c` render after mount (`ClientOnly`) behind a skeleton. | All their data is fetched in the browser; late-hydrating Suspense boundaries otherwise saw a filled cache and mismatched the server HTML. |
| 2026-12-04 | The command palette lists matches before "plan a goal / ask a department". | Enter on a word that names a place must never start paid work by accident. |
| 2026-12-04 | Charts use `--chart-mark` (#C2410C light, #E0652E dark), validated for lightness band and 3:1 contrast on each surface. | The dark accent was too light for a mark on the dark surface. |
| 2026-12-04 | `GET /api/approvals/one-tap` reuses `previewOneTap` and answers 422 for invalid or expired links. | One implementation; bad credentials are client errors like the POST. |
| 2026-12-04 | Keyboard shortcuts stay but are not shown anywhere (no key hints, no shortcuts dialog). | Founder's call: the hints were visual noise. |
| 2026-12-04 | The Orbit moves to its own Canvas page; Today drops it and the spend panel, Team becomes a list. | Founder's call: Today is for what needs attention; spend lives under Settings → Usage. |
