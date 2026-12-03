# CLAUDE.md — STEVE

STEVE is a multi-agent operating system for running a startup: eight AI departments on a durable tool-use engine.

## Current work (from 2026-12-03)

- **Phase A — backend completion.** Plan: `docs/BACKEND_PLAN.md`. State: `docs/STATUS.md`. API source of truth: `docs/API_CONTRACT.md` + `src/contracts/`.
- **Phase B — new UI from zero** (after the backend checkpoint). The legacy UI (`src/app/(marketing)`, `src/app/org`, `src/components`, `src/styles`) is deleted in B0; nothing from it is reused.
- Decisions go in `docs/DECISIONS.md` (date, decision, one-line reason). Older history lives in `docs/archive/`.

## Rules

1. Read before writing; never guess what exists.
2. Mark anything stubbed, mocked or untested as such in `docs/STATUS.md`.
3. Frontend code imports types only from `src/contracts`; never redefines API shapes.
4. Backend code must not import from `src/components`, `src/app/(…)` pages, `src/styles` or `src/data`.
5. Every route: auth first, then zod parse (422 on failure), typed errors via `routeError`.
6. Small commits with conventional messages; typecheck, lint and tests green before each.

## Commands

`pnpm db:local` (own terminal) · `pnpm db:migrate` · `pnpm db:seed` · `pnpm dev` · `pnpm worker` · `pnpm demo` ·
`pnpm typecheck` · `pnpm lint` · `pnpm test` · `pnpm build`
