# SPIDR — Design Brief

**Status:** approved direction for the frontend redesign. Implementation follows this brief; deviations go in the decision log.

## 1. Subject, audience, job

- **Subject:** a map of how a company's services depend on each other, and what breaks when one fails.
- **Audiences:** engineers (on-call, platform, tech leads) who use it, and **first-time visitors** (recruiters, hiring managers) who decide in 10 seconds whether it's a serious tool.
- **Primary job of the first screen:** show, without reading, that SPIDR answers *"this service failed — what else is down, why, and what do we do?"*

## 1.1 Design principles (Apple Human Interface Guidelines, applied)

Apple's principles are the primary guide; every screen is checked against them.

| Principle | What it means in SPIDR |
|---|---|
| **Clarity** | Text is legible at every size, icons are precise, and every element has one job. The answer to "what's down?" is readable at a glance. |
| **Deference** | The interface steps back so the content (the map) leads. Chrome is quiet: light surfaces, thin rules, no decorative gradients. Panels slide in over the map, never replace it. |
| **Depth** | Layers communicate hierarchy: Paper (background) → map → floating Surface panels. Translucent toolbar (`backdrop-filter: blur`) only where content scrolls beneath it. Motion shows where things come from and go to. |
| **Consistency** | One component set, one easing curve, one vocabulary: an action keeps the same name throughout ("Simulate this fix" → "Fix simulated"). |
| **Direct manipulation** | Click a station to select it, drag to pan, scroll to zoom, select services to fail them. No modal forms where a direct action works. |
| **Feedback** | Every action gets an immediate, visible response (press state, toast, state change on the map). Errors say what happened and how to fix it. |
| **Generous space** | Comfortable margins, an 8px spacing grid, content columns ≤ 60ch, and large hit targets (≥ 44px for primary controls). |
| **Respect for the person** | System appearance (light/dark), reduced motion and keyboard navigation are honoured everywhere. |

## 2. Concept: a transit map for your system

Engineers already think of systems as maps; everyone can read a metro map. SPIDR borrows the language of **transit wayfinding**:

| Transit | SPIDR |
|---|---|
| Station | Service |
| Line (coloured) | Domain (team ownership) |
| Track between stations | Dependency |
| Service disruption notice | Incident |
| "Affected lines and stations" | Blast radius |

In normal view the map is calm and colourful (domain lines). **During an incident, everything desaturates except the disruption**: the failed service turns red and the impact spreads outward hop by hop in orange. That contrast — calm map → disruption spreading — is the one memorable moment of the product.

## 3. Tokens

### Colour

| Name | Hex | Use |
|---|---|---|
| Ink | `#16202C` | Text, station outlines, primary buttons |
| Slate | `#5B6878` | Secondary text, inactive lines |
| Paper | `#F4F6F8` | App background (cool, not cream) |
| Surface | `#FFFFFF` | Panels, drawers |
| Rule | `#DCE1E7` | Borders, dividers |
| Disruption | `#D3302F` | Failed service, severity CRITICAL/HIGH, the logo ripple |
| Impact | `#EE7A1E` | Directly affected services (hop 1) |
| Impact-soft | `#F6B27C` | Indirectly affected services (hop ≥ 2) |
| Domain lines | `#1F6FB2`, `#E8A317`, `#1E9E62`, `#7A4FB5`, `#0F8C8C`, `#B5527A` | One per domain, assigned in order; only shown at full strength outside incidents |

Rules: red and orange mean **failure and impact only** — never decoration, never a domain colour (amber `#E8A317` is far enough from Impact orange; verify contrast/colour-blind distinguishability, and always pair colour with a label or icon). All text meets WCAG AA.

### Chart colours and contrast

Charts (Recharts, decision B40) reuse the same tokens as everywhere else — no separate chart palette. Two different WCAG floors apply depending on whether a token is used as a **shape** (bar, area, point — 1.4.11 non-text, ≥3:1 against the page it sits on) or as **text** (tooltip value, axis label, legend label, KPI delta — ≥4.5:1). The same color can pass one and fail the other, so each is checked separately rather than assumed from the other.

**As a graphical object (computed against Surface/Paper, both themes):**

| Token | Light Surface | Light Paper | Dark Surface | Dark Paper |
|---|---|---|---|---|
| Disruption `#D3302F` | 4.96 | 4.58 | 3.23 | 3.59 |
| Impact `#EE7A1E` | **2.82 ✗** | **2.61 ✗** | 5.68 | 6.31 |
| Impact-soft `#F6B27C` | **1.81 ✗** | **1.67 ✗** | 8.83 | 9.83 |
| Domain 1 `#1F6FB2` | 5.28 | 4.88 | 3.03 | 3.37 |
| Domain 2 `#E8A317` | **2.17 ✗** | **2.00 ✗** | 7.39 | 8.22 |
| Domain 3 `#1E9E62` | 3.43 | 3.17 | 4.67 | 5.20 |
| Domain 4 `#7A4FB5` | 5.81 | 5.36 | **2.76 ✗** | 3.07 |
| Domain 5 `#0F8C8C` | 4.08 | 3.76 | 3.93 | 4.37 |
| Domain 6 `#B5527A` | 4.72 | 4.35 | 3.40 | 3.78 |

Three tokens fail the 3:1 floor outright as an unbordered flat fill (Impact/Impact-soft/Domain-2 in light mode, Domain-4 in dark mode) — the same flat-fill-vs-page mistake decision B37 already found once on `Button`.

**Policy:** every chart bar/area/point gets an explicit stroke/border in a color that independently clears 3:1 (the technique `StationNode.tsx` already uses for its 2px border), so the shape requirement never depends on the fill color alone. Gridlines (`--color-rule`) are exempt as pure decoration. No chart renders text directly on top of a colored fill — labels live in the axis, tooltip, or the always-present accessible data table, never inside the shape.

**As text (computed the same way, status colours only — Ink/Slate already pass everywhere and aren't re-tested here):**

| Token used as text | Light Surface | Light Paper | Dark Surface | Dark Paper |
|---|---|---|---|---|
| Disruption `#D3302F` | 4.96 | 4.58 | **3.23 ✗** | **3.59 ✗** |
| Alert `#D3302F` light / `#E2605F` dark (B36) | 4.96 | 4.58 | 4.63 | 5.15 |
| Impact `#EE7A1E` | **2.82 ✗** | **2.61 ✗** | 5.68 | 6.31 |

Disruption clears 3:1 (fine as a bar border) but fails 4.5:1 as text on a dark background — the exact case B36 already fixed once with `--color-alert`. **Rule: any chart text in a status colour (tooltip values, axis labels, legend labels, KPI deltas) uses a token already proven to clear 4.5:1 in both themes — `--color-alert`, `--color-ink` or `--color-slate` — never a raw Impact/Domain token directly on Surface or Paper.** Where a legend needs to name a status colour, the colour appears only as a small bordered swatch (a shape, checked against the 3:1 table above) next to Ink/Slate text, never as the text colour itself.

**Chart-to-token mapping:**

| Chart | Where | Series colour(s) | Border/stroke |
|---|---|---|---|
| SPOF ranking (horizontal bar) | Health dashboard, beside the existing table | Domain 1 (neutral size metric) | darkened Domain-1 border |
| Risk score distribution (histogram) | Health dashboard | Disruption (passes 3:1 everywhere already) | thin disruption-80%-black border, matching `StationNode`'s `root` status |
| Blast-radius size per service (bar) | Health dashboard / Incident panel | Impact | **bordered** (disruption-coloured 2px stroke) — required in light mode |
| What-if before/after (paired bars) | `WhatIfPanel` | neutral (before) / Disruption if worse, Domain 3 if improved (after) | disruption/domain-3 bars get the same border rule; neutral needs none |
| Dependency depth / longest chain | Health dashboard | **Not a chart** — hand-coded step SVG, same technique as `LandingHeroMap.tsx` (it's an ordered chain, not x/y data) | — |

Every chart keeps the existing table as its accessible fallback, so a colour mistake caught later is a contrast fix, never a data-access regression.

### Type

- **Overpass** (open licence, self-hosted via `@fontsource-variable/overpass`), one family for everything. It descends from highway/transit signage lettering, which matches the wayfinding concept.
- Scale (rem): 0.8125 / 0.875 / 1 / 1.25 / 1.5625 / 2.25 / 3.25. Body 1rem/1.55. Headlines tight (1.1), weight 800, slight negative tracking.
- Sentence case everywhere. No all-caps labels, no tracked-out eyebrows.
- Numbers in tables and metrics use tabular figures (`font-variant-numeric: tabular-nums`).

### Shape and depth

- Radius by role, not one value everywhere: 999px for station dots and status pills; 10px for panels and drawers; 6px for inputs and buttons.
- Depth comes from layering (Paper behind, Surface in front, one subtle shadow for floating drawers only), not shadows on every card.

## 4. Layout

### Landing page (`/`)

```
┌───────────────────────────────────────────────────────────────┐
│ [mark] SPIDR                              Sign in   Try demo  │
├───────────────────────────────────────────────────────────────┤
│ PaymentsDB just failed.                                       │
│ What else is down?                                            │
│ SPIDR maps how your services depend on each other and         │
│ traces a failure to everything it takes down — with the       │
│ likely root cause and what to do next.                        │
│ [Run this incident in the demo]   [Import docker-compose.yml] │
│                                                               │
│  ┌─────────────── live map (auto-plays once) ──────────────┐  │
│  │ calm transit map → PaymentsDB turns red → ripple spreads │  │
│  │ → disruption notice slides in:                           │  │
│  │   "4 services affected · notify Payments, Checkout"      │  │
│  └──────────────────────────────────────────────────────────┘  │
├───────────────────────────────────────────────────────────────┤
│ How an incident goes in SPIDR      (a real sequence → numbered)│
│ 1 Map your services   2 Trace the disruption   3 Act on it     │
│ (each with a small real screenshot crop, not an icon)          │
├───────────────────────────────────────────────────────────────┤
│ What you get: likely root cause · impact by hop · teams to     │
│ notify · fix checklist you can paste into a ticket             │
│ (shown as one real example report excerpt, not feature cards) │
├───────────────────────────────────────────────────────────────┤
│ How it's built: TypeScript · Express · Prisma/MySQL · React    │
│ Flow · tests in CI — link to GitHub and the architecture docs │
└───────────────────────────────────────────────────────────────┘
```

Left-aligned text column (max ~60ch) with the live map taking the full width beneath it on mobile and to the right on wide screens.

### App (workspace)

```
┌──────┬────────────────────────────────────────────┬──────────────┐
│ rail │  Disruption notice bar (only in incidents)  │              │
│      ├────────────────────────────────────────────┤  Detail      │
│ Map  │                                            │  drawer      │
│ Inci-│          transit-style service map         │  (service,   │
│ dent │      (domain lines, station nodes, legend) │  incident    │
│ Hlth │                                            │  report,     │
│ Impt │                                            │  what-if)    │
│      │  [mode switch: Map · Incident · Health]    │              │
└──────┴────────────────────────────────────────────┴──────────────┘
```

- Left rail: workspace switcher and the four views (Map, Incident, Health, Import). Labels, not icons alone.
- The map is always the centre; panels never cover it entirely.
- Incident mode adds a **disruption notice bar** at the top (red left edge, plain sentence: "PaymentsDB is down. 4 services affected. Severity high."), and the drawer shows the report with downloads.

### Responsive tiers (decision B40)

Four tiers: **< 640px** (on-call glance, phone), **640–1024px** (`md:`), **> 1024px** (`lg:`, today's baseline layout), **1440px+** (`xl:`/`2xl:`). Only `sm:`/`lg:` exist today (24/6 uses); `md:`/`xl:`/`2xl:` are added where a real gap exists, not uniformly.

| Screen | < 640px | 640–1024px (`md:`) | > 1024px (`lg:`, today) | 1440px+ (`xl:`/`2xl:`) |
|---|---|---|---|---|
| AppShell (rail + header) | Icon-only rail (existing), touch targets ≥44px | Rail icon+label | Rail as-is | Max-width content wrapper |
| Landing | Single column (existing) | Hero text+map side-by-side earlier than today's `lg:` | Unchanged | `max-w-5xl` wrapper (existing) |
| Dashboard | Workspace cards + KPI tiles stack 1-up | Workspace cards 2-up; KPI tiles 2-up | KPI tiles 4-up | Wider max-width, same proportions |
| Map | Side panels become a bottom sheet (`Modal variant="sheet"`); canvas gets a scrollable list fallback behind a "Show graph" toggle | Side panels collapse into a drawer (`Modal variant="drawer"`, existing) | Graph + always-visible side panel (today) | Wider canvas; sticky side panel |
| Incident | Single column: picker → graph → results | Two columns: graph left, results aside | Unchanged | Wider canvas |
| Health dashboard | KPI tiles + tables 1-up; charts full-width below their table | SPOF/risk pair 2-up (`md:`, tightened from today's `lg:`); charts beside their table where width allows | 2-column layout, charts alongside (today) | KPI tiles 4-up |
| Import | Form stacks full-width (existing) | Minor only | Unchanged | Unchanged |
| Login/Register/Account | Centred single-column form (existing) | — | — | — |

Screenshots extend from 375/light/dark to **375 / 768 / 1440 × light / dark** for every view.

## 5. Motion

One orchestrated moment per view; everything else answers a user action.

- **Landing hero (plays once on load, ~4s, then stops):** map settles → one station turns red with a single pulse → impact spreads hop by hop (stagger 250ms per hop) → notice slides in. A "Replay" text button; never loops automatically.
- **Incident mode:** same ripple, triggered by the user's action. Root-cause candidates appear in rank order (stagger 80ms).
- **What-if:** the blast radius visibly shrinks from before to after (morph colours back to calm, 400ms).
- Drawers slide 200ms ease-out. No hover animations on cards, no scroll-triggered fade-ins.
- `prefers-reduced-motion`: replace all motion with instant state changes; the landing shows the final frame.
- **Sheet (decision B40):** the mobile bottom-sheet variant of the existing drawer slides up 200ms ease-out, the same duration and curve as the drawer it reuses — a different edge, not a different feel.
- **Charts and KPI counters (decision B40):** chart entrance animation and KPI counter count-up use the 200–250ms "lift" duration, never a per-frame continuous animation; `usePrefersReducedMotion()` is checked from each feature's first commit (Recharts' own `isAnimationActive` defaults to on and must be wired to it explicitly, not left at the library default), and skeleton→content swaps are a single fade, not a staggered reveal.

### 5.1 Interaction vocabulary (borrowed from resourcehive.dev)

Measured from the live site; we borrow **how it moves**, not how it looks (its dark theme, Geist font and italic-serif accent word are its identity, and the italic accent word is a generic tell to avoid).

| Interaction | Spec for SPIDR | Where |
|---|---|---|
| One signature easing | `cubic-bezier(0.2, 0.8, 0.2, 1)` (fast start, soft landing) for all UI motion; durations 150ms (colour/border), 200–250ms (lift, drawers), 500ms (one-off entrance) | Everywhere |
| Hover lift | `translateY(-2px)` + slightly stronger border/shadow, 200ms; only on things that are clickable | Workspace cards, "how it works" steps, recommendation items |
| Press feedback | `scale(0.97)` for 100ms on buttons and cards | All buttons |
| Preview fan-out | A card shows 2–3 stacked screenshot crops peeking from its bottom edge; on hover they fan out (small rotate + rise, 600ms) | Landing "How an incident goes" steps; dashboard workspace cards showing a mini map of that workspace |
| Command palette | `Ctrl/⌘+K` opens search: jump to a service, workspace or view, or run actions ("Fail PaymentsDB", "Open health report", "Import services") | App-wide |
| Single page entrance | One 500ms fade/settle of the page content on first load — not per section, never on scroll | Landing, dashboard |
| Live pulse | A soft 2s pulse on a small dot to mean "live / active incident" — never on decorative elements | Disruption notice, failed station |
| Theme toggle | Follows system appearance by default, with a toggle in the header; dark mode uses the same tokens mapped to dark surfaces (Ink → `#E8EDF2` text on `#121821` surfaces), domain/impact colours unchanged | Header |

## 6. Copy rules

- Speak about the user's world: "services", "teams", "what's down", "notify" — not "nodes", "edges", "BFS", except in the engineering section.
- Buttons name the action: "Run this incident in the demo", "Download report", "Simulate this fix", "Import services".
- Empty states invite action: "No services yet. Import a docker-compose.yml or add your first service."
- Errors say what happened and how to fix it, e.g. "Line 14: `payments` depends on `paymnt-db`, which isn't defined."
- Root cause always says **likely** and shows its evidence.

## 7. Review against generic defaults

Checked against what a generic tool page would produce:

- Borrowed ResourceHive's interaction feel (crisp easing, lift, fan-out previews, ⌘K) but not its visual identity — a near-black theme with an italic-serif accent word would make SPIDR look like a copy of it and like a generated page.
- Rejected a dark "control room" theme with a neon accent — the obvious choice for incident tools, and a common generated look. Calm light map + red only for disruption tells the story better.
- Rejected a hero with a big stat and gradient; the hero is a **live, self-explaining demo** of the product's one job.
- Rejected identical feature cards; the "what you get" section shows a **real report excerpt** instead.
- Numbered steps are used only for the incident flow, because it is a real sequence.
- Boldness is spent in one place — the disruption spreading across a calm map. Everything else is quiet.

## 8. Logo

- `frontend/public/spidr-mark.svg` (light backgrounds), `spidr-mark-dark.svg` (dark backgrounds), `favicon.svg` (simplified for 16–32px).
- Meaning: two dependency lines (domain colours) converge on a service; its failure ripples outward — the blast radius.
- Wordmark: "SPIDR" set in Overpass 800, Ink, next to the mark, rendered as HTML text (not baked into the SVG). Minimum mark size 20px; clear space = half the mark width.
