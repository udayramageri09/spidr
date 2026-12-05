import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app";
import prisma from "../../src/config/prisma";
import { computeBlastRadius } from "../../src/graph";
import type { DependencyEdge } from "../../src/graph";
import { createFixtureUser } from "../helpers/userFixture";
import { resetDb } from "../helpers/resetDb";

beforeAll(async () => {
  await resetDb();
});

afterEach(async () => {
  await resetDb();
});

async function buildSourceWorkspace(ownerId: number) {
  const workspace = await prisma.workspace.create({
    data: { name: "Source Team", type: "TEAM", ownerId },
  });
  const domain = await prisma.domain.create({
    data: { workspaceId: workspace.id, name: "Platform", leadUserId: ownerId },
  });
  const serviceA = await prisma.service.create({
    data: { workspaceId: workspace.id, domainId: domain.id, name: "api-gateway" },
  });
  const serviceB = await prisma.service.create({
    data: { workspaceId: workspace.id, domainId: domain.id, name: "auth-service" },
  });
  await prisma.dependency.create({
    data: { workspaceId: workspace.id, sourceId: serviceA.id, targetId: serviceB.id },
  });
  return { workspace, domain, serviceA, serviceB };
}

describe("POST /api/workspaces/:id/clone", () => {
  // THE headline regression test for this entire project (roadmap M4): this
  // directly encodes the audit's top Critical finding (Audit §6/§8/§9 item 1)
  // -- the original's clone endpoint had no authorization check at all.
  it("a non-member's clone attempt returns 404, and no workspace is created", async () => {
    const owner = await createFixtureUser("clone-regression-owner@example.com");
    const outsider = await createFixtureUser("clone-regression-outsider@example.com");
    const { workspace } = await buildSourceWorkspace(owner.id);

    const workspaceCountBefore = await prisma.workspace.count();

    const res = await request(app)
      .post(`/api/workspaces/${workspace.id}/clone`)
      .set("Authorization", `Bearer ${outsider.token}`);

    expect(res.status).toBe(404);
    const workspaceCountAfter = await prisma.workspace.count();
    expect(workspaceCountAfter).toBe(workspaceCountBefore);
  });

  it("OWNER can clone their own workspace into a new PERSONAL workspace, with ids correctly remapped", async () => {
    const owner = await createFixtureUser("clone-owner@example.com");
    const { workspace, serviceA, serviceB } = await buildSourceWorkspace(owner.id);

    const res = await request(app)
      .post(`/api/workspaces/${workspace.id}/clone`)
      .set("Authorization", `Bearer ${owner.token}`);

    expect(res.status).toBe(201);
    const cloneId = res.body.data.id;
    expect(cloneId).not.toBe(workspace.id);

    const clone = await prisma.workspace.findUnique({ where: { id: cloneId } });
    expect(clone).toMatchObject({ name: "Source Team - Personal", type: "PERSONAL", ownerId: owner.id });

    const clonedDomains = await prisma.domain.findMany({ where: { workspaceId: cloneId } });
    expect(clonedDomains).toHaveLength(1);
    expect(clonedDomains[0]?.leadUserId).toBe(owner.id);
    expect(clonedDomains[0]?.id).not.toBe(workspace.id); // sanity: genuinely a new row, not the source

    const clonedServices = await prisma.service.findMany({ where: { workspaceId: cloneId } });
    expect(clonedServices).toHaveLength(2);
    const clonedIds = new Set(clonedServices.map((s) => s.id));
    expect(clonedIds.has(serviceA.id)).toBe(false); // genuinely new ids, not the source's
    expect(clonedIds.has(serviceB.id)).toBe(false);

    const clonedDeps = await prisma.dependency.findMany({ where: { workspaceId: cloneId } });
    expect(clonedDeps).toHaveLength(1);
    const clonedServiceIds = clonedServices.map((s) => s.id);
    // The cloned edge must point at the CLONED services' new ids, not the
    // original serviceA/serviceB ids -- proving the id-remap actually ran.
    expect(clonedServiceIds).toContain(clonedDeps[0]?.sourceId);
    expect(clonedServiceIds).toContain(clonedDeps[0]?.targetId);
  });

  it("a LEAD or DEVELOPER member (not the owner) can also clone", async () => {
    const owner = await createFixtureUser("clone-member-owner@example.com");
    const lead = await createFixtureUser("clone-member-lead@example.com");
    const { workspace } = await buildSourceWorkspace(owner.id);
    await prisma.domain.create({ data: { workspaceId: workspace.id, name: "Other Domain", leadUserId: lead.id } });

    const res = await request(app)
      .post(`/api/workspaces/${workspace.id}/clone`)
      .set("Authorization", `Bearer ${lead.token}`);

    expect(res.status).toBe(201);
    const clone = await prisma.workspace.findUnique({ where: { id: res.body.data.id } });
    expect(clone?.ownerId).toBe(lead.id); // the clone belongs to whoever cloned it, not the source's owner

    // The cloning user becomes lead of every cloned domain, regardless of
    // whether they were the source's owner, a lead, or just a developer --
    // they need full authority over their own sandbox.
    const clonedDomains = await prisma.domain.findMany({ where: { workspaceId: clone?.id } });
    expect(clonedDomains.length).toBeGreaterThan(0);
    for (const clonedDomain of clonedDomains) {
      expect(clonedDomain.leadUserId).toBe(lead.id);
    }
  });

  it("rejects cloning a PERSONAL workspace (409) -- cloning exists to copy a TEAM workspace into your own sandbox", async () => {
    const owner = await createFixtureUser("clone-personal-rejected@example.com");
    const personalWorkspace = await prisma.workspace.create({
      data: { name: "My Own Space", type: "PERSONAL", ownerId: owner.id },
    });

    const res = await request(app)
      .post(`/api/workspaces/${personalWorkspace.id}/clone`)
      .set("Authorization", `Bearer ${owner.token}`);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
    // No stray "<name> - Personal" clone should have been created either.
    const strayClones = await prisma.workspace.count({
      where: { ownerId: owner.id, name: "My Own Space - Personal" },
    });
    expect(strayClones).toBe(0);
  });

  it("re-cloning replaces the caller's existing clone of the same name (B10)", async () => {
    const owner = await createFixtureUser("clone-reclone-owner@example.com");
    const { workspace } = await buildSourceWorkspace(owner.id);

    const first = await request(app)
      .post(`/api/workspaces/${workspace.id}/clone`)
      .set("Authorization", `Bearer ${owner.token}`);
    const firstCloneId = first.body.data.id;

    const second = await request(app)
      .post(`/api/workspaces/${workspace.id}/clone`)
      .set("Authorization", `Bearer ${owner.token}`);
    const secondCloneId = second.body.data.id;

    expect(secondCloneId).not.toBe(firstCloneId);
    expect(await prisma.workspace.findUnique({ where: { id: firstCloneId } })).toBeNull();
    expect(await prisma.workspace.findUnique({ where: { id: secondCloneId } })).not.toBeNull();

    // Only one clone of this name should exist for this owner, not two.
    const clonesWithThisName = await prisma.workspace.count({
      where: { ownerId: owner.id, name: "Source Team - Personal", type: "PERSONAL" },
    });
    expect(clonesWithThisName).toBe(1);
  });

  it("nonexistent workspace clone attempt returns 404", async () => {
    const user = await createFixtureUser("clone-nonexistent@example.com");
    const res = await request(app)
      .post("/api/workspaces/999999999/clone")
      .set("Authorization", `Bearer ${user.token}`);
    expect(res.status).toBe(404);
  });

  // M8: the clone transaction was traced and judged correct by reading
  // (01-source-reuse-assessment.md §4), but never actually tested end to end
  // against a non-trivial graph. This builds 05-algorithm-spec.md Example 4
  // (the diamond: A->B, A->C, B->D, C->D) split across two domains, clones
  // it, and proves two separate things: the clone is structurally isomorphic
  // to the source under brand-new ids, and computeBlastRadius gives the same
  // *relative* result on both -- i.e. the id-remap didn't silently point an
  // edge at the wrong node.
  async function buildDiamondWorkspace(ownerId: number) {
    const workspace = await prisma.workspace.create({
      data: { name: "Diamond Team", type: "TEAM", ownerId },
    });
    const domain1 = await prisma.domain.create({
      data: { workspaceId: workspace.id, name: "Platform", leadUserId: ownerId },
    });
    const domain2 = await prisma.domain.create({
      data: { workspaceId: workspace.id, name: "Billing", leadUserId: ownerId },
    });
    const a = await prisma.service.create({ data: { workspaceId: workspace.id, domainId: domain1.id, name: "A" } });
    const b = await prisma.service.create({ data: { workspaceId: workspace.id, domainId: domain1.id, name: "B" } });
    const c = await prisma.service.create({ data: { workspaceId: workspace.id, domainId: domain2.id, name: "C" } });
    const d = await prisma.service.create({ data: { workspaceId: workspace.id, domainId: domain2.id, name: "D" } });
    await prisma.dependency.createMany({
      data: [
        { workspaceId: workspace.id, sourceId: a.id, targetId: b.id },
        { workspaceId: workspace.id, sourceId: a.id, targetId: c.id },
        { workspaceId: workspace.id, sourceId: b.id, targetId: d.id },
        { workspaceId: workspace.id, sourceId: c.id, targetId: d.id },
      ],
    });
    return { workspace, domains: [domain1, domain2], services: { a, b, c, d } };
  }

  // Maps a BlastRadiusResult's numeric ids back to names and sorts
  // deterministically, so two results built from entirely different id
  // spaces (source vs. clone) can be compared for equality by what they
  // actually mean, not by coincidental id values.
  function toNamedResult(result: { affected: Array<{ serviceId: number; hopDepth: number }>; paths: Array<{ serviceId: number; path: number[] }> }, idToName: Map<number, string>) {
    const name = (id: number) => idToName.get(id) ?? `UNKNOWN(${id})`;
    return {
      affected: result.affected.map((a) => ({ name: name(a.serviceId), hopDepth: a.hopDepth })).sort((x, y) => x.name.localeCompare(y.name)),
      paths: result.paths
        .map((p) => ({ name: name(p.serviceId), path: p.path.map(name) }))
        .sort((x, y) => x.name.localeCompare(y.name)),
    };
  }

  it("clones a non-trivial multi-domain graph isomorphically, with the clone's blast radius matching the source's relatively", async () => {
    const owner = await createFixtureUser("clone-diamond-owner@example.com");
    const { workspace, services } = await buildDiamondWorkspace(owner.id);

    const res = await request(app)
      .post(`/api/workspaces/${workspace.id}/clone`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(res.status).toBe(201);
    const cloneId: number = res.body.data.id;

    const [clonedDomains, clonedServices, clonedDependencies] = await Promise.all([
      prisma.domain.findMany({ where: { workspaceId: cloneId } }),
      prisma.service.findMany({ where: { workspaceId: cloneId } }),
      prisma.dependency.findMany({ where: { workspaceId: cloneId } }),
    ]);

    // Isomorphism, part 1: same shape (2 domains, 4 services, 4 edges), and
    // every id is genuinely new -- never reusing a source row's id.
    expect(clonedDomains).toHaveLength(2);
    expect(clonedServices).toHaveLength(4);
    expect(clonedDependencies).toHaveLength(4);
    const sourceServiceIds = new Set(Object.values(services).map((s) => s.id));
    for (const clonedService of clonedServices) {
      expect(sourceServiceIds.has(clonedService.id)).toBe(false);
    }

    // Isomorphism, part 2: structurally identical under a name-based
    // mapping -- every source edge (by service name) has exactly one
    // corresponding cloned edge, no more, no fewer.
    const clonedIdToName = new Map(clonedServices.map((s) => [s.id, s.name]));
    const clonedNamedEdges = clonedDependencies
      .map((d) => `${clonedIdToName.get(d.sourceId)}->${clonedIdToName.get(d.targetId)}`)
      .sort();
    expect(clonedNamedEdges).toEqual(["A->B", "A->C", "B->D", "C->D"]);

    // The actual proof this is about: computeBlastRadius on the clone, run
    // against the clone's own (entirely new) ids, must describe the same
    // relationships as the source's -- same affected services by name, same
    // hop depths, same named paths -- even though not a single numeric id
    // matches between the two runs.
    const sourceIdToName = new Map(Object.entries(services).map(([key, s]) => [s.id, key.toUpperCase()]));
    const sourceEdges: DependencyEdge[] = [
      { source: services.a.id, target: services.b.id },
      { source: services.a.id, target: services.c.id },
      { source: services.b.id, target: services.d.id },
      { source: services.c.id, target: services.d.id },
    ];
    const sourceResult = computeBlastRadius(sourceEdges, services.d.id);

    const clonedD = clonedServices.find((s) => s.name === "D")!;
    const cloneEdges: DependencyEdge[] = clonedDependencies.map((d) => ({ source: d.sourceId, target: d.targetId }));
    const cloneResult = computeBlastRadius(cloneEdges, clonedD.id);

    expect(toNamedResult(cloneResult, clonedIdToName)).toEqual(toNamedResult(sourceResult, sourceIdToName));
    // Pinned to the known-correct Example 4 shape, not just "equal to
    // itself" -- B and C at hop 1, A at hop 2 via B (not via C).
    expect(toNamedResult(cloneResult, clonedIdToName)).toEqual({
      affected: [
        { name: "A", hopDepth: 2 },
        { name: "B", hopDepth: 1 },
        { name: "C", hopDepth: 1 },
      ],
      paths: [
        { name: "A", path: ["D", "B", "A"] },
        { name: "B", path: ["D", "B"] },
        { name: "C", path: ["D", "C"] },
      ],
    });
  });
});
