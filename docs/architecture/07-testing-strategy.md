# SPIDR — Testing Strategy and Quality Gates (Phase 2.H)

No tests exist yet for SPIDR (and none existed in the original project to inherit — `docs/ORIGINAL_SOURCE_AUDIT.md` §10 confirms zero automated tests of any kind anywhere in the source). This document specifies what will be built, in what order of priority, and what must pass before any milestone is considered done, per CLAUDE.md §11.

---

## 1. Tooling (Decision #9)

| Layer | Tool | Scope |
|---|---|---|
| Backend unit | **Vitest** | Pure functions: `graph/`, `authz/` helpers, validators, serialization |
| Backend integration | **Vitest + Supertest** | Full request → middleware → controller → service → Prisma (against a real, throwaway MySQL instance, not a mock — mocking the DB would hide exactly the kind of bug this project's audit found, e.g. a query that silently matches the wrong column) |
| Frontend unit/component | **Vitest + React Testing Library** | Components in isolation: form validation, role-gated rendering (e.g. "does the clone button appear for a DEVELOPER but not render owner-only actions"), graph-layout output shape |
| End-to-end | **Playwright** | Full user journeys through a running frontend + backend + database: register → create workspace → invite → join → create domain/service/dependency → view graph → generate impact report |

**Why a real database for integration tests, not mocks**: this is a direct lesson from the audit, not a generic preference. Several of the original's confirmed bugs (Audit §6) — the cross-workspace clone, the three unguarded list endpoints, the `removeDeveloper` id-conflation — are exactly the class of bug that a mocked Prisma client would never catch, because the mock would faithfully return whatever the test told it to, hiding the real query's actual (wrong) `where` clause. Integration tests for every authorization-sensitive endpoint run against a real schema with real foreign keys and real data, specifically to make this class of bug visible in CI.

---

## 2. Priority Order (per CLAUDE.md §11: "prioritize business-critical logic, security boundaries, and graph correctness")

1. **`graph/` module** — every worked example from `05-graph-algorithm-spec.md` §7 becomes a literal unit test (linear chain, branching, cycle, multiple paths, disconnected service, empty/degenerate input). This is the highest-priority test target in the whole project: it is pure, has zero dependencies, is fully specified with exact expected outputs already written down, and is the component the audit found most likely to be wrong in the original (Audit §7).
2. **`authz/requireWorkspaceRole`** — this is the second-highest priority, because it is the single control standing between SPIDR and a repeat of the audit's top three findings (Audit §6/§9 items 1, 2, 5). Test matrix (minimum): owner access, lead access (scoped to their own domain vs. a different domain in the same workspace), developer access (read-only paths succeed, write paths rejected), non-member access (404, not 403, per `06-security-architecture.md` §1), and a nonexistent workspace id (also 404, indistinguishable from "not a member").
3. **Workspace cloning transaction** — integration test asserting the full id-remap is correct (domains → services → dependencies all point at newly-created ids, not the originals) and that a second clone correctly replaces the first (Audit §8 — this logic was verified correct in the original by reading, never by a passing test; it needs one now).
4. **Every authorization-sensitive endpoint**, as integration tests, specifically re-creating the audit's confirmed attack scenarios as regression tests: a non-member attempting `/workspaces/:id/clone`, a non-member attempting any "list by workspace" endpoint, a lead of one workspace attempting to act on a different workspace via the membership endpoints. These are not generic CRUD tests — they are the audit's findings, encoded as tests that must stay red until the fix exists and then stay green forever after.
5. **Dependency creation validation** — self-dependency rejection, duplicate-edge rejection (both app-level and the DB unique-constraint path), cross-workspace service rejection — all three were already correct in the original (Audit §7) and get regression tests to keep them that way.
6. **CRUD business rules** — domain/service/workspace deletion blocked while children exist, account deletion blocked while owning a workspace or leading a domain, uniqueness constraints (name collisions) — one test per rule, not exhaustive combinatorics.
7. **Frontend component tests** — role-gated rendering (owner/lead/developer see different action sets, matching `WorkspacePage`'s role branching in `02-system-architecture.md` §1), form validation feedback, graph rendering given a fixed nodes/edges fixture.
8. **End-to-end journeys** — the single most valuable Playwright test is the full "team lifecycle": register two users, one creates a team workspace and invites the other as a developer, the developer joins, a lead creates a domain/service/dependency, the graph renders it, an impact report is generated and its `affected`/`hopDepth` values are asserted against a known fixture (reusing one of `05-graph-algorithm-spec.md`'s worked examples end-to-end, not just at the unit level).

---

## 3. What Is Explicitly Not Chased

Per CLAUDE.md §11 ("Do not chase 100% code coverage blindly"): JSX markup/styling, trivial getters, and Express route-registration wiring are not targeted for dedicated tests — they're exercised incidentally by the integration and E2E suites above. No coverage percentage target is set as a goal in itself; the priority list in §2 is the actual spec of what must be tested, and it is scoped to be exhaustive on business-critical/security/graph logic rather than broad-but-shallow everywhere.

---

## 4. Required Quality Gates (CLAUDE.md §11, enforced in CI per `02-system-architecture.md` §8)

Before any milestone is considered complete, **all** of the following must pass, in this order (fail fast on the cheapest checks first):

1. `npm install` (or workspace-equivalent) succeeds for both `backend/` and `frontend/`.
2. Lint (ESLint, both packages) — zero errors.
3. Typecheck (`tsc --noEmit`, both packages) — zero errors. This gate did not exist at all for the original project (plain JS, no typechecking possible, Audit §2/§3) and is new to SPIDR entirely.
4. Unit tests (Vitest) — 100% pass, no skipped tests without an explicit, reviewed reason.
5. `prisma migrate deploy` against a throwaway MySQL service container — must apply cleanly (this is also how integration tests get a real schema to run against, `03-database-design.md` §8).
6. Integration tests (Vitest + Supertest, against that same database) — 100% pass, with special attention to the authorization-scenario regression tests from §2 item 4.
7. Production build (`vite build` for frontend, `tsc` build for backend) — succeeds with zero errors.
8. (As the frontend matures) Component tests and, at milestone boundaries where a full user journey is affected, the relevant Playwright E2E test(s).

A milestone is **not** "done" if any gate fails — this mirrors CLAUDE.md §14 Phase 4 exactly and is restated here as the literal CI pipeline, not just a narrative principle.

---

## 5. Honesty Rule (restated from CLAUDE.md §11/§19, binding on every future report)

Test results, coverage, and benchmarks are reported exactly as observed, every time — never estimated, rounded favorably, or asserted without having actually run the suite. If a gate fails, the milestone report says so plainly, states the specific failure, and either fixes it or explicitly defers it with a reason, rather than omitting the failure.
