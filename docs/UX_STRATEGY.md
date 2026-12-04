# STEVE — UX strategy

## Who uses it

**The founder-operator** (primary): a solo founder or a two-to-five person team, technical enough to read a diff,
short on hours. They want leverage without losing control of money, reputation and production.

**The manager** (secondary): a lead who sets budgets and permissions per department, reassigns work and reads the audit
trail. Often the same person as the founder on a different day.

**The watcher** (viewer role): an advisor or teammate who reads progress and outputs but does not act.

## The five jobs

1. **Hand off an outcome.** "Prepare our launch" or "Write the onboarding emails" — say it once, get a plan or a run.
2. **Keep the gate.** Approve or refuse what can spend, send, publish, delete or ship, with enough context to decide in seconds.
3. **Review the work.** Read what the team produced, accept it or send it back with a note.
4. **Watch it happen** (when it matters). See the live trace of a run: what it is doing, which tool, which teammate, what it costs, and stop it.
5. **Tune the team.** Model, effort, budget and autonomy per department; pause everything in one move.

Daily: jobs 2 and 3 (the inbox and outputs), a glance at what is running. Weekly: job 1. Occasionally: job 4 and 5.
Once: create the company and run setup.

## Information architecture

**Primary object: the company.** Everything is scoped to one company (`/c/:companyId`). Inside it, the unit of
attention is **work** (a run, or a plan made of runs); departments are *who* does it, outputs are *what came out*,
and the inbox is *what needs you*.

**Home is "Today"**: not a dashboard of charts but an answer to "what needs me, what is moving, what came out". It
opens with a single command line (start work or set a goal), then the needs-you queue, live work, recent outputs and
the department orbit.

### Navigation model

Left rail (collapsible to icons; bottom bar on mobile with the five most used):

| Item | Route | Purpose |
|---|---|---|
| Today | `/c/:id` | Command line, needs-you, live work, recent outputs |
| Inbox | `/c/:id/inbox` | Approvals and questions; badge with the count |
| Work | `/c/:id/work` | All runs, filterable; `/work/:runId` is the live trace |
| Plans | `/c/:id/plans` | Goals; `/plans/:planId` review and progress |
| Outputs | `/c/:id/outputs` | Artifacts to review; `/outputs/:artifactId` reader |
| Canvas | `/c/:id/canvas` | The Orbit on its own page: who is working, handoffs, who needs you |
| Team | `/c/:id/team` | The eight departments; `/team/:slug` charter, agent, settings, recent work |
| Cofounder | `/c/:id/cofounder` | Conversations; `/cofounder/:threadId` |
| Settings | `/c/:id/settings` | Company, autonomy and budgets, usage (`/settings/usage`), account |

Global: **Cmd/Ctrl+K** command palette (navigate, start work in a department, set a goal, open recent runs and outputs,
toggle theme, pause agents); **G then I/W/P/O/T/C/S** jumps; **?** lists shortcuts. Every view is a URL (filters in
the query string) so any state can be linked.

Outside a company: `/` (landing), `/sign-in`, `/start` (create a company and set it up), `/approve/:token`
(one-tap approval from email).

## Screen inventory

| Screen | Route | States designed |
|---|---|---|
| Landing | `/` | signed out / signed in (shows "Open workspace") |
| Sign in | `/sign-in` | guest + GitHub / GitHub only / guest only / error / rate limited |
| Start (onboarding) | `/start` | name step / describe step / setting up (live checklist) / done / model not configured (template plan, said plainly) / error, retry |
| Today | `/c/:id` | empty (first visit: suggested first goals) / loading / live / all clear / agents paused banner / model not configured banner / error |
| Inbox | `/c/:id/inbox` | empty ("nothing needs you") / loading / items with keyboard flow / decided (morphs out) / stale (run ended) / error |
| Work list | `/c/:id/work` | empty / loading / filtered empty / paginated / live updates |
| Run trace | `/c/:id/work/:runId` | queued / running (streaming) / waiting for approval / waiting for input / waiting for delegates / completed / failed / cancelled / reconnecting / not found |
| Plans list | `/c/:id/plans` | empty / loading / list |
| Plan | `/c/:id/plans/:planId` | drafting (planning live) / proposed (review + approve) / running (step graph) / replanning / reporting / completed (report) / failed / cancelled |
| Outputs | `/c/:id/outputs` | empty / loading / to review / all / filtered |
| Output reader | `/c/:id/outputs/:artifactId` | document / report / external link / binary / accepted / changes requested (follow-up run link) / not found |
| Team | `/c/:id/team` | not set up / eight departments with live state |
| Department | `/c/:id/team/:slug` | idle / working / settings saving / settings error |
| Cofounder | `/c/:id/cofounder[/:threadId]` | no threads / empty thread / streaming reply / command started work / model not configured / error |
| Settings | `/c/:id/settings` | company, autonomy (pause, budgets), account (sign out, everywhere) |
| Usage | `/c/:id/settings/usage` | no spend / spend by day, department, agent, model |
| One-tap approval | `/approve/:token` | confirm / done / expired / already decided |
| Not found / error | any | plain message + way back |

Long-running states: every run and plan shows elapsed time and cost while active; streams reconnect silently and say
"Reconnecting…" after 3 s; a page left open keeps updating from the activity stream.

## Key flows

**First company (once).** Landing → Sign in (guest or GitHub) → Start: company name → one paragraph on what it does
(+ optional customer, problem, model) → "Set up" → a live checklist (writing business plan, creating eight departments)
→ Today, with the business plan as the first output to review and three suggested goals.

**Kick off work.** Anywhere: Cmd+K or the Today command line. Plain text + a department chip (`@marketing`) starts a
run; "Plan a goal" sends it to the Chief of Staff. The run or plan opens immediately in its live view.

**Watch it work.** Run trace: a vertical timeline of steps (thinking text streams in place, tool calls as compact rows
with risk, inputs and outputs expandable, delegations as nested cards linking to the child run, approvals inline). Side
panel: status, agent, cost, tokens, model, elapsed; Stop. The orbit highlights the departments involved.

**Approve.** Inbox: one item at a time in focus, the exact action (tool, arguments, summary, risk, run context) and
three moves: Approve (A), Deny (D), Edit & approve. Risky classes (send, spend, publish, deploy, delete) require a
deliberate second step (hold-to-confirm), never a single click. Low-risk items can be selected and approved together.

**Review outputs.** Outputs list defaults to "To review". Reader shows the document, who made it in which run, version,
and two actions: Accept, Request changes (note → starts a follow-up run, shown inline).

**Dig into a trace.** From any run: filter the timeline by type (text, tools, delegation, approvals, cost), jump to
errors, copy ids. Long traces are virtualised.

**Manage departments.** Team → department: charter, agent, tools by risk, settings (model tier, effort, turn cap,
daily budget) saved inline; recent runs and outputs of that department.

**Settings and usage.** Pause all agents (kill switch, confirmed), daily and per-run budgets, spend by day, department,
agent and model.

## Principles

- Calm by default, loud only when the founder is needed. Colour is reserved for state.
- The founder never has to read JSON to decide; the raw payload is always one click away.
- Words over icons; icons only beside words, except in the dense trace.
- Nothing destructive or external happens from a single click.
- Real data only. Empty states teach the next move.
