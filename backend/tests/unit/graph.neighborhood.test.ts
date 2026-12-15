import { describe, expect, it } from "vitest";
import { boundedNeighborhood } from "../../src/graph";
import type { DependencyEdge } from "../../src/graph";

describe("boundedNeighborhood -- focus mode, both upstream and downstream", () => {
  // Checkout -> Payment -> Database; Payment -> Cache; Billing -> Database (so
  // Database has two independent upstream dependents).
  // Checkout=1, Payment=2, Database=3, Cache=4, Billing=5
  const edges: DependencyEdge[] = [
    { source: 1, target: 2 },
    { source: 2, target: 3 },
    { source: 2, target: 4 },
    { source: 5, target: 3 },
  ];

  it("1 hop around Payment includes its immediate upstream and downstream neighbors only", () => {
    const result = boundedNeighborhood(edges, 2, 1);
    expect(new Set(result.nodeIds)).toEqual(new Set([2, 1, 3, 4])); // not Billing -- 2 hops away
    expect(result.edges).toEqual(
      expect.arrayContaining([
        { source: 1, target: 2 },
        { source: 2, target: 3 },
        { source: 2, target: 4 },
      ]),
    );
    expect(result.edges).toHaveLength(3);
  });

  it("2 hops around Payment reaches Billing too, via Database", () => {
    const result = boundedNeighborhood(edges, 2, 2);
    expect(new Set(result.nodeIds)).toEqual(new Set([1, 2, 3, 4, 5]));
    expect(result.edges).toHaveLength(4); // every edge in the graph is now within range
  });

  it("0 hops returns only the center, no edges", () => {
    const result = boundedNeighborhood(edges, 2, 0);
    expect(result).toEqual({ centerId: 2, nodeIds: [2], edges: [] });
  });

  it("a disconnected service's neighborhood is just itself, at any hop count", () => {
    const result = boundedNeighborhood(edges, 99, 5);
    expect(result).toEqual({ centerId: 99, nodeIds: [99], edges: [] });
  });
});
