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

describe("GET /api/domains?workspaceId=", () => {
  it("splits domains into mine (led) and others, and requires membership", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .get("/api/domains")
      .query({ workspaceId: fixture.workspace.id })
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.mine.map((d: { id: number }) => d.id)).toEqual([fixture.domainA.id]);
    expect(res.body.data.others.map((d: { id: number }) => d.id)).toContain(fixture.domainB.id);

    const outsiderRes = await request(app)
      .get("/api/domains")
      .query({ workspaceId: fixture.workspace.id })
      .set("Authorization", `Bearer ${fixture.outsider.token}`);
    expect(outsiderRes.status).toBe(404);
  });
});
