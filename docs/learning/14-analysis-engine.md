# M13 — Analysis Engine: Multi-Source Impact, Root-Cause Inference, Cycles, Risk, What-If

Status: implemented and verified
Milestone: M13 · Key files: `docs/architecture/10-analysis-spec.md`, `backend/src/graph/{multiSource,rootCause,scc,condensation,criticality,pathFinder,neighborhood}.ts`, `backend/src/recommendations/**`, `backend/src/modules/analysis/**`

This is the deepest milestone yet, and the learning note reflects that — particularly §3 (root-cause inference), which is the first algorithm in SPIDR that produces a *ranked hypothesis* rather than a deterministic fact, and therefore the first one that needs a genuinely defensible answer to "why do you trust this ranking?"

## Problem it solves

M7 answered one question well: "if this one service fails, what's affected?" Real incidents are messier than that in two specific ways M7 couldn't address:

1. **Multiple things are already failing when you start investigating**, and you don't yet know which failure is the *cause* and which are *symptoms*. "Payment is down AND Checkout is down — which one actually broke, and which one broke *because* the other one did?"
2. **The dependency graph has structural weaknesses that exist whether or not anything is failing right now** — cycles, services whose blast radius covers half the workspace, services that are both high-blast-radius and business-critical. Nobody was asking "what's on fire," but somebody should be asking "what's a ticking time bomb."

M13 builds both: an **incident-response** path (given observed failures, explain them and tell responders what to do) and a **standing-health** path (independent of any live incident, surface the graph's structural risk). Both are read-only — nothing in this milestone writes to the database except what-if/change-safety's explicit, documented in-memory-only simulation.

## Core concepts

### Multi-source BFS

M7's blast radius started a BFS from one node. M13's incident analysis can start from *several* nodes at once — the exact same reverse-adjacency BFS from `05-graph-algorithm-spec.md`, just seeded with every failing service at hop depth 0 instead of one. The subtle part, and the one the spec's first worked example exists specifically to correct a wrong intuition about: the BFS processes **one shared queue**, so it discovers every root's hop-1 dependents *before* it discovers any root's hop-2 dependents. If you mentally model it as "run blast radius on root A, then separately on root B, then merge," you will predict the wrong order for *which* root a tied node gets attributed to. The real mechanism is: whichever root is *earlier in the queue* when a tie happens wins the attribution — and because all roots start in the queue together, "earlier in the queue" reduces to "earlier in the `rootIds` array you passed in."

### Root-cause inference, and why it's a ranking, not a boolean

This is the one piece of M13 that required design from scratch, not literal translation. The question "which service most likely caused this incident" has no algorithmically *correct* answer — it's an inference under uncertainty, from structure alone, with zero logs or metrics. So the design goal was never "compute the right answer." It was: **make every ranking decision inspectable and justified by a concrete number**, so a human (or an interviewer) can ask "why did you rank X above Y" and get a real answer, not "the model said so."

The mechanism: for each *candidate* origin (which doesn't have to be something that's actually observed failing — you're allowed to hypothesize "what if the database failed and we just haven't noticed yet"), compute that candidate's own blast radius and ask three separate, independently meaningful questions:
- **Coverage**: of the services we *know* are failing, how many does this candidate's blast radius actually explain?
- **Precision** (inverse: false positives): does this candidate's hypothesis predict a bunch of *other* failures we haven't actually observed? A hypothesis that "explains everything by claiming half the company is down" is not a good hypothesis just because its coverage is high.
- **Depth**: if this candidate is right, how many hops away is the farthest failure it has to explain? A short, direct chain is more believable than "it took six hops of cascading for this to reach what we're actually seeing."

These three are compared **lexicographically** — coverage first, then false positives, then depth — never collapsed into one weighted score. That's a deliberate rejection of the "combine everything into one number" approach: a single score hides *why* one candidate beat another behind an opaque formula, whereas "A and B tied on coverage, but A predicted fewer failures we never actually saw, so A wins" is a sentence a human can check and disagree with if they have information the graph doesn't.

The candidate list isn't "every service in the workspace" — it's the observed-failing services plus everything they transitively depend on (`findForwardReachableSet`, a forward BFS). A candidate can only ever explain an observed failure if that failure is reachable from the candidate going forward (equivalently, the candidate is inside that failure's own blast radius going in reverse), so anything outside this set is guaranteed zero coverage and isn't worth ranking. This is exactly what lets an **unobserved upstream service** — a database nobody has reported as down — surface as the likely cause: it doesn't need to be failing itself, only something the observed failures depend on.

### The single-origin limitation

`inferRootCauses` only ever evaluates **one candidate at a time** — it has no notion of "candidates A and B together explain everything." That's fine when an incident really does have one cause. It breaks down, in a specific and predictable way, when two services fail **independently and simultaneously** for unrelated reasons: say `AuthService` and `SearchService` go down at the same moment, with no dependency between them at all. No single candidate's blast radius can ever cover both unrelated failures, so the best any candidate can score is `coverage = 0.5` — capped at exactly `1/N` for `N` genuinely independent origins. Worse, `0.5` coverage is still labeled `MEDIUM`, the same label a partial-but-plausible single-origin hypothesis gets. A `MEDIUM` root-cause ranking is therefore ambiguous between two real situations: "this is probably it, but I'm not fully sure" and "this explains exactly half the incident because there are two separate incidents happening at once." The algorithm itself can't tell those apart — it just reports the number. Reading that number correctly (and saying so out loud, in any report or UI built on top of it) is what keeps this from becoming a silent blind spot; see `10-analysis-spec.md` §3.2 for the worked example and the full statement of this limitation. A genuine fix would require ranking *sets* of candidates jointly, which is a fundamentally different (and much more expensive) algorithm, not a tweak to this one.

### Tarjan's SCC algorithm, in plain terms

A strongly connected component is a set of nodes where every node can reach every other node by following edges forward. In SPIDR's terms: a group of services where, if you start at any one of them and keep following "depends on" arrows, you eventually get back to where you started. That's a dependency cycle.

Tarjan's trick for finding every such group in one pass (instead of checking every pair of nodes, which would be much slower): do a normal depth-first search, but track two numbers per node. `index` is just "the order I visited you in" — the first node visited gets 0, the second gets 1, and so on, never changing once set. `lowlink` starts equal to your own `index`, but can get *pulled down* during the search: every time your DFS finds an edge back to some ancestor that's still "on the stack" (meaning: in the middle of being explored, not finished yet), you lower your own `lowlink` to that ancestor's `index` if it's smaller. The key insight: if, after exploring everything reachable from a node, its `lowlink` is still equal to its own `index`, that means nothing it (or anything it led to) could reach back any further than itself — it's the "top" of its own cycle, and everything still sitting on the stack above it belongs to the same cycle and gets popped off together.

### Why a condensation DAG makes "longest chain" well-defined

A cyclic graph has no longest path, full stop — you could walk around the cycle forever, so "longest" is undefined. Collapsing every cycle down to one point (the condensation) removes every cycle by construction — once you can't walk in a circle, every path has to terminate, and "longest path in a DAG" is a well-posed, solvable problem with a standard one-pass dynamic-programming solution (process nodes in topological order, and for each node you finish, you already know the longest chain ending there).

### Risk score as a two-factor model

Criticality (blast radius size) answers "how many things break." Risk score multiplies that by a tier weight to answer the business question: "how many things break, *and* how much do we care." A small-blast-radius payments database (CRITICAL tier) can and should outrank a large-blast-radius internal logging tool (LOW tier) — that's the entire reason this is two numbers multiplied together, not blast radius alone.

## Key code walkthrough

- **`backend/src/graph/rootCause.ts` → `inferRootCauses`**: the lexicographic comparator (`coverage desc, falsePositives asc, depth asc, serviceId asc`) is the whole design in four lines. Everything above it is just computing those three numbers per candidate.
- **`backend/src/graph/scc.ts` → `findStronglyConnectedComponents`**: recursive Tarjan, `serviceIds` passed explicitly so a service with zero edges still gets reported (same "disconnected isn't an error" principle as blast radius).
- **`backend/src/graph/condensation.ts` → `findLongestDependencyChain`**: composes SCC + condensation + a Kahn's-algorithm topological sort + longest-path DP into the one function callers actually need.
- **`backend/src/recommendations/rules.ts`**: one base template per finding *kind*, combined with `serviceTypeGuidance.ts`'s one short clause per service *type* — this is what makes "per finding and service type" tractable without hand-writing 40 individual rules (5 kinds × 8 types).
- **`backend/src/modules/analysis/edits.ts` + `graphMetrics.ts`**: the shared machinery behind both what-if (batch of edits, before/after) and change-safety (one edit, a safe/unsafe verdict) — same application logic, two different callers.
- **`backend/src/modules/analysis/incidentAnalysis.ts`**: the one place a *pure* graph fact (root-cause evidence text) gets *database* evidence stitched onto it (`ActivityLog` entries for the top candidates) before being handed to the recommendations engine — exactly the boundary `10-analysis-spec.md` §9 describes.

## Decisions and trade-offs

- **Root-cause confidence labels are intentionally conservative.** A candidate that perfectly explains every observed failure but was never itself *observed* failing gets `MEDIUM`, not `HIGH` — because SPIDR has no logs or metrics, "this candidate's own failure is unconfirmed" is a real, non-trivial gap, not a rounding error. `HIGH` is reserved for candidates that are both a perfect explanation *and* themselves confirmed failing.
- **Only the top 5 root-cause candidates get an `ActivityLog` lookup and a recommendation**, not the full ranking. In a workspace with hundreds of services, querying recent activity for every candidate would be wasted database round trips for candidates no responder will ever read about — CLAUDE.md §11's "don't chase exhaustiveness" applies here just as much as it does to test coverage.
- **Tarjan is recursive, not iterative**, a flagged, honest scope boundary (matching `05-graph-algorithm-spec.md` §6's own honesty about worst-case path storage): correct and fast enough at this project's realistic scale (verified directly against a 1,000-service graph, not assumed), but an iterative rewrite would be the right next step if a future workspace's longest unbranched chain ever approached Node's default call-stack depth.
- **A single-point-of-failure threshold (20% of the rest of the workspace) is a simple, stated rule, not a tuned constant.** Consistent with decision B8's own severity-threshold style — a plain, documented number that can be revisited with evidence, not a magic value buried in code.
- **What-if's `ADD_REPLICA` has zero graph-structural effect** — it only changes whether a service counts toward the single-point-of-failure count. This is a deliberate simplification: SPIDR's graph model has no concept of redundancy or failover paths, so "simulate adding a replica" can only mean "stop counting this service's failure as catastrophic," not actually reroute any edges.
- **Change-safety's rule is two conditions (new cycle, or an increase to the single largest blast radius in the workspace), not a tuned score** — same lexicographic-over-opaque-score philosophy as root-cause ranking, applied to a different algorithm.
- **The recommendations engine lives in its own top-level module (`backend/src/recommendations/`), not under `graph/`.** `graph/`'s `no-restricted-imports` rule exists to keep the *algorithm* module free of business concepts like `ServiceType`; recommendations is a different concern (what should a human do), independently pure and unit-testable, just not held to the same "must never know what a service type is" constraint, because knowing that is its entire job.

## How it is tested

- **`backend/tests/unit/graph.*.test.ts`** (7 new files): every worked example in `10-analysis-spec.md`, asserted against exact output — not an approximation. Two of those examples (multi-source BFS's interleaving order, and the branching graph's Database/Cache tie) were first hand-traced *wrong* before the real implementation corrected the draft spec — see the spec's own §10, which records this rather than quietly fixing it and pretending the first guess was right.
- **`backend/tests/unit/recommendations.test.ts`**: every finding kind, both priority branches where one exists, the hard "likely" + "not from logs or metrics" wording requirement, and the generic-guidance fallback for an untyped service.
- **`backend/tests/integration/analysis.test.ts`** (19 tests): every endpoint, including a real root-cause-to-recommendation flow with a genuine `ActivityLog` entry created through the real `PATCH /api/services/:id` endpoint (not hand-inserted), markdown/CSV/JSON export format switching, authorization (non-member 404, cross-workspace service rejection), and validation errors.
- **`backend/tests/integration/analysis.performance.test.ts`**: a synthetic ~1,000-service, 2,000-dependency DAG (built so it is *guaranteed* acyclic by construction — every edge points from a later-created service to an earlier one). Measured, not assumed: a full health report (the O(V×(V+E)) criticality ranking, the single most expensive operation in this milestone) took **248ms**; a 3-service multi-source incident analysis with root-cause inference over all 1,001 services took **226ms**. Both comfortably fast at this project's realistic scale, with no threshold assertion invented to make the test "pass or fail" on an arbitrary number — CLAUDE.md §19/§11's "don't optimize without evidence" cuts both ways: there's also no evidence here that anything needs optimizing.

## How to debug it

- **A root-cause ranking looks wrong**: don't trust intuition about ties — print each candidate's `coverage`/`falsePositives.length`/`depth` directly and compare them against the lexicographic rule by hand. Every ranking decision is one of those three numbers; there's no hidden weighting to second-guess.
- **A health report's cycle list is empty but you expected one**: check edge *direction* first. `findStronglyConnectedComponents` uses the literal forward adjacency; a cycle only exists if following `source → target` arrows actually loops back, not if the *reverse* (blast-radius) direction would.
- **A what-if/change-safety result seems to ignore an edit**: check `edits.ts`'s `applyEdit` — edits are validated against the *original* graph before any are applied, then applied in array order to a running in-memory snapshot; a `REMOVE_EDGE` after a `REMOVE_SERVICE` that already removed one of that edge's endpoints is a harmless no-op (the edge is already gone), not a silently-skipped error.
- **An export's markdown/CSV looks malformed**: `reportExport.ts` is pure string assembly with no templating engine — read it top to bottom in the order the sections are pushed; there's no indirection to trace through.

## Interview questions with model answers

1. **"How do you rank root-cause candidates without any actual logs or metrics?"**
   By comparing each candidate's own blast radius against what's actually observed failing, on three separate, inspectable numbers — coverage (how much of the observed failure this candidate's hypothesis explains), false positives (how much it over-predicts), and depth (how indirect the explanation is) — in that priority order. It's explicitly a structural inference, not a confirmed diagnosis, which is why the wording and the confidence labels are deliberately hedged ("likely," never "confirmed").

2. **"Why lexicographic comparison instead of one combined score?"**
   A single score requires picking weights for incomparable things (how many false positives is one unit of coverage worth?), and the choice is arbitrary and hides the reasoning behind a number. Lexicographic comparison means every ranking decision reduces to "which of these three concrete, independently-meaningful numbers differs first" — auditable, and defensible when someone asks why the ranking says what it says.

3. **"Walk me through why a condensation graph is always acyclic."**
   A cycle, by definition, is a set of nodes all mutually reachable from each other — that's exactly what a strongly connected component is. Collapsing every SCC to a single point means every node that used to be part of a cycle is now the *same* node — there's nothing left for an edge to loop back *to* that isn't itself, and self-loops are dropped in the condensation by construction (an edge within the same component disappears). No cycle can survive that collapse, which is exactly what makes "longest path" well-defined on the result.

4. **"Your what-if simulation never writes to the database. How do you guarantee that?"**
   Structurally: every edit operates on plain in-memory arrays (`serviceIds`/`edges`) loaded once at the start, and `applyEdit` returns new arrays rather than mutating anything Prisma manages. There is no Prisma `create`/`update`/`delete` call anywhere in `whatIf.ts`, `changeSafety.ts`, or `edits.ts` — the entire simulation is pure data transformation downstream of one read.

5. **"How would you extend root-cause inference if SPIDR did have access to real logs or metrics someday?"**
   The current design already has the right seam for it: `evidence` (the pure, graph-only text) and `recentActivity` (the `ActivityLog`-derived evidence) are already two separate fields combined at the recommendation layer, not merged inside the pure algorithm. A real-metrics signal (e.g. "this service's actual error rate also spiked at the same timestamp") would slot in as a third evidence source at that same layer — ideally also feeding back into the confidence label itself (a candidate with a confirmed metric spike deserves a genuinely higher-confidence label than one inferred from structure alone), which the current lexicographic ranking doesn't yet account for, since it only sees structural evidence today.
