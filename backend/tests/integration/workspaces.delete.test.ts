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

describe("DELETE /api/workspaces/:id", () => {
  // Acceptance criterion: "the TEAM-deletion-blocked-while-domains-exist rule".
  it("blocks deleting a TEAM workspace while it still has domains (409)", async () => {
    const owner = await createFixtureUser("ws-delete-team-blocked@example.com");
    const workspace = await prisma.workspace.create({
      data: { name: "Blocked Team", type: "TEAM", ownerId: owner.id },
    });
    await prisma.domain.create({
      data: { workspaceId: workspace.id, name: "Still Here", leadUserId: owner.id },
    });

    const res = await request(app)
      .delete(`/api/workspaces/${workspace.id}`)
      .set("Authorization", `Bearer ${owner.token}`);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
    const stillExists = await prisma.workspace.findUnique({ where: { id: workspace.id } });
    expect(stillExists).not.toBeNull();
  });

  it("deletes a TEAM workspace with no domains", async () => {
    const owner = await createFixtureUser("ws-delete-team-empty@example.com");
    const workspace = await prisma.workspace.create({
      data: { name: "Empty Team", type: "TEAM", ownerId: owner.id },
    });

    const res = await request(app)
      .delete(`/api/workspaces/${workspace.id}`)
      .set("Authorization", `Bearer ${owner.token}`);

    expect(res.status).toBe(200);
    const stillExists = await prisma.workspace.findUnique({ where: { id: workspace.id } });
    expect(stillExists).toBeNull();
  });

  it("deletes a PERSONAL workspace and transactionally wipes its domains/services/dependencies", async () => {
    const owner = await createFixtureUser("ws-delete-personal-cascade@example.com");
    const workspace = await prisma.workspace.create({
      data: { name: "Personal With Stuff", type: "PERSONAL", ownerId: owner.id },
    });
    const domain = await prisma.domain.create({
      data: { workspaceId: workspace.id, name: "D", leadUserId: owner.id },
    });
    const serviceA = await prisma.service.create({
      data: { workspaceId: workspace.id, domainId: domain.id, name: "svc-a" },
    });
    const serviceB = await prisma.service.create({
      data: { workspaceId: workspace.id, domainId: domain.id, name: "svc-b" },
    });
    await prisma.dependency.create({
      data: { workspaceId: workspace.id, sourceId: serviceA.id, targetId: serviceB.id },
    });

    const res = await request(app)
      .delete(`/api/workspaces/${workspace.id}`)
      .set("Authorization", `Bearer ${owner.token}`);

    expect(res.status).toBe(200);
    expect(await prisma.workspace.findUnique({ where: { id: workspace.id } })).toBeNull();
    expect(await prisma.domain.findUnique({ where: { id: domain.id } })).toBeNull();
    expect(await prisma.service.count({ where: { workspaceId: workspace.id } })).toBe(0);
    expect(await prisma.dependency.count({ where: { workspaceId: workspace.id } })).toBe(0);
  });

  it("a non-owner member is forbidden (403), and the workspace survives", async () => {
    const owner = await createFixtureUser("ws-delete-forbidden-owner@example.com");
    const lead = await createFixtureUser("ws-delete-forbidden-lead@example.com");
    const workspace = await prisma.workspace.create({
      data: { name: "Guarded Team", type: "TEAM", ownerId: owner.id },
    });
    await prisma.domain.create({
      data: { workspaceId: workspace.id, name: "D", leadUserId: lead.id },
    });

    const res = await request(app)
      .delete(`/api/workspaces/${workspace.id}`)
      .set("Authorization", `Bearer ${lead.token}`);

    expect(res.status).toBe(403);
    expect(await prisma.workspace.findUnique({ where: { id: workspace.id } })).not.toBeNull();
  });
});
