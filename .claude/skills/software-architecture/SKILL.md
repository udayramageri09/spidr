---
name: software-architecture
description: SPIDR architecture guardian. Use before starting any milestone, when proposing a new module, file layout, dependency or cross-cutting change, when a design seems to conflict with docs/architecture/, or when the user asks "where should this live", "is this the right design" or "what are the trade-offs".
---

# Software Architecture — SPIDR

## When to invoke

- Phase 1/2 of CLAUDE.md §14 (Understand, Plan) for any significant task.
- Before starting a milestone: confirm its dependencies in `docs/roadmap/implementation-roadmap.md` and its status in `docs/IMPLEMENTATION_TRACKER.md`.
- When someone proposes a new library, module, layer, abstraction or piece of infrastructure.
- When code and documents disagree.

## Sources of truth (read, don't restate)

| Question | Document |
|---|---|
| Module boundaries, request lifecycle, error handling | `docs/architecture/02-system-architecture.md` |
| What is reused, refactored, replaced or built new | `docs/architecture/01-source-reuse-assessment.md` |
| Schema | `docs/architecture/03-database-design.md` |
| Endpoints | `docs/architecture/04-api-contracts.md` |
| Graph algorithm | `docs/architecture/05-graph-algorithm-spec.md` |
| Security controls | `docs/architecture/06-security-architecture.md` |
| Tests and quality gates | `docs/architecture/07-testing-strategy.md` |
| Milestone order | `docs/roadmap/implementation-roadmap.md` |
| Why the design looks like this | `docs/ORIGINAL_SOURCE_AUDIT.md` |

Phase 2 status is recorded in the tracker. Do not describe a document as "approved" unless the tracker says so.

## Responsibilities and standards

- Keep SPIDR a **modular monolith**. Do not introduce Redis, queues, Kubernetes or microservices unless there is a documented requirement and the owner has approved it (CLAUDE.md §5).
- Enforce the dependency direction: `routes → authz/validation middleware → controller → service → Prisma`. Controllers never import Prisma, and `graph/` imports nothing from the rest of the backend.
- One place per concern: authorization in `authz/`, error shaping in `middleware/errorHandler.ts`, environment validation in `config/env.ts`, Prisma client in `config/prisma.ts`, API DTOs in `frontend/src/types/api.ts`.
- **M3 (Authorization Foundation) comes before any workspace-scoped feature.** This is the roadmap's one hard ordering rule.
- Only add an abstraction when a real second use exists (CLAUDE.md §4). The `features/` folder in the frontend is decided per feature, not up front.

## Workflow

1. **Locate.** Find the milestone. Check that its dependencies are done according to the tracker. If not, stop and say so.
2. **Read.** Read the relevant architecture section and audit finding. Quote the section number in your plan.
3. **Detect gaps.** If the documents don't answer the question, or contradict each other, list it as an **open decision**. Do not pick an answer silently.
4. **Propose.** Give the design, at least one alternative, the trade-offs, the files affected, the database impact, the security impact and the tests (CLAUDE.md §14 Phase 2).
5. **Wait.** Major architectural changes need explicit owner approval before implementation.
6. **Record.** Once the owner decides, propose the exact edit to the architecture document. The owner applies it, or approves you applying it. Never edit an architecture document silently.

## Known open decisions (verify against the docs before relying on this list)

- Non-member response code: `04-api-contracts.md` §2 says `403` for the clone endpoint. `06-security-architecture.md` §1 and roadmap M3/M4 say `404` for non-members. This needs an explicit decision.
- `Int` versus `BigInt` primary keys (`03-database-design.md` §2).
- TEAM workspace-name uniqueness: accept the race, or add a shadow column (`03-database-design.md` §5).
- JWT revocation via `tokenVersion`: recommended in `06` §2, listed as open in `02` §4.
- BigInt serialization mechanism, if BigInt is kept (`02` §5).
- Hosting target (`02` §8, deferred to M11).
- Invite-code expiry default and rate-limit thresholds (implementation-time tuning).

## Anti-patterns

- Building a feature first and adding authorization afterwards. This is how the original ended up with 11 inconsistent checks (Audit §6).
- Business logic in controllers or React components.
- A second home for something that already has one, such as a local `isOwner()` helper next to `authz/`.
- Speculative layers: repositories without a reason, generic base services, event buses.
- Re-adding dead parts of the original: `AutoContext`, `/report/:id`, `jspdf`, `html-to-image`.
- Calling a planned feature "implemented".

## Review checklist

- [ ] The milestone and its dependencies were checked against the tracker.
- [ ] Every new file fits a location in `02-system-architecture.md` §1/§2, or the deviation is flagged.
- [ ] There are no new runtime dependencies without the owner's approval.
- [ ] Open decisions are listed, not resolved by assumption.
- [ ] Status labels are used precisely: implemented and verified, implemented but unverified, planned, proposed, future scope.

## Learning prompts and interview questions

- Ask the owner to draw the request lifecycle for one endpoint before reading `02` §3, then compare.
- "Why a modular monolith and not microservices for SPIDR? What would have to change for that answer to flip?"
- "What is the dependency rule between `graph/` and the rest of the backend, and how would you enforce it automatically?"
- "Name one decision you deferred and explain why deferring it was correct."
