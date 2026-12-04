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

// Builds the exact graph from 05-graph-algorithm-spec.md §7 Example 2
// (branching graph), spread across the fixture's two domains so the test
// also exercises affectedDomains/domainImpactPercentage, not just services:
// Payment (domainA) -> serviceA/"Database" (domainA)
// Payment (domainA) -> Cache (domainA)
// Checkout (domainB) -> Payment (domainA)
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

describe("POST /api/workspaces/:id/impact-report", () => {
  it("matches the known-correct worked example (branching graph, Database fails) end to end", async () => {
    const fixture = await buildAuthzFixture();
    const { payment, cache, checkout } = await buildBranchingGraph(fixture);

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/impact-report`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ rootServiceId: fixture.serviceA.id });

    expect(res.status).toBe(200); // B9: 200, not 04 §6's literal 201
    expect(res.body.data).toEqual({
      rootService: { id: fixture.serviceA.id, name: "service-a" },
      affectedServices: [
        { id: payment.id, name: "Payment", hopDepth: 1 },
        { id: checkout.id, name: "Checkout", hopDepth: 2 },
      ],
      affectedDomains: expect.arrayContaining([
        { id: fixture.domainA.id, name: "Domain A" },
        { id: fixture.domainB.id, name: "Domain B" },
      ]),
      paths: [
        { serviceId: payment.id, path: [fixture.serviceA.id, payment.id] },
        { serviceId: checkout.id, path: [fixture.serviceA.id, payment.id, checkout.id] },
      ],
      metrics: {
        affectedServiceCount: 2,
        affectedDomainCount: 2,
        // 2 affected out of (4 total - 1 root) = 66.67%
        serviceImpactPercentage: expect.closeTo(66.666, 2),
        domainImpactPercentage: 100,
        severity: "CRITICAL", // >= 60 (decision B8)
      },
    });
    expect(res.body.data.affectedDomains).toHaveLength(2);
    // Cache is a sibling dependency of Payment, never a dependent of
    // Database -- it must be absent from the result entirely.
    expect(res.body.data.affectedServices.some((s: { id: number }) => s.id === cache.id)).toBe(false);
  });

  it("a single-service workspace with no dependencies has severity LOW and an empty blast radius", async () => {
    const fixture = await buildAuthzFixture();
    // Reuse the fixture's own workspace, but delete nothing -- its only
    // service so far is serviceA, and no dependency edges exist yet.
    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/impact-report`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ rootServiceId: fixture.serviceA.id });

    expect(res.status).toBe(200);
    expect(res.body.data.affectedServices).toEqual([]);
    expect(res.body.data.paths).toEqual([]);
    expect(res.body.data.metrics.severity).toBe("LOW");
  });

  it("a developer (not just the owner) can generate a report", async () => {
    const fixture = await buildAuthzFixture();
    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/impact-report`)
      .set("Authorization", `Bearer ${fixture.developer.token}`)
      .send({ rootServiceId: fixture.serviceA.id });

    expect(res.status).toBe(200);
  });

  it("a non-member gets 404", async () => {
    const fixture = await buildAuthzFixture();
    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/impact-report`)
      .set("Authorization", `Bearer ${fixture.outsider.token}`)
      .send({ rootServiceId: fixture.serviceA.id });

    expect(res.status).toBe(404);
  });

  it("a nonexistent workspace id returns 404", async () => {
    const fixture = await buildAuthzFixture();
    const res = await request(app)
      .post(`/api/workspaces/${NONEXISTENT_WORKSPACE_ID}/impact-report`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ rootServiceId: fixture.serviceA.id });

    expect(res.status).toBe(404);
  });

  it("a rootServiceId belonging to a different workspace returns 404, never confirming its existence", async () => {
    const fixture = await buildAuthzFixture();
    const otherWorkspace = await prisma.workspace.create({
      data: { name: "Other Workspace", type: "PERSONAL", ownerId: fixture.outsider.id },
    });
    const otherDomain = await prisma.domain.create({
      data: { workspaceId: otherWorkspace.id, name: "Other Domain", leadUserId: fixture.outsider.id },
    });
    const foreignService = await prisma.service.create({
      data: { workspaceId: otherWorkspace.id, domainId: otherDomain.id, name: "foreign-service" },
    });

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/impact-report`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ rootServiceId: foreignService.id });

    expect(res.status).toBe(404);
  });

  it("a missing rootServiceId is rejected as a validation error", async () => {
    const fixture = await buildAuthzFixture();
    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/impact-report`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});
