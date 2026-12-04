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

describe("PATCH /api/domains/:id -- lead of THIS domain specifically", () => {
  it("the lead of this domain can rename it", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .patch(`/api/domains/${fixture.domainA.id}`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ name: "Renamed Domain A" });

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe("Renamed Domain A");
  });

  // Hard requirement test (per the M5 brief): a LEAD of domain A must not be
  // able to rename domain B, even though both are in the same workspace --
  // requireWorkspaceRole's workspace-wide LEAD check would have wrongly
  // allowed this; requireDomainLead must not.
  it("the lead of a DIFFERENT domain in the same workspace cannot rename it (403)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .patch(`/api/domains/${fixture.domainB.id}`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ name: "Hijacked" });

    expect(res.status).toBe(403);
  });

  it("the workspace OWNER cannot rename a domain they don't lead -- no OWNER override for rename", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .patch(`/api/domains/${fixture.domainA.id}`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ name: "Owner Trying To Rename" });

    expect(res.status).toBe(403);
  });

  it("a non-member gets 404", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .patch(`/api/domains/${fixture.domainA.id}`)
      .set("Authorization", `Bearer ${fixture.outsider.token}`)
      .send({ name: "Whatever" });

    expect(res.status).toBe(404);
  });
});
