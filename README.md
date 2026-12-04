# STEVE

A multi-agent operating system for running a startup: eight AI departments (engineering, marketing, sales, design,
support, operations, finance, legal) on a durable tool-use engine, coordinated by a Chief of Staff that plans goals,
and a founder who approves what matters.

- Backend setup, environment, run, test and deploy: [`docs/BACKEND.md`](docs/BACKEND.md)
- API contract (the frontend builds only against this): [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md), types in `src/contracts`
- Current state, gaps and what is stubbed: [`docs/STATUS.md`](docs/STATUS.md)
- Decisions: [`docs/DECISIONS.md`](docs/DECISIONS.md)

```bash
pnpm install && cp .env.example .env
pnpm db:local          # own terminal
pnpm db:migrate && pnpm db:seed
pnpm demo              # one goal through all eight departments
pnpm dev
```
