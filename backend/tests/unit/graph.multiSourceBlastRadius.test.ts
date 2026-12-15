import { describe, expect, it } from "vitest";
import { computeMultiSourceBlastRadius } from "../../src/graph";
import type { DependencyEdge } from "../../src/graph";

// Every test below is a literal transcription of a worked example in
// docs/architecture/10-analysis-spec.md §2.

describe("computeMultiSourceBlastRadius -- two independent roots, no overlap", () => {
  it("A->B->C and D->E, roots [C,E]: B and A are affected by C; D is affected by E", () => {
    // A=1,B=2,C=3,D=4,E=5
    const edges: DependencyEdge[] = [
      { source: 1, target: 2 }, // A -> B
      { source: 2, target: 3 }, // B -> C
      { source: 4, target: 5 }, // D -> E
    ];

    const result = computeMultiSourceBlastRadius(edges, [3, 5]);

    // Both roots are enqueued before either one's dependents are explored, so
    // the two frontiers interleave by BFS level, not by root: C's and E's
    // direct dependents (B, D) are both found before either root's
    // second-hop dependent (A).
    expect(result).toEqual({
      rootIds: [3, 5],
      affected: [
        { serviceId: 2, hopDepth: 1 }, // B, via C
        { serviceId: 4, hopDepth: 1 }, // D, via E
        { serviceId: 1, hopDepth: 2 }, // A, via C (through B)
      ],
      paths: [
        { serviceId: 2, path: [3, 2] },
        { serviceId: 4, path: [5, 4] },
        { serviceId: 1, path: [3, 2, 1] },
      ],
    });
  });
});

describe("computeMultiSourceBlastRadius -- overlapping blast radii, shared dependent reached by the nearer root", () => {
  it("Payment->Database, Payment->Cache, Checkout->Payment, roots [Database,Cache]: Payment is 1 hop from either, Checkout is 2", () => {
    // Payment=1, Database=2, Cache=3, Checkout=4
    const edges: DependencyEdge[] = [
      { source: 1, target: 2 },
      { source: 1, target: 3 },
      { source: 4, target: 1 },
    ];

    const result = computeMultiSourceBlastRadius(edges, [2, 3]);

    expect(result).toEqual({
      rootIds: [2, 3],
      affected: [
        { serviceId: 1, hopDepth: 1 }, // Payment -- reached via Database (root[0], enqueued first)
        { serviceId: 4, hopDepth: 2 }, // Checkout
      ],
      paths: [
        { serviceId: 1, path: [2, 1] }, // via Database, not Cache
        { serviceId: 4, path: [2, 1, 4] },
      ],
    });
  });
});

describe("computeMultiSourceBlastRadius -- a root is never its own affected entry, even with multiple roots", () => {
  it("one root reachable from the other is excluded from affected, not double counted", () => {
    // A=1, B=2. A -> B.
    const edges: DependencyEdge[] = [{ source: 1, target: 2 }];
    const result = computeMultiSourceBlastRadius(edges, [1, 2]);
    expect(result).toEqual({ rootIds: [1, 2], affected: [], paths: [] });
  });
});

describe("computeMultiSourceBlastRadius -- empty roots or empty graph", () => {
  it("no roots: empty result", () => {
    expect(computeMultiSourceBlastRadius([], [])).toEqual({ rootIds: [], affected: [], paths: [] });
  });
});
