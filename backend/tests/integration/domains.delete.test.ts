import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app";
import prisma from "../../src/config/prisma";
import { buildAuthzFixture, type AuthzFixture } from "../helpers/authzFixture";
import { resetDb } from "../helpers/resetDb";

beforeAll(async () => {
  await resetDb();
});

afterEach(async () => {
  await resetDb();
});

describe("DELETE /api/domains/:id", () => {
  it("is blocked (409) while services exist under the domain", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    // fixture.serviceA already lives under fixture.domainA.

    const res = await request(app)
      .delete(`/api/domains/${fixture.domainA.id}`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(409);
    expect(await prisma.domain.findUnique({ where: { id: fixture.domainA.id } })).not.toBeNull();
  });

  it("the lead of this domain can delete it once empty", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .delete(`/api/domains/${fixture.domainB.id}`) // domainB has no services
      .set("Authorization", `Bearer ${fixture.leadB.token}`);

    expect(res.status).toBe(200);
    expect(await prisma.domain.findUnique({ where: { id: fixture.domainB.id } })).toBeNull();
  });

  it("the workspace OWNER can delete a domain they don't lead (decision B4)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .delete(`/api/domains/${fixture.domainB.id}`)
      .set("Authorization", `Bearer ${fixture.owner.token}`);

    expect(res.status).toBe(200);
  });

  // Hard requirement: a lead of domain A cannot delete domain B.
  it("the lead of a DIFFERENT domain cannot delete it (403)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .delete(`/api/domains/${fixture.domainB.id}`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(403);
    expect(await prisma.domain.findUnique({ where: { id: fixture.domainB.id } })).not.toBeNull();
  });
});
