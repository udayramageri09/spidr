# SPIDR — Target System Architecture (Phase 2.C)

This document specifies the architecture to be implemented. Nothing here has been built yet (see `docs/IMPLEMENTATION_TRACKER.md` for status). It implements the architectural decisions you approved and corrects the specific defects found in `docs/ORIGINAL_SOURCE_AUDIT.md`, as mapped in `01-source-reuse-assessment.md`.

---

## 1. Frontend Structure

```
frontend/
  src/
    main.tsx
    App.tsx                      # router only
    pages/                       # one per route; compose components, hold page-level state
      LoginPage.tsx
      RegisterPage.tsx
      DashboardPage.tsx
      WorkspacePage.tsx          # replaces the original's Workspace.jsx + the dead ImpactReport.jsx stub —
                                  # impact reporting is a view *within* the workspace page, not a separate route,
                                  # because that is what the original's actual (working) behavior already was
                                  # (Audit §2) — we are not re-introducing the dead /report/:id route.
    components/
      graph/                     # GraphCanvas, ServiceNode, graph-only concerns
      workspace/                 # WorkspaceHeader, WorkspaceCard, role-gated action bars
      domain/ , service/ , dependency/   # CRUD modals per resource
      common/                    # Modal, ConfirmDialog, Button, Input — shared primitives the
                                  # original never factored out (every modal in the original hand-rolled
                                  # its own header/close-button/backdrop markup)
    features/                    # optional: colocate a feature's hooks + types + api calls if a
                                  # page grows complex enough to need it (decided per-feature, not up front —
                                  # avoids the premature-abstraction trap CLAUDE.md §4 warns against)
    api/
      client.ts                  # axios instance + auth interceptor (reused pattern, Audit §2/§16)
      auth.ts, workspaces.ts, domains.ts, services.ts, dependencies.ts, invites.ts
                                  # one typed module per resource, replacing the original's single
                                  # 30-function workspaceService.js (Audit §2) — split by resource so a
                                  # module's exported function signatures double as its API contract
    types/
      api.ts                     # request/response DTOs, hand-written to match 04-api-contracts.md
                                  # (not auto-generated from Prisma — the API shape and the DB shape are
                                  # allowed to diverge, e.g. BigInt → number coercion happens once, here)
    hooks/                       # useAuth, useWorkspaceRole, etc. — cross-cutting, not page-specific
    utils/
      graphLayout.ts             # Dagre wrapper, ported from the original almost directly (Audit §9/§16 —
                                  # this file had no defects)
  vite.config.ts, tailwind.config.ts, tsconfig.json
```

**Key differences from the original (each traceable to a reuse decision):**
- No `AutoContext` — it was dead in the original (0 bytes, zero imports, Audit §2) and nothing currently needs app-wide context; a context is added only when a concrete cross-cutting state need appears (e.g. auth state, if prop-drilling it becomes painful), not speculatively.
- No `/report/:id` route — the original's own working impact-report UX lives inside the workspace page (Audit §2); SPIDR keeps that working shape instead of resurrecting the dead stub.
- `jspdf`/`html-to-image` are not added as dependencies unless a PDF-export feature is explicitly requested later (Audit §2, §13) — they were unused dead weight in the original.
- One `types/api.ts` is the single source of truth for what the frontend expects the backend to return, cross-checked against `04-api-contracts.md`.

---

## 2. Backend Module Boundaries

```
backend/
  src/
    app.ts                        # Express app wiring only: middleware registration, route mounting
    server.ts                     # listen(), separated from app.ts so tests can import app without binding a port
    config/
      env.ts                      # validates process.env once at boot (fails fast if JWT_SECRET/DATABASE_URL
                                   # missing) — the original had no startup validation at all
      prisma.ts                   # PrismaClient singleton (ported pattern, Audit §16)
    modules/
      auth/           routes.ts, controller.ts, service.ts, validators.ts
      workspaces/      routes.ts, controller.ts, service.ts, validators.ts
      domains/         routes.ts, controller.ts, service.ts, validators.ts
      services/        routes.ts, controller.ts, service.ts, validators.ts
      dependencies/    routes.ts, controller.ts, service.ts, validators.ts
      invites/         routes.ts, controller.ts, service.ts, validators.ts
      membership/      routes.ts, controller.ts, service.ts, validators.ts   # join-as-developer, exit, leave,
                                                                               # change-lead — the original split
                                                                               # this confusingly across
                                                                               # "workspace-leave" and
                                                                               # "workspace-member" (Audit §3);
                                                                               # SPIDR groups all membership
                                                                               # lifecycle transitions in one module
    graph/
      types.ts          # ServiceNode, DependencyEdge, pure data shapes — zero Prisma/Express imports
      adjacency.ts       # buildReverseAdjacency(services, dependencies)
      traverse.ts        # computeBlastRadius(adjacency, rootId) — the standalone module from decision #7
      index.ts           # public exports
                          # This module has NO dependency on anything else in backend/src. It is imported BY
                          # modules/workspaces/service.ts, never the reverse. This is what makes it unit-testable
                          # without a database (Audit §7, §10) and satisfies CLAUDE.md §7 directly.
    authz/
      types.ts           # WorkspaceRole = "OWNER" | "LEAD" | "DEVELOPER"
      getWorkspaceRoles.ts   # (userId, workspaceId) -> WorkspaceRole[], the ONE place this query lives
      requireRole.ts     # requireWorkspaceRole(allowedRoles, resolveWorkspaceId) middleware factory —
                          # replaces the original's 11 bespoke functions (Audit §6, reuse decision #2)
    middleware/
      authenticate.ts    # JWT verification (ported pattern, Audit §16)
      errorHandler.ts    # centralized Express error-handling middleware — the original had NONE
                          # (every controller hand-rolled try/catch, Audit §3); this is new
      requestLogger.ts   # new — the original had no request logging at all
    utils/
      serialization.ts   # the ONE place BigInt -> number coercion happens (Audit §4 — the original
                          # repeated Number(...) ad hoc in every single service function)
    graph (see above)
  prisma/
    schema.prisma
    migrations/          # real migration history from the first commit (Audit §4/§11 — none existed)
  tests/                  # see 07-testing-strategy.md
```

**The two structural fixes this directly encodes**, both traced to audit findings:
1. **`graph/` is isolated and dependency-free**, directly satisfying CLAUDE.md §7 ("keep graph algorithms independent of UI and HTTP controllers") and fixing Audit §7's finding that the original's DFS was an inline closure mixed with Prisma calls.
2. **`authz/requireRole.ts` is the single authorization abstraction**, directly fixing Audit §6/§9's finding that 11 independent, inconsistent authorization functions caused the clone-endpoint and list-endpoint access-control gaps. Every route in every module imports from `authz/`, not its own copy.

---

## 3. Request Lifecycle

A concrete trace for a representative mutating request, `PATCH /api/workspaces/:id/name`:

```
1. Express router matches the route in modules/workspaces/routes.ts
2. middleware/authenticate.ts
     - Verifies the Bearer JWT, attaches { userId } to req.auth
     - 401 if missing/invalid/expired — identical contract to the original (Audit §6), this part was correct
3. authz/requireRole.ts — requireWorkspaceRole(["OWNER"], (req) => Number(req.params.id))
     - Calls authz/getWorkspaceRoles.ts(userId, workspaceId)
     - 404 if the workspace doesn't exist, 403 if the caller's roles don't include "OWNER"
     - This is the step that was MISSING ENTIRELY on the original's clone endpoint and present-but-
       globally-scoped on canInviteDevelopers (Audit §6) — here it is structurally impossible to
       mount a mutating route without explicitly choosing which roles are allowed
4. modules/workspaces/validators.ts
     - Validates req.body shape (workspace_name: non-empty string, max 150 chars matching the
       Prisma column) BEFORE touching the database — the original validated presence only, not
       length (Audit §3), so an over-length name reached Prisma and surfaced a raw DB error
5. modules/workspaces/controller.ts
     - Thin: extracts params/body, calls the service, maps the result to an HTTP response.
       No business logic lives here (unlike nothing changed from the original's intent, which
       also kept controllers thin — this part of the pattern is kept, Audit §3)
6. modules/workspaces/service.ts
     - Business logic + Prisma call, inside a transaction if more than one write is involved
     - Uniqueness is now enforced by a DB constraint (Audit §4/§9 item 9), so the service no longer
       needs a separate pre-check query that a concurrent request could race past
7. middleware/errorHandler.ts (only reached on a thrown error)
     - Maps known error types (ValidationError, NotFoundError, ForbiddenError) to the right status
       code and a safe message; anything unrecognized becomes a generic 500 with NO stack trace in
       the response body, and the full error is logged server-side instead — this directly fixes
       Audit §9 finding #4 (one original endpoint returned error.stack to the client)
8. Response sent as { data: ... } or { error: { code, message } } — one consistent envelope shape
   across every endpoint (the original had no consistent envelope; some endpoints returned the
   service's return value directly, others wrapped it in { message })
```

A read-only request (`GET /api/workspaces/:id/graph`) follows the same shape minus step 4, and is the model every other "fetch by workspace id" endpoint must follow — directly closing Audit §6/§9's finding that `GET /domains/:workspaceId`, `GET /services/workspace/:workspaceId`, and `GET /dependencies/workspace/:workspaceId` had no membership check while the structurally-identical graph endpoint did. In the target architecture, **every** route resolving a workspace id goes through step 3; there is no code path that reaches a service function without it.

---

## 4. Authentication and Authorization

**Authentication** (decision #6): unchanged in concept from the reused pattern — `POST /auth/login` issues a JWT containing only `{ userId }`, 1-day expiry, verified on every request by `middleware/authenticate.ts`. No roles are ever embedded in the token. This was correct in the original (Audit §6) and is kept.

**Open question for this phase** (flagged, not decided unilaterally): the original has no token-revocation or refresh mechanism — a stolen token remains valid until it expires, up to 24 hours, with no way to invalidate it server-side (e.g. on password change or suspected compromise). Options are listed in `06-security-architecture.md` §Threat Scenarios; a decision is needed before the auth milestone is built.

**Authorization** (decision #5): one system, `authz/`, built around three primitives:
- `getWorkspaceRoles(userId, workspaceId): WorkspaceRole[]` — the single query that determines what a user can do in a workspace (owner check + domain-lead count + `workspace_members` rows), replacing the role-computation logic that was previously duplicated across `getWorkspaces`, `getWorkspaceGraph`, and `canViewWorkspaceGraph` in the original (Audit §6 — three different functions independently re-derived the same thing).
- `requireWorkspaceRole(allowedRoles, resolveWorkspaceId)` — an Express middleware **factory**. Every route that touches workspace-scoped data calls this with the roles it allows and a function telling it where to find the workspace id (sometimes `req.params.id` directly, sometimes one hop away via a domain or service id — the exact resolution per resource is specified in `04-api-contracts.md`). This factory pattern is what makes "never trust a workspace ID without verifying access" (decision #5) a structural guarantee rather than a convention every new route author has to remember — it is the direct fix for the clone endpoint and the three unguarded list endpoints (Audit §6/§9).
- `requireResourceOwnership`-style helpers for the finer-grained cases the original also got right conceptually but duplicated (e.g. "only the domain lead of *this specific* domain can rename it") — built on top of the same `getWorkspaceRoles` primitive plus a resource-specific lookup, not a 12th bespoke function.

---

## 5. Database Access

- Prisma Client, one singleton (`config/prisma.ts`), imported by service files only — controllers and routes never import Prisma directly, preserving the original's one correct layering decision (Audit §3).
- All BigInt primary keys are coerced to `number` in exactly one place (`utils/serialization.ts`), not ad hoc in every service function (Audit §4) — either via a Prisma Client extension (`$extends`) that serializes BigInt fields automatically, or a thin response-mapping helper every service's return value passes through. The specific mechanism is an implementation-time decision (both are valid; the extension approach is likely cleaner in Prisma 6+) but the **constraint** — one place, not forty — is fixed now.
- Every multi-step write goes through `prisma.$transaction`, continuing the original's one unambiguous strength (Audit §3, §8, §12).
- No raw SQL unless a specific query genuinely cannot be expressed in Prisma's query builder (none identified yet).

---

## 6. Graph Processing

Fully specified in `05-graph-algorithm-spec.md`. At the architecture level, the contract is:

```ts
// graph/types.ts — no Prisma, no Express, ever
type ServiceId = number;
interface DependencyEdge { source: ServiceId; target: ServiceId }
interface BlastRadiusResult {
  affected: Array<{ serviceId: ServiceId; hopDepth: number }>;
  paths: Array<{ serviceId: ServiceId; path: ServiceId[] }>;
}

// graph/traverse.ts
function computeBlastRadius(
  edges: DependencyEdge[],
  rootId: ServiceId
): BlastRadiusResult
```

`modules/workspaces/service.ts` (or a dedicated `modules/impact-analysis/service.ts` — naming decided at implementation time) is the **only** caller: it loads services/dependencies from Prisma, calls `computeBlastRadius`, and maps the pure result onto the API response shape in `04-api-contracts.md`. This is the structural fix for Audit §7's two findings at once — the direction bug (fixed by building reverse adjacency, specified in `05-graph-algorithm-spec.md`) and the "algorithm not independent of HTTP/Prisma" violation (fixed by this module boundary).

---

## 7. Error Handling and Logging

**Error handling**: a small hierarchy of typed errors (`NotFoundError`, `ForbiddenError`, `ValidationError`, `ConflictError`) thrown from services, caught by exactly one Express error-handling middleware (`middleware/errorHandler.ts`) that maps each type to its HTTP status and a safe, user-facing message. Anything not in the hierarchy is logged in full server-side and returned to the client as a generic `500` with no internal detail — this is the direct, structural fix for Audit §9 finding #4 (`error.stack` returned to the client on one original endpoint). There is exactly one place in the codebase that decides what an error response looks like, instead of nine controllers each deciding independently.

**Logging**: a request logger (method, path, status, duration) plus structured error logs on the server side only. **Never log secrets** — this is a direct, explicit rule in response to Audit §3/§9's confirmed `console.log(process.env.JWT_SECRET)` finding; `config/env.ts`'s startup validation and a lint rule (or a simple code-review checklist item) are both reasonable enforcement mechanisms, decided at implementation time.

---

## 8. Deployment Architecture

- **Local development**: `docker-compose.yml` with three services — `mysql`, `backend`, `frontend` — networked together, replacing the original's complete absence of a Compose file (Audit §11). Backend depends on a MySQL health check before starting; migrations run as a one-shot step (`prisma migrate deploy`) before the backend container's main process starts, or as an explicit `npm run` step documented in the README — the exact mechanism is an implementation-time decision, but "migrations run automatically on container start, unversioned" is explicitly rejected (that's what caused the original to have no migration history at all).
- **Images**: adapted from the original's two Dockerfiles (Audit §11, §16 — both were well-structured: multi-stage, non-root user in the backend image). Each gains a TypeScript build/compile stage that didn't exist in the plain-JS original.
- **CI** (`.github/workflows/ci.yml`, built from scratch — none existed, Audit §11): on every push/PR — install → lint → typecheck → unit tests → integration tests (against a throwaway MySQL service container) → production build. No deployment step is automated yet (keeping costs at zero per your instructions) — CI validates, it does not deploy.
- **Hosting**: deliberately left undecided in this phase. The original deployed to Railway with a managed MySQL instance (Audit §1, §11 — claimed, not independently verified). Any free-tier-compatible host is compatible with this architecture since nothing here is Railway-specific; the choice is deferred to the deployment milestone, consistent with "keep costs at zero wherever possible."
