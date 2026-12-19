# SPIDR — Design Enhancement Plan

**Status:** Approved, 2026-12-20.

**Scope:** Responsive layout tiers, bottom/side sheets, Recharts-based charts, KPI tiles, skeleton loaders, toasts, and motion/command-palette polish, across the Dashboard, Map, Incident, Health dashboard and Import screens.

**Decisions:** `docs/architecture/08-decision-log.md` — B40 (the approval: dependency pin, scope exclusions, testing approach, git workflow) and B41 (chart colour/border contrast policy).

All numbers below (contrast ratios, bundle sizes, package versions) are computed or checked against the real repository, not assumed.

---

## 1. Scope: included and excluded

### Included, with reasons

- **Responsive tiers (`md:`/`xl:`/`2xl:`)** — a real gap: only 24 `sm:` and 6 `lg:` uses exist today (confirmed by grep). Low risk, since it extends an existing pattern rather than replacing one.
- **Sheets on mobile** — `Modal.tsx` already has a `variant="drawer"` (decision B35, used by `ServiceDetailDrawer`) with its focus-trap/Escape/backdrop logic already built and tested. A new `variant="sheet"` (slides up from the bottom, same underlying component) reuses that primitive rather than adding a parallel one.
- **Recharts** — there is no chart library today; this fills a real gap. React 19 is in its peer-dependency range (`^19.0.0`, confirmed via `npm view recharts peerDependencies`).
- **KPI tiles** — pure tokens plus existing card styling (`rounded-panel border-rule bg-surface`), zero new dependency.
- **Skeleton loaders** — a real gap: 5 pages currently render literal `"Loading..."` text (confirmed by grep). Pure CSS, zero new dependency.
- **Toasts** — hand-built, reusing the `role="status"`/`aria-live` pattern `DisruptionNoticeBar` already uses, not a toast library.
- **Motion polish** (KPI counters, drawer/sheet transitions, skeleton→content fade) — `lib/motionConfig.ts` and the incident ripple's staging already establish the pattern being extended; this finishes an established mechanism rather than introducing new infrastructure.
- **Sticky "current incident" bar** — `DisruptionNoticeBar` already exists and is already used this way in `IncidentPage`; it is extended (stays visible when navigating to Map/Health mid-incident) rather than duplicated.
- **Command palette polish** — a light touch, since it was redesign-reviewed in M16 (uppercase→sentence-case fix).

### Excluded, with reasons

- **Filter chips above SPOF/risk tables** — the real/demo dataset is 14 services; a filter UI for a list that fits on one screen is the "unnecessary complexity" CLAUDE.md §4 warns against. Deferred until a workspace is large enough to need it.
- **shadcn/ui, beUI, BoardUI, Arc, Kobra, Bencho as installed packages** — SPIDR already has roughly 30 hand-built, WCAG-audited, tested components (`Button`, `Modal`, the accessible dropdown-menu pattern in `WorkspaceActionBar`/`DownloadMenu`). Installing any of these wholesale would create a second, parallel design system. They are used only as visual reference, per the design brief's own "re-implement, don't copy" wording — no package from this list is installed, not even via the shadcn CLI, since `npx shadcn add <component>` silently adds that component's own Radix dependency (e.g. Tabs → `@radix-ui/react-tabs`, Tooltip → `@radix-ui/react-tooltip`) without a separate approval step. A specific Radix primitive (most likely Tooltip, if a plain `title` attribute isn't enough for a chart hover) may be proposed and approved separately later, named explicitly, not bundled into this blanket scope.
- **Liquid Glass UI** — the design brief already flags the contrast/performance risk, and `LandingHeroMap.tsx` is a lean, zero-dependency hand-coded SVG (no reactflow/dagre in the landing bundle, decision B32). This stays an optional, easily-reverted last experiment, not a planned milestone step, contingent on a passing before/after Lighthouse/contrast check on that one component.
- **Lighthouse ≥90 as a CI gate** — run manually per milestone and reported honestly in the handoff doc, rather than adding a `lighthouse-ci`-type package or workflow step. New CI infrastructure requires justification first (CLAUDE.md §13); a manually-run, honestly-reported number satisfies the underlying intent without it.

## 2. Dependency

| Package | Exact version | Reason |
|---|---|---|
| `recharts` | `3.11.3` (exact pin, no caret) | The only chart-library gap; peer-deps confirmed compatible with React `^19.0.0`; nothing today conflicts with it. |

No other new runtime dependency is required: sheets, KPI tiles, skeletons, toasts, and motion/command-palette polish are all buildable with what is already installed (`motion`, Tailwind, `lucide-react`). `recharts` is installed only in the milestone step that integrates charts (§6, step 6), not earlier.

`rollup-plugin-visualizer`, used once already (M16) to confirm bundle-chunk composition, is approved for a given use only when explicitly requested at that time, and is removed immediately after use — it is never a standing dependency.

A specific Radix primitive, if one turns out to be genuinely needed for a new interaction pattern (most likely: Tooltip), is named and proposed separately, with its own reason, rather than pre-approved here.

## 3. Per-screen breakpoint changes

| Screen | < 640px (on-call glance) | 640–1024px (`md:`) | > 1024px (`lg:`) | 1440px+ (`xl:`/`2xl:`) |
|---|---|---|---|---|
| **AppShell (nav rail + header)** | Already icon-only rail (existing `sm:w-56` pattern) — no structural change; touch targets audited at ≥44px (`min-h-11` already used throughout). | Rail stays icon+label. | Rail stays as-is. | Max-width wrapper added around page content so text/panels don't stretch edge-to-edge on very wide screens. |
| **Landing** | Already single-column (`grid-cols-1 lg:grid-cols-2`); no structural change, re-screenshot only. | `md:grid-cols-2` lands hero text+map side-by-side earlier than today's `lg:`. | Unchanged. | Existing `max-w-5xl` wrapper likely sufficient; rechecked at 1440 in screenshots before any change. |
| **Dashboard** | Workspace cards stack 1-column (today's default). KPI tiles (new) stack full-width. | `md:grid-cols-2` for workspace cards (tightened from today's `sm:grid-cols-2`). KPI tiles become a 2-up row. | KPI tile row goes 4-up. | Wider max-width, same proportions. |
| **Map (WorkspacePage + GraphCanvas)** | Focus-mode/path-finder/blast-radius panels become a bottom sheet (`Modal variant="sheet"`), triggered by a toolbar button; the graph canvas gains a list fallback (plain scrollable list of services and their domain) behind a "Show graph" control — the existing pinch-zoom (React Flow's own touch handling) stays available. | Side panels collapse into a drawer (`Modal variant="drawer"`, already built) instead of the current always-visible side column. | Current layout: graph plus always-visible side panel, as today. | Canvas gets more width via the new max-width wrapper; side panel can be sticky. |
| **Incident** | Single column: picker → graph (simplified/list fallback) → results, stacked; `DisruptionNoticeBar` stays sticky under the header (already does). | Two columns: graph left, results aside right (today stacked full-width; this tightens it to use the available space). | Unchanged from today. | Wider canvas. |
| **Health dashboard** | KPI tiles and SPOF/risk tables stack 1-column; charts (new) render below their matching table, full-width; cycles/longest-chain/ownership-gaps stay single-column lists (already are). | `md:grid-cols-2` for the SPOF/risk pair (tightened from today's `lg:grid-cols-2`); charts sit beside their table where width allows. | Current 2-column layout, charts added alongside. | KPI tile row 4-up; sticky filter/summary bar reserved above the tables if filter chips are ever added later. |
| **Import** | Form fields and the preview/error list stack full-width (already does). | Minor only. | Unchanged. | Unchanged. |
| **Login/Register/Account** | Already simple, centred, single-column forms; re-screenshot to confirm. | — | — | — |

The screenshot set extends to **375 / 768 / 1440 × light / dark** for every view (currently 375/light/dark only).

## 4. Charts: placement and token mapping

Real contrast ratios were computed for every candidate chart colour against all four backgrounds (light/dark × Surface/Paper), using the relative-luminance method already used for B36–B39.

| Colour | Light Surface | Light Paper | Dark Surface | Dark Paper |
|---|---|---|---|---|
| `--color-disruption` `#d3302f` | 4.96 | 4.58 | 3.23 | 3.59 |
| `--color-impact` `#ee7a1e` | **2.82 ✗** | **2.61 ✗** | 5.68 | 6.31 |
| `--color-impact-soft` `#f6b27c` | **1.81 ✗** | **1.67 ✗** | 8.83 | 9.83 |
| `--color-domain-1` `#1f6fb2` | 5.28 | 4.88 | 3.03 | 3.37 |
| `--color-domain-2` `#e8a317` | **2.17 ✗** | **2.00 ✗** | 7.39 | 8.22 |
| `--color-domain-3` `#1e9e62` | 3.43 | 3.17 | 4.67 | 5.20 |
| `--color-domain-4` `#7a4fb5` | 5.81 | 5.36 | **2.76 ✗** | 3.07 |
| `--color-domain-5` `#0f8c8c` | 4.08 | 3.76 | 3.93 | 4.37 |
| `--color-domain-6` `#b5527a` | 4.72 | 4.35 | 3.40 | 3.78 |

(WCAG 1.4.11 floor for a graphical object is 3:1; ✗ marks a failure.) Impact, Impact-soft and Domain-2 fail outright in light mode as an unbordered flat fill; Domain-4 fails in dark mode — the same flat-fill-vs-page failure mode B37 already found and fixed once on `Button`.

**Policy (decision B41):** every chart bar/area gets an explicit `stroke` in a colour that clears 3:1 on its own, reusing the technique `StationNode.tsx` already uses (a 2px border carries the 1.4.11 requirement, not the fill alone). Gridlines (`--color-rule`) are exempt as pure decoration. No chart places text/labels directly on top of a colour fill (labels live in the axis, tooltip, or the always-present data table) — this avoids the `white-on-impact` (2.82, fails) and `ink-on-impact-soft-in-dark-mode` (1.54, fails) cases entirely.

| Chart | Where | Series colour(s) | Border/stroke |
|---|---|---|---|
| SPOF ranking (horizontal bar) | Health dashboard, beside the existing table | `--color-domain-1` (a neutral size metric, not a failure) | darkened Domain-1, bordered |
| Risk score distribution (histogram) | Health dashboard | `--color-disruption` (a failure-adjacent metric; passes 3:1 in all four backgrounds already) | thin disruption-80%-black border, matching `StationNode`'s `root` status |
| Blast-radius size per service (bar) | Health dashboard, or Incident side panel | `--color-impact` | bordered (disruption-coloured 2px stroke) — required in light mode per the table above |
| What-if before/after (paired bars) | `WhatIfPanel` | "before" = a neutral, `--color-rule`-adjacent fill with ink text; "after" = `--color-disruption` if worse, `--color-domain-3` (green, passes everywhere) if improved | neutral bars need no border; disruption/domain-3 bars get the same border rule |
| Dependency depth / longest chain | Health dashboard | Not a Recharts chart — a hand-coded step SVG (the same technique as `LandingHeroMap.tsx`), since it is an ordered chain, not x/y data; this keeps it on the zero-extra-render-cost side of the existing graph-vs-panel performance split (B27). |

Every chart keeps the existing table as its accessible fallback, so a colour error found later is a contrast fix, not an accessibility regression.

**Text in a status colour.** The 3:1 table above governs graphical objects only. Any text in a status colour — tooltip values, axis labels, legend labels, KPI deltas — must separately meet the 4.5:1 text floor; the two floors can diverge for the same colour. Disruption as text on dark Surface measures 3.23:1: sufficient for a bar border, insufficient for text. Chart text in a status colour therefore uses a token already proven to clear 4.5:1 in both themes (`--color-alert`, `--color-ink`, `--color-slate`) rather than a raw Impact/Domain token directly on Surface or Paper; where a legend needs to name a status colour, the colour appears as a small bordered swatch (checked against the 3:1 table) next to Ink/Slate text, never as the text colour itself. Both floors, and the resulting token choices, are recorded in `design-brief.md` §3 and decision B41.

## 5. Risks and mitigations

1. **New chart colours silently failing 1.4.11.** Mitigated by the bordered-fill policy above, with contrast recomputed — not assumed — before each chart lands, and logged in the decision log at that point.
2. **Adding `md:`/`xl:`/`2xl:` near existing `sm:`/`lg:` classes can change current behaviour**, since Tailwind's cascade means a tier inserted between two existing ones can override what previously fell through unprefixed → `sm:` → `lg:`. Mitigated by auditing each of the 24 `sm:` / 6 `lg:` usages file-by-file as it is touched, not with a blanket find-replace, and by re-running the full Vitest/RTL suite and re-screenshotting all three widths after each file.
3. **Recharts' own SVG output could reintroduce an unbordered-fill failure** at the library level, since its defaults are not aware of SPIDR's tokens or 1.4.11. Mitigated by enforcing the stroke policy per chart at review time, not relying on library defaults.
4. **Lazy-loaded charts must not leak into the landing/login/register bundle.** `App.tsx`'s existing lazy split keeps those three pages free of `reactflow`/`dagre`/`motion`. Mitigated by keeping `recharts` imports inside `HealthDashboardPage`'s (and any new print view's) own lazy chunk only, verified with the same chunk-inspection technique used in M16 (a temporary `rollup-plugin-visualizer` install, approved and removed per use) before and after.
5. **Reduced-motion compliance for new animations.** Recharts components default their own transitions to on (`isAnimationActive`). Mitigated by wiring every chart/KPI-counter animation to the existing `usePrefersReducedMotion()` hook from the first commit that adds it.
6. **Adapting code (not just visual ideas) from beUI/BoardUI/etc. risks importing a different token or focus-management convention.** Mitigated by treating every named source as visual reference only; any component actually adapted from one is re-implemented against SPIDR's existing patterns (the `role="menu"` keyboard-nav convention already in `WorkspaceActionBar`/`DownloadMenu`), with its licence recorded in a new `THIRD_PARTY_NOTICES.md`, created only if this is actually needed.

## 6. Milestone breakdown

Small, PR-sized steps, one branch and pull request per step, each ending in a typecheck/lint/tests/build run with real output, refreshed screenshots for any touched view, and a Conventional-Commits plan (exact `git add` paths, WHAT/WHY bodies, no trailers, no mention of AI tools or reviews). Every git operation — branch, commit, push, PR — is performed by the project owner, not by Claude. Each step begins only once the prior step is reviewed and explicitly approved to proceed.

1. **`design/enhancement-docs`** — docs only: this plan, the design-brief.md additions (§3/§4/§5), and the decision-log entries (B40/B41). Reviewable independently of any implementation.
2. **`design/responsive-foundation`** — `AppShell` and page-level layout breakpoint audit (adds `md:`, retightens `lg:` tiers to `md:` where listed above), new `Modal variant="sheet"`. Screenshot script extended to 768/1440. No new component, no new dependency — the lowest-risk step, and the one every later step builds inside.
3. **`design/kpi-tiles`** — Dashboard and Health KPI tiles. Token-only, no dependency.
4. **`design/skeleton-loaders`** — replaces the 5 `"Loading..."` call sites. Token-only, no dependency.
5. **`design/toasts`** — import/clone/invite toasts, hand-built on the existing `aria-live` pattern. No dependency.
6. **`design/charts-health`** — `recharts` installed; SPOF bar and blast-radius bar charts, reusing data `HealthDashboardPage` already fetches. Each chart ships with its border-policy contrast check and its existing table kept as the accessible fallback.
7. **`design/charts-whatif`** — risk histogram and the what-if before/after chart, extending `WhatIfPanel`.
8. **`design/dependency-depth-visual`** — hand-coded SVG step visual, not Recharts (§4).
9. **`design/motion-polish`** — KPI counters, drawer/sheet transition timing audited against 150–250ms ease-out, skeleton→content fade, and a reduced-motion check on every animation added in steps 3–8.
10. **`design/command-palette-polish`** — cosmetic-only, last, since the palette was already touched in M16.
11. **`design/closeout`** — manual Lighthouse run on Landing and Dashboard, reported honestly and not gated; a real before/after bundle-size report (§7); a full screenshot refresh across every new breakpoint and theme; `THIRD_PARTY_NOTICES.md` if anything was adapted from a named source; final decision-log entries.

## 7. Baseline bundle sizes (before implementation)

Production build at the time this plan was approved:

| Chunk | Raw | Gzip |
|---|---|---|
| `index-*.js` (entry: landing/login/register/dashboard/account) | 444.11 kB | 148.50 kB |
| `GraphCanvas-*.js` (reactflow + dagre, lazy) | 198.59 kB | 65.20 kB |

The closeout step (§6, step 11) reports before/after sizes against these two chunks plus the Health page's own lazy chunk and any print-view chunk that imports `recharts`, since those are the chunks this scope's new dependency can actually affect.

## 8. Testing

Each chart component gets two tests: (a) an assertion that its existing data table/summary renders the same underlying data passed to the chart — the accessible fallback, proven to reflect the chart's data rather than merely existing alongside it; and (b) a render smoke test that gives Recharts' `ResponsiveContainer` an explicit, fixed `width`/`height` in the test itself, since jsdom reports a 0×0 layout box and `ResponsiveContainer` silently skips its children without one. No new mocking library is introduced — a fixed-size wrapper in the test file is sufficient and keeps the test exercising Recharts' real render path.
