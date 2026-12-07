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

**Home**: not a dashboard of charts but an answer to "what needs me, what is moving, what came out". It opens with a
single command line (start work or set a goal), then the needs-you queue, live work, plans and recent outputs.

### Navigation model

Desktop: a **floating sidebar**, hidden until the pointer reaches the left edge (a hairline handle shows as it nears;
a dot on it when something waits). It slides in, stays while used (including its menus), and slides out when left;
keyboard focus opens it, Escape closes it. Phones: a bottom bar with all five items.

| Item | Route | Purpose |
|---|---|---|
| Home | `/c/:id` | Command line, needs-you, live work, plans (`#plans`; `/plans/:planId` review and progress), recent outputs |
| Inbox | `/c/:id/inbox` | Approvals and questions; badge with the count |
| Work | `/c/:id/work` | Two tabs: Runs (filterable; `/work/:runId` is the live trace) and Outputs (`?tab=outputs`; `/outputs/:artifactId` reader) |
| Team | `/c/:id/team` | The eight departments; `/team/:slug` charter, agent, settings, recent work |
| Settings (bottom) | `/c/:id/settings` | Company, autonomy and budgets, usage (`/settings/usage`), integrations, memory, account |

**Cofounder** is not a page: a floating panel on the right of every screen (button bottom right, Cmd/Ctrl+I). It
keeps its conversation while the founder moves between screens, sends the screen being looked at with each message
(shown as a "looking at" chip that can be turned off), turns suggested `/run` and `/goal` commands into buttons, and
links screens in its answers. On wide screens the page makes room for it; on phones it is full screen.

Old routes redirect: `/plans` → Home `#plans`, `/outputs` → Work `?tab=outputs`, `/cofounder[/:threadId]` → Home with
the panel open on that conversation (`?chat=`). The Canvas page is gone (the Orbit stays on the landing page).

Global: **Cmd/Ctrl+K** command palette (navigate, start work in a department, set a goal, open recent runs and outputs,
toggle theme, pause agents); **G then H/I/W/D/S** jumps. Every view is a URL (filters in the query string) so any state
can be linked.

Outside a company: `/` (landing), `/sign-in`, `/start` (create a company and set it up), `/approve/:token`
(one-tap approval from email).

## Screen inventory

| Screen | Route | States designed |
|---|---|---|
| Landing | `/` | signed out / signed in (shows "Open workspace") |
| Sign in | `/sign-in` | guest + GitHub / GitHub only / guest only / error / rate limited |
| Start (onboarding) | `/start` | name step / describe step / setting up (live checklist) / done / model not configured (template plan, said plainly) / error, retry |
| Home | `/c/:id` | empty (first visit: suggested first goals) / loading / live / all clear / agents paused banner / model not configured banner / plans (none / list / all) / error |
| Inbox | `/c/:id/inbox` | empty ("nothing needs you") / loading / items with keyboard flow / decided (morphs out) / stale (run ended) / error |
| Work | `/c/:id/work[?tab=outputs]` | Runs: empty / loading / filtered empty / paginated / live updates. Outputs: empty / loading / to review / all / filtered |
| Run trace | `/c/:id/work/:runId` | queued / running (streaming) / waiting for approval / waiting for input / waiting for delegates / completed / failed / cancelled / reconnecting / not found |
| Plan | `/c/:id/plans/:planId` | drafting (planning live) / proposed (review + approve) / running (step graph) / replanning / reporting / completed (report) / failed / cancelled |
| Output reader | `/c/:id/outputs/:artifactId` | document / report / external link / binary / accepted / changes requested (follow-up run link) / not found |
| Team | `/c/:id/team` | not set up / eight departments with live state |
| Department | `/c/:id/team/:slug` | idle / working / settings saving / settings error |
| Cofounder (panel) | every `/c/:id` screen | closed / open: new conversation (starters for the screen) / thread / streaming reply / command button / started work or plan / page left out / error |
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
