# STEVE Cofounder Build

This repository is the Cofounder.co-style product build requested from the four source-note documents. The notes are treated as source of truth; `docs/implementation-plan.md` is the execution law.

## Current Status
- Planning and build slices complete (see `checkpoint-*.md` and `checkpoint-slice-*.md`).
- Pre-launch: Next.js 16, React 19, Prisma 7, TypeScript. See `PROJECT_STATUS_REPORT.md` for the latest state.

## Local Setup

```bash
pnpm install
copy .env.example .env
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

## Verification

```bash
pnpm typecheck
pnpm lint
pnpm test        # vitest run
pnpm verify      # typecheck + lint:ci + test
pnpm eval        # agent evals (src/lib/agents/evals)
```

## Background Worker

```bash
pnpm worker
```

## Docs
- `docs/architecture.md`, `docs/api-spec.md`, `docs/database-schema.md`
- `docs/runbook.md` for operations, `docs/RESTART.md` to resume work

## Persistent Build Files
- `SCRATCHPAD.md`
- `OPEN-QUESTIONS.md`
- `DECISIONS.md`
- `checkpoint-*.md`
- `docs/`

