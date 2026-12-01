---
name: code-review
description: Structured, critical review of SPIDR diffs — the owner's code or Claude's. Use when the user asks for a review, before reporting a task as done (CLAUDE.md §14 Phase 5), or when inspecting git diff/status output for problems.
---

# Code Review — SPIDR

## When to invoke

- "Review my code / this diff / this file."
- Phase 5 (Review) of every significant task before the Phase 6 report.
- After the owner implements a hands-on exercise (`learning-mentor` Level 4).

## Inputs

Use read-only Git only: `git status`, `git diff`, `git diff --staged`, `git log`. Never stage, commit, stash, restore or reset to "clean up" — suggest commands for the owner instead.

## Review order (highest value first)

1. **Correctness against spec** — does it do what the contract/spec/milestone says? Check `04`, `05`, roadmap acceptance criteria.
2. **Security** — authz on every workspace route, input validation, no secrets/stack traces/logged tokens (see `security-review`).
3. **Data integrity** — transactions for multi-writes, constraints relied on, `onDelete` respected.
4. **Graph direction** — any impact logic uses reverse adjacency (`graph-algorithms`).
5. **Tests** — do tests exist for the new behaviour and its denial/edge paths? Were they run?
6. **Design** — layering respected, no duplication of authz/validation/serialization, no speculative abstractions.
7. **Readability** — names, function size, comments for non-obvious decisions.
8. **Hygiene** — debug statements, dead code, unused imports, `.only`/`.skip`, unrelated changes, stray files.

## Output format

For each finding:
- **Severity**: Blocker / Should fix / Suggestion / Question
- **Where**: `path:line`
- **What**: the defect in one sentence
- **Why it matters**: concrete failure scenario (input → wrong result)
- **Direction**: how to fix — for the owner's code, a hint or pointer first, not a rewrite (see `learning-mentor`)

End with: what's good (specific, brief), gates run and their actual results, and the overall verdict (ready / ready after blockers / needs rework). Do not approve weak code to be agreeable.

## Review of Claude's own changes

Apply the same checklist with extra suspicion: unrelated edits, invented APIs, unverified claims, missing tests. State which gates you actually ran.

## Anti-patterns in reviewing

- Nitpicks before blockers.
- "Looks good" without having read the whole diff.
- Rewriting the owner's code wholesale instead of explaining.
- Findings without a failure scenario.
- Claiming tests pass without running them.

## Checklist (CLAUDE.md §14 Phase 5)

- [ ] No unnecessary files or unrelated changes
- [ ] No debugging statements
- [ ] No hardcoded secrets
- [ ] No duplicated logic
- [ ] Validation present
- [ ] No authorization gaps
- [ ] Error handling complete and centralized
- [ ] Docs updated where behaviour changed

## Learning prompts

- Ask the owner to self-review first and list three risks before you review.
- Ask them to explain one finding back in their own words before fixing it.
- Interview: "Walk me through how you review a pull request. What do you look at first and why?"
