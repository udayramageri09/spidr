# <img src="frontend/public/spidr-mark.svg" width="28" height="28" alt="" align="center"> SPIDR

**S**ervice **P**ipeline **I**nfrastructure **D**ependency and **R**isk — map your service dependencies, see the blast radius before an outage does, and find out who caused it after one starts.

<!-- TODO: record and embed a short demo GIF here (landing page -> try the demo -> incident mode ripple -> health dashboard) -->

### Screenshots

Light and dark theme, desktop and 375px mobile — `docs/design/screenshots/` has the full set (landing, dashboard, map, incident mode, health dashboard, command palette). A few from the desktop/light pass:

| Landing | Map | Incident mode |
|---|---|---|
| ![Landing page](docs/design/screenshots/landing-light.png) | ![Workspace map](docs/design/screenshots/map-light.png) | ![Incident mode](docs/design/screenshots/incident-dark.png) |

> **AI-assisted project.** The implementation in this repository was written by Claude (Anthropic), working from an architecture and roadmap the project owner designed and approved. The owner reviewed every diff, ran the app, and made every Git commit and push. See `CLAUDE.md` §16 and `docs/architecture/08-decision-log.md` (decision A8) for how that division of labor was decided, and `docs/learning/` for the owner's own explanations of how each feature works. Nothing here claims to be hand-written code the owner typed themselves.

---

## Credit

SPIDR is based on [`MSAdithya45/Service-Dependency-Mapping-Impact-Analysis`](https://github.com/MSAdithya45/Service-Dependency-Mapping-Impact-Analysis), used with the original author's explicit permission to reuse and independently develop in this separate repository. The original author is not a contributor to this repository and is not credited as a co-author of any commit here, per that permission's terms.

SPIDR is an independent redevelopment, not a fork: every file was reviewed against the original during a line-by-line audit (`docs/ORIGINAL_SOURCE_AUDIT.md`), and the target architecture (`docs/architecture/`) deliberately keeps what the original got right (the dependency schema's direction, the self-dependency/duplicate-edge validation, the Dagre+React Flow graph approach) and rebuilds what it got wrong — most importantly, the original's blast-radius traversal almost certainly walked the dependency graph in the wrong direction, and it had no consistent authorization layer, no migrations, no tests, and no CI. Full detail: `docs/ORIGINAL_SOURCE_AUDIT.md` and `docs/architecture/01-source-reuse-assessment.md`.

---

## What SPIDR does

- **Try it with zero setup** — a public landing page with a one-click "Try the demo" button provisions a disposable, pre-populated workspace (a real e-commerce or ride-hailing-style graph, cycle and single-point-of-failure included) for 2 hours, no registration required.
- **Workspaces** — personal or team, with role-based membership (owner, domain lead, developer) and invite codes for both joining a workspace and becoming a domain's lead. A developer can leave a team workspace themselves; an owner must delete it instead, and a domain lead must hand off their domain first.
- **Domains and services** — organize services into domains, each with its own lead; hand a domain's lead role to another current workspace member at any time; track service metadata (type, tier, on-call contact, description, repo URL) and status.
- **Account settings** — change your own password at any time; it's verified against your current one, and every other signed-in session is immediately signed out.
- **Dependency graph** — draw directed edges between services (`A → B` means *A depends on B*) and view the whole workspace as an interactive, auto-laid-out graph (React Flow + Dagre), tinted by domain, with focus mode and a path finder.
- **Blast-radius analysis** — pick a service and ask "what's impacted if this fails?" SPIDR does a reverse-BFS over the dependency graph from the failing service, returning every transitively-affected service with its hop depth, the exact paths that connect it, and a severity rating (LOW/MEDIUM/HIGH/CRITICAL) based on how much of the workspace is affected.
- **Incident mode** — select one or more services that are *actually* failing right now, and SPIDR animates the blast radius spreading hop-by-hop, ranks the most likely root cause with a confidence level and its supporting evidence (explicitly hedged when the signal is ambiguous), lists who to notify, and gives you a downloadable incident report (Markdown/JSON/CSV/PDF) with a ready-made remediation checklist.
- **Health dashboard** — a standing view of structural risk independent of any live incident: the most critical/highest-risk services, every dependency cycle, the longest dependency chain, and services with no on-call owner.
- **What-if simulation** — try a suggested fix (add a replica, break a cycle) against an in-memory copy of the graph and see the before/after impact, without touching real data.
- **Change-safety checks** — before you save a new dependency, see an inline advisory on whether it introduces a cycle or grows the workspace's largest blast radius (the backend's own validation is still the real authority).
- **Change history** — every service/dependency edit is recorded in a per-workspace activity log, viewable workspace-wide or filtered to one service.
- **Services-as-code** — import a YAML manifest or a `docker-compose.yml` to bulk-create domains/services/dependencies (with line-numbered validation errors before anything is written), or export a workspace back out to YAML.
- **Workspace cloning** — copy a team workspace (its domains, services, and dependencies) into your own personal workspace as an independent sandbox.

---

## Architecture

```mermaid
flowchart LR
    subgraph Client
        FE["React + TS + Vite\nLanding / Incident / Health /\nWorkspace pages\nReact Flow + Dagre graph\nmotion animation, Tailwind CSS"]
    end

    subgraph Server["backend (Express + TypeScript)"]
        MW["authenticate / authz middleware"]
        MOD["modules/*\n(auth, workspaces, domains,\nservices, dependencies, invites,\nmembership, impact-analysis,\nactivity, demo, servicesAsCode,\nanalysis)"]
        GRAPH["graph/*\n(pure, dependency-free:\nadjacency, reverse-BFS,\nmulti-source BFS, root-cause,\nSCC/cycles, condensation,\ncriticality, path finder)"]
        REC["recommendations/*\n(pure, finding -> guidance)"]
        PRISMA["Prisma Client"]
    end

    DB[("MySQL 8.4")]

    FE -- "JWT bearer, REST /api/*" --> MW
    MW --> MOD
    MOD -- "loads services + dependencies" --> GRAPH
    GRAPH -- "pure graph results" --> MOD
    MOD -- "findings" --> REC
    REC -- "recommendations" --> MOD
    MOD --> PRISMA --> DB
```

Every workspace-scoped route goes through a single authorization primitive (`authz/getWorkspaceRoles` + `authz/requireWorkspaceRole`) before touching any data — this is the structural fix for the original project's most serious finding, where several endpoints had no membership check at all. The graph algorithms (`backend/src/graph/`) and the recommendations engine (`backend/src/recommendations/`) have zero Prisma or Express imports; both are unit-tested entirely with plain data, independent of the database and HTTP layer, and are only ever composed together by `modules/analysis/` (incident analysis, health reports, what-if/change-safety simulation) and `modules/impact-analysis/` (the original blast-radius report).

Full design detail: `docs/architecture/02-system-architecture.md` (structure and request lifecycle), `docs/architecture/05-graph-algorithm-spec.md` (the original blast-radius algorithm, with worked examples), `docs/architecture/10-analysis-spec.md` (the full analysis engine — multi-source impact, root-cause inference, cycles, risk, what-if), `docs/architecture/06-security-architecture.md` (auth/authz), `docs/architecture/03-database-design.md` (schema), `docs/architecture/09-services-as-code.md` (the import/export YAML schema).

**Stack:** React, TypeScript, Vite, Tailwind CSS, React Flow, Dagre, `motion`, Axios, React Router on the frontend; Node.js, Express 5, TypeScript, Prisma ORM, MySQL, JWT, bcrypt on the backend; Vitest, Supertest, React Testing Library, and Playwright for tests; Docker, Docker Compose, and GitHub Actions for DevOps.

---

## Run it with Docker

Requires Docker and Docker Compose only — no local Node.js or MySQL install needed.

```bash
cp .env.example .env
# then edit .env: set a real JWT_SECRET (32+ random characters) at minimum
docker compose up --build
```

This builds and starts four containers: `mysql` (with a healthcheck), a one-shot `migrate` step that runs `prisma migrate deploy` against it, `backend` (waits for MySQL to be healthy *and* for `migrate` to exit successfully before starting), and `frontend` (nginx serving the production Vite build). Once everything is up:

- Frontend: http://localhost:5173 (or `FRONTEND_PORT` if you changed it)
- Backend health check: http://localhost:4000/health (or `BACKEND_PORT`)

See `docs/DEPLOYMENT.md` for every environment variable, what each container depends on, and rollback notes.

---

## Run it locally (without Docker)

Requires Node.js 24+ and a MySQL 8.4 instance (the `docker compose up` command above, without `--build`, will start just the bundled MySQL container if you only want the database containerized).

```bash
# Backend
cd backend
cp .env.example .env   # edit DATABASE_URL/JWT_SECRET to match your MySQL instance
npm install
npm run prisma:migrate:deploy
npm run dev             # http://localhost:4000

# Frontend (separate terminal)
cd frontend
npm install
npm run dev              # http://localhost:5173
```

---

## Tests

```bash
# Backend
cd backend
npm run test:unit          # pure functions: graph/, authz/, validators
npm run test:integration   # full request -> middleware -> service -> real MySQL

# Frontend
cd frontend
npm run test                # component tests (Vitest + React Testing Library)
npm run test:e2e            # Playwright: team-lifecycle + incident-flow journeys, real backend + frontend + DB
```

Integration and E2E tests run against a real, throwaway MySQL database (`spidr_test`), never mocks — several of the original project's confirmed bugs were exactly the class of authorization/query bug a mocked database would never catch. See `docs/architecture/07-testing-strategy.md`.

CI (`.github/workflows/ci.yml`) runs the same gates — install, lint, typecheck, unit tests, `prisma migrate deploy` against a throwaway MySQL service container, integration tests, production build — for both packages on every push and pull request, followed by the Playwright E2E job. CI validates; it does not deploy.

---

## Status

All 17 planned milestones (M0–M16) are complete — see `docs/IMPLEMENTATION_TRACKER.md` for the full per-milestone breakdown (what was built, what was tested, and what each milestone's gates actually reported).

**Known issues**, carried forward and tracked in the tracker:

1. `npm audit` reports 4 high-severity findings in `deepmerge-ts`/`effect`, transitive **dev-only** dependencies of Prisma's CLI tooling (not reachable from the running application). Fixing this needs a `prisma@7` upgrade, which is a breaking change not undertaken mid-build; it's the owner's call when to schedule it.
2. React Flow (v11) logs its own `#002` console warning once per `GraphCanvas` mount under React StrictMode — confirmed (see `docs/learning/09-workspace-cloning.md` and `10-frontend-pages-and-accessibility.md`) to be v11's own double-invocation false positive, not a real unstable prop. Upstream `@xyflow/react` v12 fixed this; migrating is future scope, not a defect to chase now.
3. 2 non-fatal `react(purity)` oxlint warnings (`HealthPrintView.tsx`, `IncidentPrintView.tsx`) for a `Date()` call used only to print a report-generation timestamp — confirmed safe, not an effects/stale-closure issue; the lint gate itself still exits 0. See `docs/learning/15-experience-and-incident-ui.md`.

**No deployment has been performed.** `docs/DEPLOYMENT.md` documents the Compose-based local/self-hosted path and lists free-tier hosting options, but no live instance of SPIDR exists anywhere outside the owner's own machine.

---

## Project structure

```
backend/   Express + TypeScript API (modules/, authz/, graph/, middleware/, prisma/)
frontend/  React + TypeScript + Vite SPA (pages/, components/, api/, utils/)
docs/      Architecture, roadmap, testing strategy, decision log, learning notes
db/init/   One-shot SQL run by the MySQL container on first boot (creates spidr_test)
```

See `docs/architecture/02-system-architecture.md` §1–2 for the full module-by-module breakdown of both packages.

---

## Engineering highlights

A few decisions worth a second look, each with its own learning note:

- **Root-cause inference is a ranked hypothesis, never a claimed fact.** Candidates are compared on three separate, inspectable numbers (coverage, false positives, depth) in strict lexicographic order — never collapsed into one opaque weighted score — and the UI explicitly surfaces the single-origin ambiguity when the top candidate isn't fully confirmed. [`docs/learning/14-analysis-engine.md`](docs/learning/14-analysis-engine.md), [`docs/learning/15-experience-and-incident-ui.md`](docs/learning/15-experience-and-incident-ui.md).
- **Blast radius and cycle detection walk the graph in opposite directions on purpose.** `A → B` means A depends on B, so "what breaks if B fails" requires reverse adjacency, while "is there a cycle" requires the literal forward adjacency — getting this backwards was the original project's most serious correctness bug. [`docs/architecture/05-graph-algorithm-spec.md`](docs/architecture/05-graph-algorithm-spec.md), [`docs/learning/08-blast-radius-analysis.md`](docs/learning/08-blast-radius-analysis.md).
- **The graph canvas never animates per frame, no matter how large the graph gets.** Every incident-mode effect is staged `setTimeout`-driven state changes consumed as plain CSS transitions; a real animation library (`motion`) is deliberately reserved for small, bounded-count UI chrome where it can't become a scaling liability. [`docs/learning/15-experience-and-incident-ui.md`](docs/learning/15-experience-and-incident-ui.md).
- **PDF export is a browser feature, not new infrastructure.** A dedicated, independently-fetching print route plus `window.print()` avoids adding a headless-rendering or PDF-generation dependency for something every browser already does. [`docs/learning/15-experience-and-incident-ui.md`](docs/learning/15-experience-and-incident-ui.md).
- **A disposable demo workspace with a deliberate cycle and a deliberate single point of failure, cleaned up lazily with no cron job.** [`docs/learning/13-foundation-milestone.md`](docs/learning/13-foundation-milestone.md).
- **Services-as-code import never trusts its own preview.** `apply` re-validates the uploaded document from scratch against current workspace state and writes everything in one transaction — a cached "preview said valid" is never treated as authoritative. [`docs/learning/13-foundation-milestone.md`](docs/learning/13-foundation-milestone.md).
- **One `@theme` override re-skins the whole app for a full visual redesign, with zero per-component edits.** Tailwind v4 compiles every utility to a CSS variable; overriding `slate-*`/`red-*`/`orange-*`'s *values* (once, for light and dark) re-themes every pre-existing `text-slate-900`/`bg-red-600` instance in the app at once. Computing actual WCAG contrast ratios for every token pair (rather than assuming the palette was fine) caught two real failures a visual read-through missed: white text on a button whose background flips to a light color in dark mode, and alert-red text that passes fine as a button fill but fails as small text on a dark background — both fixed with two small, fixed (non-theme-reactive) tokens. [`docs/learning/17-design-system-and-code-splitting.md`](docs/learning/17-design-system-and-code-splitting.md).

---

## Learning notes

Every milestone has a companion write-up in `docs/learning/` explaining the problem it solves, the concepts behind it, and how it was implemented and tested — written so the project owner can explain and defend any part of this codebase in a technical interview, consistent with `CLAUDE.md` §15.
