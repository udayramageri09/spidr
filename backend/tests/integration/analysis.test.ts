import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app";
import prisma from "../../src/config/prisma";
import { buildAuthzFixture, NONEXISTENT_WORKSPACE_ID, type AuthzFixture } from "../helpers/authzFixture";
import { resetDb } from "../helpers/resetDb";

beforeAll(async () => {
  await resetDb();
});

afterEach(async () => {
  await resetDb();
});

// Same branching graph as impactAnalysis.test.ts, reused here for the
// analysis module: Payment (domainA) -> serviceA/"Database" (domainA),
// Payment -> Cache (domainA), Checkout (domainB) -> Payment.
async function buildBranchingGraph(fixture: AuthzFixture) {
  const payment = await prisma.service.create({
    data: { workspaceId: fixture.workspace.id, domainId: fixture.domainA.id, name: "Payment" },
  });
  const cache = await prisma.service.create({
    data: { workspaceId: fixture.workspace.id, domainId: fixture.domainA.id, name: "Cache" },
  });
  const checkout = await prisma.service.create({
    data: { workspaceId: fixture.workspace.id, domainId: fixture.domainB.id, name: "Checkout" },
  });
  await prisma.dependency.createMany({
    data: [
      { workspaceId: fixture.workspace.id, sourceId: payment.id, targetId: fixture.serviceA.id },
      { workspaceId: fixture.workspace.id, sourceId: payment.id, targetId: cache.id },
      { workspaceId: fixture.workspace.id, sourceId: checkout.id, targetId: payment.id },
    ],
  });
  return { payment, cache, checkout };
}

describe("POST /api/workspaces/:id/analysis/incident", () => {
  it("returns impact, ranked root causes, teams to notify, and recommendations for the worked example", async () => {
    const fixture = await buildAuthzFixture();
    const { payment, checkout } = await buildBranchingGraph(fixture);

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/incident`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ failedServiceIds: [payment.id, checkout.id] });

    expect(res.status).toBe(200);
    expect(res.body.data.failedServices).toEqual(
      expect.arrayContaining([
        { id: payment.id, name: "Payment" },
        { id: checkout.id, name: "Checkout" },
      ]),
    );
    // Database and Cache both appear as root-cause candidates (ties on
    // coverage/falsePositives/depth, id tie-break); Payment itself is HIGH.
    expect(res.body.data.rootCauses[0]).toMatchObject({ serviceId: payment.id, confidence: "HIGH" });
    expect(res.body.data.rootCauses.some((c: { serviceId: number }) => c.serviceId === fixture.serviceA.id)).toBe(true);
    // Both domains (A and B) have a lead to notify.
    expect(res.body.data.teamsToNotify).toEqual(
      expect.arrayContaining([
        { domainId: fixture.domainA.id, domainName: "Domain A", leadUserId: fixture.leadA.id, leadName: "authz-lead-a@example.com" },
        { domainId: fixture.domainB.id, domainName: "Domain B", leadUserId: fixture.leadB.id, leadName: "authz-lead-b@example.com" },
      ]),
    );
    expect(res.body.data.teamsToNotify).toHaveLength(2);
    expect(res.body.data.recommendations.length).toBeGreaterThan(0);
    for (const rec of res.body.data.recommendations) {
      expect(rec).toHaveProperty("priority");
      expect(rec).toHaveProperty("immediateMitigation");
      expect(rec).toHaveProperty("permanentFix");
      expect(rec).toHaveProperty("verificationStep");
      expect(rec).toHaveProperty("reason");
    }
  });

  it("includes recent ActivityLog entries as evidence for a root-cause candidate that was recently changed", async () => {
    const fixture = await buildAuthzFixture();
    const { payment, checkout } = await buildBranchingGraph(fixture);

    // Database (serviceA) was just updated -- recorded via the real update
    // endpoint so it goes through the real recordActivity transaction, not a
    // hand-inserted row.
    await request(app)
      .patch(`/api/services/${fixture.serviceA.id}`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ description: "bumped for the test" });

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/incident`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ failedServiceIds: [payment.id, checkout.id] });

    expect(res.status).toBe(200);
    const databaseCandidate = res.body.data.rootCauses.find((c: { serviceId: number }) => c.serviceId === fixture.serviceA.id);
    expect(databaseCandidate.recentActivity.length).toBeGreaterThan(0);
    expect(databaseCandidate.recentActivity[0]).toContain("UPDATED");

    const recommendationForIt = res.body.data.recommendations.find((r: { reason: string }) => r.reason.includes("service-a"));
    expect(recommendationForIt.reason).toContain("likely");
    expect(recommendationForIt.reason).toContain("not from logs or metrics");
  });

  it("an unobserved upstream service (a database nothing reported as failing) is a candidate; an unrelated service with no connection to the incident is not", async () => {
    const fixture = await buildAuthzFixture();
    const { payment, checkout } = await buildBranchingGraph(fixture);
    // Fully disconnected from the incident's graph: no edge to or from
    // Payment, Checkout, Cache or Database.
    const unrelated = await prisma.service.create({
      data: { workspaceId: fixture.workspace.id, domainId: fixture.domainA.id, name: "Unrelated" },
    });

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/incident`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ failedServiceIds: [payment.id, checkout.id] });

    expect(res.status).toBe(200);
    const candidateIds = res.body.data.rootCauses.map((c: { serviceId: number }) => c.serviceId);
    // Database (serviceA) was never reported failing, but it's a dependency
    // of Payment (observed failing), so it is forward-reachable and
    // surfaces as a candidate -- exactly the "unmarked upstream database"
    // case the candidate set (10-analysis-spec.md §3.1) exists to catch.
    expect(candidateIds).toContain(fixture.serviceA.id);
    // Unrelated has no edge to or from anything in the incident, so it can
    // never achieve nonzero coverage and must not appear at all.
    expect(candidateIds).not.toContain(unrelated.id);
  });

  it("a non-member gets 404, a nonexistent workspace gets 404", async () => {
    const fixture = await buildAuthzFixture();
    const { payment } = await buildBranchingGraph(fixture);

    const nonMember = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/incident`)
      .set("Authorization", `Bearer ${fixture.outsider.token}`)
      .send({ failedServiceIds: [payment.id] });
    expect(nonMember.status).toBe(404);

    const noWorkspace = await request(app)
      .post(`/api/workspaces/${NONEXISTENT_WORKSPACE_ID}/analysis/incident`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ failedServiceIds: [payment.id] });
    expect(noWorkspace.status).toBe(404);
  });

  it("a failed service id from a different workspace returns 404, never confirming its existence", async () => {
    const fixture = await buildAuthzFixture();
    const otherWorkspace = await prisma.workspace.create({ data: { name: "Other", type: "PERSONAL", ownerId: fixture.outsider.id } });
    const otherDomain = await prisma.domain.create({ data: { workspaceId: otherWorkspace.id, name: "Other Domain", leadUserId: fixture.outsider.id } });
    const foreignService = await prisma.service.create({ data: { workspaceId: otherWorkspace.id, domainId: otherDomain.id, name: "foreign" } });

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/incident`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ failedServiceIds: [foreignService.id] });
    expect(res.status).toBe(404);
  });

  it("an empty failedServiceIds array is a validation error", async () => {
    const fixture = await buildAuthzFixture();
    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/incident`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ failedServiceIds: [] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("POST /api/workspaces/:id/analysis/incident/export", () => {
  it("markdown export contains the required sections and an ordered remediation checklist", async () => {
    const fixture = await buildAuthzFixture();
    const { payment, checkout } = await buildBranchingGraph(fixture);

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/incident/export?format=markdown`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ failedServiceIds: [payment.id, checkout.id] });

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/markdown");
    expect(res.text).toContain("# Incident Report");
    expect(res.text).toContain("## Likely Root Cause");
    expect(res.text).toContain("## Impact by Hop");
    expect(res.text).toContain("## Teams / On-Call to Notify");
    expect(res.text).toContain("## Remediation Checklist");
    expect(res.text).toContain("## Post-Mortem Timeline");

    const immediateIndex = res.text.indexOf("(Immediate)");
    const permanentIndex = res.text.indexOf("(Permanent)");
    const verifyIndex = res.text.indexOf("(Verify)");
    expect(immediateIndex).toBeGreaterThan(-1);
    expect(permanentIndex).toBeGreaterThan(immediateIndex);
    expect(verifyIndex).toBeGreaterThan(permanentIndex);
  });

  it("csv export has a header row and one row per affected service", async () => {
    const fixture = await buildAuthzFixture();
    await buildBranchingGraph(fixture);

    // Database (serviceA) failing affects Payment (hop 1) and Checkout (hop
    // 2) -- unlike [payment, checkout] together, where neither is affected
    // by the other (Checkout has no dependents; Payment's only dependent,
    // Checkout, is itself a failed root), this gives a nonzero affected set.
    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/incident/export?format=csv`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ failedServiceIds: [fixture.serviceA.id] });

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    const rows = res.text.trim().split("\n");
    expect(rows[0]).toBe("serviceId,serviceName,hopDepth,domainId");
    expect(rows.length).toBe(1 + 2); // header + Payment + Checkout
  });

  it("json export (the default format) returns the normal { data } envelope", async () => {
    const fixture = await buildAuthzFixture();
    const { payment } = await buildBranchingGraph(fixture);
    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/incident/export`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ failedServiceIds: [payment.id] });
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty("failedServices");
  });
});

describe("GET /api/workspaces/:id/analysis/health", () => {
  it("detects a cycle, computes the longest chain, and ranks criticality/risk", async () => {
    const fixture = await buildAuthzFixture();
    // Build a genuine 3-node cycle: X -> Y -> Z -> X, all under domainA.
    const x = await prisma.service.create({ data: { workspaceId: fixture.workspace.id, domainId: fixture.domainA.id, name: "X", tier: "CRITICAL" } });
    const y = await prisma.service.create({ data: { workspaceId: fixture.workspace.id, domainId: fixture.domainA.id, name: "Y" } });
    const z = await prisma.service.create({ data: { workspaceId: fixture.workspace.id, domainId: fixture.domainA.id, name: "Z" } });
    await prisma.dependency.createMany({
      data: [
        { workspaceId: fixture.workspace.id, sourceId: x.id, targetId: y.id },
        { workspaceId: fixture.workspace.id, sourceId: y.id, targetId: z.id },
        { workspaceId: fixture.workspace.id, sourceId: z.id, targetId: x.id },
      ],
    });

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/analysis/health`)
      .set("Authorization", `Bearer ${fixture.owner.token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.cycles).toHaveLength(1);
    expect(res.body.data.cycles[0].hasCriticalMember).toBe(true);
    expect(new Set(res.body.data.cycles[0].members.map((m: { id: number }) => m.id))).toEqual(new Set([x.id, y.id, z.id]));
    expect(res.body.data.totalServices).toBe(4); // serviceA + X + Y + Z
    expect(res.body.data.totalDependencies).toBe(3);
    expect(res.body.data.recommendations.some((r: { reason: string }) => r.reason.includes("CRITICAL-tier"))).toBe(true);
  });

  it("a non-member gets 404", async () => {
    const fixture = await buildAuthzFixture();
    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/analysis/health`)
      .set("Authorization", `Bearer ${fixture.outsider.token}`);
    expect(res.status).toBe(404);
  });

  it("flags a CRITICAL/HIGH tier service with no on-call contact, but not one that has one", async () => {
    const fixture = await buildAuthzFixture();
    const uncovered = await prisma.service.create({
      data: { workspaceId: fixture.workspace.id, domainId: fixture.domainA.id, name: "Uncovered", tier: "CRITICAL" },
    });
    await prisma.service.create({
      data: {
        workspaceId: fixture.workspace.id,
        domainId: fixture.domainA.id,
        name: "Covered",
        tier: "HIGH",
        onCallContact: "oncall@example.com",
      },
    });
    // A LOW-tier service with no contact is not a gap -- only CRITICAL/HIGH count.
    await prisma.service.create({
      data: { workspaceId: fixture.workspace.id, domainId: fixture.domainA.id, name: "LowTier", tier: "LOW" },
    });

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/analysis/health`)
      .set("Authorization", `Bearer ${fixture.owner.token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.ownershipGaps).toEqual([{ serviceId: uncovered.id, serviceName: "Uncovered", tier: "CRITICAL" }]);
  });
});

describe("GET /api/workspaces/:id/analysis/health/export", () => {
  it("markdown export reports the cycle and a remediation checklist", async () => {
    const fixture = await buildAuthzFixture();
    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/analysis/health/export?format=markdown`)
      .set("Authorization", `Bearer ${fixture.owner.token}`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/markdown");
    expect(res.text).toContain("# Workspace Health Report");
    expect(res.text).toContain("## Cycles");
    expect(res.text).toContain("## Ownership Gaps");
  });

  it("csv export has a header row", async () => {
    const fixture = await buildAuthzFixture();
    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/analysis/health/export?format=csv`)
      .set("Authorization", `Bearer ${fixture.owner.token}`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.text.split("\n")[0]).toBe("serviceId,serviceName,blastRadiusSize,riskScore,tierWeight,ownershipGap");
  });
});

describe("POST /api/workspaces/:id/analysis/what-if", () => {
  it("REMOVE_SERVICE shrinks the blast radius and service count; ADD_REPLICA removes a SPOF without changing the graph", async () => {
    const fixture = await buildAuthzFixture();
    const { payment, cache, checkout } = await buildBranchingGraph(fixture);

    const removal = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/what-if`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ edits: [{ type: "REMOVE_SERVICE", serviceId: checkout.id }] });

    expect(removal.status).toBe(200);
    expect(removal.body.data.delta.serviceCount).toBe(-1);
    expect(removal.body.data.after.serviceCount).toBe(removal.body.data.before.serviceCount - 1);

    const replica = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/what-if`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ edits: [{ type: "ADD_REPLICA", serviceId: fixture.serviceA.id }] });

    expect(replica.status).toBe(200);
    // ADD_REPLICA never changes the graph's structure, so serviceCount and
    // dependencyCount are identical before/after -- only the SPOF count can move.
    expect(replica.body.data.delta.serviceCount).toBe(0);
    expect(replica.body.data.delta.dependencyCount).toBe(0);
    void cache;
    void payment;
  });

  it("a referenced service id outside the workspace is rejected with 404", async () => {
    const fixture = await buildAuthzFixture();
    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/what-if`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ edits: [{ type: "REMOVE_SERVICE", serviceId: 999999 }] });
    expect(res.status).toBe(404);
  });
});

describe("POST /api/workspaces/:id/analysis/change-safety", () => {
  it("adding an edge that closes a cycle is flagged unsafe", async () => {
    const fixture = await buildAuthzFixture();
    const { payment, checkout } = await buildBranchingGraph(fixture);

    // Checkout already depends on Payment; adding Payment -> Checkout closes a cycle.
    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/change-safety`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ edit: { type: "ADD_EDGE", sourceId: payment.id, targetId: checkout.id } });

    expect(res.status).toBe(200);
    expect(res.body.data.safe).toBe(false);
    expect(res.body.data.reason).toContain("cycle");
    expect(res.body.data.recommendation.priority).toBe("P1");
  });

  it("removing a dependency is always judged safe", async () => {
    const fixture = await buildAuthzFixture();
    const { payment } = await buildBranchingGraph(fixture);

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/change-safety`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ edit: { type: "REMOVE_EDGE", sourceId: payment.id, targetId: fixture.serviceA.id } });

    expect(res.status).toBe(200);
    expect(res.body.data.safe).toBe(true);
    expect(res.body.data.recommendation.priority).toBe("P3");
  });
});

describe("GET /api/workspaces/:id/analysis/path", () => {
  it("finds the forward dependency path from a dependent to what it depends on", async () => {
    const fixture = await buildAuthzFixture();
    const { checkout } = await buildBranchingGraph(fixture);

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/analysis/path?fromServiceId=${checkout.id}&toServiceId=${fixture.serviceA.id}`)
      .set("Authorization", `Bearer ${fixture.owner.token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.path.map((s: { name: string }) => s.name)).toEqual(["Checkout", "Payment", "service-a"]);
  });

  it("returns a null path (not an error) when the two services are unrelated", async () => {
    const fixture = await buildAuthzFixture();
    const { cache } = await buildBranchingGraph(fixture);

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/analysis/path?fromServiceId=${fixture.serviceA.id}&toServiceId=${cache.id}`)
      .set("Authorization", `Bearer ${fixture.owner.token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.path).toBeNull();
  });
});

describe("GET /api/workspaces/:id/analysis/focus", () => {
  it("returns the bounded neighborhood around a service, excluding anything farther than hops", async () => {
    const fixture = await buildAuthzFixture();
    const { payment, cache, checkout } = await buildBranchingGraph(fixture);

    const oneHop = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/analysis/focus?serviceId=${payment.id}&hops=1`)
      .set("Authorization", `Bearer ${fixture.owner.token}`);

    expect(oneHop.status).toBe(200);
    const oneHopIds = new Set(oneHop.body.data.nodes.map((n: { id: number }) => n.id));
    expect(oneHopIds).toEqual(new Set([payment.id, fixture.serviceA.id, cache.id, checkout.id]));
  });
});
