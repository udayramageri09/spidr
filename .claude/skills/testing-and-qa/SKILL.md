---
name: testing-and-qa
description: Test design, quality gates and honest result reporting for SPIDR (Vitest, Supertest, React Testing Library, Playwright). Use when writing or reviewing tests, deciding what to test, investigating a failing test or CI run, or before declaring any task or milestone done.
---

# Testing and QA — SPIDR

## When to invoke

- Before implementation: define test cases and acceptance criteria (CLAUDE.md §14 Phase 2).
- While implementing: tests alongside code.
- Before saying "done": run the quality gates.
- When a test or CI job fails.

## Source of truth

`docs/architecture/07-testing-strategy.md` (tools, priority order, gates, honesty rule) and each milestone's "Tests and acceptance criteria" in the roadmap.

## Priority order (abridged from `07` §2)

1. `graph/` — the six worked examples as literal unit tests.
2. `authz/requireWorkspaceRole` — full role matrix incl. non-member and nonexistent workspace.
3. Workspace cloning transaction — id remap correctness, second clone replaces first.
4. Authorization regression tests recreating audit findings (non-member clone, non-member list endpoints, cross-workspace lead).
5. Dependency validation — self, duplicate, cross-workspace.
6. CRUD business rules — blocked deletes, uniqueness.
7. Frontend component tests — role-gated rendering, form validation, graph fixture rendering.
8. Playwright "team lifecycle" journey.

## Standards

- **Integration tests use a real, throwaway MySQL** with migrations applied — not a mocked Prisma client. The original's bugs were wrong `where` clauses that mocks would hide.
- Each test asserts one behaviour with a name that states it ("returns 404 when caller is not a member").
- Arrange data explicitly per test; no order dependence between tests.
- Test behaviour through public interfaces, not private internals.
- Regression test first for every bug fix: it must fail before the fix.
- No coverage-percentage target; the priority list is the spec (`07` §3).

## Quality gates (`07` §4, in order — fail fast)

1. Install 2. Lint 3. Typecheck (`tsc --noEmit`) 4. Unit 5. `prisma migrate deploy` on a throwaway DB 6. Integration 7. Production build 8. Component/E2E where relevant.

## Honesty rule (binding)

Report results exactly as observed: command run, pass/fail counts, failing test names and the relevant error. Never write "tests pass" without having run them in this session. If a gate couldn't be run (no DB, missing dependency), say so and mark the work **implemented but unverified**.

## Workflow for a failing test

1. Read the full failure output; identify expected vs actual.
2. Decide: is the test wrong or the code wrong? Justify with the spec.
3. Reproduce in isolation (`vitest run -t "<name>"`), then step through in the debugger.
4. Explain the root cause before changing anything. Never weaken an assertion to make it pass without owner agreement.

## Anti-patterns

- Snapshot tests of large structures as a substitute for specific assertions.
- Testing that a mock was called instead of observable behaviour.
- `.skip`/`.only` left in committed code.
- Sleeping instead of awaiting conditions in Playwright.
- "Fixing" flaky tests with retries without finding the cause.
- Fabricated or rounded-up results.

## Review checklist

- [ ] Tests exist for every acceptance criterion of the task.
- [ ] Authorization-sensitive endpoints have non-member and wrong-role tests.
- [ ] All gates run; output quoted, not paraphrased into success.
- [ ] No skipped tests without a written reason.

## Interview questions

- "What's the test pyramid and why is it shaped that way?"
- "Give a SPIDR bug an integration test catches but a unit test can't."
- "Why didn't you mock the database in integration tests?"
- "How do you know your graph tests would catch a reversed traversal?"
