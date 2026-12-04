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

describe("GET /api/workspaces/search", () => {
  it("returns only id, name, type -- never ownerId (Audit §9)", async () => {
    const searcher = await createFixtureUser("ws-search-searcher@example.com");
    const owner = await createFixtureUser("ws-search-owner@example.com");
    const workspace = await prisma.workspace.create({
      data: { name: "Findable Team Workspace", type: "TEAM", ownerId: owner.id },
    });

    const res = await request(app)
      .get("/api/workspaces/search")
      .query({ q: "Findable" })
      .set("Authorization", `Bearer ${searcher.token}`);

    expect(res.status).toBe(200);
    const match = res.body.data.find((w: { id: number }) => w.id === workspace.id);
    expect(match).toMatchObject({ id: workspace.id, name: "Findable Team Workspace", type: "TEAM" });
    expect(match).not.toHaveProperty("ownerId");
  });

  it("does not return PERSONAL workspaces, even on an exact name match", async () => {
    const searcher = await createFixtureUser("ws-search-no-personal-searcher@example.com");
    const owner = await createFixtureUser("ws-search-no-personal-owner@example.com");
    await prisma.workspace.create({
      data: { name: "Only Personal Here", type: "PERSONAL", ownerId: owner.id },
    });

    const res = await request(app)
      .get("/api/workspaces/search")
      .query({ q: "Only Personal Here" })
      .set("Authorization", `Bearer ${searcher.token}`);

    expect(res.body.data).toEqual([]);
  });

  it("requires authentication", async () => {
    const res = await request(app).get("/api/workspaces/search").query({ q: "anything" });
    expect(res.status).toBe(401);
  });
});
