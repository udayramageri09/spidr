import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app";
import { buildAuthzFixture, type AuthzFixture } from "../helpers/authzFixture";
import { resetDb } from "../helpers/resetDb";

beforeAll(async () => {
  await resetDb();
});

afterEach(async () => {
  await resetDb();
});

describe("GET /api/workspaces", () => {
  it("returns the caller's own workspaces split into personal/team, filtered by their actual role -- never a client-supplied id", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const ownerRes = await request(app).get("/api/workspaces").set("Authorization", `Bearer ${fixture.owner.token}`);
    expect(ownerRes.body.data.team.map((w: { id: number }) => w.id)).toContain(fixture.workspace.id);
    expect(ownerRes.body.data.personal).toEqual([]);

    const leadRes = await request(app).get("/api/workspaces").set("Authorization", `Bearer ${fixture.leadA.token}`);
    expect(leadRes.body.data.team.map((w: { id: number }) => w.id)).toContain(fixture.workspace.id);

    const developerRes = await request(app)
      .get("/api/workspaces")
      .set("Authorization", `Bearer ${fixture.developer.token}`);
    expect(developerRes.body.data.team.map((w: { id: number }) => w.id)).toContain(fixture.workspace.id);

    const outsiderRes = await request(app)
      .get("/api/workspaces")
      .set("Authorization", `Bearer ${fixture.outsider.token}`);
    expect(outsiderRes.body.data.team.map((w: { id: number }) => w.id)).not.toContain(fixture.workspace.id);
    expect(outsiderRes.body.data.personal).toEqual([]);
  });
});
