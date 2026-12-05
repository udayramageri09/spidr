# SPIDR

**S**ervice **P**ipeline **I**nfrastructure **D**ependency and **R**isk — an infrastructure dependency mapping and blast-radius analysis platform.

SPIDR lets engineering teams model their services and infrastructure as a dependency graph, visualize the resulting topology, manage who owns what, and — most importantly — answer the question *"if this service goes down, what else breaks?"* before it actually happens.

> **AI-assisted project.** The implementation in this repository was written by Claude (Anthropic), working from an architecture and roadmap the project owner designed and approved. The owner reviewed every diff, ran the app, and made every Git commit and push. See `CLAUDE.md` §16 and `docs/architecture/08-decision-log.md` (decision A8) for how that division of labor was decided, and `docs/learning/` for the owner's own explanations of how each feature works. Nothing here claims to be hand-written code the owner typed themselves.

---

## Credit

SPIDR is based on [`MSAdithya45/Service-Dependency-Mapping-Impact-Analysis`](https://github.com/MSAdithya45/Service-Dependency-Mapping-Impact-Analysis), used with the original author's explicit permission to reuse and independently develop in this separate repository. The original author is not a contributor to this repository and is not credited as a co-author of any commit here, per that permission's terms.

SPIDR is an independent redevelopment, not a fork: every file was reviewed against the original during a line-by-line audit (`docs/ORIGINAL_SOURCE_AUDIT.md`), and the target architecture (`docs/architecture/`) deliberately keeps what the original got right (the dependency schema's direction, the self-dependency/duplicate-edge validation, the Dagre+React Flow graph approach) and rebuilds what it got wrong — most importantly, the original's blast-radius traversal almost certainly walked the dependency graph in the wrong direction, and it had no consistent authorization layer, no migrations, no tests, and no CI. Full detail: `docs/ORIGINAL_SOURCE_AUDIT.md` and `docs/architecture/01-source-reuse-assessment.md`.

---

## What SPIDR does

- **Workspaces** — personal or team, with role-based membership (owner, domain lead, developer) and invite codes for both joining a workspace and becoming a domain's lead.
- **Domains and services** — organize services into domains, each with its own lead; track basic service metadata and status.
- **Dependency graph** — draw directed edges between services (`A → B` means *A depends on B*) and view the whole workspace as an interactive, auto-laid-out graph (React Flow + Dagre).
- **Blast-radius analysis** — pick a service and ask "what's impacted if this fails?" SPIDR does a reverse-BFS over the dependency graph from the failing service, returning every transitively-affected service with its hop depth, the exact paths that connect it, and a severity rating (LOW/MEDIUM/HIGH/CRITICAL) based on how much of the workspace is affected.
- **Workspace cloning** — copy a team workspace (its domains, services, and dependencies) into your own personal workspace as an independent sandbox.

---

## Architecture

```mermaid
flowchart LR
    subgraph Client
        FE["React + TS + Vite\nReact Flow / Dagre graph\nTailwind CSS"]
    end

    subgraph Server["backend (Express + TypeScript)"]
        MW["authenticate / authz middleware"]
        MOD["modules/*\n(auth, workspaces, domains,\nservices, dependencies, invites,\nmembership, impact-analysis)"]
        GRAPH["graph/*\n(pure, dependency-free:\nadjacency + reverse-BFS)"]
        PRISMA["Prisma Client"]
    end

    DB[("MySQL 8.4")]

    FE -- "JWT bearer, REST /api/*" --> MW
    MW --> MOD
    MOD -- "loads services + dependencies" --> GRAPH
    GRAPH -- "pure BlastRadiusResult" --> MOD
    MOD --> PRISMA --> DB
```

Every workspace-scoped route goes through a single authorization primitive (`authz/getWorkspaceRoles` + `authz/requireWorkspaceRole`) before touching any data — this is the structural fix for the original project's most serious finding, where several endpoints had no membership check at all. The blast-radius algorithm (`backend/src/graph/`) has zero Prisma or Express imports; it is unit-tested entirely with plain data, independent of the database and HTTP layer, and only ever called from `modules/impact-analysis/service.ts`.

Full design detail: `docs/architecture/02-system-architecture.md` (structure and request lifecycle), `docs/architecture/05-graph-algorithm-spec.md` (the graph algorithm, with worked examples), `docs/architecture/06-security-architecture.md` (auth/authz), `docs/architecture/03-database-design.md` (schema).

**Stack:** React, TypeScript, Vite, Tailwind CSS, React Flow, Dagre, Axios, React Router on the frontend; Node.js, Express 5, TypeScript, Prisma ORM, MySQL, JWT, bcrypt on the backend; Vitest, Supertest, React Testing Library, and Playwright for tests; Docker, Docker Compose, and GitHub Actions for DevOps.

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
npm run test:e2e            # Playwright: full team-lifecycle journey, real backend + frontend + DB
```

Integration and E2E tests run against a real, throwaway MySQL database (`spidr_test`), never mocks — several of the original project's confirmed bugs were exactly the class of authorization/query bug a mocked database would never catch. See `docs/architecture/07-testing-strategy.md`.

CI (`.github/workflows/ci.yml`) runs the same gates — install, lint, typecheck, unit tests, `prisma migrate deploy` against a throwaway MySQL service container, integration tests, production build — for both packages on every push and pull request, followed by the Playwright E2E job. CI validates; it does not deploy.

---

## Status

All 11 planned milestones are complete — see `docs/IMPLEMENTATION_TRACKER.md` for the full per-milestone breakdown (what was built, what was tested, and what each milestone's gates actually reported).

**Known issues**, carried forward and tracked in the tracker:

1. `npm audit` reports 4 high-severity findings in `deepmerge-ts`/`effect`, transitive **dev-only** dependencies of Prisma's CLI tooling (not reachable from the running application). Fixing this needs a `prisma@7` upgrade, which is a breaking change not undertaken mid-build; it's the owner's call when to schedule it.
2. React Flow (v11) logs its own `#002` console warning once per `GraphCanvas` mount under React StrictMode — confirmed (see `docs/learning/09-workspace-cloning.md` and `10-frontend-pages-and-accessibility.md`) to be v11's own double-invocation false positive, not a real unstable prop. Upstream `@xyflow/react` v12 fixed this; migrating is future scope, not a defect to chase now.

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

## Learning notes

Every milestone has a companion write-up in `docs/learning/` explaining the problem it solves, the concepts behind it, and how it was implemented and tested — written so the project owner can explain and defend any part of this codebase in a technical interview, consistent with `CLAUDE.md` §15.
