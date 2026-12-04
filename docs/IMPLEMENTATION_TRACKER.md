# SPIDR — Implementation Tracker

This file tracks real implementation progress. Update it when a milestone is completed (CLAUDE.md §14). Full detail for every milestone lives in [`docs/roadmap/implementation-roadmap.md`](roadmap/implementation-roadmap.md). Decisions that override earlier architecture text are in [`docs/architecture/08-decision-log.md`](architecture/08-decision-log.md).

**Current phase:** Phase 3 (Implementation). The Phase 2 architecture was approved on 2026-12-03 (decision log A5). Build mode: Claude implements, and the owner reviews and commits (decision log A8). The target is all milestones by 2026-12-07.

| # | Milestone | Status | Notes |
|---|---|---|---|
| M0 | Project Scaffolding & Tooling | DONE | lint/typecheck/build green both packages; MySQL container healthy on port 3307 (3306 taken locally) |
| M1 | Database Foundation | DONE | Int PKs, tokenVersion (A2, A4); migration applied + constraint checks verified against real MySQL |
| M2 | Authentication | DONE WITH KNOWN ISSUES | register/login/delete-me; tokenVersion revocation (A4); 14 unit + 12 integration tests, all gates green. Known issue: `npm audit` reports 4 high-severity findings in `deepmerge-ts`/`effect`, transitive dev-only dependencies of `@prisma/config` (Prisma's CLI tooling) — not reachable from the running app. Fix requires `prisma@7` (breaking change), not undertaken mid-milestone; owner to decide when to schedule it. |
| M3 | Authorization Foundation | DONE | getWorkspaceRoles + requireWorkspaceRole + 3 resolvers (04 §8); 404/403 rule (A1); 5 unit + 32 integration tests (19/19, 44/44 incl. M2's), all gates green. Post-merge fix: ids beyond MySQL's `Int` range threw PrismaClientValidationError → 500 instead of failing closed; fixed with an upper-bound check in the shared id validator, regression-tested (`authz.invalidIds.test.ts`). Hard dependency for M4–M11 |
| M4 | Workspace Management (incl. clone endpoint + auth gate) | DONE | create (TEAM invite code in-transaction, A3 name check)/list/search/graph/rename/delete/clone, all per 04 §2; headline clone regression test (non-member → 404, no row created) passing; 29 new integration tests, all gates green. Post-merge fixes: cloning a PERSONAL workspace is now rejected (409 — cloning exists to copy a TEAM workspace into a personal sandbox); verified/tested that the cloning user becomes lead of every cloned domain regardless of their role on the source. |
| M5 | Domain & Service Management, Membership & Invites | DONE | B1–B4. Per-domain `requireDomainLead` built (the hard requirement M3 deferred), used by every domain/service/member write; domains (create incl. join-as-lead via invite code, list, rename, delete)/services (create/list/update/delete)/invites (GET, revocation respected)/membership (join rate-limited, list, surrogate-id removal — the M5 headline regression test) all implemented per 04 §3/§4/§7, 06 §3/§5; P2002/P2003 mapped to ConflictError on every write that can hit them. 39 new integration tests, all covering the "lead of domain A cannot touch domain B" matrix explicitly (19/19 unit, 112/112 integration incl. all prior milestones' tests), all gates green |
| M6 | Dependency Management & Graph Visualization | DONE | Backend: dependency create/delete/list (04 §5), lead-of-source-OR-target-domain authz (new, not reusable from requireWorkspaceRole/requireDomainLead), self-dependency + duplicate-edge rejection at both app and DB level, cross-workspace service rejection; 11 new integration tests (19/19 unit, 123/123 integration incl. all prior milestones'). Frontend (minimal; polish is M9): api/client.ts + auth interceptor, types/api.ts, login/register pages, dashboard, workspace page with GraphCanvas (React Flow + Dagre, LR layout, arrows source→target, search, zoom/fit view via Controls); utils/graphLayout.ts has zero React Flow imports per 02 §1. Component tests: 5/5 (buildFlowGraph unit-tested as pure data; GraphCanvas itself a lighter DOM smoke test, since jsdom can't reliably render React Flow edges — see learning note). Post-review fix (found via manual browser check, not caught by tests): edges looped around boxes instead of running LR, since React Flow's default node defaults handles to top/bottom regardless of layout direction — fixed with sourcePosition: Right / targetPosition: Left on every node, regression-tested. All gates green both packages. |
| M7 | Graph Algorithm Module & Blast-Radius Analysis | NOT STARTED | B8, B9 |
| M8 | Workspace Cloning (completion/hardening) | NOT STARTED | |
| M9 | Frontend Pages, Polish, and Accessibility | NOT STARTED | |
| M10 | Testing Hardening & End-to-End | NOT STARTED | |
| M11 | DevOps: Compose, CI/CD, Deployment | NOT STARTED | hosting deferred (B14) |

Status values: NOT STARTED · IN PROGRESS · DONE (all quality gates passed, results recorded) · DONE WITH KNOWN ISSUES (listed in Notes).

## Phase History

| Phase | Deliverable | Status |
|---|---|---|
| Phase 1 — Original Source Audit | [`docs/ORIGINAL_SOURCE_AUDIT.md`](ORIGINAL_SOURCE_AUDIT.md) | Complete, reviewed and approved |
| Phase 1 (preliminary) — Repository Readiness Audit | [`docs/REPOSITORY_READINESS_AUDIT.md`](REPOSITORY_READINESS_AUDIT.md) | Complete (superseded) |
| Phase 2 — Target Architecture & Planning | [`docs/architecture/`](architecture/) (01–08), [`docs/roadmap/`](roadmap/implementation-roadmap.md) | **Approved 2026-12-03** with the decision log |
| Dev environment — Claude Code setup | `.claude/`, `docs/CLAUDE_CODE_WORKFLOW.md` | Complete, verified 2026-12-01 |
| Phase 3 — Implementation | This table | In progress from 2026-12-03 |
