import { describe, expect, it } from "vitest";
import { findForwardReachableSet } from "../../src/graph";
import type { DependencyEdge } from "../../src/graph";

// Checkout(4) -> Payment(1) -> Database(2), Payment(1) -> Cache(3).
// Logging(5) is fully disconnected.
const edges: DependencyEdge[] = [
  { source: 1, target: 2 },
  { source: 1, target: 3 },
  { source: 4, target: 1 },
];

describe("findForwardReachableSet", () => {
  it("includes the root and everything it transitively depends on", () => {
    expect(new Set(findForwardReachableSet(edges, [4]))).toEqual(new Set([4, 1, 2, 3]));
  });

  it("a leaf dependency (nothing to depend on) reaches only itself", () => {
    expect(findForwardReachableSet(edges, [2])).toEqual([2]);
  });

  it("a disconnected service reaches only itself", () => {
    expect(findForwardReachableSet(edges, [5])).toEqual([5]);
  });

  it("unions reachability across multiple roots without duplicates", () => {
    expect(new Set(findForwardReachableSet(edges, [4, 4, 5]))).toEqual(new Set([4, 1, 2, 3, 5]));
  });

  it("an empty root list reaches nothing", () => {
    expect(findForwardReachableSet(edges, [])).toEqual([]);
  });
});
