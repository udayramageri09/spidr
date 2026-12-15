import { describe, expect, it } from "vitest";
import { inferRootCauses } from "../../src/graph";
import type { DependencyEdge } from "../../src/graph";

// Literal transcription of docs/architecture/10-analysis-spec.md §3's worked
// example: Payment->Database, Payment->Cache, Checkout->Payment.
// Payment=1, Database=2, Cache=3, Checkout=4. Note both Database and Cache
// are depended on by Payment (and transitively Checkout), so a hypothesis
// that either one failed explains both observed failures equally well.
const edges: DependencyEdge[] = [
  { source: 1, target: 2 },
  { source: 1, target: 3 },
  { source: 4, target: 1 },
];

describe("inferRootCauses -- worked example: Payment and Checkout observed failing", () => {
  it("ranks Payment (HIGH, observed) above Database and Cache (MEDIUM, unconfirmed) above Checkout (MEDIUM, partial)", () => {
    const result = inferRootCauses(edges, [1, 4], [1, 2, 3, 4]);

    expect(result).toEqual([
      {
        serviceId: 1, // Payment: observed failing, explains itself + Checkout exactly
        isObservedFailing: true,
        coverage: 1,
        explainedCount: 2,
        unexplainedFailures: [],
        falsePositives: [],
        depth: 1,
        confidence: "HIGH",
        evidence: "Explains 2/2 observed failure(s) within 1 hop(s); 0 unexplained; 0 unconfirmed/false-positive service(s) predicted.",
      },
      {
        serviceId: 2, // Database: not observed failing, but its hypothesized failure explains both
        isObservedFailing: false,
        coverage: 1,
        explainedCount: 2,
        unexplainedFailures: [],
        falsePositives: [2],
        depth: 2,
        confidence: "MEDIUM",
        evidence: "Explains 2/2 observed failure(s) within 2 hop(s); 0 unexplained; 1 unconfirmed/false-positive service(s) predicted.",
      },
      {
        serviceId: 3, // Cache: tied with Database on every metric -- id tie-break puts it right after
        isObservedFailing: false,
        coverage: 1,
        explainedCount: 2,
        unexplainedFailures: [],
        falsePositives: [3],
        depth: 2,
        confidence: "MEDIUM",
        evidence: "Explains 2/2 observed failure(s) within 2 hop(s); 0 unexplained; 1 unconfirmed/false-positive service(s) predicted.",
      },
      {
        serviceId: 4, // Checkout: observed failing, but explains only itself (nothing depends on Checkout)
        isObservedFailing: true,
        coverage: 0.5,
        explainedCount: 1,
        unexplainedFailures: [1],
        falsePositives: [],
        depth: 0,
        confidence: "MEDIUM",
        evidence: "Explains 1/2 observed failure(s) within 0 hop(s); 1 unexplained; 0 unconfirmed/false-positive service(s) predicted.",
      },
    ]);
  });
});

describe("inferRootCauses -- limitation: single-origin assumption (10-analysis-spec.md §3.2)", () => {
  it("two independent, simultaneous failures cap every candidate's coverage at 0.5 -- no candidate reaches HIGH", () => {
    // Two fully disconnected pairs, no edge between them: AuthService(1)->AuthDatabase(2),
    // SearchService(3)->SearchIndex(4). AuthService and SearchService fail independently
    // and simultaneously -- neither caused the other.
    const independentIncidents: DependencyEdge[] = [
      { source: 1, target: 2 },
      { source: 3, target: 4 },
    ];
    const result = inferRootCauses(independentIncidents, [1, 3], [1, 2, 3, 4]);

    expect(result).toEqual([
      {
        serviceId: 1, // AuthService: observed failing, explains only itself
        isObservedFailing: true,
        coverage: 0.5,
        explainedCount: 1,
        unexplainedFailures: [3],
        falsePositives: [],
        depth: 0,
        confidence: "MEDIUM",
        evidence: "Explains 1/2 observed failure(s) within 0 hop(s); 1 unexplained; 0 unconfirmed/false-positive service(s) predicted.",
      },
      {
        serviceId: 3, // SearchService: symmetric to AuthService, tied and broken by serviceId
        isObservedFailing: true,
        coverage: 0.5,
        explainedCount: 1,
        unexplainedFailures: [1],
        falsePositives: [],
        depth: 0,
        confidence: "MEDIUM",
        evidence: "Explains 1/2 observed failure(s) within 0 hop(s); 1 unexplained; 0 unconfirmed/false-positive service(s) predicted.",
      },
      {
        serviceId: 2, // AuthDatabase: unobserved upstream cause, one false positive (itself) costs it the top rank
        isObservedFailing: false,
        coverage: 0.5,
        explainedCount: 1,
        unexplainedFailures: [3],
        falsePositives: [2],
        depth: 1,
        confidence: "MEDIUM",
        evidence: "Explains 1/2 observed failure(s) within 1 hop(s); 1 unexplained; 1 unconfirmed/false-positive service(s) predicted.",
      },
      {
        serviceId: 4, // SearchIndex: symmetric to AuthDatabase
        isObservedFailing: false,
        coverage: 0.5,
        explainedCount: 1,
        unexplainedFailures: [1],
        falsePositives: [4],
        depth: 1,
        confidence: "MEDIUM",
        evidence: "Explains 1/2 observed failure(s) within 1 hop(s); 1 unexplained; 1 unconfirmed/false-positive service(s) predicted.",
      },
    ]);

    // No single candidate ever reaches full coverage: that is the single-origin
    // limitation itself, not a bug to be fixed by this test.
    expect(result.every((candidate) => candidate.coverage < 1)).toBe(true);
    expect(result.some((candidate) => candidate.confidence === "HIGH")).toBe(false);
  });
});

describe("inferRootCauses -- deduplication", () => {
  it("duplicate ids in observedFailing and candidates produce the exact same ranking as the deduplicated inputs", () => {
    const deduplicated = inferRootCauses(edges, [1, 4], [1, 2, 3, 4]);
    const withDuplicates = inferRootCauses(edges, [1, 1, 4], [1, 1, 2, 3, 3, 4]);
    expect(withDuplicates).toEqual(deduplicated);
  });
});

describe("inferRootCauses -- edge cases", () => {
  it("empty observedFailing returns no candidates at all (nothing to explain)", () => {
    expect(inferRootCauses(edges, [], [1, 2, 3, 4])).toEqual([]);
  });

  it("empty candidates list returns an empty ranking", () => {
    expect(inferRootCauses(edges, [1], [])).toEqual([]);
  });

  it("a candidate with zero overlap with the observed set is LOW confidence, ranked last", () => {
    // Introduce a fifth, fully disconnected service (Logging=5) that
    // explains nothing at all about the observed failures.
    const edgesWithIsolated = [...edges];
    const result = inferRootCauses(edgesWithIsolated, [1, 4], [1, 5]);
    expect(result[1]).toEqual({
      serviceId: 5,
      isObservedFailing: false,
      coverage: 0,
      explainedCount: 0,
      unexplainedFailures: [1, 4],
      falsePositives: [5],
      depth: 0,
      confidence: "LOW",
      evidence: "Explains 0/2 observed failure(s) within 0 hop(s); 2 unexplained; 1 unconfirmed/false-positive service(s) predicted.",
    });
  });
});
