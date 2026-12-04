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

describe("PATCH /api/workspaces/:id", () => {
  it("OWNER can rename their workspace", async () => {
    const owner = await createFixtureUser("ws-rename-owner@example.com");
    const workspace = await prisma.workspace.create({
      data: { name: "Old Name", type: "PERSONAL", ownerId: owner.id },
    });

    const res = await request(app)
      .patch(`/api/workspaces/${workspace.id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ name: "New Name" });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: workspace.id, name: "New Name" });
  });

  it("a non-owner member is forbidden (403)", async () => {
    const owner = await createFixtureUser("ws-rename-forbidden-owner@example.com");
    const lead = await createFixtureUser("ws-rename-forbidden-lead@example.com");
    const workspace = await prisma.workspace.create({
      data: { name: "Team Space", type: "TEAM", ownerId: owner.id },
    });
    await prisma.domain.create({
      data: { workspaceId: workspace.id, name: "A Domain", leadUserId: lead.id },
    });

    const res = await request(app)
      .patch(`/api/workspaces/${workspace.id}`)
      .set("Authorization", `Bearer ${lead.token}`)
      .send({ name: "Hijacked Name" });

    expect(res.status).toBe(403);
  });

  it("rejects renaming a TEAM workspace to a name already used by another TEAM workspace (409)", async () => {
    const ownerA = await createFixtureUser("ws-rename-collide-a@example.com");
    const ownerB = await createFixtureUser("ws-rename-collide-b@example.com");
    await prisma.workspace.create({ data: { name: "Taken Name", type: "TEAM", ownerId: ownerA.id } });
    const workspaceB = await prisma.workspace.create({
      data: { name: "Workspace B", type: "TEAM", ownerId: ownerB.id },
    });

    const res = await request(app)
      .patch(`/api/workspaces/${workspaceB.id}`)
      .set("Authorization", `Bearer ${ownerB.token}`)
      .send({ name: "Taken Name" });

    expect(res.status).toBe(409);
  });
});
