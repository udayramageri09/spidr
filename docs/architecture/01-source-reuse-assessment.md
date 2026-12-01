# SPIDR — Source Reuse Assessment (Phase 2.B)

**Purpose:** For every major feature area identified in the original project, decide whether SPIDR will **reuse it as a reference** (read it while building something new, port no code), **refactor** (port the logic, restructure/harden it), **replace** (keep the concept, discard the implementation), or **build new** (no usable original counterpart). Every decision below is grounded in a specific finding from [`docs/ORIGINAL_SOURCE_AUDIT.md`](../ORIGINAL_SOURCE_AUDIT.md) — cited by section — not restated from memory.

**Legend:** 🔵 Reuse as reference · 🟡 Refactor · 🟠 Replace · 🔴 Build new

---

## 1. Authentication (register/login/JWT/bcrypt)

**Decision: 🟡 Refactor.**

**Why:** The original's core pattern is sound — bcrypt with cost factor 10, a minimal JWT payload (`{ userId }`, 1-day expiry), roles re-derived from the database on every request rather than embedded in the token (Audit §6, §9 item 10). This is exactly the pattern CLAUDE.md §6/§12 asks for and is worth keeping conceptually. It cannot be ported as-is because:
- It's plain JS; SPIDR is TypeScript (decision #2).
- It has a confirmed secret-to-logs leak (`console.log(process.env.JWT_SECRET)`, Audit §3, §9 item 3) that must not be re-introduced.
- Its password policy is weak (6 chars + 1 special character, Audit §6) and needs a deliberate, documented policy for SPIDR rather than silent inheritance.
- There's no refresh-token or logout/revocation story in the original at all — SPIDR needs to decide (in §C/§G of this phase) whether a 1-day access token with no revocation is acceptable or whether a revocation list / shorter expiry is needed.

**What changes:** Re-implement register/login/delete-account in TypeScript, keep the "derive roles per request" pattern, remove all `console.log` of secrets, define an explicit password policy, and decide the token-lifetime/revocation question explicitly rather than copying the original's implicit choice.

---

## 2. Authorization / RBAC middleware

**Decision: 🟠 Replace.**

**Why:** This is the single most consequential decision in this assessment. The original's 11 separate authorization functions (Audit §6) work individually but have no shared abstraction, which is the direct, verified root cause of three defects: the unauthenticated workspace-clone endpoint (Audit §6, §9 item 1 — **Critical**), the three unauthenticated "list by workspace" read endpoints (Audit §6, §9 item 2 — **High**), and the globally-scoped-instead-of-workspace-scoped `canInviteDevelopers` check (Audit §6, §9 item 5 — **Medium**, masked by luck elsewhere). CLAUDE.md §4 (DRY, SOLID) and the new architectural decision #5 ("never trust a workspace ID without verifying access") both require a single, reusable, workspace-scoped authorization system rather than 11 bespoke copies of the same pattern. There is no safe way to "refactor" 11 independently-written functions into consistency without effectively rewriting the abstraction — so this is a replacement, not a refactor, even though the *concept* (owner/lead/developer checks keyed off workspace and domain membership) is fully reused.

**What changes:** One parameterized, testable authorization layer (exact design in `02-system-architecture.md` §Authentication and Authorization) that every route composes, replacing all 11 original functions. The *business rules* each one encoded (who can rename a workspace, who can create a service, etc.) are preserved — only the implementation pattern changes.

---

## 3. Workspace management (team/personal, membership, roles)

**Decision: 🟡 Refactor.**

**Why:** The data model and the create/rename/delete/list logic are correct and well-tested-by-reading (Audit §3 transaction usage, §4 schema). The only defect is the missing authorization gate on cloning (covered under #2 above, and under #4 "Workspace cloning" below) and the TOCTOU risk from app-level-only uniqueness checks (Audit §4, §9 item 9). The business logic itself — team vs. personal distinction, owner-only mutation rights, search-by-name — is worth keeping.

**What changes:** Port the logic to TypeScript services, add DB-level unique constraints (`@@unique([workspace_name, workspace_type])` is not quite right since two different owners can have same-named personal workspaces — the real constraint needs to be `@@unique([owner_user_id, workspace_name, workspace_type])` for PERSONAL and a separate uniqueness rule for TEAM names; finalized in `03-database-design.md`), and route every mutation through the new authorization layer from #2.

---

## 4. Workspace cloning

**Decision: 🟡 Refactor** (logic) **+ fix required before reuse** (authorization).

**Why:** The clone transaction itself — delete-old-clone-if-exists, then clone domains → services → dependencies with id remapping via `Map`s, all inside one `$transaction` — was traced end-to-end and found correct (Audit §8). This is good, reusable transaction design. But the endpoint guarding it has **no membership check at all** (Audit §6, §8, §9 item 1 — the audit's top Critical finding) and uses sequential `create` calls that won't scale to large workspaces (Audit §8). Both are fixable without discarding the core approach.

**What changes:** Port the id-remapping transaction pattern, add the missing authorization check (caller must be OWNER or a LEAD member of the source workspace) as the very first thing implemented against the new authorization layer, and evaluate `createMany` vs. sequential `create` for the services/dependencies clone step once the target ORM/DB combination is pinned down (Prisma 6 + MySQL — `createMany` doesn't return generated ids on MySQL, so the id-remap strategy needs re-validating against that constraint, not assumed).

---

## 5. Domain management (CRUD, lead assignment)

**Decision: 🟡 Refactor.**

**Why:** Create/rename/delete logic is correct, including the correct blocking of domain deletion while services still exist (Audit §3). The only defects are shared infrastructure problems already covered elsewhere: duplicated authorization logic (#2), app-level-only name uniqueness (#3), and leftover debug logging (Audit §3 — `console.log` in `createDomain`).

**What changes:** Port the business rules, remove debug logging, add `@@unique([workspace_id, domain_name])` at the DB level, route through the new authorization layer.

---

## 6. Service management (CRUD, metadata, ownership)

**Decision: 🟡 Refactor.**

**Why:** Straightforward CRUD with correct dependent-existence checks before delete (Audit §3). The `status` field being a free-text `VarChar(50)` instead of an enum is a real but minor defect (Audit §4). The duplicate/dead `GET /:workspaceId/dependencies` route that actually calls the services handler (Audit §5) is dead weight, not logic to port.

**What changes:** Port CRUD logic, promote `status` to a proper Prisma enum, drop the dead duplicate route, route through the new authorization layer.

---

## 7. Dependency management (create/delete, validation)

**Decision: 🟡 Refactor.**

**Why:** This is one of the original project's genuine strengths. Self-dependency rejection, duplicate-dependency rejection at **both** the application layer and the database layer (`@@unique`), and cross-workspace service validation on creation are all verified correct (Audit §7). This logic should be ported close to as-is.

**What changes:** Port directly to TypeScript, keep the DB-level unique constraint, route authorization through the new layer (currently `canManageDependency`/`canDeleteDependency`, folded into the new system per #2).

---

## 8. Graph algorithm (blast-radius DFS)

**Decision: 🔴 Build new** (algorithm) **+ 🟡 Refactor** (supporting data loading).

**Why:** This is the other consequential decision. The audit's highest-confidence correctness finding (Audit §7) is that the DFS very likely traverses the **wrong direction** relative to the stated dependency convention, and it is written as an inline closure inside an HTTP-adjacent service function rather than a standalone, pure module — a direct violation of CLAUDE.md §7's explicit requirement. Architectural decision #7/#8 (standalone pure TypeScript module, reverse adjacency) cannot be satisfied by refactoring the existing closure in place — the traversal direction, the data structure it's built from, and its location in the codebase all need to change. The *concept* (visited-set DFS, cycle safety, duplicate-visit prevention — all independently verified correct, Audit §7) is reused; the concrete code is not.

**What changes:** A new, standalone `graph/` module (zero Express/Prisma imports) implementing reverse-adjacency traversal, computing hop depth and impact paths (neither of which the original computes or exposes, despite the DFS internally visiting nodes at different depths — Audit §14), fully specified in `05-graph-algorithm-spec.md`. The service layer's job becomes: load services + dependencies from Prisma, build the adjacency structure the module expects, call the pure function, map the result back to an API response — a thin, refactored wrapper around a brand-new core.

---

## 9. Dependency visualization (React Flow + Dagre)

**Decision: 🔵 Reuse as reference.**

**Why:** The integration pattern — `@dagrejs/dagre` wrapped in a small, isolated `graphLayout.js` utility; `reactflow` configured with `fitView`, scroll/pinch zoom, a fullscreen toggle, and a label-matching search box (Audit §2) — is clean, correctly separated from business logic, and has no identified defects. There's nothing to fix, but it's plain JSX with no types, built for the original's exact (different) component tree, so SPIDR's React+TypeScript version will be written fresh using this as the model for *how* to wire Dagre layout into React Flow, not as code to copy in.

**What changes:** Nothing is ported verbatim. The approach (isolate layout math in a pure function, let React Flow own rendering/interaction) is the reference; SPIDR's actual components are new, typed, and built against SPIDR's own node/edge data shape (which will differ once hop-depth/impact-path data exists, per #8).

---

## 10. Database schema

**Decision: 🟡 Refactor.**

**Why:** The seven-table structure (Audit §4, corrected count) is a solid, relationally-correct starting point — appropriate FK indexing, and the one place a DB-level constraint was actually used (`dependencies` uniqueness) works well. The defects are all specific and fixable: no migration history at all (Audit §4, §11), `onDelete: NoAction` everywhere with every multi-step delete handled explicitly in app code (this is already backed by a DB-level constraint in MySQL — `NO ACTION` is enforced the same as `RESTRICT` there, so a code path that forgot to delete children first would fail loudly rather than orphan rows; see the corrected note in Audit §4 — but it still means every deletion path has to remember to clean up children explicitly, which is extra ceremony worth deciding on deliberately per relationship rather than defaulting to), missing uniqueness constraints on workspace/domain names, and a `status` field that should be an enum. None of these require a different *shape* — they require hardening the same shape.

**What changes:** Same seven entities and relationships, now with real Prisma migrations from the first commit, explicit `onDelete` decisions per relationship (made deliberately, not defaulted — see `03-database-design.md`), the missing unique constraints added, and `services.status` as an enum. Full design in `03-database-design.md`.

---

## 11. Frontend application structure (pages, API layer, state)

**Decision: 🔵 Reuse as reference** (API layer pattern) **+ 🔴 Build new** (components, routing, types).

**Why:** The `api.js` axios-interceptor + `workspaceService.js` single-source-of-truth pattern (Audit §2) is a good, simple separation worth modeling SPIDR's API layer on. Everything else needs rebuilding: there's no TypeScript anywhere in the original (architectural decision #1 requires it), there's a dead route+page (`/report/:id` → a 6-line stub, Audit §2), a dead context file (`AutoContext.jsx`, 0 bytes, zero imports, Audit §2), and two unused dependencies (`jspdf`, `html-to-image`, Audit §2) that imply an abandoned PDF-export feature SPIDR has not been asked to build. None of the actual page/component code can be typed in place without being substantially rewritten.

**What changes:** New TypeScript React components and pages, modeled on the original's API-layer separation pattern but not copied from it; the dead route, dead context file, and unused PDF dependencies are dropped rather than ported (Audit §13 item 10, §16).

---

## 12. DevOps (Docker, CI/CD)

**Decision: 🟡 Refactor** (Dockerfiles) **+ 🔴 Build new** (CI, Compose, migrations-in-deployment).

**Why:** Both original Dockerfiles are genuinely well-built — multi-stage, non-root user in the backend image, build-time `VITE_API_URL` arg in the frontend image (Audit §11) — and are worth adapting almost directly. But there is **no CI pipeline at all** in the original (no `.github/workflows`), **no `docker-compose.yml`** (each Dockerfile stands alone, with no documented way to run backend + frontend + MySQL together locally), and **no migration step in the deployment story** (Audit §4, §11) — these have no original-project baseline to inherit and must be designed from scratch against CLAUDE.md §13.

**What changes:** Adapt the two Dockerfiles (update for TypeScript build steps — a `tsc`/build stage is new, since the original has no compile step). Build `docker-compose.yml` (backend + frontend + MySQL, local dev networking) and `.github/workflows/ci.yml` (lint, typecheck, test, build) from scratch per CLAUDE.md §13, informed by — but not copied from — the original's environment-variable requirements reconstructed in the audit (Audit §9 item 11).

---

## 13. Testing

**Decision: 🔴 Build new.**

**Why:** Zero automated tests exist anywhere in the original project (Audit §10 — `package.json`'s test script is a stub, no test files found anywhere). There is nothing to refactor or reuse; CLAUDE.md §11's quality gates have no baseline whatsoever here.

**What changes:** A full test suite built from scratch, prioritized per CLAUDE.md §11 toward business-critical logic, security boundaries, and graph correctness — detailed in `07-testing-strategy.md`.

---

## Summary Table

| Feature area | Decision | Primary reason |
|---|---|---|
| Authentication | 🟡 Refactor | Sound pattern, but secret-logging bug, weak password policy, and language change force a rewrite |
| Authorization / RBAC | 🟠 Replace | 11 bespoke functions are the root cause of the audit's top 3 findings |
| Workspace management | 🟡 Refactor | Correct logic; needs DB-level constraints + new authz layer |
| Workspace cloning | 🟡 Refactor + fix | Transaction logic verified correct; authorization gate is missing entirely |
| Domain management | 🟡 Refactor | Correct logic; minor hardening only |
| Service management | 🟡 Refactor | Correct logic; `status` should be an enum |
| Dependency management | 🟡 Refactor | A genuine original-project strength; port close to as-is |
| Graph algorithm | 🔴 Build new | Direction is very likely wrong; must be a standalone module per CLAUDE.md §7 |
| Graph visualization | 🔵 Reference only | Good integration pattern, but no TypeScript/typed-data version exists to port |
| Database schema | 🟡 Refactor | Same seven-entity shape; add migrations, constraints, cascade decisions |
| Frontend structure | 🔵 Reference (API layer) / 🔴 New (rest) | No TypeScript; dead code to drop, not port |
| DevOps | 🟡 Refactor (Docker) / 🔴 New (CI, Compose) | Dockerfiles are good; nothing else exists to inherit |
| Testing | 🔴 Build new | Zero tests exist in the original |

No feature area was classified without a specific audit citation. Where the original project simply has no equivalent (CI, Compose, tests, the standalone graph module), that is stated plainly as "build new," not implied by omission.
