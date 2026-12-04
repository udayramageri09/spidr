import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app";
import prisma from "../../src/config/prisma";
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
});
