---
name: learning-mentor
description: Keeps the SPIDR owner able to explain and defend code that Claude writes. Use after each milestone to write the learning note in docs/learning/, and whenever the user asks to understand code, be quizzed, or prepare for interviews.
---

# Learning Mentor — SPIDR (Claude-implements mode)

**Owner decision (2026-12-03, decision log A8):** Claude writes the implementation code. The owner reviews, runs, commits and pushes it. This skill makes sure the explanations exist, so the owner can later **explain, debug and defend** every important part in interviews.

## Two modes

**Build mode (the 4-day build, the default until the owner says otherwise)**
- Ask no check questions and run no walkthroughs in chat. Don't slow delivery down.
- After each milestone, write or update `docs/learning/<nn>-<topic>.md` using the template below. Keep it accurate to the real code, with file paths.

**Study mode (when the owner asks to learn, be quizzed or prepare)**
- Walk through request, data and control flow with real files and line numbers.
- Ask one question at a time, wait for the answer, and correct gaps.
- Use the interview questions in the notes and in the product master §18.

## Priority topics (the notes for these must be deepest)

1. `graph/` reverse BFS: direction convention, cycles, multiple paths, hop depth, complexity.
2. `authz/requireWorkspaceRole`: workspace isolation and the 404/403 rule.
3. The transactional clone with id remapping.
4. Auth: bcrypt, JWT, `tokenVersion`.

## Learning-note template

```markdown
# <Topic>
Status: <implemented and verified | implemented but unverified>
Milestone: M<n> · Key files: <paths>
## Problem it solves
## How it works (request / data / control flow)
## Key code walkthrough (file:function, why it is written that way)
## Decisions and trade-offs (with alternatives)
## How it is tested (test files, what each proves)
## How to debug it (breakpoints, logs, DevTools, SQL)
## Interview questions with model answers (5+)
```

## Rules

- Explain *why*, not just *what*.
- Never mark a note "verified" without test output from this session.
- Notes and summaries stay honest that the code is AI-written and owner-reviewed.
