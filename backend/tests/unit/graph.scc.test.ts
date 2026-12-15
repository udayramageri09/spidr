import { describe, expect, it } from "vitest";
import { findStronglyConnectedComponents } from "../../src/graph";
import type { DependencyEdge } from "../../src/graph";

describe("findStronglyConnectedComponents -- cycle plus an isolated service", () => {
  it("A->B->C->A plus isolated D: one 3-member cycle, one singleton", () => {
    // A=1, B=2, C=3, D=4
    const edges: DependencyEdge[] = [
      { source: 1, target: 2 },
      { source: 2, target: 3 },
      { source: 3, target: 1 },
    ];

    const result = findStronglyConnectedComponents([1, 2, 3, 4], edges);

    expect(result).toEqual([
      { members: [3, 2, 1], isCycle: true },
      { members: [4], isCycle: false },
    ]);
  });
});

describe("findStronglyConnectedComponents -- acyclic graph: every service is its own singleton", () => {
  it("A->B->C (a chain, no cycle): three singleton, non-cycle components", () => {
    const edges: DependencyEdge[] = [
      { source: 1, target: 2 },
      { source: 2, target: 3 },
    ];
    const result = findStronglyConnectedComponents([1, 2, 3], edges);
    expect(result).toEqual([
      { members: [3], isCycle: false },
      { members: [2], isCycle: false },
      { members: [1], isCycle: false },
    ]);
  });
});

describe("findStronglyConnectedComponents -- self-loop is its own single-member cycle", () => {
  it("a service depending on itself is flagged isCycle even as a singleton", () => {
    const edges: DependencyEdge[] = [{ source: 1, target: 1 }];
    const result = findStronglyConnectedComponents([1], edges);
    expect(result).toEqual([{ members: [1], isCycle: true }]);
  });
});

describe("findStronglyConnectedComponents -- empty graph", () => {
  it("no services, no edges: empty result, no exception", () => {
    expect(findStronglyConnectedComponents([], [])).toEqual([]);
  });

  it("services with zero edges: every service its own non-cycle singleton", () => {
    const result = findStronglyConnectedComponents([1, 2], []);
    expect(result).toEqual([
      { members: [1], isCycle: false },
      { members: [2], isCycle: false },
    ]);
  });
});
