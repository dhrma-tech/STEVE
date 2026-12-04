# STEVE — Design system

## Concept

**Paper and instrument.** A warm, editorial workspace where the company's work reads like a well-kept ledger, and live
agent activity is shown with the precision of a measuring instrument. It fits an AI operating system because a founder
needs two things at once: the calm of reading finished work, and exact, trustworthy readings of what eight agents are
doing right now.

Principles taken from the references (not their visuals): an editorial serif for headlines and the product shown as
it is (Cora); live agents as named markers in space (Ponzu); density, speed and keyboard-first everything (Linear);
states that morph rather than snap, and a deliberate pause before anything risky (Family); a warm paper base with
calm type (Daylight).

## Typography

| Role | Face | Use |
|---|---|---|
| Display | **Newsreader** (serif, optical sizes) | Page titles, empty-state headlines, the landing hero, big numbers in summaries |
| Text | **Geist** (grotesk) | Everything else in the UI |
| Mono | **Geist Mono** | Traces, tool names, ids, costs, tokens, keyboard hints |

Scale (rem, line-height): `display-xl 3.5/1.05` (landing only) · `display-l 2.25/1.1` · `display-m 1.75/1.15` ·
`title 1.125/1.35 (600)` · `body 0.9375/1.55` · `small 0.8125/1.45` · `micro 0.75/1.35 (uppercase tracking 0.06em for
labels)` · `mono 0.8125/1.5`. Tabular numbers for every figure. Hierarchy comes from type, not boxes: one serif title
per page, sentence case everywhere, no bold paragraphs.

## Color

A restrained warm neutral base, one signature accent, and state colors used only for state. Light and dark are tuned
separately (dark is warm charcoal, not inverted paper). All text pairs meet WCAG AA (4.5:1; 3:1 for large text and
UI strokes).

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | `#F5F2EB` | `#141311` | page background |
| `--surface` | `#FBFAF6` | `#1B1A17` | panels, cards |
| `--surface-2` | `#EFEBE2` | `#23211D` | hover, inset, code |
| `--line` | `#E2DDD2` | `#2E2B26` | hairlines |
| `--line-strong` | `#CFC8BA` | `#3D3933` | dividers that matter |
| `--field` | `#8C8578` | `#6E685E` | input and control borders (≥ 3:1 against paper and surface) |
| `--ink` | `#1B1A17` | `#ECE7DD` | primary text |
| `--ink-2` | `#4D4943` | `#B8B1A5` | secondary text |
| `--ink-3` | `#6E685F` | `#8E877B` | tertiary, placeholders (AA on paper) |
| `--accent` | `#C2410C` | `#F07A45` | the signature: primary action, focus, live activity |
| `--accent-ink` | `#FFFFFF` | `#1B1A17` | text on accent |
| `--accent-soft` | `#F7E3D6` | `#3A2318` | accent backgrounds |
| `--accent-strong` | `#A3360A` | `#F07A45` | accent text on `--accent-soft` (5.5:1) |
| `--chart-mark` | `#C2410C` | `#E0652E` | bars and lines in charts (validated: lightness band and ≥ 3:1 on each surface) |

Run states (text color / soft background):

| State | Light | Dark | Meaning |
|---|---|---|---|
| running | `--accent` | `--accent` | working now (with the live pulse) |
| needs you | `#8A5A00` / `#F6EBCF` | `#E3B04B` / `#3A2E14` | waiting for approval or input |
| waiting | `#5B6470` / `#E8EAEC` | `#A7B0BB` / `#262A2F` | queued, waiting for delegates |
| done | `#2F6B43` / `#DDEBDF` | `#7CC394` / `#1C2E22` | completed, accepted |
| failed | `#A02A1E` / `#F5DEDA` | `#F08A7E` / `#3A1C19` | failed, denied |
| neutral | `--ink-3` / `--surface-2` | | cancelled, not required |

Risk classes reuse the scale: read and internal writes are neutral; delegate is waiting; external write is needs-you;
communications, spend and destructive are failed-red outlines (they always need a deliberate confirm).

## Space, grid, density

- Spacing scale (px): 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 56, 80.
- App layout: rail 232px (64px collapsed) + content; content max width 1180px for reading views, full width for
  lists and traces. Gutters 16px mobile, 24px tablet, 32px desktop. Breakpoints 640 / 900 / 1200.
- Density: lists use 40px rows (36px compact) with a 1px hairline, no zebra, no cards-in-cards. Traces use 28px rows.
  Reading views (outputs, reports) use a 680px measure.

## Shape and elevation

- Radius: 6px for controls, 10px for panels and dialogs, full for pills and the live dot. Nothing larger.
- Borders do the work: 1px `--line`. Shadows only for floating layers (menus, dialogs, palette):
  `0 1px 2px rgb(0 0 0 / .06), 0 8px 24px rgb(0 0 0 / .08)` (dark: stronger, black at 40%).

## Iconography

Lucide, 1.5px stroke, 16px in UI, 14px in traces; always paired with a label except in the trace gutter and icon
buttons (which have tooltips and aria-labels). Custom marks only for the eight departments: a small set of
geometric glyphs on a 12-point grid (one per department, same stroke) used in the orbit and as department tags.
No emoji, no sparkles, no mascots.

## Motion

- 150–250ms, `cubic-bezier(.2,.8,.2,1)` for entering, `cubic-bezier(.4,0,1,1)` for leaving. No bounce.
- State changes morph: a pending approval card collapses into a one-line "Approved by you" receipt; a run's status pill
  cross-fades; list items slide 4px on enter.
- Live activity: a 1.6s breathing dot for running; streamed text appears with a caret; the orbit's markers move along
  their arcs over 600ms when a handoff happens (the only longer motion, and it carries meaning).
- `prefers-reduced-motion`: no movement, no pulsing; state changes become instant color/opacity changes.

## The artistic layer: the Orbit

The eight departments sit as one system on a thin ring, like the dial of an instrument, with the founder's company
mark at the center. Each department is a tick and glyph on the ring. When agents work, a **named marker** (a small
caret with the agent's department name, as a collaborator's cursor would appear) sits on that department's tick and
breathes; a delegation draws a short arc between two ticks and the marker travels along it once. Waiting-for-you
departments show the ochre needs-you mark. It appears at full size on Team and as a compact dial on Today. It is the
one decorative element in the product, and every mark on it is live data.

## Voice and microcopy

Plain, direct, specific. Sentence case. Name the actor and the object: "Marketing wants to schedule 3 posts" not
"Action required". Buttons are verbs ("Approve and send", "Request changes"). Errors say what happened and what to do.
Never "AI-powered", "magic", "supercharge", "seamless", "unleash". Numbers carry units: "¢12.40 today", "4 m 12 s".

## Components

Tokens (`src/app/globals.css`) → primitives (`src/ui/*`: Button, IconButton, Input, Textarea, Select, Dialog, Menu,
Tabs, Table, Toast, Tooltip, Badge/StatePill, Skeleton, Kbd, Empty) → composites (`src/features/*`: RunTimeline,
ToolCallRow, ApprovalCard, ArtifactReader, DepartmentOrbit, CommandPalette, ActivityProvider) → pages
(`src/app/...`). Every interactive element has a visible `:focus-visible` ring (2px accent, 2px offset), keyboard
access and correct ARIA; every screen works from 360px to wide desktop in both themes.
