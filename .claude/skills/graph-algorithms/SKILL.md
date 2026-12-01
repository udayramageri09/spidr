---
name: graph-algorithms
description: SPIDR dependency-graph and blast-radius correctness. Use for any work on backend/src/graph/, impact analysis, reverse adjacency, BFS/DFS, cycles, hop depth, impact paths, graph test fixtures, or any question about dependency edge direction.
---

# Graph Algorithms — SPIDR

## The convention (non-negotiable)

**`A → B` means A depends on B.**
**If B fails, A may be impacted.**
**Use reverse adjacency for impact analysis.**

Stored as `Dependency { sourceId: A, targetId: B }`. Blast radius from a failing root walks edges *backwards* (target → source). The original project traversed forward and very likely returned the root's own dependencies instead of its dependents (Audit §7). Any change that alters this direction is a bug unless the owner explicitly changes the convention in `docs/architecture/05-graph-algorithm-spec.md` first.

## When to invoke

- Implementing or modifying `backend/src/graph/{types,adjacency,traverse,index}.ts` (milestone M7).
- Writing graph unit tests or fixtures.
- Wiring the impact-analysis service that loads data and calls the pure module.
- Reviewing anything that renders or describes impact direction (UI copy, docs).

## Specification

`docs/architecture/05-graph-algorithm-spec.md` is authoritative: data types (§2), `buildReverseAdjacency` (§3), BFS traversal with `visited`, `hopDepth`, `parent` (§4), design decisions (§5), complexity (§6), and six worked examples with exact expected output (§7).

Key decisions to preserve:
- **BFS**, so first visit = shortest hop depth; `hopDepth: 1` = direct impact.
- Root excluded from `affected`.
- One shortest path per affected service; tie-break = edge iteration order (not canonical).
- Self-loops and duplicate edges are harmless no-ops in the algorithm; rejection happens at creation time in the dependency service.

## Module rules

- `graph/` has **zero imports** from Prisma, Express, `config/`, `modules/` or anything else in `backend/src`. Pure functions, plain data in, plain data out.
- Only the impact-analysis service calls it: load services + edges for one workspace → call `computeBlastRadius` → map to the `ImpactReport` shape in `04-api-contracts.md` §6.
- No I/O, no randomness, no global state. Deterministic for a given input order.
- Complexity stays O(V + E) time and space (path storage caveat in §6).

## Workflow (hands-on — this is a core learning milestone)

1. Owner traces Worked Example 3 (cycle) by hand: queue and `visited` at each step. Compare with the spec before any code.
2. Owner builds a reverse adjacency list on paper for a 4-node graph.
3. Write the six worked examples as literal Vitest unit tests with exact expected JSON **before** the implementation.
4. Owner implements `buildReverseAdjacency`, then `computeBlastRadius`, then `reconstructPath`. Claude gives hints per the assistance levels in `learning-mentor`, not a finished file.
5. Run tests; step through Example 4 in the VS Code debugger to watch `A` visited once.
6. Add one integration test: real DB data → API response matches a hand-computed result.

## Required test cases (CLAUDE.md §7 + spec §7)

Linear chain · branching (sibling `Cache` NOT impacted) · cycle (terminates) · multiple paths (no double count, shortest path kept) · disconnected service · empty graph · self-loop in input · duplicate edge in input · reverse-direction correctness (a forward traversal must fail at least one test). Creation-time rejection of self-dependency and duplicate edges is tested in the dependency service, not here.

## Anti-patterns

- `graph.get(source).push(target)` used for impact — that's forward adjacency.
- Algorithm inline inside a service with Prisma calls mixed in.
- Using `Array.includes` on a growing array instead of a `Set` for `visited` (O(n²)).
- Recording a node's depth on a later, longer visit.
- Including the root in `affected`.
- "Works for one example" as evidence of correctness.
- Recomputing blast radius in the frontend.

## Verification checklist

- [ ] Direction convention stated in code comments in `types.ts` and `adjacency.ts`.
- [ ] No imports outside `graph/` (check with search or a lint restriction).
- [ ] All six spec examples pass with exact expected output.
- [ ] A deliberately forward-traversing implementation would fail the suite.
- [ ] Complexity explained by the owner in their own words.

## Interview questions

- "Explain why the original's blast radius was wrong using only the column names `source_service_id` and `target_service_id`."
- "Why BFS instead of DFS here? What would DFS need to compute correct hop depth?"
- "How does one `visited` set handle both cycles and diamond-shaped multiple paths?"
- "When does path storage exceed O(V + E), and would you return all paths instead of one?"
- "How would you test that the module has no dependency on the database?"
