import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app";
import prisma from "../../src/config/prisma";
import { buildAuthzFixture } from "../helpers/authzFixture";
import { resetDb } from "../helpers/resetDb";

beforeAll(async () => {
  await resetDb();
});

afterEach(async () => {
  await resetDb();
});

const SERVICE_COUNT = 1000;
const TARGET_DEPENDENCY_COUNT = 2000;

// CLAUDE.md §7: "never assume an algorithm is correct just because it works
// for one example" -- extended here to performance: never assume an
// algorithm is FAST ENOUGH without measuring it at the scale this project
// actually targets. This builds a synthetic ~1,000-service, ~2,000-
// dependency graph and reports real elapsed time for the two most expensive
// operations in the whole analysis engine: a full health report (criticality
// ranking alone is O(V x (V+E)), 10-analysis-spec.md §6) and a multi-source
// incident analysis (root-cause inference is the same O(candidates x (V+E))
// shape, §3). No threshold assertion is made on the numbers themselves --
// per CLAUDE.md §19/§11, this test reports measured time, it does not
// "optimize without evidence" by inventing a pass/fail bar that isn't backed
// by an actual requirement. The real numbers are recorded in
// docs/IMPLEMENTATION_TRACKER.md's M13 entry, not estimated.
async function buildLargeGraph(workspaceId: number, domainId: number): Promise<number[]> {
  const serviceData = Array.from({ length: SERVICE_COUNT }, (_, i) => ({
    workspaceId,
    domainId,
    name: `svc-${i}`,
  }));
  await prisma.service.createMany({ data: serviceData });
  const services = await prisma.service.findMany({ where: { workspaceId }, select: { id: true }, orderBy: { id: "asc" } });
  const serviceIds = services.map((s) => s.id);

  // A random DAG: every service (after the first) depends on one earlier
  // service, guaranteeing SERVICE_COUNT - 1 edges with zero cycles by
  // construction (every edge points from a later-created id to an earlier
  // one). A second pass adds further random earlier-pointing edges, deduped,
  // until the target dependency count is reached -- still guaranteed
  // acyclic, for the same reason.
  const edgeKeys = new Set<string>();
  const edges: Array<{ workspaceId: number; sourceId: number; targetId: number }> = [];
  const addEdge = (sourceId: number, targetId: number): void => {
    const key = `${sourceId}->${targetId}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ workspaceId, sourceId, targetId });
  };

  for (let i = 1; i < serviceIds.length; i++) {
    const targetIndex = Math.floor(Math.random() * i);
    addEdge(serviceIds[i]!, serviceIds[targetIndex]!);
  }
  let attempts = 0;
  while (edges.length < TARGET_DEPENDENCY_COUNT && attempts < TARGET_DEPENDENCY_COUNT * 5) {
    attempts++;
    const i = 1 + Math.floor(Math.random() * (serviceIds.length - 1));
    const j = Math.floor(Math.random() * i);
    addEdge(serviceIds[i]!, serviceIds[j]!);
  }

  await prisma.dependency.createMany({ data: edges });
  return serviceIds;
}

describe("Analysis engine performance at realistic scale (~1,000 services)", () => {
  it("measures real elapsed time for a full health report and an incident analysis", async () => {
    const fixture = await buildAuthzFixture();
    const serviceIds = await buildLargeGraph(fixture.workspace.id, fixture.domainA.id);

    const healthStart = performance.now();
    const healthRes = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/analysis/health`)
      .set("Authorization", `Bearer ${fixture.owner.token}`);
    const healthElapsedMs = performance.now() - healthStart;

    expect(healthRes.status).toBe(200);
    expect(healthRes.body.data.totalServices).toBe(SERVICE_COUNT + 1); // + the fixture's own serviceA
    expect(healthRes.body.data.cycles).toEqual([]); // constructed as a DAG -- no cycles possible

    const failedServiceIds = [serviceIds[0], serviceIds[1], serviceIds[2]];
    const incidentStart = performance.now();
    const incidentRes = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/analysis/incident`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ failedServiceIds });
    const incidentElapsedMs = performance.now() - incidentStart;

    expect(incidentRes.status).toBe(200);

    // Measured numbers must actually be reported (CLAUDE.md §19/§11's
    // honesty rule), not just asserted against silently.
    // eslint-disable-next-line no-console
    console.log(
      `[M13 performance] ~${SERVICE_COUNT} services / ${healthRes.body.data.totalDependencies} dependencies: ` +
        `health report ${healthElapsedMs.toFixed(1)}ms, incident analysis ${incidentElapsedMs.toFixed(1)}ms`,
    );
  }, 60_000);
});
