# SPIDR — Milestone-Based Implementation Roadmap (Phase 2.I)

**Status of every milestone below: NOT STARTED.** This is a plan, not a log — nothing in this document has been built. See `docs/IMPLEMENTATION_TRACKER.md` for the live status table, which this roadmap feeds.

Each milestone follows CLAUDE.md §14 (Phase 3/4/5 structure) and §16-17 (hands-on ownership, tool exercises). Per CLAUDE.md §16, **you write the implementation code** for each milestone's core logic; Claude's role is to teach the concept first, review your code, and provide a complete example only at Level 5 of the assistance hierarchy if repeated guidance isn't enough. The "Files/modules expected" column tells you what the architecture docs say should exist when the milestone is done — it is a target, not something Claude will generate wholesale.

---

## M0 — Project Scaffolding & Tooling

**Objective**: A working, empty TypeScript project for both `backend/` and `frontend/` that lints, typechecks, and builds — before any feature code exists.

**Features**: none (infrastructure only).

**Files/modules expected**: `backend/package.json`, `tsconfig.json`, `eslint.config.ts`, `src/app.ts` (empty Express app that just starts); `frontend/` Vite+React+TS+Tailwind scaffold (via `npm create vite@latest -- --template react-ts`, then Tailwind added per its own setup docs); root `docker-compose.yml` skeleton (MySQL service only, backend/frontend services added incrementally in later milestones); `.github/workflows/ci.yml` with install→lint→typecheck→build only (test steps added once tests exist).

**Dependencies**: none — this is the first milestone.

**Tests and acceptance criteria**: CI pipeline (install, lint, typecheck, build) is green on an intentionally empty/trivial codebase. `docker-compose up` starts a MySQL container you can connect to with a client.

**Concepts you must learn**: the difference between `tsconfig.json`'s `strict` mode settings (and why `02-system-architecture.md` assumes strict TypeScript throughout); what a GitHub Actions workflow file actually does step by step; what Docker Compose's `depends_on` + healthcheck pattern solves (why the original project never had this and couldn't run both services + a DB together reproducibly, Audit §11).

**Practical exercises**: run `docker compose up` and use `docker logs` to watch the MySQL container boot; deliberately break the lint config and watch CI fail, then fix it and watch it pass — this is your first hands-on look at a real CI gate behaving the way `07-testing-strategy.md` §4 describes.

**Interview questions you should be able to answer**: "What's the difference between a dev dependency and a production dependency, and why does it matter for a Docker image size?" "What does `tsc --noEmit` actually check, and why run it separately from a bundler build?"

---

## M1 — Database Foundation

**Objective**: The schema from `03-database-design.md` exists as a real, migrated MySQL database.

**Features**: none user-facing yet — this is the data layer only.

**Files/modules expected**: `backend/prisma/schema.prisma` (per `03-database-design.md` §3), first migration under `backend/prisma/migrations/`, `backend/src/config/prisma.ts` (singleton client).

**Dependencies**: M0 (needs a running MySQL container to migrate against).

**Tests and acceptance criteria**: `prisma migrate dev` succeeds locally; `prisma migrate deploy` succeeds against a fresh container in CI; a throwaway script (or Prisma Studio) can create one row in every table and the foreign keys/unique constraints from `03-database-design.md` §5 reject the violations they're supposed to (try inserting a duplicate dependency edge and watch it fail — that's the constraint working).

**Concepts you must learn**: what a migration file actually contains and why it's committed to Git instead of running `db push` (the exact gap the original project had, Audit §4/§11); the difference between `onDelete: Restrict` and `onDelete: Cascade` and why each relationship in `03-database-design.md` §6 was assigned the one it was, not the other; what a composite vs. surrogate primary key trades off (directly relevant to why `WorkspaceMember` got a surrogate `id` in the target design but didn't have one in the original, `03-database-design.md` §4).

**Practical exercises**: intentionally try to delete a `User` row that owns a `Workspace` and observe the FK error MySQL raises — this is you directly verifying the "DB-level safety net" claim from the corrected note in `docs/ORIGINAL_SOURCE_AUDIT.md` §4, not just reading about it. Open the generated migration SQL file and read it line by line against the schema that produced it.

**Interview questions**: "Why would you choose `RESTRICT` over `CASCADE` for a foreign key, and give a concrete example from this schema." "What's a race condition, and why does `03-database-design.md`'s uniqueness-constraint discussion treat the TEAM-workspace-name case differently from the PERSONAL case?"

---

## M2 — Authentication

**Objective**: Register, log in, and delete your own account, exactly per `04-api-contracts.md` §1.

**Features**: `POST /auth/register`, `POST /auth/login`, `DELETE /auth/me`.

**Files/modules expected**: `backend/src/modules/auth/{routes,controller,service,validators}.ts`, `backend/src/middleware/authenticate.ts`, `backend/src/config/env.ts`.

**Dependencies**: M1 (needs the `User` table, including `tokenVersion`).

**Tests and acceptance criteria**: unit tests for the password-policy validator (`06-security-architecture.md` §2) and the registration/login service logic; integration tests covering: successful register→login round trip, duplicate-email rejection, wrong-password rejection, a protected route rejecting a missing/malformed/expired token, and — specifically — a token issued before a `tokenVersion` bump being rejected after the bump (the regression test for the revocation mechanism `06-security-architecture.md` §2 added that the original never had).

**Concepts you must learn**: how `bcrypt.hash`/`bcrypt.compare` actually work (salt, cost factor) and why you never compare passwords with `===`; what a JWT actually contains (decode one at jwt.io, by hand, during this milestone) and why `06-security-architecture.md`'s `tokenVersion` mechanism is necessary given JWTs are *stateless by design* (the server can't normally "forget" a token before it expires); the difference between authentication (who are you) and authorization (what can you do) — this milestone is only the former, M3 is the latter, and conflating them is exactly the kind of boundary CLAUDE.md §4 cares about.

**Practical exercises**: use Chrome DevTools' Network tab to inspect the actual `Authorization` header your frontend sends once M9's login form exists (forward reference — for now, test with `curl`/Postman/Thunder Client); deliberately send an expired token (shorten the expiry to 10 seconds for a manual test) and watch the 401 happen; decode your own JWT at jwt.io and confirm it really does contain nothing but `{ userId, tokenVersion }`.

**Interview questions**: "Why is it a bad idea to put a user's role or permissions inside a JWT payload?" (Direct callback to decision #6 and the audit's confirmation the original got this right, Audit §6.) "What attack does bcrypt's salt defend against that a plain SHA-256 hash wouldn't?"

---

## M3 — Authorization Foundation

**Objective**: The single `authz/requireWorkspaceRole` system from `02-system-architecture.md` §4 and `06-security-architecture.md` §1 exists and is unit-tested — **before** any workspace-scoped feature is built on top of it. This ordering is deliberate: building workspace features first and retrofitting authorization later is exactly how the original project ended up with 11 inconsistent, partially-correct checks (Audit §6).

**Features**: no user-facing feature; this is the shared security primitive every later milestone depends on.

**Files/modules expected**: `backend/src/authz/{types,getWorkspaceRoles,requireRole}.ts`.

**Dependencies**: M1 (needs `Workspace`, `Domain`, `WorkspaceMember` tables to query), M2 (needs `req.auth.userId` from `authenticate`).

**Tests and acceptance criteria**: this is the project's highest-priority authorization test suite (`07-testing-strategy.md` §2 item 2) — every combination of {OWNER, LEAD-of-this-domain, LEAD-of-a-different-domain-same-workspace, DEVELOPER, non-member, nonexistent-workspace} × {an allowed role list, a disallowed role list} must be covered, asserting the exact `404`-vs-`403` rule from `06-security-architecture.md` §1.

**Concepts you must learn**: the Express middleware-factory pattern (a function that *returns* a middleware, closing over its arguments — `requireWorkspaceRole(["OWNER"], resolver)` returns the actual `(req,res,next)` function); why "fail closed" (deny by default, explicitly allow) is the only safe default for authorization code, and where exactly the original's `canInviteDevelopers` violated it (Audit §6 — it failed open across workspace boundaries because it never checked one); the specific, confirmed vulnerability class this milestone exists to prevent — re-read `docs/ORIGINAL_SOURCE_AUDIT.md` §6/§9 findings 1, 2, and 5 before writing a line of this milestone's code, since you are directly fixing them.

**Practical exercises**: using VS Code's "Find All References" on `getWorkspaceRoles` once it exists, confirm every workspace-scoped route in the codebase actually calls it — this is you manually auditing your own code the same way the Phase 1 audit manually audited the original, and is good practice for defending this design choice in an interview; write the test for "a LEAD of domain A in workspace W cannot delete a service in domain B of the same workspace W" *before* writing the authorization check that makes it pass (TDD, appropriate here precisely because the bug class this guards against is subtle).

**Interview questions**: "Walk me through exactly how a stolen workspace id, with no other information, could have been used to exfiltrate data from the original project, and name the single structural change that closes every variant of that attack at once." "What's the difference between `403 Forbidden` and `404 Not Found`, and when would you deliberately choose the 'wrong' one for security reasons?"

---

## M4 — Workspace Management

**Objective**: Create, list, search, rename, and delete workspaces; the clone endpoint is explicitly **included** in this milestone (not deferred) specifically so it is never built without M3's authorization layer already in place.

**Features**: all of `04-api-contracts.md` §2.

**Files/modules expected**: `backend/src/modules/workspaces/*`.

**Dependencies**: M3 (hard dependency — every route in this milestone is authorization-gated).

**Tests and acceptance criteria**: the full `GET /workspaces/:id/graph` role-derivation path (owner + lead + developer roles combined correctly, matching the original's correct multi-role logic, Audit §6); the TEAM-deletion-blocked-while-domains-exist rule; and, as the headline regression test for this entire project, **a non-member attempting `POST /workspaces/:id/clone` receives `404`, and the clone genuinely does not happen** — this test directly encodes the audit's top Critical finding (Audit §6/§8/§9 item 1) as a permanent regression guard.

**Concepts you must learn**: `prisma.$transaction` and why workspace creation (with its conditional invite-code generation) needs one; the specific, worked difference between TEAM and PERSONAL workspace semantics in this product's domain model — write this out in your own words before implementing, since it's a business rule, not a technical one.

**Practical exercises**: use the VS Code debugger (set a breakpoint inside `requireWorkspaceRole`) to step through exactly what happens, request by request, as you (a) try to clone a workspace you're not in, and (b) successfully clone one you are — watching the `404` and the `201` paths diverge live is more convincing than reading about it.

**Interview questions**: "Describe the exact sequence of audit findings that this milestone's test suite is a permanent regression guard against." "Why does workspace creation need a database transaction but a simple rename does not?"

---

## M5 — Domain & Service Management, Membership & Invites

**Objective**: Full domain/service CRUD, lead assignment, and the join/invite/exit lifecycle from `04-api-contracts.md` §3/§4/§7 — including the `WorkspaceMember` surrogate-id fix.

**Features**: all of `04-api-contracts.md` §3, §4, §7.

**Files/modules expected**: `backend/src/modules/{domains,services,invites,membership}/*`.

**Dependencies**: M3, M4.

**Tests and acceptance criteria**: domain/service name-uniqueness-within-workspace; deletion blocked while children exist; invite-code expiry and revocation (`06-security-architecture.md` §3); and, as a direct named regression test, **`DELETE /workspace-members/:id` removes the correct membership row given only its surrogate id** — the test that proves the original's `removeDeveloper` conflation bug (Audit §6) cannot recur, because there is no second id to get wrong.

**Concepts you must learn**: why a surrogate key sometimes beats a composite key even when the composite key is a perfectly valid unique identifier in theory (the original's actual, confirmed bug is your worked example — re-read the five-step trace in `docs/ORIGINAL_SOURCE_AUDIT.md` §6 before building this); the full lifecycle of an invite code (created → redeemed → expired/revoked) as a small state machine.

**Practical exercises**: reproduce the original bug on purpose, in a scratch branch or local experiment, by writing the endpoint the *wrong* way first (passing a workspace id where a domain id is expected, the way the original's frontend→backend chain did) and watching it fail an integration test you write for the *correct* behavior — then fix it. Deliberately experiencing the bug you read about in the audit is worth more than just avoiding it blind.

**Interview questions**: "Give a real example of when using the 'wrong' identifier in an API call fails loudly versus silently, and which is worse." "What's an invite-code system's threat model, and what two changes from `06-security-architecture.md` §3 reduce it?"

---

## M6 — Dependency Management & Graph Visualization

**Objective**: Dependency CRUD (`04-api-contracts.md` §5) plus a working, interactive React Flow + Dagre graph view of a workspace's services and dependencies.

**Features**: dependency create/delete/list; `GraphCanvas` component with Dagre auto-layout, search, zoom, fullscreen (modeled on, not copied from, the original's `GraphView.jsx`, per `01-source-reuse-assessment.md` §9).

**Files/modules expected**: `backend/src/modules/dependencies/*`; `frontend/src/components/graph/*`, `frontend/src/utils/graphLayout.ts`.

**Dependencies**: M5 (needs services to draw nodes for).

**Tests and acceptance criteria**: self-dependency and duplicate-edge rejection (both app-level and the DB `@@unique` path); cross-workspace service rejection on dependency creation; a component test asserting the graph renders the expected node/edge count for a fixed fixture; a visual/manual check (per CLAUDE.md's "start the dev server and use the feature in a browser" instruction) that arrows render from source to target.

**Concepts you must learn**: the difference between a layout algorithm (Dagre — purely geometric, "where do these boxes go") and a rendering library (React Flow — "how do I draw and let the user interact with boxes at those coordinates") — this separation is why `graphLayout.ts` has zero React Flow imports and vice versa; how React Flow represents nodes/edges as plain data (not JSX) until render time.

**Practical exercises**: use React DevTools (per CLAUDE.md §17.C) to inspect the `GraphCanvas` component's props as you select different services, confirming the data flowing down matches what you expect; use Chrome DevTools' Elements panel to find the actual SVG `<path>` elements React Flow renders for an edge and manually confirm which end has the arrowhead marker.

**Interview questions**: "Why keep layout computation (Dagre) completely separate from the rendering library (React Flow)?" "What's the time complexity of a typical force-directed or hierarchical graph layout algorithm, roughly, and why doesn't that matter much for this project's scale?"

---

## M7 — Graph Algorithm Module & Blast-Radius Analysis

**Objective**: The standalone `graph/` module from `05-graph-algorithm-spec.md`, fully unit-tested against every worked example in that document, wired into the `POST /workspaces/:id/impact-report` endpoint.

**Features**: `04-api-contracts.md` §6 in full, including `hopDepth` and `paths` in the response.

**Files/modules expected**: `backend/src/graph/{types,adjacency,traverse,index}.ts` (zero Prisma/Express imports — enforced by code review, and optionally by a lint rule restricting imports in this directory); the impact-analysis service wrapper that loads data and calls it.

**Dependencies**: M6 (needs real dependency data to analyze against — though the `graph/` module itself can and should be built and fully tested *before* this, using only the worked-example fixtures, with zero database involved).

**Tests and acceptance criteria**: **every one of the six worked examples in `05-graph-algorithm-spec.md` §7 is a literal unit test with the exact expected JSON asserted** — linear chain, branching (confirming siblings aren't falsely flagged), cycle (confirming termination), multiple paths (confirming no double-count), disconnected service, and degenerate/empty input. Plus one integration test proving the full stack (real services + dependencies in a real database → real API response) matches a known-correct hand-computed result. This is the project's single most important test file.

**Concepts you must learn**: BFS vs. DFS and specifically *why* BFS was chosen here (§4 of `05-graph-algorithm-spec.md` — shortest-path hop depth as a side effect of visit order); reverse graph adjacency as a concept independent of this codebase (draw a 4-node graph on paper, build its adjacency list by hand, then build its *reverse* adjacency list by hand, before touching code); why a `visited` set is simultaneously what prevents infinite loops on cycles *and* what prevents double-counting on diamond/multi-path graphs — these look like two different problems but are solved by the exact same mechanism, and being able to explain why is a strong interview signal.

**Practical exercises**: before writing any code, trace Worked Example 3 (the cycle) **by hand on paper**, writing out the `visited` set and `queue` contents at every iteration, and compare your trace to the one in `05-graph-algorithm-spec.md` §7 — if they match, you understand the algorithm; if they don't, that's the thing to resolve before implementing. Then use VS Code's debugger to set a breakpoint inside the real `while (queue.length > 0)` loop and step through Example 4 (multiple paths) live, watching `A` get visited exactly once despite two incoming edges.

**Interview questions**: "Explain, precisely, why the original project's blast-radius feature almost certainly returned the wrong answer, using the schema's own field names in your explanation." "What is the time and space complexity of this traversal, and under what circumstances would the space complexity for storing all the `paths` degrade from O(V+E)?" "How does this algorithm avoid infinite loops on a cyclic graph, and how does it avoid double-counting a node reachable by two different paths — are these the same mechanism or two different ones?"

---

## M8 — Workspace Cloning (completion)

**Objective**: This milestone is intentionally thin — the clone *endpoint* and its authorization were already built in M4 (deliberately, to avoid ever shipping it unauthorized). This milestone covers the transaction-correctness depth the audit verified by reading but was never tested (Audit §8), plus the `createMany`-vs-sequential-create scalability question flagged in `01-source-reuse-assessment.md` §4.

**Features**: none new; hardening and testing of an existing feature.

**Files/modules expected**: `backend/src/modules/workspaces/service.ts` (the clone function specifically).

**Dependencies**: M4, M5, M6 (needs domains, services, and dependencies to actually clone).

**Tests and acceptance criteria**: an integration test building a non-trivial source workspace (multiple domains, services, and dependencies, including at least one case from `05-graph-algorithm-spec.md`'s worked examples) and asserting the clone's ids are entirely new, its structure is isomorphic to the source, and running `computeBlastRadius` against the clone gives the same relative result as against the original (proving the id-remap didn't silently corrupt any edge).

**Concepts you must learn**: why `createMany` doesn't return generated ids on every database/ORM combination, and what that means for an id-remapping strategy that needs those ids immediately afterward (this is a real, non-obvious Prisma+MySQL gotcha worth knowing cold for interviews).

**Practical exercises**: benchmark (using `console.time`/`console.timeEnd` or a simple script) cloning a workspace with, say, 200 services and 400 dependencies using the sequential-`create` approach from the original, and decide for yourself whether it's actually a problem at this project's realistic scale before "fixing" it — this is a deliberate exercise in not over-engineering (CLAUDE.md §4) based on a real measurement rather than a hunch.

**Interview questions**: "When is premature optimization actually premature, and how would you decide whether this clone operation needs `createMany`?" "Walk through how you'd verify, with a test, that an id-remapping operation didn't silently point an edge at the wrong node."

---

## M9 — Frontend Pages, Polish, and Accessibility

**Objective**: The full set of pages and components from `02-system-architecture.md` §1, built to the premium/minimal/accessible standard in CLAUDE.md §9 and §20.

**Features**: Login/Register/Dashboard/Workspace pages; all CRUD modals; role-gated action bars; empty/loading/error states everywhere; keyboard navigation and focus states.

**Files/modules expected**: `frontend/src/pages/*`, `frontend/src/components/**`, `frontend/src/api/*`, `frontend/src/types/api.ts`.

**Dependencies**: M2 through M8 (the frontend has something real to call for every feature by this point).

**Tests and acceptance criteria**: React Testing Library coverage for role-gated rendering and form validation (`07-testing-strategy.md` §2 item 7); a manual accessibility pass per CLAUDE.md §9/§20.F (keyboard-only navigation through every modal, screen-reader labels on icon-only buttons); a manual design review against CLAUDE.md §20.F's checklist (spacing, typography, loading/empty/error states, no excessive animation).

**Concepts you must learn**: controlled vs. uncontrolled form inputs in React; why role-gated UI rendering (hiding a button) is a UX convenience only, never a security boundary — the backend's `authz` layer from M3 is the actual boundary, and this distinction is exactly what CLAUDE.md §8 means by "never trust frontend role checks as authorization."

**Practical exercises**: use Chrome DevTools' Lighthouse panel (CLAUDE.md §17.B) to run an accessibility audit on the Dashboard and Workspace pages and fix at least the top finding; use the Elements panel to inspect focus outlines while tabbing through a modal with the mouse untouched.

**Interview questions**: "Why is hiding a button in the UI not a security control, and what's the actual control?" "What's the difference between `aria-label` and visually-hidden text, and when would you use each?"

---

## M10 — Testing Hardening & End-to-End

**Objective**: Close any remaining gaps against `07-testing-strategy.md`'s priority list and build the Playwright E2E suite.

**Features**: none new; the "team lifecycle" E2E journey from `07-testing-strategy.md` §2 item 8, plus any unit/integration gaps identified by reviewing coverage against the priority list (not a coverage-percentage target, per `07-testing-strategy.md` §3).

**Files/modules expected**: `*/tests/e2e/*.spec.ts` (Playwright), plus any backfilled unit/integration tests.

**Dependencies**: all prior milestones (this is the integration point).

**Tests and acceptance criteria**: the full CI quality-gate list from `07-testing-strategy.md` §4 passes end-to-end, including the Playwright suite, in GitHub Actions, not just locally.

**Concepts you must learn**: the test pyramid (why there are many unit tests, fewer integration tests, and only a handful of E2E tests, not the reverse) and why Playwright tests are deliberately kept to a small number of high-value user journeys rather than one per feature.

**Practical exercises**: deliberately introduce the original's clone-authorization bug back into a scratch branch and confirm the M4 regression test catches it in CI before you even open a PR — this is you directly experiencing what a regression test is *for*.

**Interview questions**: "What's the test pyramid, and why is it shaped that way?" "Give an example from this project of a bug that an integration test would catch but a unit test wouldn't, and vice versa."

---

## M11 — DevOps: Compose, CI/CD, Deployment

**Objective**: A one-command local environment and a documented, free-tier-compatible deployment path.

**Features**: none new; `docker-compose.yml` completed (all three services, healthchecks, migration step), `.github/workflows/ci.yml` completed (all gates from `07-testing-strategy.md` §4), a chosen hosting target (deferred decision from `02-system-architecture.md` §8) with deployment documentation.

**Files/modules expected**: finished `docker-compose.yml`, finished `ci.yml`, a `DEPLOYMENT.md` filled in (the currently-empty placeholder at `docs/DEPLOYMENT.md`), updated Dockerfiles with TypeScript build stages.

**Dependencies**: all prior milestones (this packages the finished product).

**Tests and acceptance criteria**: a fresh clone of the repo, on a machine with nothing but Docker installed, reaches a working app via `docker compose up` alone; CI is green on a clean PR; a documented rollback procedure exists (CLAUDE.md §13) even if never yet exercised for real.

**Concepts you must learn**: the difference between a CI pipeline (validates every push) and a CD pipeline (deploys on success) — this milestone builds the former fully and the latter only as documentation, consistent with "keep costs at zero" and not automating a deploy to a paid target prematurely; what a container healthcheck is for and why `depends_on` alone (without a healthcheck) doesn't actually wait for MySQL to be *ready*, only for its container process to have *started*.

**Practical exercises**: use `docker logs` and `docker inspect` (CLAUDE.md §17.D) to diagnose a deliberately-broken Compose file (e.g. a wrong env var name) and fix it from the symptoms alone; inspect a GitHub Actions run's logs for a deliberately-failed job and identify which gate failed and why.

**Interview questions**: "What's the difference between CI and CD, and why might a project deliberately have one without the other?" "Why does a database container needing a few extra seconds to be ready matter for a `docker-compose up` workflow, and how do you solve it?"

---

## M12 — Foundation: Service Metadata, Change History, Demo Mode, Services-as-Code

**Added 2026-12-05, after the planned 11-milestone build was already complete** (decision log B17–B20). Not part of the original Phase 2 architecture — a new scope the owner requested on top of the finished product, bundling four features under one milestone because they share a foundation (all four touch `Service`/`Dependency` and the same authz primitives).

**Objective**: make SPIDR's data richer and easier to populate/inspect without a real team behind it yet — service metadata for context, a change history for accountability, a demo mode for showing the product without a real workspace, and an import/export path so a workspace's shape can be written as a file instead of clicked together by hand.

**Features**:
1. Service metadata: `type` (`ServiceType`), `tier` (`ServiceTier`), `description`, `onCallContact`, `repoUrl` — all optional (B17).
2. `ActivityLog`: who created/updated/deleted a service or dependency, when; one workspace-scoped, paginated read endpoint (B18).
3. Demo mode: `POST /api/demo/session` provisions an isolated, TTL-expiring demo workspace from one of two realistic templates (B19).
4. Services-as-code: a documented YAML schema, import from that YAML or from `docker-compose.yml`, line-numbered validation errors, preview-before-apply, transactional apply, export back to YAML (B20).

**Files/modules expected**: a new Prisma migration (`Service` columns + `ActivityLog` model + `User.isDemo`/`demoExpiresAt`); `backend/src/modules/services/**` extended; new `backend/src/modules/activity/**`, `backend/src/modules/demo/**`, `backend/src/modules/servicesAsCode/**`; `docs/architecture/09-services-as-code.md`; `docs/learning/13-foundation-milestone.md`.

**Dependencies**: M1 (schema), M3 (authz primitives), M5 (service module), M7 (nothing new for the graph module itself — B17 is explicit that neither new field is read by `backend/src/graph/**`).

**Tests and acceptance criteria**: migration applies cleanly against the real test database; integration tests cover service-metadata CRUD, activity-log authorization and pagination, demo-session isolation (a demo session can never read or write another user's workspace) and expiry, and import/export including a validation-error-with-line-number case and a full export→import round trip; all quality gates (lint/typecheck/unit/integration/build, both packages) green.

**Concepts you must learn**: denormalized "snapshot" fields in an audit log (why `ActivityLog.actorName`/`entityName` are copied at write time instead of only joined live) and `onDelete: SetNull` vs `Restrict` for an FK that must outlive the row it points to; lazy (on-next-use) cleanup vs a scheduled job for time-bounded data; recovering source line numbers from a parsed YAML AST for user-facing validation errors; designing a transactional "all-or-nothing" apply that re-validates rather than trusting a cached preview.

**Practical exercises**: use the Network tab to watch a demo session's token being issued with no login step, then confirm in DevTools' Application tab that it's stored exactly like a real login token; deliberately misname a `dependsOn` reference in an import YAML and confirm the reported line number points at the right row; use a breakpoint in `requireWorkspaceRole` to confirm a demo user's workspace id never resolves for any other user's token.

**Interview questions**: "Why snapshot the actor's name into an audit log row instead of only storing a foreign key?" "Your import endpoint has both a preview and an apply step that both validate — why not trust the preview's result at apply time?" "How do you keep a 'try it without signing up' feature from ever touching real users' data, structurally, not just by convention?"

---

## M13 — Analysis Engine: Multi-Source Impact, Root-Cause Inference, Cycles, Risk, What-If, Reports

**Status: DONE, 2026-12-15.** Scope defined and delivered in one change, full detail in `docs/IMPLEMENTATION_TRACKER.md`'s M13 row and `docs/architecture/10-analysis-spec.md`.

**What was built**: `graph/` gained multi-source blast radius, root-cause inference (a lexicographically-ranked hypothesis, not a single score), Tarjan SCC + condensation + longest-chain, criticality/risk ranking, a forward-direction path finder, and an undirected bounded neighborhood for focus mode — all pure, all test-first against exact worked examples. A new `backend/src/recommendations/` module turns a finding (one of five kinds) plus a service's type/tier into a mitigation/fix/verification/priority/reason. `backend/src/modules/analysis/` wires all of it into six read-only endpoints (incident analysis, health report, what-if simulation, change-safety check, path finder, focus subgraph) plus markdown/CSV/JSON report exports for the incident and health reports.

**Tests and acceptance criteria**: 7 new `graph/` unit test files (every `10-analysis-spec.md` worked example, exact output), a `recommendations/` unit test file (every finding kind, the hard "likely"/no-logs-or-metrics wording requirement), 19 new integration tests (every endpoint, authorization, a real root-cause-to-ActivityLog-evidence flow, export format switching), and one performance sanity test against a synthetic ~1,000-service/2,000-dependency graph (measured: 248ms health report, 226ms incident analysis — not assumed, not optimized without evidence). All quality gates green both packages.

**Concepts learned**: multi-source BFS and its queue-order tie-break; ranking under uncertainty by comparing independently-meaningful numbers lexicographically instead of one opaque score; Tarjan's SCC algorithm and why collapsing cycles to points makes "longest path" well-defined; a two-factor (size × business-weight) risk model; simulating hypothetical graph edits entirely in memory with zero database writes. Full explanation in `docs/learning/14-analysis-engine.md`.

---

## M14 — Reserved (scope not yet defined)

**Status: NOT STARTED, scope TBD.** Same as M13 (B21) — a reserved slot, not a commitment.

---

## Cross-Milestone Notes

- **No milestone may be skipped or reordered in a way that builds a workspace-scoped feature before M3.** This is the single hard rule in this roadmap, and it exists because the audit traced the original project's most serious findings directly to authorization being bolted on per-feature instead of built once, first (`docs/ORIGINAL_SOURCE_AUDIT.md` §6, `01-source-reuse-assessment.md` §2).
- Every milestone's "Tests and acceptance criteria" column is written to be checkable objectively — a milestone report should state plainly which gates passed and which didn't, never an estimate (`07-testing-strategy.md` §5).
- "Concepts to learn" and "Interview questions" are not exhaustive — they are the minimum CLAUDE.md §15 expects to be covered per milestone, and additional ones should be added as they come up during implementation.
