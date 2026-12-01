# SPIDR — Claude Code Workflow

How to work with Claude Code on SPIDR day to day. It does not restate CLAUDE.md. CLAUDE.md, `docs/architecture/` and `docs/roadmap/` remain the source of truth.

---

## 1. What is configured

| Piece | Location | Purpose |
|---|---|---|
| Project instructions | `CLAUDE.md` | Rules, stack, workflow, learning contract |
| Skills | `.claude/skills/<name>/SKILL.md` | Focused playbooks Claude loads when relevant, or when you call them |
| Project permissions | `.claude/settings.json` | Manual mode, no bypass mode, deny/ask rules for Git, deps, DB, cloud, secrets |
| Personal overrides | `.claude/settings.local.json` | Your own approvals ("don't ask again"). Keep it git-ignored. |
| Status | `docs/IMPLEMENTATION_TRACKER.md` | What is actually done |
| Learning notes | `docs/learning/` | One file per major topic (created as features land) |

## 2. Skills and when to use them

Claude loads a skill automatically when your request matches its description. You can also force one with `/skill-name`, or by saying "use the graph-algorithms skill".

| Skill | Use it for | Typical prompt |
|---|---|---|
| `software-architecture` | Starting a milestone, placing new code, design trade-offs, doc conflicts | "Plan M3. Check dependencies and open decisions first." |
| `backend-engineering` | Routes, controllers, services, middleware, transactions, API debugging | "Help me design the workspaces service. I'll write it." |
| `frontend-engineering` | Pages, components, React Flow/Dagre, UI states, accessibility | "Review GraphCanvas for accessibility and state handling." |
| `database-engineering` | Schema, migrations, constraints, `onDelete`, query debugging | "Review my schema.prisma against 03-database-design.md." |
| `graph-algorithms` | `backend/src/graph/`, blast radius, BFS, fixtures | "Give me the M7 tasks. Start at Level 1." |
| `api-design` | Endpoint contracts, status codes, DTO drift | "Does my DELETE /domains/:id match the contract?" |
| `testing-and-qa` | Test design, gates, failing tests/CI | "What tests does M4 need? Then run the gates." |
| `security-review` | Authz, JWT, validation, secrets, invites, headers | "Security-review this diff." |
| `devops-engineering` | Dockerfiles, Compose, CI, deployment docs | "Explain this Compose healthcheck line by line." |
| `code-review` | Reviewing any diff, yours or Claude's | "/code-review. Review my uncommitted changes." |
| `learning-mentor` | Teach-first sequence, hints, learning notes, interview prep | "Teach me JWT revocation before we build M2." |

The graph edge convention is fixed in `graph-algorithms`: **A → B means A depends on B. If B fails, A may be impacted. Use reverse adjacency for impact analysis.**

## 3. Plan mode or Manual mode

`Shift+Tab` cycles modes in the CLI. The VS Code extension has a mode selector. Manual (`default`) is the configured default. Bypass mode is disabled.

| Use **Plan mode** when | Use **Manual mode** when |
|---|---|
| Starting a milestone (CLAUDE.md §14 Phases 1–2) | Implementing an approved plan |
| The task touches several modules or the schema | Running tests, lint, typecheck, build |
| You want options and trade-offs before any edit | Making small, well-understood edits |
| Investigating a bug before deciding on a fix | Applying review fixes you agreed on |

In Plan mode, Claude reads and proposes but doesn't edit. Approve the plan, then switch to Manual mode. Avoid `acceptEdits` for core logic, because you should see each edit. Auto mode is not disabled by these settings. The deny and ask rules still apply in auto mode, but routine prompts are replaced by a classifier. Use it rarely, if at all.

## 4. How to ask for work

**Implementation (a significant feature)**
```
Milestone M<n>, task: <what>. Check the tracker and dependencies first.
Teach-first: explain the concept, propose the design + one alternative,
then give me the task with acceptance criteria. I'll implement; start at Level 1.
```

**Implementation (boilerplate or scaffolding)**
```
Scaffold <x> per 02-system-architecture.md. Explain each generated file briefly
and ask me one question to check I understand it.
```

**Debugging**
```
Bug: <symptom>. Exact request/command: <...>. Expected: <...>. Actual: <...>.
Don't fix yet — help me find the root cause. Suggest where to put a breakpoint.
```

**Code review**
```
/code-review — review my uncommitted changes for M<n>. Blockers first,
with file:line and a failure scenario. Hints, not rewrites.
```

**Security review**
```
/security-review — check every route this diff adds against 06-security-architecture.md.
```

## 5. Learning notes

- One file per major topic in `docs/learning/`, using the template in the `learning-mentor` skill.
- Claude drafts the explanation sections. **You** write "Mistakes I made" and your own interview answers.
- Update the note's status line honestly: implemented and verified, implemented but unverified, or planned.
- After each milestone, ask: "Quiz me on M<n>. 5 interview questions, one at a time, then give me feedback."

## 6. Verifying changes

Before anything is "done", the gates in `docs/architecture/07-testing-strategy.md` §4 run in order: install → lint → typecheck → unit → migrate deploy → integration → build (→ component/E2E when relevant).

- Ask Claude to run them and **quote the actual output**. A claim with no output counts as unverified.
- Read the diff yourself in VS Code's Source Control panel before committing.
- For UI work, open the app and use the feature. Typecheck passing does not show that the UI works.
- You update the tracker row, or approve Claude's proposed update, only after the gates pass.

## 7. Git

You make every commit and push. Claude may run read-only Git (`status`, `diff`, `log`, `show`) and propose commands. The settings deny commit, push, merge, rebase, reset --hard, clean, branch deletion, tag deletion, remote and identity changes. They also ask before add, restore, checkout, switch, stash and any `git -C`/`git -c` form. Section 9 lists what these rules can't catch.

## 8. Claude Desktop, claude.ai Project and VS Code

- **The repository is the source of truth.** Both the VS Code extension and the CLI read `CLAUDE.md`, `.claude/skills/` and `.claude/settings.json` from the repo, so they share the same rules automatically.
- **The claude.ai Project holds copies** of CLAUDE.md and the docs. Use it for discussion, design reviews, interview practice and reading. Copies drift. After changing a doc in the repo, re-upload it to the Project and delete the old version.
- **Project instructions vs CLAUDE.md:** if they ever disagree, CLAUDE.md in the repo wins. Fix the Project instructions to match.
- Settings in `.claude/settings.json` apply to Claude Code (CLI and VS Code). They do **not** apply to chats on claude.ai or to the desktop app's cloud sessions. The written rules in CLAUDE.md still apply there.
- Decisions made in a claude.ai chat aren't real until they are written into the repo docs and committed by you.

## 9. Permission rules are a safety layer, not a guarantee

- Rules match the command text Claude writes. Different forms of the same command can slip past a rule:
  - **Absolute paths or wrappers:** `/usr/bin/git push`, `"C:\Program Files\Git\cmd\git.exe" push`, `sh -c 'git push'`, `bash -c`, `cmd /c`, `pwsh -Command`.
  - **Aliases:** a Git alias such as `git p` → `push`, or a shell alias or function.
  - **Scripts:** an npm script, Makefile, or a Node/Python script that runs Git or Prisma inside it. For example, `npm run db:reset` is not matched by the Prisma rules.
  - **Option order:** `git --no-pager push` or `git -P push`. `git -C`, `git -c`, `--git-dir` and `--work-tree` are set to *ask* for this reason.
- Read rules for `.env` cover Claude's file tools and recognised shell commands (`cat`, `head`…). They don't cover a script that opens the file itself.
- "Yes, and don't ask again" saves allow rules to `.claude/settings.local.json`. Deny rules still win over them, but review that file occasionally.
- **Your review of each command is the real control.** Read the command in every prompt before approving, especially for anything inside `npm run`, `npx`, `sh -c` or a script file.

## 10. Handing off between sessions

At the end of a working session, ask Claude:

```
Write a handoff note: milestone and task, what changed (files), gates run with
actual results, status labels, open decisions, next step, and anything I must
do manually (commits, approvals).
```

Save it as `docs/handoff/YYYY-MM-DD.md`, or paste it into the claude.ai Project. Start the next session with:

```
Read CLAUDE.md, docs/IMPLEMENTATION_TRACKER.md and docs/handoff/<latest>.md.
Run git status and git log -5. Summarise where we are before doing anything.
```

Never let a handoff note claim work is verified unless the gates ran in that session.
