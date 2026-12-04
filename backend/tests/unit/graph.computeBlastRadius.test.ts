import { describe, expect, it } from "vitest";
import { computeBlastRadius } from "../../src/graph";
import type { DependencyEdge } from "../../src/graph";

// Every test below is a literal transcription of a worked example in
// docs/architecture/05-graph-algorithm-spec.md §7, asserting the EXACT
// expected output given there (not an approximation of it). The spec uses
// letters (A, B, C, ...) as human-readable stand-ins for service ids; since
// graph/types.ts's ServiceId is a number, each test maps those letters to
// small integers in a comment next to the edge list, so the mapping back to
// the spec's prose is traceable at a glance.

describe("computeBlastRadius -- Example 1: linear chain", () => {
  it("A -> B -> C, root C: both A and B are affected, at increasing hop depth", () => {
    // A=1, B=2, C=3. Edges: A->B, B->C (A depends on B, B depends on C).
    const edges: DependencyEdge[] = [
      { source: 1, target: 2 },
      { source: 2, target: 3 },
    ];

    const result = computeBlastRadius(edges, 3);

    expect(result).toEqual({
      rootId: 3,
      affected: [
        { serviceId: 2, hopDepth: 1 },
        { serviceId: 1, hopDepth: 2 },
      ],
      paths: [
        { serviceId: 2, path: [3, 2] },
        { serviceId: 1, path: [3, 2, 1] },
      ],
    });
  });
});

describe("computeBlastRadius -- Example 2: branching graph (siblings not falsely impacted)", () => {
  it("Payment->Database, Payment->Cache, Checkout->Payment, root Database: Cache is excluded", () => {
    // Payment=1, Database=2, Cache=3, Checkout=4.
    const edges: DependencyEdge[] = [
      { source: 1, target: 2 }, // Payment -> Database
      { source: 1, target: 3 }, // Payment -> Cache
      { source: 4, target: 1 }, // Checkout -> Payment
    ];

    const result = computeBlastRadius(edges, 2);

    expect(result).toEqual({
      rootId: 2,
      affected: [
        { serviceId: 1, hopDepth: 1 }, // Payment
        { serviceId: 4, hopDepth: 2 }, // Checkout
      ],
      paths: [
        { serviceId: 1, path: [2, 1] },
        { serviceId: 4, path: [2, 1, 4] },
      ],
    });
    // Cache (3) is a sibling dependency of Payment, not a dependent of
    // Database -- it must never appear in the result at all.
    expect(result.affected.some((a) => a.serviceId === 3)).toBe(false);
  });
});

describe("computeBlastRadius -- Example 3: cyclic graph (terminates, does not loop forever)", () => {
  it("A->B->C->A, root A: the cycle back to A stops the traversal instead of looping", () => {
    // A=1, B=2, C=3.
    const edges: DependencyEdge[] = [
      { source: 1, target: 2 }, // A -> B
      { source: 2, target: 3 }, // B -> C
      { source: 3, target: 1 }, // C -> A
    ];

    const result = computeBlastRadius(edges, 1);

    expect(result).toEqual({
      rootId: 1,
      affected: [
        { serviceId: 3, hopDepth: 1 }, // C
        { serviceId: 2, hopDepth: 2 }, // B
      ],
      paths: [
        { serviceId: 3, path: [1, 3] },
        { serviceId: 2, path: [1, 3, 2] },
      ],
    });
  });
});

describe("computeBlastRadius -- Example 4: multiple paths to the same service (no double-counting)", () => {
  it("A->B, A->C, B->D, C->D, root D: A is recorded exactly once, via D->B->A", () => {
    // A=1, B=2, C=3, D=4.
    const edges: DependencyEdge[] = [
      { source: 1, target: 2 }, // A -> B
      { source: 1, target: 3 }, // A -> C
      { source: 2, target: 4 }, // B -> D
      { source: 3, target: 4 }, // C -> D
    ];

    const result = computeBlastRadius(edges, 4);

    expect(result).toEqual({
      rootId: 4,
      affected: [
        { serviceId: 2, hopDepth: 1 }, // B
        { serviceId: 3, hopDepth: 1 }, // C
        { serviceId: 1, hopDepth: 2 }, // A -- via B, not via C
      ],
      paths: [
        { serviceId: 2, path: [4, 2] },
        { serviceId: 3, path: [4, 3] },
        { serviceId: 1, path: [4, 2, 1] }, // D -> B -> A, not D -> C -> A
      ],
    });
    // A must appear exactly once, not twice.
    expect(result.affected.filter((a) => a.serviceId === 1)).toHaveLength(1);
  });
});

describe("computeBlastRadius -- Example 5: disconnected service (no false positives)", () => {
  it("a service with no edges at all has an empty blast radius, even with other edges present elsewhere", () => {
    // E=5. Edges exist between unrelated services A=1, B=2, but none touch E.
    const edges: DependencyEdge[] = [{ source: 1, target: 2 }];

    const result = computeBlastRadius(edges, 5);

    expect(result).toEqual({ rootId: 5, affected: [], paths: [] });
  });
});

describe("computeBlastRadius -- Example 6: empty graph / degenerate input (robustness, not just the happy path)", () => {
  it("empty edge list: no exception, empty result", () => {
    const result = computeBlastRadius([], 99);
    expect(result).toEqual({ rootId: 99, affected: [], paths: [] });
  });

  it("a self-loop (source === target) is a no-op, not an infinite loop or a crash", () => {
    const edges: DependencyEdge[] = [{ source: 99, target: 99 }];
    const result = computeBlastRadius(edges, 99);
    expect(result).toEqual({ rootId: 99, affected: [], paths: [] });
  });

  it("a duplicate edge elsewhere in the graph does not crash a traversal unrelated to it", () => {
    // The duplicate's own dedup property (not double-counting the dependent
    // it points at) is what Example 4 above actually proves; this case only
    // proves a duplicate edge present anywhere in the input is never fatal.
    const edges: DependencyEdge[] = [
      { source: 1, target: 2 },
      { source: 1, target: 2 },
    ];
    const result = computeBlastRadius(edges, 99);
    expect(result).toEqual({ rootId: 99, affected: [], paths: [] });
  });
});

describe("computeBlastRadius -- regression guard: a naive FORWARD traversal gives the wrong answer", () => {
  it("walking the graph forward (the original project's bug) misses Payment/Checkout entirely when Database fails", () => {
    // Same graph as Example 2: Payment=1, Database=2, Cache=3, Checkout=4.
    const edges: DependencyEdge[] = [
      { source: 1, target: 2 }, // Payment -> Database
      { source: 1, target: 3 }, // Payment -> Cache
      { source: 4, target: 1 }, // Checkout -> Payment
    ];

    // A naive FORWARD adjacency (the original's bug, Audit §7): from each
    // source, push its target -- the opposite of buildReverseAdjacency.
    const forward = new Map<number, number[]>();
    for (const { source, target } of edges) {
      if (!forward.has(source)) forward.set(source, []);
      forward.get(source)!.push(target);
    }

    // The same BFS shape as computeBlastRadius, but walking `forward`
    // instead of a reverse adjacency map.
    function naiveForwardTraversal(rootId: number): number[] {
      const visited = new Set<number>([rootId]);
      const queue: number[] = [rootId];
      const affected: number[] = [];
      while (queue.length > 0) {
        const current = queue.shift()!;
        for (const next of forward.get(current) ?? []) {
          if (visited.has(next)) continue;
          visited.add(next);
          affected.push(next);
          queue.push(next);
        }
      }
      return affected;
    }

    const wrongResult = naiveForwardTraversal(2); // root = Database
    const correctResult = computeBlastRadius(edges, 2);

    // The forward traversal finds nothing -- Database has no outgoing edges
    // of its own -- and would wrongly report zero impact.
    expect(wrongResult).toEqual([]);
    // The correct reverse traversal finds both real dependents.
    expect(correctResult.affected.map((a) => a.serviceId).sort()).toEqual([1, 4]);
    expect(correctResult.affected.length).toBeGreaterThan(0);
  });
});
