import { describe, expect, it } from "vitest";
import { findLongestDependencyChain } from "../../src/graph";
import type { DependencyEdge } from "../../src/graph";

describe("findLongestDependencyChain -- a cycle collapsed into one link of a longer chain", () => {
  it("Z->A, A->B->C->A (cycle), B->W: longest chain is Z -> {A,B,C} -> W, length 3", () => {
    // A=1, B=2, C=3, D=4 (unrelated, isolated), Z=5, W=6
    const edges: DependencyEdge[] = [
      { source: 1, target: 2 }, // A -> B
      { source: 2, target: 3 }, // B -> C
      { source: 3, target: 1 }, // C -> A (closes the cycle)
      { source: 5, target: 1 }, // Z -> A
      { source: 2, target: 6 }, // B -> W
    ];

    const result = findLongestDependencyChain([1, 2, 3, 4, 5, 6], edges);

    expect(result.length).toBe(3);
    expect(result.totalServiceCount).toBe(5); // Z(1) + cycle(3) + W(1)
    expect(result.chain).toEqual([[5], [3, 2, 1], [6]]); // [Z], [the ABC cycle], [W]
  });
});

describe("findLongestDependencyChain -- simple linear chain, no cycles", () => {
  it("A->B->C: the chain is all three services, length 3", () => {
    const edges: DependencyEdge[] = [
      { source: 1, target: 2 },
      { source: 2, target: 3 },
    ];
    const result = findLongestDependencyChain([1, 2, 3], edges);
    expect(result).toEqual({ chain: [[1], [2], [3]], length: 3, totalServiceCount: 3 });
  });
});

describe("findLongestDependencyChain -- disconnected services, no edges at all", () => {
  it("every service is its own one-node chain; the longest is any single one", () => {
    const result = findLongestDependencyChain([1, 2, 3], []);
    expect(result.length).toBe(1);
    expect(result.totalServiceCount).toBe(1);
  });
});

describe("findLongestDependencyChain -- empty workspace", () => {
  it("no services at all: empty chain, zero length", () => {
    expect(findLongestDependencyChain([], [])).toEqual({ chain: [], length: 0, totalServiceCount: 0 });
  });
});
