# SPIDR — Analysis Engine Specification (M13)

This is the authoritative specification for M13, in the same style and spirit as `05-graph-algorithm-spec.md`: nothing here is implemented without a test that asserts the *exact* output given below, not an approximation of it. Where this document and the implementation disagree, the implementation is wrong until proven otherwise — every worked example below was produced by actually running the real algorithm against the stated input, not derived by hand and assumed correct (the opposite of how `05`'s examples were authored, and a deliberate improvement: a few of the examples below went through one hand-trace that turned out wrong before the real run corrected it — see §10).

Everything in this document lives in `backend/src/graph/**` (pure, zero Prisma/Express imports, same `no-restricted-imports` eslint rule as `05` §2) except the recommendations engine (§6, `backend/src/recommendations/**`, also pure but intentionally not placed under `graph/` — see §6's own note) and the report exports (§8, which are string-formatting only, not algorithms).

---

## 0. Convention, restated

Unchanged from `05-graph-algorithm-spec.md` §1: **`A → B` means service A depends on service B.** A `Dependency` row is `{ sourceId: A, targetId: B }`. Blast-radius-style analysis (who is impacted if a service fails) walks the **reverse** of this adjacency. Two of the algorithms below — the path finder (§8) and cycle/condensation detection (§4/§5) — deliberately walk the **forward**, literal adjacency instead, because they answer a different kind of question ("how does A reach B by depending on things," not "who is impacted if B fails"). Each section below states explicitly which direction it uses, specifically because conflating the two is exactly the class of bug `05` §1 exists to prevent.

---

## 1. Data Structures (additions to `05` §2)

```ts
// graph/types.ts -- additions
interface MultiSourceBlastRadiusResult {
  rootIds: ServiceId[];
  affected: AffectedService[];   // hopDepth = shortest distance to ANY root; excludes every root
  paths: ImpactPath[];           // path from whichever root reached this service first
}

interface RootCauseCandidate {
  serviceId: ServiceId;
  isObservedFailing: boolean;
  coverage: number;                  // 0..1 -- fraction of observedFailing this hypothesis explains
  explainedCount: number;
  unexplainedFailures: ServiceId[];   // observed failures this hypothesis does NOT explain
  falsePositives: ServiceId[];        // services the hypothesis implies are failing but weren't observed to be (includes the candidate itself if unconfirmed)
  depth: number;                      // max hopDepth, among explained observed failures, from the candidate
  confidence: "HIGH" | "MEDIUM" | "LOW";
  evidence: string;
}

interface StronglyConnectedComponent {
  members: ServiceId[];   // order within a component is not semantically meaningful
  isCycle: boolean;        // members.length > 1, or a single member with a self-edge
}

interface CondensationNode { componentIndex: number; members: ServiceId[] }
interface CondensationEdge { source: number; target: number }   // componentIndex -> componentIndex

interface LongestChainResult {
  chain: ServiceId[][];       // components, in dependency order: chain[0] depends transitively on chain[last]
  length: number;             // chain.length
  totalServiceCount: number;  // sum of members.length across the chain
}

interface CriticalityRanking { serviceId: ServiceId; blastRadiusSize: number }
interface RiskScore { serviceId: ServiceId; blastRadiusSize: number; tierWeight: number; riskScore: number }

interface BoundedNeighborhood {
  centerId: ServiceId;
  nodeIds: ServiceId[];       // includes centerId
  edges: DependencyEdge[];    // induced subgraph: every original edge with both endpoints in nodeIds
}
```

---

## 2. Multi-Source Blast Radius

**Question answered**: "if these N services fail *simultaneously*, who is affected?" — the natural generalization of `05`'s single-root `computeBlastRadius` to an incident where more than one service is already known to be down.

**Algorithm**: the identical reverse-adjacency BFS as `05` §4, except the queue is seeded with **every** root at hop depth 0 simultaneously, instead of one. `hopDepth` therefore means "shortest distance to the nearest failing root." A service downstream of two different roots is recorded exactly once, at its shortest distance to whichever root is nearer — the same cycle-safety and no-double-counting property as the single-root case, extended for free by seeding the BFS queue with multiple start nodes instead of one.

**Direction**: reverse adjacency, same as single-root blast radius (§0).

**Complexity**: O(V + E), identical to single-root `computeBlastRadius` — seeding the queue with k roots instead of 1 adds O(k) to initialization, not to the traversal bound.

**Tie-break**: when two roots are equidistant from a shared dependent, whichever root's turn comes first in BFS processing order "wins" the path attribution — and because every root is enqueued before any root's dependents are explored, the **first hop's** dependents are discovered in root-array order, but **later hops interleave by BFS level across all roots**, not root-by-root. This is a direct, deliberate consequence of one shared queue (the same non-canonical tie-break philosophy as `05` §5) and worked Example 1 below demonstrates it concretely, because it is easy to assume incorrectly that roots are processed one at a time.

### Worked Example 1 — two independent roots, interleaved BFS levels

**Edges**: `A→B`, `B→C`, `D→E` (two disjoint chains)
**Query**: blast radius if `C` **and** `E` fail simultaneously

```json
{
  "rootIds": ["C", "E"],
  "affected": [
    { "serviceId": "B", "hopDepth": 1 },
    { "serviceId": "D", "hopDepth": 1 },
    { "serviceId": "A", "hopDepth": 2 }
  ],
  "paths": [
    { "serviceId": "B", "path": ["C", "B"] },
    { "serviceId": "D", "path": ["E", "D"] },
    { "serviceId": "A", "path": ["C", "B", "A"] }
  ]
}
```

**Why `B` and `D` both appear before `A`, even though `A` is "C's chain"**: both roots (`C`, `E`) are pushed onto the BFS queue before either one's dependents are explored. The queue processes `C` first (finding `B`), *then* `E` (finding `D`) — both still at hop 1 — and only *after* both roots' first-hop dependents are queued does the traversal reach `B`'s own dependent, `A`, at hop 2. The result is correct and deterministic, but "grouped by root" is the wrong mental model for multi-source BFS; "grouped by hop level, across all roots" is the right one.

### Worked Example 2 — overlapping blast radii, shared dependent attributed to the nearer root

**Edges**: `Payment→Database`, `Payment→Cache`, `Checkout→Payment`
**Query**: blast radius if `Database` **and** `Cache` fail simultaneously

```json
{
  "rootIds": ["Database", "Cache"],
  "affected": [
    { "serviceId": "Payment", "hopDepth": 1 },
    { "serviceId": "Checkout", "hopDepth": 2 }
  ],
  "paths": [
    { "serviceId": "Payment", "path": ["Database", "Payment"] },
    { "serviceId": "Checkout", "path": ["Database", "Payment", "Checkout"] }
  ]
}
```

**Why**: `Payment` depends on both `Database` and `Cache`, so it is equidistant (1 hop) from either root. Because `Database` is `rootIds[0]`, it is enqueued and processed first, so `Payment`'s path is attributed to `Database`, not `Cache` — consistent with the general "whichever root's turn comes first" tie-break, not a `Database`-is-special rule.

### Worked Example 3 — a root reachable from another root is never double-attributed

**Edges**: `A→B`. **Query**: roots `[A, B]`.
**Result**: `{ "rootIds": ["A", "B"], "affected": [], "paths": [] }` — both `A` and `B` are roots, so neither appears in `affected` even though `A` would normally be `B`'s dependent; a service already named as a root is excluded regardless of whether another root's traversal would also have reached it.

---

## 3. Root-Cause Inference

**Question answered**: "given that these services are observed failing right now, which service(s) most likely caused it?" This is the first algorithm in SPIDR that produces a *ranked hypothesis*, not a deterministic fact — and it is deliberately **not a black-box score**. Every candidate is ranked by three independently inspectable, independently explainable numbers, compared **lexicographically** (never collapsed into one opaque weighted sum, specifically so a user — or an interviewer — can ask "why did SPIDR rank X above Y" and get a concrete, auditable answer):

1. **`coverage` DESC** — primary: what fraction of the *observed* failing services would this candidate's own blast radius actually explain, if it were the true origin?
2. **`falsePositives.length` ASC** — secondary, tie-break on coverage: among equally good explanations, prefer the one that predicts the *fewest* additional failures that were *not* observed. (Notably, the candidate itself counts here if it wasn't observed failing — SPIDR has no logs or metrics, §0, so "this candidate's own failure is unconfirmed" is a real precision cost, not a free hypothesis.)
3. **`depth` ASC** — tertiary, tie-break on coverage and precision: prefer the hypothesis that reaches the farthest *observed* failure in fewer hops. A short, direct causal chain is a stronger hypothesis than a long one reaching the same conclusion.
4. **`serviceId` ASC** — final, deterministic tie-break with no semantic meaning, same philosophy as `05` §5.

**Algorithm**: for each candidate `C`, compute `blastRadius(C)` (§0's reverse-adjacency BFS, `05` §4) and define `explainedSet = blastRadius(C).affected ∪ {C}` (the candidate counts as "failing" under its own hypothesis, at depth 0). Then:
- `coverage = |observedFailing ∩ explainedSet| / |observedFailing|`
- `unexplainedFailures = observedFailing \ explainedSet`
- `falsePositives = explainedSet \ observedFailing` (this can include `C` itself)
- `depth = max(hopDepth of every member of observedFailing ∩ explainedSet)`, or `0` if that intersection is empty

**Confidence label**: `HIGH` iff `coverage === 1 AND falsePositives.length === 0` (a perfect, fully-confirmed explanation); `MEDIUM` iff `coverage >= 0.5` (explains at least half the observed failures, whether or not it's fully precise); otherwise `LOW`.

**Evidence text** (pure, graph-only — see §6 for how the service layer *adds* real `ActivityLog` evidence on top of this): a fixed template, `"Explains {explainedCount}/{observedFailing.length} observed failure(s) within {depth} hop(s); {unexplainedFailures.length} unexplained; {falsePositives.length} unconfirmed/false-positive service(s) predicted."`

**Edge case**: if `observedFailing` is empty, there is nothing to explain and no meaningful way to rank anything against it — `inferRootCauses` returns `[]` immediately.

**Complexity**: O(C × (V + E)) where `C = candidates.length` — one full blast-radius BFS per candidate, the same shape as criticality ranking (§6).

### 3.1 Candidate Construction (service layer)

`inferRootCauses` itself ranks whatever `candidates` list it is given — it has no opinion on where that list comes from. The incident-analysis service layer (`modules/analysis/incidentAnalysis.ts`) builds it as:

```
candidates = observedFailing ∪ forwardTransitiveDependencies(observedFailing)
```

using `findForwardReachableSet` (`graph/reachability.ts`), a BFS over the **literal forward** adjacency (the same direction as the path finder, §8 — "what does this service depend on," not "who is impacted by it") seeded at every observed-failing service.

**Why this set, and not every service in the workspace**: a candidate `C` can only ever achieve `coverage > 0` if at least one member of `observedFailing` is in `explainedSet = blastRadius(C) ∪ {C}` — i.e. only if some observed-failing service is forward-reachable from `C` (equivalently, `C` is reverse-reachable *to* it, which is exactly what `blastRadius` tests). So the forward-transitive-dependency closure of `observedFailing` is precisely the set of services that could possibly explain anything; everything outside it is guaranteed `coverage = 0` and not worth computing a blast radius for. This is also exactly why an **unobserved upstream service — a database nothing has reported as failing** — can still surface as a likely root cause: it doesn't need to be in `observedFailing` itself, only forward-reachable *from* one of the observed-failing services, which a direct or indirect dependency always is.

### Worked Example — Payment and Checkout observed failing

**Edges**: `Payment→Database`, `Payment→Cache`, `Checkout→Payment` (note: both `Database` and `Cache` are depended on by `Payment`, and therefore transitively by `Checkout` — their blast radii are identical in size).
**Observed failing**: `{Payment, Checkout}`. **Candidates**: `{Payment, Database, Cache, Checkout}`.

```json
[
  {
    "serviceId": "Payment", "isObservedFailing": true,
    "coverage": 1, "explainedCount": 2, "unexplainedFailures": [], "falsePositives": [],
    "depth": 1, "confidence": "HIGH",
    "evidence": "Explains 2/2 observed failure(s) within 1 hop(s); 0 unexplained; 0 unconfirmed/false-positive service(s) predicted."
  },
  {
    "serviceId": "Database", "isObservedFailing": false,
    "coverage": 1, "explainedCount": 2, "unexplainedFailures": [], "falsePositives": ["Database"],
    "depth": 2, "confidence": "MEDIUM",
    "evidence": "Explains 2/2 observed failure(s) within 2 hop(s); 0 unexplained; 1 unconfirmed/false-positive service(s) predicted."
  },
  {
    "serviceId": "Cache", "isObservedFailing": false,
    "coverage": 1, "explainedCount": 2, "unexplainedFailures": [], "falsePositives": ["Cache"],
    "depth": 2, "confidence": "MEDIUM",
    "evidence": "Explains 2/2 observed failure(s) within 2 hop(s); 0 unexplained; 1 unconfirmed/false-positive service(s) predicted."
  },
  {
    "serviceId": "Checkout", "isObservedFailing": true,
    "coverage": 0.5, "explainedCount": 1, "unexplainedFailures": ["Payment"], "falsePositives": [],
    "depth": 0, "confidence": "MEDIUM",
    "evidence": "Explains 1/2 observed failure(s) within 0 hop(s); 1 unexplained; 0 unconfirmed/false-positive service(s) predicted."
  }
]
```

**Why this order, concretely**:
- `Payment` ranks first: it is itself observed failing, and its own blast radius (`Checkout`) exactly accounts for the other observed failure — perfect coverage, zero false positives, `HIGH`.
- `Database` and `Cache` tie exactly (`coverage=1, falsePositives=1, depth=2`) because each is a sibling dependency of `Payment` with an identical downstream blast radius; the final `serviceId` tie-break places `Database` (the lower id in this example's mapping) immediately before `Cache`. Both are `MEDIUM`, not `HIGH`, specifically because neither was itself *observed* failing — this is exactly the gap the recommendations engine's "likely, not certain" wording (§6) and the ActivityLog evidence lookup (done by the service layer, not this pure function) exist to help close.
- `Checkout` ranks last among the four real candidates: it genuinely is failing, but its own blast radius is empty (nothing depends on it), so as a *hypothesized origin* it only accounts for itself — half the observed failures, `MEDIUM`, not `LOW`, because explaining even one of two observed failures with zero false positives is still a meaningfully partial explanation.
- A candidate wholly disconnected from the incident (explains nothing, itself not observed failing) is ranked `LOW` — `coverage=0` is the one case the formula labels unambiguously.

### 3.2 Limitation — Single-Origin Assumption

`inferRootCauses` ranks **single-candidate** hypotheses only: "this one service failed, and here is how well that alone explains everything observed." It never considers a *pair* of candidates jointly. When the observed failures genuinely have more than one independent origin at once, no single candidate can achieve full coverage, and the best achievable coverage is capped at roughly `1/N` for `N` truly independent, disconnected origins. This is a real limitation of the model, not a bug — stated here so it is never mistaken for one.

**Worked example — two unrelated incidents at once**: `AuthService→AuthDatabase` and `SearchService→SearchIndex`, two fully disconnected pairs with no edge between them. **Observed failing**: `{AuthService, SearchService}` — AuthService and SearchService failed independently and simultaneously; neither caused the other. Candidates, built per §3.1: `observedFailing ∪ forwardTransitiveDependencies(observedFailing) = {AuthService, AuthDatabase, SearchService, SearchIndex}`.

```json
[
  {
    "serviceId": "AuthService", "isObservedFailing": true,
    "coverage": 0.5, "explainedCount": 1, "unexplainedFailures": ["SearchService"], "falsePositives": [],
    "depth": 0, "confidence": "MEDIUM",
    "evidence": "Explains 1/2 observed failure(s) within 0 hop(s); 1 unexplained; 0 unconfirmed/false-positive service(s) predicted."
  },
  {
    "serviceId": "SearchService", "isObservedFailing": true,
    "coverage": 0.5, "explainedCount": 1, "unexplainedFailures": ["AuthService"], "falsePositives": [],
    "depth": 0, "confidence": "MEDIUM",
    "evidence": "Explains 1/2 observed failure(s) within 0 hop(s); 1 unexplained; 0 unconfirmed/false-positive service(s) predicted."
  },
  {
    "serviceId": "AuthDatabase", "isObservedFailing": false,
    "coverage": 0.5, "explainedCount": 1, "unexplainedFailures": ["SearchService"], "falsePositives": ["AuthDatabase"],
    "depth": 1, "confidence": "MEDIUM",
    "evidence": "Explains 1/2 observed failure(s) within 1 hop(s); 1 unexplained; 1 unconfirmed/false-positive service(s) predicted."
  },
  {
    "serviceId": "SearchIndex", "isObservedFailing": false,
    "coverage": 0.5, "explainedCount": 1, "unexplainedFailures": ["AuthService"], "falsePositives": ["SearchIndex"],
    "depth": 1, "confidence": "MEDIUM",
    "evidence": "Explains 1/2 observed failure(s) within 1 hop(s); 1 unexplained; 1 unconfirmed/false-positive service(s) predicted."
  }
]
```

No candidate reaches `coverage = 1` — there isn't one to find, because there is no single service whose failure explains both. `AuthService` and `SearchService` correctly tie for the top rank (zero false positives beats `AuthDatabase`/`SearchIndex`'s one each), but both are capped at `MEDIUM`, never `HIGH`. Read literally, `MEDIUM` means "a decent but incomplete explanation" — which is accurate for *each one's own half* of the incident, but a reader must not interpret "the top two candidates are both MEDIUM" as "SPIDR is moderately confident there is one root cause and it's ambiguous between these two." The correct reading, which the UI and any written report must make explicit, is: *this incident has at least two independent origins, each confirmed by one of the top-ranked candidates.* `inferRootCauses` has no way to detect or report "there are two origins" directly — that is left to the surrounding incident-analysis report (not this pure function) to state as a limitation when coverage caps out well below 1 even for the best candidate.

---

## 4. Cycle Detection — Tarjan's Strongly Connected Components

**Question answered**: "which services form a dependency cycle?" — a structural smell (`A` depends on `B` depends on `A`, possibly through intermediaries) that blast-radius analysis already tolerates safely (`05` §4/§5) but never *reports on its own*.

**Direction**: the **literal, forward** adjacency (`A→B` = A depends on B), not reversed. SCC membership is direction-invariant — reversing every edge in a graph never changes which nodes share a cycle — so this is a choice of convenience (the graph's own natural representation), not a correctness requirement.

**Algorithm**: Tarjan's single-DFS-pass algorithm. Every node gets an `index` (DFS visit order) and a `lowlink` (the lowest index reachable from it, including via a back-edge to an ancestor still on the DFS stack). A node is the root of its own SCC exactly when `lowlink === index`; at that point, every node pushed onto an explicit stack since this node was first visited belongs to the same component and is popped off together. `serviceIds` is passed explicitly (not inferred from `edges`) so a service with zero edges still gets correctly reported as its own non-cycle singleton — the same "disconnected is not an error" principle as `05` §7 Example 5.

A component is flagged `isCycle: true` if it has more than one member, **or** exactly one member with a self-loop edge (`source === target`) — self-dependencies are rejected at creation time elsewhere in the system (`04-api-contracts.md` §5), so this case is realistically unreachable in production data, but is still handled correctly, not assumed away, the same defense-in-depth stance `05` §5 takes toward degenerate input.

**Complexity**: O(V + E) — one DFS pass, exactly like every other traversal in this document.

**Caveat, stated honestly**: this implementation is recursive, one DFS call frame per node along the deepest chain in the graph. At this project's realistic scale (§9: up to ~1,000 services) this is well within Node's default call-stack depth. An iterative, explicit-stack rewrite would be the correct next step if a future workspace's longest unbranched chain ever approached that limit — a flagged scope boundary, not an oversight, the same honesty `05` §6 applies to its own worst-case path-storage bound.

### Worked Example — one cycle, one singleton

**Edges**: `A→B`, `B→C`, `C→A` (a cycle), plus a fourth, disconnected service `D`.
**Result** (`serviceIds` processed in order `[A, B, C, D]`):

```json
[
  { "members": ["C", "B", "A"], "isCycle": true },
  { "members": ["D"], "isCycle": false }
]
```

**Why `[C, B, A]`, not `[A, B, C]`**: Tarjan pops a component off its internal stack in LIFO order once the component's root (`A`, the first node visited and the last one whose `lowlink` closes the loop) is confirmed — the *members* array's internal order is a byproduct of the algorithm's stack mechanics, not semantically meaningful (stated explicitly in `types.ts`); only **membership** (which services share a component) and **`isCycle`** carry meaning.

---

## 5. Condensation and Longest Dependency Chain

**Question answered**: "what is the longest chain of dependencies in this workspace?" — useful for understanding how deep a worst-case cascading failure could run.

**The condensation**: contract every SCC (§4) down to a single node. Every edge between two services in **different** components becomes one condensation edge (deduplicated); every edge **within** the same component (a cycle's own internal edges) disappears. This is what makes the result meaningful: a condensation graph is **always a DAG** (collapsing every cycle to a point is exactly what removes cycles), and "longest path" is only well-defined on a graph with no cycles — a cyclic graph has no longest path at all, since a path could loop forever.

**Longest path in the condensation DAG**: standard dynamic programming over a topological order (Kahn's algorithm, the same in-degree/queue shape as a BFS). Processing nodes in topological order guarantees that by the time any edge `u→v` is relaxed, `dp[u]` (the longest chain ending at `u`) is already final — this is what makes one O(V + E) pass correct, the identical complexity class as every other traversal in this document. Length is measured in **number of components visited**, with ties broken by the lower `componentIndex` — and because Tarjan already emits components in reverse topological order (§4), this tie-break needs no extra computation.

### Worked Example — a cycle as one link in a longer chain

**Edges**: `A→B`, `B→C`, `C→A` (the cycle from §4's example), plus `Z→A` (an unrelated service `Z` depends into the cycle) and `B→W` (a member of the cycle depends out to an unrelated service `W`), plus a fully disconnected `D`.

**Condensation**: three components matter here — `{Z}`, `{A,B,C}` (the cycle, contracted to one node), `{W}` — with condensation edges `{Z}→{A,B,C}` and `{A,B,C}→{W}` (both originals' internal `A↔B↔C` edges vanish, having been absorbed into the one contracted node).

**Result**:

```json
{
  "chain": [["Z"], ["C", "B", "A"], ["W"]],
  "length": 3,
  "totalServiceCount": 5
}
```

**Why**: the longest path through the condensation DAG is `Z → {cycle} → W` — three components, five real services in total (`Z` + the 3-member cycle + `W`) — strictly longer than the alternative of treating `D` as part of any chain (it's fully disconnected, so its own longest chain is itself alone, length 1). `chain[0]` (`Z`) depends transitively on `chain[last]` (`W`), consistent with the forward-adjacency convention stated in §0/§4.

---

## 6. Criticality Ranking and Risk Score

**Criticality ranking** is the most literal possible reading of "how critical is this service": the size of its own blast radius (§0, `05` §4), nothing else. `rankByCriticality(serviceIds, edges)` runs one full `computeBlastRadius` per service and sorts by `blastRadiusSize` descending, ties broken by `serviceId` ascending. **Complexity: O(V × (V + E))** — the one algorithm in this document that is not O(V+E) overall, because it is, by definition, V separate O(V+E) traversals; `§9`'s performance test measures this directly rather than assuming the bound is acceptable at scale.

**Risk score** extends criticality with business weight: `riskScore = blastRadiusSize × tierWeight`. Deliberately **not** a `ServiceTier` enum import into `graph/` — mapping a tier to a numeric weight is a business-metadata decision made by the caller (`modules/analysis/`, §7), not something this zero-dependency module should know about; `computeRiskScores` takes plain `Map<ServiceId, number>` weight and size inputs plus an explicit `defaultWeight` for any service with no entry in the weight map (an untiered service, §7 maps this to the same weight as `LOW`).

### Worked Example — blast-radius size

**Edges**: `Payment→Database`, `Payment→Cache`, `Checkout→Payment` (same graph as §3).

```json
[
  { "serviceId": "Database", "blastRadiusSize": 2 },
  { "serviceId": "Cache", "blastRadiusSize": 2 },
  { "serviceId": "Payment", "blastRadiusSize": 1 },
  { "serviceId": "Checkout", "blastRadiusSize": 0 }
]
```

`Database` and `Cache` tie (both are depended on by `Payment`, and transitively by `Checkout`) and are tie-broken by `serviceId` ascending — the same tie-break rule, for the same reason, as every ranking in this document.

### Worked Example — risk score, tier weight overriding raw size

```
blastRadiusSizes: { X: 10, Y: 3, Z: 5 }
tierWeights:      { X: 1 (LOW), Y: 4 (CRITICAL) }     -- Z has no tier set
defaultWeight: 1
```

```json
[
  { "serviceId": "Y", "blastRadiusSize": 3, "tierWeight": 4, "riskScore": 12 },
  { "serviceId": "X", "blastRadiusSize": 10, "tierWeight": 1, "riskScore": 10 },
  { "serviceId": "Z", "blastRadiusSize": 5, "tierWeight": 1, "riskScore": 5 }
]
```

**Why**: `Y` ranks first despite having the *smallest* raw blast radius, because its `CRITICAL` tier weight (4×) dominates — this is the entire point of a risk score distinct from plain criticality: a small-blast-radius `CRITICAL`-tier payments database can rank above a large-blast-radius `LOW`-tier internal tool. `Z`, with no tier ever set, falls back to `defaultWeight` (1) — the same value `LOW` maps to (§7), so an untiered service is never *artificially* treated as higher-risk than a confirmed `LOW`-tier one.

---

## 7. Tier Weights (business mapping, `modules/analysis/`, not `graph/`)

`ServiceTier` → numeric weight, chosen so each step up the declared tier roughly doubles its contribution to risk score, and so an untiered service is never riskier than a confirmed `LOW`:

| Tier | Weight |
|---|---|
| `CRITICAL` | 4 |
| `HIGH` | 3 |
| `MEDIUM` | 2 |
| `LOW` | 1 |
| *(unset)* | 1 (same as `LOW` — default, not a penalty or a bonus) |

### 7.1 Ownership Gaps (M14, business rule, not a graph algorithm)

`HealthReportResult` (§8's sibling report, assembled in `modules/analysis/healthReport.ts`) gains an `ownershipGaps` field: every service whose `tier` is `CRITICAL` or `HIGH` **and** whose `onCallContact` is null/empty. This is a single `Array.filter` over the already-loaded `graph.services` — it reads no adjacency, runs no traversal, and lives entirely outside `backend/src/graph/**`, by the same separation `§6`'s risk-score tier weighting already draws between "business metadata" and "pure graph" concerns (see `08-decision-log.md` B25).

No domain-level ownership gap is computed or reported: `Domain.leadUserId` is non-nullable (`08` B1), so by construction every domain has exactly one lead at all times. The service-level check above is the only ownership signal the current schema can produce a gap for.

```json
{ "serviceId": 7, "serviceName": "Payment", "tier": "CRITICAL" }
```

A `CRITICAL`/`HIGH` service *with* `onCallContact` set, and any `MEDIUM`/`LOW`/untiered service regardless of `onCallContact`, never appears in this list.

---

## 8. Path Finder and Bounded Neighborhood ("Focus Mode")

**Path finder** (`findPath(edges, fromId, toId)`) answers "if I follow the dependency arrows starting at `fromId`, how do I reach `toId`?" — the **literal, forward** direction (§0), explicitly **not** the blast-radius reverse convention. This is a different question: "why does my checkout service indirectly depend on this legacy billing system" (forward: follow what things depend on) is the opposite framing from "what fails if this legacy system goes down" (reverse: blast radius). Plain BFS over forward adjacency, shortest path by hop count, O(V+E); returns `null` if `toId` is unreachable from `fromId` by following dependency edges forward, and `[fromId]` if `fromId === toId`.

> **Worked example** — edges `Checkout→Payment→Database`, `Payment→Cache`: `findPath(edges, Checkout, Database) = [Checkout, Payment, Database]`, but `findPath(edges, Database, Checkout) = null` (nothing points the other way), and `findPath(edges, Database, Cache) = null` (they are unrelated siblings, both depended on by `Payment`, with no edge between them).

**Bounded neighborhood** (`boundedNeighborhood(edges, centerId, maxHops)`, "focus mode") answers "show me everything within N hops of this service, whichever direction." Unlike every other algorithm in this document, traversal here is deliberately **undirected** — a focus view wants both what the center depends on *and* what depends on it. BFS over an undirected adjacency (both endpoints of every edge linked to each other) up to `maxHops`, returning the **induced subgraph**: every node found, plus every *original* (still-directed) edge whose two endpoints are both within range — an edge with only one endpoint in range is cut off at the boundary, never included dangling.

> **Worked example** — edges `Checkout→Payment`, `Payment→Database`, `Payment→Cache`, `Billing→Database`: 1 hop around `Payment` returns nodes `{Payment, Checkout, Database, Cache}` and all 3 edges touching `Payment` (`Billing` is 2 hops away via `Database`, excluded). 2 hops around `Payment` additionally reaches `Billing`, and all 4 edges in the graph are now within range.

---

## 9. Recommendations Engine (`backend/src/recommendations/`, pure, not under `graph/`)

**Why a separate module, not `graph/`**: the recommendations engine's inputs (a `Finding`, carrying a service's `ServiceType`/`ServiceTier`) and its output (human-readable mitigation text) are domain/business concepts, not graph-theory primitives — `graph/`'s own `no-restricted-imports` rule (`05` §2) is specifically about keeping the *algorithm* module free of Prisma/Express, not a blanket rule that every pure function in the codebase must live there. `backend/src/recommendations/` is independently unit-testable with zero database or HTTP involvement (same testability goal as `graph/`), it is simply a different concern: "what should a human do about this finding," not "what does the dependency graph imply."

**Inputs**: a `Finding` — one of `ROOT_CAUSE_CANDIDATE`, `SINGLE_POINT_OF_FAILURE`, `CYCLIC_DEPENDENCY`, `HIGH_RISK_SERVICE`, or `CHANGE_RISK` — carrying the service's id/name, its `ServiceType` and `ServiceTier` (both nullable — metadata is optional, `08-decision-log.md` B17), and finding-specific data (a root cause's `confidence`/`evidence`/`recentActivity` evidence strings; a SPOF's `blastRadiusSize`/`totalServices`; a cycle's `members`; a risk finding's `riskScore`).

**Output**: `{ priority: "P0"|"P1"|"P2"|"P3", immediateMitigation, permanentFix, verificationStep, reason }` — every field a plain string, generated by (1) a base template per finding **kind**, combined with (2) a short, service-**type**-specific clause (a `DATABASE` SPOF's immediate mitigation mentions promoting a replica or failing over to a standby; a `CACHE` SPOF's mentions verifying the application's cache-bypass fallback path; a `QUEUE` SPOF's mentions checking consumer backlog and the dead-letter queue; and so on for `API`/`WORKER`/`EXTERNAL`/`FRONTEND`, with a generic fallback clause for a service with no declared type) — satisfying "per finding and service type" without a combinatorial explosion of one-off rules per pair.

**Root-cause wording, as a hard requirement, not a style preference**: every `ROOT_CAUSE_CANDIDATE` recommendation's `reason` field (a) contains the literal word **"likely"**, and (b) states plainly that SPIDR infers this from the dependency map's structure, **not** from logs or metrics — because it never has access to either. The `evidence` string passed into the finding already carries §3's pure graph-only evidence text (coverage/depth/false-positive counts); the **service layer** (`modules/analysis/incidentAnalysis.ts`, not this pure module, since only the service layer touches the database) appends any recent `ActivityLog` entries for the candidate service as additional supporting evidence (e.g. "Database was UPDATED 14 minutes ago by jane@example.com") before the finding ever reaches this module — the recommendations engine's job is only to render the finding, never to fetch it.

**Priority assignment** (deterministic per finding kind, not a magic score):
- `ROOT_CAUSE_CANDIDATE`: `P0` if `confidence === "HIGH"`, `P1` if `MEDIUM`, `P2` if `LOW`.
- `SINGLE_POINT_OF_FAILURE`: `P0` if `blastRadiusSize / totalServices >= 0.5` (more than half the workspace would be affected), else `P1`.
- `CYCLIC_DEPENDENCY`: `P1` if any member of the cycle is `CRITICAL` tier, else `P2`.
- `HIGH_RISK_SERVICE`: `P1` if `tier === "CRITICAL"`, else `P2`.
- `CHANGE_RISK` (from the what-if/change-safety endpoints, §10): `P1` if the change is flagged unsafe, else `P3` (informational).

---

## 10. Worked-Example Methodology

Every exact value in §2–§8 above is derived by hand, by reasoning step-by-step through the algorithm definition against the stated input — never by running the implementation first and copying its output into this document as if that output were independent verification. Unit tests then **confirm** each hand-derived value against the real implementation; a test is never the source the expected value comes from. Where a hand derivation and a test disagree, the disagreement is resolved by reasoning about the algorithm and the input again, not by trusting whichever one happened to come from running code.

This matters because it is easy to convince yourself a wrong intermediate result is right once you've already seen the code produce it — the earlier draft of this document got exactly this wrong. Its first hand-traced draft of §2's Worked Example 1 and §6's criticality example both assumed `Cache`, in the `Payment→Database`/`Payment→Cache`/`Checkout→Payment` graph, had an empty blast radius; it does not (`Payment` depends on `Cache`, so `Cache`'s failure impacts `Payment` and transitively `Checkout`, identically to `Database`). The error was caught by running the implementation and noticing a test failure, then the fix was written back into this document as though the test run were the derivation — which is the wrong methodology, even though the corrected numbers happened to be right. Every worked example in §2–§8 has since been independently re-derived by hand, from the algorithm definitions alone, with no mismatches found against the existing tests.

---

## 11. Performance at Realistic Scale

Per CLAUDE.md §7 ("never assume an algorithm is correct just because it works for one example"), M13's integration test suite includes one performance sanity test against a synthetic ~1,000-service, ~2,000-dependency graph, measuring real elapsed time for: a full health report (SCC + condensation + longest chain + criticality ranking over every service, the O(V×(V+E)) bound from §6), and a multi-source incident analysis. Measured, not assumed — actual numbers are reported in the M13 milestone notes (`docs/IMPLEMENTATION_TRACKER.md`), not estimated in advance. No algorithm here is optimized preemptively without evidence that it needs to be (CLAUDE.md §19/§11's "don't optimize without evidence").
