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
