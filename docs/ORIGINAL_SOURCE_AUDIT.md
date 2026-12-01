# SPIDR — Original Source Audit (Phase 1)

**Audit type:** Genuine source-code audit of the original reference project.
**Original project:** Service Dependency Mapping & Impact Analysis Platform ("Blast Radius")
**Source:** `https://github.com/MSAdithya45/Service-Dependency-Mapping-Impact-Analysis` (cloned read-only, `--depth 1`, to `C:\Development-Projects\spidr-original-reference`; the originally-stated local path did not exist on disk, so the repository was cloned directly — see note at end of this document)
**Method:** Every claim below was verified by reading the actual source files listed. No README claim was accepted without corresponding code. The original project was **not modified**, no dependencies were installed, and no Git write operations were performed, in either the original clone or SPIDR.
**Legend:** ✅ Verified from source · ⚠️ Partially implemented / works with caveats · ❓ Documented/claimed but not independently verifiable from static code (e.g. the live demo) · ❌ Missing entirely

---

## 1. Actual Architecture

✅ **Verified.** A single-repo, two-package layout:

- **Backend**: Node.js + Express 5, plain JavaScript (not TypeScript), classic layered structure: `routes → middleware → controllers → services → prisma`. Entry point `src/app.js`.
- **Frontend**: React 19 + Vite 8 SPA, plain JSX (not TypeScript), `pages/ → components/`, with a thin `services/` API layer (`api.js`, `workspaceService.js`).
- **Database**: MySQL via Prisma ORM, schema-only (`prisma/schema.prisma`), **no migrations directory exists** — the project is provisioned with `prisma db push`/`generate`, not `prisma migrate`.
- **Deployment**: Two independent Dockerfiles (backend → Node runtime; frontend → static build served by Nginx), intended for Railway (per README) with Docker Hub as the registry.

This is a modular monolith, consistent with CLAUDE.md §5's "no microservices" guidance — no changes needed there.

No ORM-level repository abstraction exists; controllers call services, and services call `prisma` directly (no repository/data-access layer separate from services). This is a deviation from CLAUDE.md §8's suggested layering ("Repositories/data-access modules") but is an acceptable, common simplification — flagged under §16 as a judgment call for SPIDR, not a defect.

---

## 2. Frontend Analysis

**Stack (`frontend/package.json`):** React 19.2, Vite 8.1, Tailwind 4.3 (via `@tailwindcss/vite`), `reactflow` 11.11, `@dagrejs/dagre` 3.0, `axios` 1.18, `react-router-dom` 7.18, `react-hot-toast` 2.6, `lucide-react` 1.23, plus `jspdf` 4.2 and `html-to-image` 1.11.

- ✅ **Routing** (`frontend/src/App.jsx`): `/` (Login), `/register`, `/dashboard`, `/workspace/:id`, `/report/:id`.
- ❌ **`/report/:id` is a dead stub.** [frontend/src/pages/ImpactReport.jsx](frontend/src/pages/ImpactReport.jsx) is 6 lines: `function ImpactReport(){ return <h1>Impact Report</h1>; }`. The actual impact-report UI lives inline inside [frontend/src/pages/Workspace.jsx](frontend/src/pages/Workspace.jsx) (via `ImpactSummary` + `GraphView`), and nothing ever navigates to `/report/:id`. The route and page exist but the feature behind them does not — this is exactly the kind of "documented but not implemented" gap CLAUDE.md §6 warns about.
- ❌ **`jspdf` and `html-to-image` are unused.** `grep` across `frontend/src` for `jspdf|html-to-image|toPng|toJpeg` returns zero matches. Both are declared dependencies with no corresponding code — most likely leftovers from an abandoned "export graph/report as PDF" feature.
- ❌ **`frontend/src/context/AutoContext.jsx` is a dead file.** It exists but is **0 bytes**, and nothing in `frontend/src` imports `AutoContext` (confirmed via grep). Pure scaffolding debris.
- ✅ **State management** is local `useState`/`useEffect` per component/page — no global store, no context actually in use (consistent with `AutoContext.jsx` being abandoned). Reasonable for this app's size.
- ✅ **API layer separation**: [frontend/src/services/api.js](frontend/src/services/api.js) wraps axios with a request interceptor that injects `Authorization: Bearer <token>` from `localStorage`; [frontend/src/services/workspaceService.js](frontend/src/services/workspaceService.js) centralizes all 30 exported endpoint-call functions (re-counted directly from the file; an earlier draft of this section estimated ~25). Good separation of API logic from UI, matching CLAUDE.md §9.
- ✅ **Graph rendering** ([frontend/src/components/GraphView.jsx](frontend/src/components/GraphView.jsx), 984 lines): uses `reactflow` with `fitView`, `zoomOnScroll`, a fullscreen toggle, and a search box that filters/highlights nodes by label (confirmed via grep for `search`, `toggleFullscreen`, `fitView`). Edges are rendered `type: "straight"`, `animated` when highlighted, with `markerEnd: MarkerType.ArrowClosed` — i.e. a visible arrowhead from `source` to `target`. This confirms the intended edge semantics (see §7).
- ✅ **Layout**: [frontend/src/utils/graphLayout.js](frontend/src/utils/graphLayout.js) wraps `@dagrejs/dagre` with a left-to-right layout (`rankdir: "LR"`) and fixed node sizing — a thin, correct integration, isolated from the rest of the app (good separation of concerns).
- ⚠️ **Design**: Tailwind utility classes throughout, CSS variables (`--bg-primary`, `--accent-primary`, etc.) suggesting a theme system, but [frontend/src/index.css](frontend/src/index.css) was not inspected in this pass — token source unverified. Visually dense/dark SaaS aesthetic per the README screenshots (not independently re-verified since the app was not run).
- ⚠️ No TypeScript anywhere in the frontend (plain `.jsx`), contrary to CLAUDE.md §5's TypeScript requirement — a deliberate SPIDR decision point, not a defect in the original (see §16).

---

## 3. Backend Analysis

**Stack (`package.json`):** Express 5.2, `@prisma/client`/`prisma` 6.19, `bcrypt` 6.0, `jsonwebtoken` 9.0, `cors` 2.8, `dotenv` 17.4, `nodemon` (dev only).

- ✅ **Entry point** [src/app.js](src/app.js): registers `cors({ origin: process.env.CLIENT_URL, credentials: true })`, `express.json()`, and 8 route groups under `/api/*`. No `helmet`, no rate limiting, no request logging middleware, no centralized Express error-handling middleware — every controller does its own try/catch → `res.status(...).json(...)`. Functionally consistent but duplicated across ~9 controller files (DRY violation, CLAUDE.md §4).
- ✅ **Layering** is consistent: `routes/*.routes.js → middleware/*.middleware.js (authz) → controllers/*.controller.js (HTTP) → services/*.service.js (business logic + Prisma)`. 8 route files, 8 middleware files, 8 controllers, 8 services (re-verified against the file tree — an earlier draft of this section miscounted 9 route files, 9 controllers, and 9 services) — a clean one-to-one mapping per resource.
- ✅ **Transactions**: `prisma.$transaction` is used correctly for every genuinely multi-step write: workspace creation + invite code ([src/services/workspace.service.js:103-184](src/services/workspace.service.js)), workspace deletion (both TEAM and PERSONAL branches), workspace cloning (the whole clone), domain creation + invite code, domain deletion, and domain-lead transfer. This is a real strength to carry into SPIDR.
- ⚠️ **No input sanitization library** (no `express-validator`, `zod`, `joi`). Validation is ad hoc per service function (presence checks, regexes for email/password). Functional for the happy path, but inconsistent in depth (e.g. `workspace_name` has no length cap matching the Prisma `@db.VarChar(150)` column, so an over-length string would only fail at the DB layer with a raw Prisma error bubbling into a generic 400/500).
- ❌ **Debug `console.log`/`console.error` statements left in production code paths** (not behind a logger or `NODE_ENV` check):
  - [src/services/auth.service.js:107-108](src/services/auth.service.js) — logs `process.env.JWT_SECRET` and `process.env.jwt_secret` on **every login**. This leaks the signing secret into server logs. Addressed further in §9.
  - [src/services/domain.service.js:109-111](src/services/domain.service.js) — logs workspace/domain data on every domain creation.
  - [src/services/workspace-leave.service.js:1293,1297-1298](src/services/workspace-leave.service.js) — logs `domainId` and `Number.isNaN(domainId)` on every lead change.
  - [src/services/workspace.service.js:1620](src/services/workspace.service.js) — logs `workspaceId` on every impact-report generation.
  - [src/controllers/workspace-leave.controller.js:129-130](src/controllers/workspace-leave.controller.js) — logs `req.params` and a non-existent `req.params.domainId` (the route param is actually named `:id`, so this specific log always prints `undefined` — itself a small sign the domain/workspace id naming was confusing even to the original authors; see §7/§12 cross-reference).
  These are debugging artifacts, not malicious, but they are a direct violation of CLAUDE.md §12 ("Never commit secrets... avoid leaking stack traces") in the case of the JWT secret, and a maintainability smell (§4) in the other cases.
- ❌ **Dead middleware**: `canTransferWorkspaceOwnership`, exported from [src/middleware/workspace.middleware.js:4-73](src/middleware/workspace.middleware.js), is never attached to any route (`grep` across `src/routes` for every exported middleware name confirms this — it's the one name that never appears). Ownership transfer is instead handled entirely inside `exitWorkspace`'s `OWNER` branch, which doesn't use this function at all. This is either an abandoned earlier design or an unused safety net — either way it's dead code.
- ⚠️ **Unused imports**: `canUpdateDomainName` is imported but never wired to a route in both [src/routes/workspace-leave.routes.js:23-24](src/routes/workspace-leave.routes.js) and [src/routes/invite.routes.js:18-19](src/routes/invite.routes.js). Minor, but worth cleaning up rather than carrying forward.

---

## 4. Database Schema and Relationships

✅ **Verified from [prisma/schema.prisma](prisma/schema.prisma).** Seven tables, two enums, MySQL via `DATABASE_URL`:

| Table | Key columns | Notes |
|---|---|---|
| `users` | `id` (BigInt PK), `email` (unique), `password_hash`, `name` | Simple; no `updated_at`, no soft-delete. |
| `workspaces` | `id`, `workspace_name`, `owner_user_id` (FK→users), `workspace_type` (enum `TEAM`\|`PERSONAL`) | No unique constraint on `(workspace_name, workspace_type)` at the DB level — uniqueness is enforced only in application code ([src/services/workspace.service.js](src/services/workspace.service.js)), which is a race-condition risk under concurrent creation. |
| `domains` | `id`, `domain_name`, `workspace_id` (FK), `lead_user_id` (FK→users) | No unique constraint on `(workspace_id, domain_name)` either — same app-level-only uniqueness risk. |
| `services` | `id`, `workspace_id` (FK), `domain_id` (FK), `service_name`, `status` | `status` is a free-text `VarChar(50)`, not an enum, despite having a fixed conceptual domain (e.g. `ACTIVE`) — inconsistent with `workspace_members_role`/`workspaces_workspace_type` being proper enums. |
| `dependencies` | `id`, `workspace_id`, `source_service_id` (FK), `target_service_id` (FK) | `@@unique([workspace_id, source_service_id, target_service_id])` — **duplicate-dependency prevention is enforced at the DB level**, not just in app code. Good. |
| `workspace_members` | composite PK `(workspace_id, domain_id, user_id)`, `role` (enum `LEAD`\|`DEVELOPER`) | No surrogate PK; a user can only hold one role per `(workspace_id, domain_id)` pair, but *can* hold `LEAD` in multiple domains simultaneously (used deliberately by the multi-domain-lead logic in `workspace-leave.service.js`). |
| `workspace_invites` | `id`, `workspace_id`, `domain_id` (nullable), `role`, `invite_code` (unique) | One invite code per workspace/domain/role combination at a time (old codes aren't rotated/expired). |

- ✅ **Indexes**: FK columns are indexed (`fk_dep_target`, `fk_dep_source`, `fk_domain_lead`, `fk_domain_workspace`, `fk_service_domain`, `fk_service_workspace`, `fk_wm_domain`, `fk_wm_user`, `fk_workspace_owner`) — reasonable baseline coverage for the join patterns actually used.
- ⚠️ **All foreign keys are `onDelete: NoAction`.** On MySQL/InnoDB, `NO ACTION` and `RESTRICT` are enforced identically (MySQL has no deferred-constraint checking, so the standard SQL distinction between them doesn't apply) — **correcting an overstatement in an earlier draft of this section**, which claimed there was "no DB-level safety net." There is one: if application code ever deletes a parent row (e.g. a workspace) while child rows (domains, services, etc.) still exist and haven't been explicitly removed first, MySQL itself rejects the delete with a foreign-key-constraint error — it does not silently orphan rows. What's actually true is narrower: cascading deletes are never handled *automatically* by MySQL, so every deletion path must explicitly delete children first (verified in `deleteWorkspace`, `deleteDomain`, `cloneWorkspaceToPersonal`, all of which do this correctly inside `$transaction` blocks) — and if a future code path forgot to, the failure mode is a loud, immediate DB error, not silent data corruption. `deleteService` and `deleteDependency` rely on the same constraint, blocking deletion (not cascading) while dependents exist.
- ⚠️ **BigInt-as-primary-key with pervasive manual `Number(...)` coercion.** Every single service function wraps Prisma BigInt fields in `Number(...)` before comparison or JSON serialization (dozens of occurrences across every service file). This is a known Prisma+MySQL BigInt pain point (BigInt doesn't serialize to JSON by default, and `===` comparisons against a `Number` userId fail silently against a `BigInt` otherwise). It works, but it's repeated ad hoc in every file rather than centralized once (e.g. a Prisma client extension or a serialization middleware) — a direct DRY violation (CLAUDE.md §4) worth fixing in SPIDR.
- ❌ **No migration history.** `prisma.config.ts` points at `prisma/migrations`, but that directory does not exist in the repository. The schema was evidently applied with `prisma db push`, not `prisma migrate dev`. For SPIDR, CLAUDE.md §10 requires "every schema change must include appropriate migrations" — this is a capability the original project never built, not something to copy forward.

---

## 5. API Inventory

All 33 backend endpoints, verified directly from the 8 route files (`src/routes/*.routes.js`) — re-counted against the table below; an earlier draft of this section stated 24, which undercounted:

| Method & Path | Middleware chain | Controller.method |
|---|---|---|
| `POST /api/auth/register` | — | `auth.register` |
| `POST /api/auth/login` | — | `auth.login` |
| `DELETE /api/auth/delete-account` | `authenticate` | `auth.deleteAccount` |
| `POST /api/workspaces` | `authenticate` | `workspace.createWorkspace` |
| `GET /api/workspaces/all` | `authenticate` | `workspace.getWorkspaces` |
| `GET /api/workspaces/search` | `authenticate` | `workspace.searchWorkspace` |
| `GET /api/workspaces/:id/graph` | `authenticate, canViewWorkspaceGraph` | `workspace.getWorkspaceGraph` |
| `POST /api/workspaces/:id/impact-report` | `authenticate, canViewWorkspaceGraph` | `workspace.generateImpactReport` |
| `PATCH /api/workspaces/:id/name` | `authenticate, canModifyWorkspace` | `workspace.updateWorkspaceName` |
| `DELETE /api/workspaces/:id` | `authenticate, canModifyWorkspace` | `workspace.deleteWorkspace` |
| `POST /api/workspaces/:id/clone` | `authenticate` **only** | `workspace.cloneWorkspaceToPersonal` |
| `GET /api/workspace-leave/:workspaceId/exit-options` | `authenticate` | `workspace-leave.getExitOptions` |
| `POST /api/workspace-leave/:workspaceId/exit` | `authenticate` | `workspace-leave.exitWorkspace` |
| `GET /api/workspace-leave/:id/change-lead-options` | `authenticate, canOwnerManageDomainLead` | `workspace-leave.getChangeLeadOptions` |
| `POST /api/workspace-leave/:id/change-lead` | `authenticate, canOwnerManageDomainLead` | `workspace-leave.changeDomainLead` |
| `GET /api/workspace-leave/:id/domain-leads` | `authenticate, canModifyWorkspace` | `workspace-leave.getDomainLeads` |
| `GET /api/workspace-leave/:id/developers` | `authenticate, canInviteDevelopers` | `workspace-leave.getMyDevelopers` |
| `DELETE /api/workspace-leave/:id/developers/:developerId` | `authenticate, canInviteDevelopers` | `workspace-leave.removeDeveloper` |
| `POST /api/domains` | `authenticate, validateLeadInviteCode` | `domain.createDomain` |
| `PATCH /api/domains/:id/name` | `authenticate, canUpdateDomainName` | `domain.updateDomainName` |
| `DELETE /api/domains/:id` | `authenticate, canManageDomain` | `domain.deleteDomain` |
| `GET /api/domains/:workspaceId` | `authenticate` **only** | `domain.getDomains` |
| `POST /api/services` | `authenticate, canCreateService` | `service.createService` |
| `GET /api/services/workspace/:workspaceId` | `authenticate` **only** | `service.getWorkspaceServices` |
| `GET /api/services/:workspaceId/dependencies` | `authenticate` **only** | `service.getWorkspaceServices` *(see note)* |
| `PATCH /api/services/:id/name` | `authenticate, canModifyService` | `service.updateServiceName` |
| `DELETE /api/services/:id` | `authenticate, canModifyService` | `service.deleteService` |
| `POST /api/dependencies` | `authenticate, canManageDependency` | `dependency.createDependency` |
| `DELETE /api/dependencies/:id` | `authenticate, canDeleteDependency` | `dependency.deleteDependency` |
| `GET /api/dependencies/workspace/:workspaceId` | `authenticate` **only** | `dependency.getWorkspaceDependencies` |
| `POST /api/workspace-members/join-developer` | `authenticate, validateDeveloperInviteCode` | `workspace-member.joinAsDeveloper` |
| `GET /api/invites/workspace/:id/lead-code` | `authenticate, canModifyWorkspace` | `invite.getLeadInviteCode` |
| `GET /api/invites/workspace/:workspaceId/invite-codes/developer` | `authenticate, canInviteDevelopers` | `invite.getDeveloperInviteCodes` |

**Note on `GET /api/services/:workspaceId/dependencies`**: this route is wired to the exact same controller method (`getWorkspaceServices`) as `GET /api/services/workspace/:workspaceId`. It does not return dependencies at all — it's either a copy-paste leftover or an unfinished route ([src/routes/service.routes.js:60-64](src/routes/service.routes.js)). Nothing in the frontend calls it (confirmed: `workspaceService.js` only ever calls `/services/workspace/:workspaceId`), so it's dead and misleading rather than actively harmful.

**The three "`authenticate` only" rows and the clone endpoint are the subject of §9 (Security Review) — they are the most important finding in this audit.**

---

## 6. Authentication and RBAC Review

- ✅ **Authentication**: [src/middleware/auth.middleware.js](src/middleware/auth.middleware.js) — standard `Bearer <jwt>` parsing, `jwt.verify` against `process.env.JWT_SECRET`, 401 on missing/malformed/invalid/expired token. Token payload is minimal (`{ userId }`, 1-day expiry) — roles are **not** embedded in the token and are re-derived from the DB on every request. This is the correct pattern (avoids stale-permission tokens) and should be kept in SPIDR.
- ✅ **Password handling**: `bcrypt.hash(password, 10)` on register, `bcrypt.compare` on login ([src/services/auth.service.js](src/services/auth.service.js)). Correct use of bcrypt; salt rounds (10) are a reasonable default.
- ⚠️ **Password policy is weak**: `/^(?=.*[!@#$%^&*(),.?":{}|<>]).{6,}$/` — only requires 6+ characters and *one* special character; no uppercase/digit requirement, no maximum length (so no protection against bcrypt's input-length cost on pathologically long inputs — Express's default body size limit mitigates this somewhat, but it's not an explicit policy decision).
- ✅ **RBAC model**: three logical roles — `OWNER` (one per workspace, stored as `workspaces.owner_user_id`, not a `workspace_members` row), `LEAD` (per-domain, stored in `workspace_members.role`), `DEVELOPER` (per-domain, same table). A user can simultaneously be `OWNER` and `LEAD` of one or more domains in the same workspace — this combination is explicitly handled throughout (`isOwner && isLead` branches in `Workspace.jsx`, `OwnerLeadActions.jsx`, and the `OWNER_AND_LEAD` exit-type branch in `workspace-leave.service.js`).
- ❌ **RBAC enforcement is duplicated ad hoc per resource rather than centralized.** There are **11** distinct role/ownership-check functions (`canModifyWorkspace`, `canTransferWorkspaceOwnership`, `canOwnerManageDomainLead`, `canManageDomain`, `canUpdateDomainName`, `canInviteDevelopers`, `canModifyService`, `canCreateService`, `canManageDependency`, `canDeleteDependency`, `canViewWorkspaceGraph`), spread across 5 of the project's 8 middleware files (`workspace.middleware.js`, `domain.middleware.js`, `service.middleware.js`, `dependency.middleware.js`, `workspace-graph.middleware.js` — the other 3 middleware files are `auth.middleware.js`, the authentication gate, plus two invite-code validators, which are a different category and not counted here), each re-implementing its own "fetch the resource, fetch its parent workspace, compare ids" logic with no shared helper. This is a direct CLAUDE.md §4 DRY violation and the root cause of the bugs below — a single `requireWorkspaceRole(["OWNER","LEAD"])`-style abstraction would have made the scoping bugs structurally impossible.
- ❌ **`canInviteDevelopers` ([src/middleware/domain.middleware.js:204-251](src/middleware/domain.middleware.js)) checks only `workspace_members.findFirst({ where: { user_id, role: "LEAD" } })` — with no `workspace_id` or `domain_id` filter at all.** Any user who leads *any* domain in *any* workspace passes this gate for *every* workspace. In practice this is only partially exploitable because the three routes that use it as their sole gate (`GET /workspace-leave/:id/developers`, `DELETE /workspace-leave/:id/developers/:developerId`, `GET /invites/workspace/:workspaceId/invite-codes/developer`) each re-scope correctly inside their *service* function (`getMyDevelopers`, `getDeveloperInviteCodes` both filter by `workspace_id` + `lead_user_id` again). So this is a **defense-in-depth failure, not a full breach** — but it means the middleware's name and apparent purpose ("can this person invite developers *here*") is misleading, and any future route or refactor that trusts this middleware alone would reopen a cross-workspace leak. Flag as **important** for the target architecture.
- ❌ **The `removeDeveloper` endpoint conflates `workspace_id` and `domain_id` and is broken.** Full trace, every link verified from source:
  1. Frontend renders `ManageDevelopersModal` with `workspaceId={workspace.id}` — confirmed at all 1 call site, [frontend/src/components/LeadActions.jsx:311-312](frontend/src/components/LeadActions.jsx) (and the same pattern recurs for `workspaceId={workspace.id}` throughout that file).
  2. [frontend/src/components/ManageDevelopersModal.jsx:176-182](frontend/src/components/ManageDevelopersModal.jsx) calls `removeDeveloper(workspaceId, selectedDeveloper.id)`.
  3. [frontend/src/services/workspaceService.js:418-434](frontend/src/services/workspaceService.js) sends `DELETE /workspace-leave/${workspaceId}/developers/${developerId}` — i.e. the **workspace** id is in the `:id` URL slot.
  4. Backend route [src/routes/workspace-leave.routes.js:108-114](src/routes/workspace-leave.routes.js): `DELETE /:id/developers/:developerId` → `workspaceLeaveController.removeDeveloper`.
  5. [src/controllers/workspace-leave.controller.js:249-261](src/controllers/workspace-leave.controller.js) calls `workspaceLeaveService.removeDeveloper(req.params.id, req.params.developerId)` — passing the workspace id positionally as the **first** argument.
  6. [src/services/workspace-leave.service.js:1781-1803](src/services/workspace-leave.service.js) declares `async function removeDeveloper(domainId, developerId)` and queries `prisma.workspace_members.findFirst({ where: { domain_id: Number(domainId), user_id: Number(developerId), role: "DEVELOPER" } })`.

  Because `domains` and `workspaces` are separate auto-increment sequences, `domain_id` will essentially never equal the `workspace_id` value actually sent, except by numeric coincidence (e.g. early in a fresh database where workspace #1 and domain #1 happen to share a number — which would make the bug look like it works in a quick demo while being wrong, or wrong in a way that removes an unrelated domain's developer). The sibling read endpoint, `getMyDevelopers(workspaceId, userId)` ([src/services/workspace-leave.service.js:1661-1776](src/services/workspace-leave.service.js)), correctly treats the same `:id` slot as a **workspace** id. The two handlers behind the *same URL parameter name* disagree on what it means. **This is a confirmed logic defect from static analysis**; I did not run the app against a live database, so I cannot additionally confirm the exact runtime error message, but the mismatch in query semantics is unambiguous from the code alone.
- ❌ **`POST /api/workspaces/:id/clone` has no workspace-membership check at all** ([src/routes/workspace.routes.js:91-96](src/routes/workspace.routes.js) — only `authMiddleware`). The service function, `cloneWorkspaceToPersonal` ([src/services/workspace.service.js:816-1144](src/services/workspace.service.js)), only checks that the target workspace exists and is `workspace_type === "TEAM"` — it never checks that the calling `userId` is a member, lead, or owner of that workspace. Combined with `GET /api/workspaces/search` (which lets any authenticated user list all `TEAM` workspaces' ids by name substring, [src/services/workspace.service.js:2029-2100](src/services/workspace.service.js)) and small sequential integer ids, **any authenticated user can enumerate and clone any team's entire domain/service/dependency graph into their own personal workspace**, bypassing workspace-level data isolation entirely. This is the most serious access-control finding in the whole audit and is addressed further in §9.
- ❌ **Three "list by workspace" read endpoints have no membership check**: `GET /api/domains/:workspaceId`, `GET /api/services/workspace/:workspaceId`, `GET /api/dependencies/workspace/:workspaceId` all use `authenticate` as their *only* middleware (verified against every route file in §5's table). By contrast, the semantically equivalent `GET /api/workspaces/:id/graph` *is* correctly gated by `canViewWorkspaceGraph`, which checks owner/lead/member status. The graph endpoint and these three endpoints expose overlapping data (service names, domain names, domain-lead ids) through different routes with inconsistent protection — any authenticated user can read any workspace's domain/service/dependency lists (including which user leads which domain) by guessing a workspace id, even though the equivalent graph view correctly refuses them.

---

## 7. Graph Algorithm Correctness

This is CLAUDE.md §7's named most-important component, so it gets the deepest scrutiny.

**Where it lives**: entirely inside [src/services/workspace.service.js:1616-2024](src/services/workspace.service.js), function `generateImpactReport`. There is **no standalone, UI/HTTP-independent graph module** — the DFS is a closure defined inline inside the service function, interleaved with Prisma queries. This itself violates CLAUDE.md §7's explicit requirement to "keep graph algorithms independent of UI and HTTP controllers" (service-layer here counts as the boundary that should wrap a pure algorithm, not contain one inline).

**What it does, verified line-by-line:**
1. Loads every service and dependency row for the workspace.
2. Builds an adjacency map `graph: Map<serviceId, serviceId[]>` where, for every dependency row, `graph.get(source_service_id).push(target_service_id)` — i.e. the adjacency follows the **same direction as the stored edge** (source → target).
3. Runs a recursive DFS starting at `root_service_id`, using a `visited: Set` to avoid revisiting nodes (✅ correctly prevents infinite loops on cycles and prevents double-counting), walking **forward** along that same source→target adjacency, and collecting every node and edge it visits.
4. Returns the visited set as `affectedServices`/`affectedServiceIds`, plus domain rollups and a severity score based on `affectedServicesCount / totalServices`.

**Is this the right direction?** CLAUDE.md §7 states the convention explicitly: *"`A → B` means Service A depends on Service B. If Service B fails, Service A is potentially impacted. Therefore, blast-radius analysis must traverse the reverse dependency relationships."* Three independent pieces of evidence in this codebase establish that the original project uses exactly that `source depends on target` convention:
- The column names themselves (`source_service_id`, `target_service_id` on a `dependencies` table) read naturally as "source depends on target."
- [frontend/src/components/GraphView.jsx](frontend/src/components/GraphView.jsx) renders every edge with `markerEnd: MarkerType.ArrowClosed` from `source` to `target` — a directed arrow pointing at the thing being depended on, the standard visual convention for "depends on."
- The UI's own description of the feature, verified verbatim in [frontend/src/components/ImpactSummary.jsx:224](frontend/src/components/ImpactSummary.jsx): *"Generate an impact report to identify every **downstream** service and domain **affected by changes to this service**."* — i.e., selecting a root and generating a report is supposed to answer "what breaks if *this* service changes/fails," which by definition means **services that depend on the root**, not services the root itself depends on.

Given that convention, `generateImpactReport`'s DFS walks the **wrong direction**: starting at `root_service_id` and following `source → target` edges forward finds everything the root **itself depends on** (its own upstream dependencies), not everything that **depends on the root** (its downstream impact set). To compute the latter correctly, the algorithm needs to traverse the **reverse** adjacency (build `graph.get(target_service_id).push(source_service_id)`, or walk `target → source`) starting from the root.

**Confidence and caveat**: this conclusion is drawn entirely from static analysis — cross-referencing the schema, the UI copy, the arrow rendering, and CLAUDE.md's own stated convention, which all agree with each other and disagree with the DFS's traversal direction. I did not stand up a database and run a live impact-report call to observe the output directly, so I'm stating this as a very-high-confidence static finding rather than an empirically reproduced one. **Before finalizing SPIDR's blast-radius implementation, run one concrete worked example** (e.g. `A→B→C`, call impact-report on `B`, confirm whether the response should contain `{A}` (dependents, if the convention above holds) or `{C}` (dependencies, what the original code currently returns)) to settle it beyond doubt.

**What the algorithm gets right, regardless of direction:**
- ✅ Visited-set prevents infinite loops on cyclic graphs.
- ✅ No double-counting of a revisited node.
- ✅ Correctly distinguishes a service with zero dependents/dependencies (returns just itself, 0% impact) — the "disconnected service" case is handled.
- ✅ Self-dependency is rejected at creation time: `if (source_service_id === target_service_id) throw new Error(...)` ([src/services/dependency.service.js:39-48](src/services/dependency.service.js)).
- ✅ Duplicate dependencies are rejected both in application code (`existingDependency` check) **and** at the DB level (`@@unique([workspace_id, source_service_id, target_service_id])`) — double protection, no gaps found.
- ✅ Cross-workspace dependency creation is blocked: `createDependencyService` explicitly verifies both source and target services' `workspace_id` matches the supplied `workspace_id` ([src/services/dependency.service.js:79-95](src/services/dependency.service.js)).
- ❌ **No test suite exists to verify any of this** — see §10. Every claim above is from reading the code, not from a passing test asserting it (because there are no tests, period).
- ❌ Time/space complexity is never documented anywhere in the original code (no comments, no docs) — CLAUDE.md §7 explicitly requires this to be explained; it will need to be written from scratch for SPIDR (the algorithm itself, once direction is fixed, is standard O(V+E) DFS).

---

## 8. Workspace Cloning Analysis

✅ **Transaction safety is good.** [src/services/workspace.service.js:816-1144](src/services/workspace.service.js), function `cloneWorkspaceToPersonal`, runs entirely inside one `prisma.$transaction`:
1. Validates the source workspace exists and is `TEAM` type.
2. If a personal clone with the conventional name (`"${name} - Personal"`) already exists for this user, deletes its dependencies → services → domains → workspace, in FK-safe order, before creating the new one (so repeated cloning doesn't accumulate orphaned old clones).
3. Creates the new `PERSONAL` workspace, then clones domains (reassigning `lead_user_id` to the cloning user — correct, since the clone is solely theirs), then services (remapped to new domain ids via a `Map`), then dependencies (remapped to new service ids via a second `Map`).
4. Returns the new workspace id so the frontend can navigate straight to it (`DeveloperActions.jsx`, `LeadActions.jsx`, `OwnerLeadActions.jsx`, `WorkspaceActions.jsx` all do this).

✅ **Id remapping is correct** — old→new id maps are built and consulted in the right order (domains before services before dependencies), so a cloned dependency always points at the *cloned* service ids, not the originals. I traced every `Map.set`/`Map.get` pair and found no mismatched lookups.

❌ **Authorization is completely missing**, as detailed in §6 and §9 — this is the single most important finding to carry forward: **the cloning logic itself is good and reusable; the endpoint guarding it is not.**

⚠️ **Scalability**: cloning is done with a sequential `for...of` loop issuing one `create` per domain/service/dependency inside the transaction, rather than `createMany`. For a workspace with hundreds of services this means hundreds of sequential round-trips inside a single DB transaction — a latency and lock-duration concern at scale, though not a correctness bug. Worth switching to `createMany` + a local id-remap pass in SPIDR, with the caveat that `createMany` doesn't return generated ids in all Prisma/DB combinations, so the remap strategy would need re-checking against MySQL + Prisma 6 behavior specifically.

---

## 9. Security Review

Ranked by severity, all independently verified against source (not inferred from README):

1. **Critical — Cross-workspace data clone with no authorization.** `POST /api/workspaces/:id/clone` ([src/routes/workspace.routes.js:91-96](src/routes/workspace.routes.js)) + [src/services/workspace.service.js:816-858](src/services/workspace.service.js)) lets any authenticated user clone any `TEAM` workspace's entire domain/service/dependency structure into their own personal workspace, without being a member. Combined with the unauthenticated-to-membership `GET /api/workspaces/search` endpoint for discovering workspace ids, this is a complete workspace-isolation bypass for read access to structural data (not row-level secrets like passwords, but still a real violation of CLAUDE.md §8's "prevent cross-workspace data access").
2. **High — Three workspace-scoped read endpoints have no membership check**: `GET /api/domains/:workspaceId`, `GET /api/services/workspace/:workspaceId`, `GET /api/dependencies/workspace/:workspaceId` (see §5/§6). Any authenticated user can read any workspace's domain names, service names, and dependency graph (including which user leads which domain) just by knowing or guessing a workspace id.
3. **High — JWT secret logged to stdout on every login.** [src/services/auth.service.js:107-108](src/services/auth.service.js): `console.log(process.env.JWT_SECRET); console.log(process.env.jwt_secret);`. In any environment where server logs are collected, aggregated, or accessible to more people than the signing-key owner (which is the normal case for log aggregation services), this leaks the key used to forge authentication tokens for any user.
4. **High — Internal stack trace returned to the client on error.** [src/controllers/invite.controller.js:25-35](src/controllers/invite.controller.js), `getLeadInviteCode`: `catch(error){ console.error(error); return res.status(500).json({ message: error.stack }); }`. This is the **only** controller in the codebase that does this (every other controller returns `error.message`), but it's a direct, verified violation of CLAUDE.md §12 ("Avoid leaking stack traces in production") — file paths, line numbers, and library internals are handed to any authenticated client that triggers this path.
5. **Medium — `canInviteDevelopers` middleware authorizes globally, not per-workspace** (§6) — currently masked by correct service-layer re-scoping, but a structural landmine for future changes.
6. **Medium — No rate limiting anywhere** (login, register, invite-code validation). `jsonwebtoken`/`bcrypt` are used correctly, but nothing stops brute-forcing login credentials or 6-digit invite codes (`workspace_invites.invite_code` is a 6-digit numeric string generated by `Math.floor(100000 + Math.random()*900000)` — only 900,000 possible values, no expiry, no attempt throttling on the join endpoints).
7. **Medium — Weak password policy** (§6): 6-character minimum, one special character, no upper/lowercase or digit requirement.
8. **Low — No `helmet`, no explicit security headers**, relying entirely on Nginx's defaults for the frontend and nothing for the backend.
9. **Low — No DB-level unique constraints for workspace/domain names** (§4) — a TOCTOU race between the "does this name exist" check and the `create` call inside the transaction could let two concurrent requests both pass validation and create duplicate-named workspaces/domains, since the uniqueness check happens in a separate query before the transaction, not as a DB constraint.
10. **Informational — No secrets were found committed to the repository.** `DATABASE_URL`, `JWT_SECRET`, `CLIENT_URL`, `VITE_API_URL` are all read from `process.env`/`import.meta.env` with no fallback literals, no `.env` file is present in the clone, and `.gitignore`/`.dockerignore` both exclude `.env`. This part of CLAUDE.md §12 is already satisfied — good practice to preserve.
11. **Informational — No `.env.example` exists** in the original project either, so there's no reference for what environment variables are actually required; this audit had to reconstruct the required variable list (`DATABASE_URL`, `JWT_SECRET`, `CLIENT_URL`, `PORT`, `VITE_API_URL`) by reading the code that consumes them.

I did not run `npm audit` or any dependency-vulnerability scanner (doing so would require installing dependencies, which was out of scope for this read-only audit per your instructions) — **dependency CVE status is unverified** and should be checked once SPIDR's own `package.json` is finalized.

---

## 10. Testing and Quality Assessment

❌ **Zero automated tests exist anywhere in the original project.** Verified by: `package.json`'s `"test": "echo \"Error: no test specified\" && exit 1"` script, and a recursive search for `*test*`/`*spec*` files across the entire repository (excluding `node_modules`) returning no results. No Vitest, no Jest, no Supertest, no Playwright, no React Testing Library — despite `README.md` presenting this as an "enterprise-grade application."

This means every functional claim in this audit (the clone logic, the DFS direction, the id-conflation bug, the transaction safety) is verified by **reading the code**, not by a passing or failing test. None of it has been exercised against a live database in this audit. CLAUDE.md §11's required quality gates (unit/integration/E2E tests, typecheck, lint, build) have **no baseline to inherit** from the original project — SPIDR's test suite will be built entirely from scratch, which is consistent with CLAUDE.md §19's "learn by building" goal but should be scoped as net-new work, not "port existing tests."

⚠️ No ESLint config exists for the backend (only the frontend has `eslint.config.js`); no Prettier config anywhere; no TypeScript, so no `tsc` typecheck gate is possible without a rewrite.

---

## 11. DevOps and Deployment Assessment

- ✅ **Dockerfiles are genuinely well-structured** and worth reusing as a starting point:
  - [Dockerfile](Dockerfile) (backend): 3-stage build (dependencies → builder running `npx prisma generate` → production), `npm ci --omit=dev` for the final image, a dedicated non-root `appuser`, `EXPOSE 5000`. Good practice throughout.
  - [frontend/Dockerfile](frontend/Dockerfile): 2-stage build (Vite build with a build-time `VITE_API_URL` ARG → static files served by `nginx:alpine`). Also good practice.
- ⚠️ [frontend/nginx.conf](frontend/nginx.conf) is minimal: SPA fallback (`try_files $uri $uri/ /index.html`) only — no gzip, no cache-control headers, no security headers (`X-Content-Type-Options`, `X-Frame-Options`, CSP, etc.). Functional but not production-hardened.
- ❌ **No CI/CD pipeline exists** — no `.github/workflows` directory anywhere in the original repository. CLAUDE.md §13's CI requirements (lint, typecheck, test, build validation on every push) have no baseline to inherit.
- ❌ **No database migrations** (§4) — deployment currently depends on `prisma db push` against a pre-existing empty schema, which is not a repeatable, versioned migration strategy and would not support safe schema evolution in production.
- ❓ **README claims a live Railway deployment** (`https://blast-radius-frontend-production.up.railway.app`) and Docker Hub as the registry. I did not visit this URL or attempt to verify the deployment is live — per your instructions this audit stayed read-only against the source, and verifying a third-party live URL is out of scope for a source-code audit. This claim is **unverified**, not confirmed false.
- ❌ **No `docker-compose.yml` exists in the original project** — only two standalone Dockerfiles. There is no documented way to run backend + frontend + MySQL together locally from this repo alone; whoever ran it locally during development must have wired up networking/env vars by hand or used Railway's managed MySQL directly. SPIDR's own (currently empty) `docker-compose.yml` will need to be built from scratch, informed by what each Dockerfile expects (`DATABASE_URL`, `JWT_SECRET`, `CLIENT_URL`, `PORT` for the backend container; `VITE_API_URL` as a *build-time* arg for the frontend container, which has deployment implications — the frontend can't have its API URL changed without rebuilding the image).

---

## 12. Reusable Functionality

Strong candidates to carry into SPIDR largely as-is (with the fixes noted elsewhere in this report):

- ✅ **Prisma schema structure** — the six-table/two-enum design, FK indexing, and the `dependencies` unique constraint are a solid starting point. Needs: DB-level unique constraints on workspace/domain names, an actual `status` enum for services, a decision on `onDelete` behavior (cascade vs. app-managed), and a real migration history from day one.
- ✅ **Transaction patterns** for workspace creation, deletion, and cloning — the transaction boundaries themselves are correctly chosen; just needs the authorization gap closed and (optionally) `createMany` for scale.
- ✅ **JWT pattern** — minimal token payload, roles re-derived per request from the DB, 1-day expiry. Keep this; don't embed roles in the token.
- ✅ **DFS traversal skeleton** — the visited-set/cycle-safety logic is correct and reusable; only the traversal **direction** needs fixing, and the algorithm needs extracting into a standalone, framework-independent module per CLAUDE.md §7.
- ✅ **React Flow + Dagre integration** (`graphLayout.js`, the `GraphView` search/fullscreen/zoom UX) — a good reference for SPIDR's graph visualization, cleanly isolated from business logic.
- ✅ **API-layer separation** (`api.js` interceptor pattern, `workspaceService.js` as a single source of truth for endpoint shapes) — good pattern to keep.
- ✅ **Dockerfile structure** (multi-stage, non-root user, build-time args) — reusable almost verbatim.

Explicitly **not** worth porting as-is:
- ❌ The 11 bespoke authorization functions — replace with a shared, parameterized role-check abstraction.
- ❌ The inline DFS inside a service function — extract to a pure module.
- ❌ Any of the `console.log` debug statements.
- ❌ `AutoContext.jsx`, the `/report/:id` route+page, `jspdf`/`html-to-image` — all dead weight.

---

## 13. Bugs, Risks and Technical Debt

Consolidated list (severity-ordered; cross-referenced to the section with full evidence):

| # | Issue | Severity | Section |
|---|---|---|---|
| 1 | Workspace clone endpoint has no membership/authorization check | Critical | §6, §8, §9 |
| 2 | `removeDeveloper` conflates `workspace_id` and `domain_id` across the frontend→backend call chain | High (functional bug) | §6 |
| 3 | Blast-radius DFS very likely traverses the wrong direction relative to the stated dependency convention | High (correctness) | §7 |
| 4 | Domains/services/dependencies "list by workspace" endpoints have no membership check | High (security) | §6, §9 |
| 5 | JWT secret logged on every login | High (security) | §9 |
| 6 | Stack trace returned to client on one endpoint's error path | High (security) | §9 |
| 7 | `canInviteDevelopers` middleware is workspace-unscoped (masked by service-layer re-check) | Medium | §6 |
| 8 | No rate limiting on auth/invite endpoints; 6-digit invite codes with ~900k keyspace and no expiry | Medium | §9 |
| 9 | No DB-level uniqueness for workspace/domain names (app-level TOCTOU race) | Medium | §4, §9 |
| 10 | Dead code: `canTransferWorkspaceOwnership` middleware, `AutoContext.jsx`, `/report/:id` page, `jspdf`/`html-to-image` deps, the duplicate `services/:workspaceId/dependencies` route | Low (maintainability) | §2, §3, §5 |
| 11 | No migrations, no CI, no tests anywhere | High (process debt, not a runtime bug) | §10, §11 |
| 12 | BigInt→Number coercion repeated ad hoc in every service file instead of centralized | Low (maintainability) | §4 |
| 13 | RBAC checks duplicated across 11 separate authorization functions instead of one parameterized helper | Medium (maintainability, root cause of #1/#4/#7) | §6 |

---

## 14. Missing Capabilities (vs. CLAUDE.md §6 Product Requirements)

Checked against CLAUDE.md's explicit feature list:

- ✅ Registration/login/JWT/bcrypt — present and functional.
- ✅ Team + personal workspaces, membership, role-based permissions, clone-to-personal — present (clone has the authorization gap noted above, but the *feature* exists).
- ✅ Domain CRUD, lead assignment, services organized under domains — present.
- ✅ Service CRUD, metadata (name/status), ownership tracking — present.
- ✅ Dependency create/delete, duplicate prevention — present.
- ✅ Interactive graph visualization, Dagre auto-layout, search/navigation — present.
- ⚠️ Graph persistence/retrieval — present as "recompute from DB on every request," not as a stored/versioned graph snapshot. CLAUDE.md's "Future Enhancements" wishlist in the original README (`Graph Versioning`) confirms the original authors also saw this as unbuilt.
- ⚠️ Blast-radius analysis, direct vs. transitive impact, dependency paths, domain-level reports — present but likely direction-inverted (§7); "distinguish direct and indirect impacts" is **not** actually surfaced in the response shape (`affectedServiceIds` is a flat set with no depth/hop information, so the UI/API cannot currently tell a direct dependent from a 5-hops-away one, even though the DFS internally visits them at different depths — this information is computed and then discarded).
- ❌ "Reset Analysis" and "Search & Auto Zoom" (README's own feature list) — these are frontend-only UX affordances in `GraphView.jsx`/`Workspace.jsx`'s `handleResetAnalysis`, confirmed present, so not actually missing — listed here only to confirm they were checked, not assumed.
- ❌ Automated tests of any kind (§10).
- ❌ CI/CD pipeline (§11).
- ❌ Database migration history (§4, §11).
- ❌ A standalone, testable graph-algorithm module independent of HTTP/Prisma (§7) — CLAUDE.md §7 requires this explicitly; the original project has no such module.
- ❌ `.env.example` (CLAUDE.md §12 requires one; none exists in the original).

---

## 15. Recommended Improvements

In priority order for SPIDR, not yet implemented — presented for your review per CLAUDE.md §14 Phase 2 ("wait for approval before major architectural changes"):

1. **Fix the workspace-clone authorization gap first.** Add a workspace-membership check before any clone, and audit every other "by workspace id" endpoint for the same gap (the three read endpoints in §6/§9) using one shared middleware rather than copy-pasting a fifth bespoke check.
2. **Settle the blast-radius direction with one concrete worked example before writing SPIDR's version**, per §7's recommendation — then extract the DFS into a standalone module (pure function: adjacency list + root in, visited set + paths out) that has zero knowledge of Express or Prisma, satisfying CLAUDE.md §7 directly and making it trivially unit-testable (cycles, disconnected nodes, multiple paths, self-dependency rejection, duplicate rejection — all the cases CLAUDE.md §7 lists).
3. **Replace the 11 bespoke authorization functions with one parameterized role-check helper** (e.g. `requireWorkspaceRole(resourceLookup, allowedRoles)`), closing the structural root cause behind findings #1, #4, and #7 in §13 at once, rather than patching each one individually.
4. **Fix the `removeDeveloper` id-conflation bug** by making the route, controller, service, and frontend call agree on whether the identifier is a workspace id or a domain id (the sibling `getMyDevelopers` function's workspace-id interpretation is the one actually exercised correctly elsewhere, so that's the natural one to standardize on, pending your confirmation of intended UX).
5. **Remove the JWT-secret `console.log` and the stack-trace-leaking catch block** immediately — trivial, zero design decision needed, highest value-per-effort.
6. **Add DB-level unique constraints** for `(workspace_name, workspace_type)` and `(workspace_id, domain_name)` to close the TOCTOU race, and promote `services.status` to a proper enum.
7. **Introduce Prisma migrations from the very first schema commit**, rather than retrofitting them later.
8. **Build the test suite from scratch**, prioritizing (per CLAUDE.md §11): the graph algorithm module (once extracted per #2), the authorization helper (once built per #3), and the workspace-cloning transaction.
9. **Decide deliberately** on TypeScript vs. plain JS for the backend/frontend (CLAUDE.md §5 specifies TypeScript; the original is plain JS) — this is a scope decision for you, not something to default silently.
10. **Drop the dead code** identified in §13 #10 rather than porting it.

---

## 16. Proposed SPIDR Target Architecture

This section answers CLAUDE.md §14 Phase 2's "what needs to be built, why, which files, proposed design" — at a level appropriate for approval before implementation starts, not as a finished design.

**Keep from the original (validated, reusable):**
- Overall layered backend structure (routes → authz middleware → controllers → services → Prisma), but with middleware consolidated per Recommendation 3.
- The six-table Prisma schema shape, with the hardening from Recommendation 6 and real migrations from Recommendation 7.
- JWT pattern (minimal payload, DB-derived roles, no roles-in-token).
- React Flow + Dagre graph visualization approach and the `GraphView` UX (search, fullscreen, zoom, reset).
- `api.js`/`workspaceService.js`-style API layer separation.
- Docker multi-stage build patterns for both services.

**Change deliberately (not a silent carry-over):**
- TypeScript on both frontend and backend, per CLAUDE.md §5 (original is plain JS throughout) — **needs your confirmation this is still wanted**, since it means no code ports directly and everything is re-typed during the port.
- Extract the blast-radius algorithm into a standalone module, direction corrected per §7's finding, with the response shape extended to carry per-node depth/hop so "direct vs. transitive impact" (a named CLAUDE.md §6 requirement) is actually derivable by the API consumer instead of discarded internally as it is today.
- A single `requireWorkspaceRole`-style authorization helper replacing the 11 bespoke authorization functions.
- `.env.example`, a real CI workflow (lint/typecheck/test/build), and a test suite — none of which have any original-project baseline to inherit, so these are net-new SPIDR work, scoped from scratch using CLAUDE.md §11/§13/§17 as the spec rather than as a port.

**Explicitly drop:**
- `AutoContext.jsx`, the `/report/:id` page+route, `jspdf`/`html-to-image`, the dead `canTransferWorkspaceOwnership` middleware, the duplicate `/services/:workspaceId/dependencies` route.

I have **not** started implementing any of this — per your instructions, this document is the audit only. Per CLAUDE.md §14 Phase 2, I'd like your review of Recommendations 1–10 and the target-architecture choices above (especially the TypeScript decision and the blast-radius direction confirmation) before any implementation begins.

---

## Note on the Source Location

Your instructions stated the original project was available locally at `C:\Development-Projects\spidr-original-reference`. I checked that path directly (both via the shell and via `Test-Path` in PowerShell) and it did not exist on this machine — the only project folders present under `C:\Development-Projects\` were `spidr` itself and ten unrelated projects. I flagged this to you rather than fabricating an audit, and at your direction cloned the repository read-only and shallow (`git clone --depth 1`) directly from `https://github.com/MSAdithya45/Service-Dependency-Mapping-Impact-Analysis.git` into that same path, which is where the audit above was actually performed. No files in that clone were modified, no dependencies were installed, and no commits were made in either repository.

---

**Status: awaiting project owner review and approval before any implementation begins.**
