import { describe, expect, it } from "vitest";
import { computeRiskScores, rankByCriticality } from "../../src/graph";
import type { DependencyEdge } from "../../src/graph";

describe("rankByCriticality -- branching graph, ranked by blast-radius size descending", () => {
  it("Database and Cache (2 dependents each -- Payment and Checkout) outrank Payment (1) and Checkout (0)", () => {
    // Payment=1, Database=2, Cache=3, Checkout=4. Both Database and Cache are
    // depended on by Payment (and therefore transitively by Checkout), so
    // their blast radii are equally large -- a tie, broken by serviceId.
    const edges: DependencyEdge[] = [
      { source: 1, target: 2 },
      { source: 1, target: 3 },
      { source: 4, target: 1 },
    ];
    const result = rankByCriticality([1, 2, 3, 4], edges);
    expect(result).toEqual([
      { serviceId: 2, blastRadiusSize: 2 }, // Database: Payment + Checkout
      { serviceId: 3, blastRadiusSize: 2 }, // Cache: Payment + Checkout (tied with Database, id tie-break)
      { serviceId: 1, blastRadiusSize: 1 }, // Payment: Checkout
      { serviceId: 4, blastRadiusSize: 0 }, // Checkout: nothing depends on it
    ]);
  });
});

describe("computeRiskScores -- size x tier weight, default weight for untiered services", () => {
  it("multiplies each service's blast-radius size by its tier weight, ranked descending", () => {
    const blastRadiusSizes = new Map([
      [1, 10], // high blast radius, but low tier weight
      [2, 3], // small blast radius, critical tier weight
      [3, 5], // medium blast radius, no tier set at all (gets the default weight)
    ]);
    const tierWeights = new Map([
      [1, 1], // LOW
      [2, 4], // CRITICAL
    ]);
    const result = computeRiskScores(blastRadiusSizes, tierWeights, 1);
    // Service 2 (riskScore 12) ranks first despite the smallest raw blast
    // radius, because its CRITICAL tier weight dominates; service 3's
    // missing tier falls back to the default weight (1).
    expect(result).toEqual([
      { serviceId: 2, blastRadiusSize: 3, tierWeight: 4, riskScore: 12 },
      { serviceId: 1, blastRadiusSize: 10, tierWeight: 1, riskScore: 10 },
      { serviceId: 3, blastRadiusSize: 5, tierWeight: 1, riskScore: 5 },
    ]);
  });
});
