import { describe, expect, it } from "vitest";
import { findPath } from "../../src/graph";
import type { DependencyEdge } from "../../src/graph";

describe("findPath -- literal forward dependency direction, not the blast-radius reverse convention", () => {
  const edges: DependencyEdge[] = [
    { source: 1, target: 2 }, // Checkout -> Payment
    { source: 2, target: 3 }, // Payment -> Database
    { source: 2, target: 4 }, // Payment -> Cache
  ];

  it("finds the shortest forward path from a dependent to what it depends on", () => {
    expect(findPath(edges, 1, 3)).toEqual([1, 2, 3]); // Checkout -> Payment -> Database
  });

  it("returns null when the path only exists in reverse (toId does not depend on fromId)", () => {
    expect(findPath(edges, 3, 1)).toBeNull(); // Database never depends on Checkout
  });

  it("returns [fromId] when fromId === toId", () => {
    expect(findPath(edges, 2, 2)).toEqual([2]);
  });

  it("returns null for two services with no dependency relationship at all", () => {
    expect(findPath(edges, 3, 4)).toBeNull(); // Database and Cache are unrelated siblings
  });
});
