import { describe, expect, it } from "vitest";
import { recommend } from "../../src/recommendations";
import type { Finding } from "../../src/recommendations";

describe("recommend -- ROOT_CAUSE_CANDIDATE", () => {
  const base: Finding = {
    kind: "ROOT_CAUSE_CANDIDATE",
    serviceId: 1,
    serviceName: "Database",
    serviceType: "DATABASE",
    serviceTier: "CRITICAL",
    confidence: "HIGH",
    evidence: "Explains 2/2 observed failure(s) within 1 hop(s); 0 unexplained; 0 unconfirmed/false-positive service(s) predicted.",
    recentActivity: [],
  };

  it("HIGH confidence maps to P0, and the reason always says 'likely' plus the no-logs disclaimer", () => {
    const result = recommend(base);
    expect(result.priority).toBe("P0");
    expect(result.reason).toContain("likely");
    expect(result.reason).toContain("not from logs or metrics");
    expect(result.reason).toContain(base.evidence);
    expect(result.immediateMitigation).toContain("standby");
  });

  it("MEDIUM confidence maps to P1, LOW maps to P2", () => {
    expect(recommend({ ...base, confidence: "MEDIUM" }).priority).toBe("P1");
    expect(recommend({ ...base, confidence: "LOW" }).priority).toBe("P2");
  });

  it("includes recent ActivityLog evidence when present, and says so plainly when absent", () => {
    const withActivity = recommend({ ...base, recentActivity: ["Database was UPDATED 14 minutes ago by jane@example.com"] });
    expect(withActivity.reason).toContain("Database was UPDATED 14 minutes ago by jane@example.com");

    const withoutActivity = recommend(base);
    expect(withoutActivity.reason).toContain("No recent activity log entries were found");
  });

  it("falls back to generic guidance for a service with no declared type", () => {
    const result = recommend({ ...base, serviceType: null });
    expect(result.immediateMitigation).toContain("Check logs and recent deploys");
  });
});

describe("recommend -- SINGLE_POINT_OF_FAILURE", () => {
  it("P0 when the blast radius covers at least half the workspace, P1 otherwise", () => {
    const big = recommend({
      kind: "SINGLE_POINT_OF_FAILURE",
      serviceId: 1,
      serviceName: "Auth Service",
      serviceType: "API",
      serviceTier: "CRITICAL",
      blastRadiusSize: 8,
      totalServices: 10,
    });
    expect(big.priority).toBe("P0");

    const small = recommend({
      kind: "SINGLE_POINT_OF_FAILURE",
      serviceId: 2,
      serviceName: "Logging Service",
      serviceType: "WORKER",
      serviceTier: "LOW",
      blastRadiusSize: 2,
      totalServices: 10,
    });
    expect(small.priority).toBe("P1");
    expect(small.reason).toContain("2 of 10");
  });
});

describe("recommend -- CYCLIC_DEPENDENCY", () => {
  it("P1 when a CRITICAL-tier member is in the cycle, P2 otherwise, and names the full loop", () => {
    const withCritical = recommend({
      kind: "CYCLIC_DEPENDENCY",
      serviceId: 1,
      serviceName: "A",
      serviceType: null,
      serviceTier: null,
      cycleMemberNames: ["A", "B", "C"],
      hasCriticalMember: true,
    });
    expect(withCritical.priority).toBe("P1");
    expect(withCritical.reason).toBe("A -> B -> C -> A form a dependency cycle, including at least one CRITICAL-tier service.");

    const withoutCritical = recommend({
      kind: "CYCLIC_DEPENDENCY",
      serviceId: 1,
      serviceName: "A",
      serviceType: null,
      serviceTier: null,
      cycleMemberNames: ["A", "B"],
      hasCriticalMember: false,
    });
    expect(withoutCritical.priority).toBe("P2");
    expect(withoutCritical.reason).toBe("A -> B -> A form a dependency cycle.");
  });
});

describe("recommend -- HIGH_RISK_SERVICE", () => {
  it("CRITICAL tier maps to P1, anything else to P2", () => {
    expect(
      recommend({
        kind: "HIGH_RISK_SERVICE",
        serviceId: 1,
        serviceName: "Payments",
        serviceType: "API",
        serviceTier: "CRITICAL",
        riskScore: 40,
        blastRadiusSize: 10,
      }).priority,
    ).toBe("P1");

    expect(
      recommend({
        kind: "HIGH_RISK_SERVICE",
        serviceId: 2,
        serviceName: "Reports",
        serviceType: "API",
        serviceTier: "MEDIUM",
        riskScore: 20,
        blastRadiusSize: 10,
      }).priority,
    ).toBe("P2");
  });
});

describe("recommend -- CHANGE_RISK", () => {
  it("unsafe changes are P1 with a clear warning; safe changes are P3, informational", () => {
    const unsafe = recommend({
      kind: "CHANGE_RISK",
      serviceId: 1,
      serviceName: "Payments",
      serviceType: null,
      serviceTier: null,
      description: "Remove the Payments -> Database dependency",
      unsafe: true,
      impactSummary: "3 services would lose their only path to Database",
    });
    expect(unsafe.priority).toBe("P1");
    expect(unsafe.immediateMitigation).toContain("Do not apply");

    const safe = recommend({
      kind: "CHANGE_RISK",
      serviceId: 1,
      serviceName: "Payments",
      serviceType: null,
      serviceTier: null,
      description: "Add a replica of Cache",
      unsafe: false,
      impactSummary: "No existing blast radius increases",
    });
    expect(safe.priority).toBe("P3");
    expect(safe.immediateMitigation).toContain("No action required");
  });
});
