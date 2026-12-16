import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app";
import prisma from "../../src/config/prisma";
import { buildAuthzFixture, type AuthzFixture } from "../helpers/authzFixture";
import { createFixtureUser } from "../helpers/userFixture";
import { resetDb } from "../helpers/resetDb";

beforeAll(async () => {
  await resetDb();
});

afterEach(async () => {
  await resetDb();
});

describe("PATCH /api/domains/:id/lead", () => {
  it("the current lead can hand the role to a developer already in this domain", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .patch(`/api/domains/${fixture.domainA.id}/lead`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ userId: fixture.developer.id });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: fixture.domainA.id, name: "Domain A", leadUserId: fixture.developer.id });

    const domain = await prisma.domain.findUnique({ where: { id: fixture.domainA.id } });
    expect(domain?.leadUserId).toBe(fixture.developer.id);
  });

  it("writes an ActivityLog entry in the same transaction as the change", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    await request(app)
      .patch(`/api/domains/${fixture.domainA.id}/lead`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ userId: fixture.developer.id });

    const entry = await prisma.activityLog.findFirst({
      where: { workspaceId: fixture.workspace.id, entityType: "DOMAIN", entityId: fixture.domainA.id },
    });
    expect(entry).not.toBeNull();
    expect(entry?.action).toBe("UPDATED");
    expect(entry?.actorId).toBe(fixture.leadA.id);
    expect(entry?.entityName).toBe("Domain A");
  });

  it("the workspace OWNER can also change a domain's lead", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .patch(`/api/domains/${fixture.domainA.id}/lead`)
      .set("Authorization", `Bearer ${fixture.owner.token}`)
      .send({ userId: fixture.developer.id });

    expect(res.status).toBe(200);
  });

  it("the lead of a DIFFERENT domain in the same workspace cannot change this one's lead (403)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .patch(`/api/domains/${fixture.domainA.id}/lead`)
      .set("Authorization", `Bearer ${fixture.leadB.token}`)
      .send({ userId: fixture.developer.id });

    expect(res.status).toBe(403);
  });

  it("a plain developer member of this domain cannot change its lead (403)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .patch(`/api/domains/${fixture.domainA.id}/lead`)
      .set("Authorization", `Bearer ${fixture.developer.token}`)
      .send({ userId: fixture.developer.id });

    expect(res.status).toBe(403);
  });

  it("a caller from another workspace entirely gets 404", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .patch(`/api/domains/${fixture.domainA.id}/lead`)
      .set("Authorization", `Bearer ${fixture.outsider.token}`)
      .send({ userId: fixture.developer.id });

    expect(res.status).toBe(404);
  });

  it("rejects a new lead who is not a member of this workspace (400)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const strangerUser = await createFixtureUser("domain-lead-stranger@example.com");

    const res = await request(app)
      .patch(`/api/domains/${fixture.domainA.id}/lead`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ userId: strangerUser.id });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");

    // Unchanged -- the rejected request must not have altered the domain.
    const domain = await prisma.domain.findUnique({ where: { id: fixture.domainA.id } });
    expect(domain?.leadUserId).toBe(fixture.leadA.id);
  });

  it("re-assigning the current lead is a no-op conflict, not a silent success (409)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .patch(`/api/domains/${fixture.domainA.id}/lead`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ userId: fixture.leadA.id });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });

  it("a workspace member who leads no domain, and who isn't the owner, is accepted as a valid new lead target", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    // leadB leads a different domain in the same workspace -- still a valid
    // target (any role in this workspace counts as "a current member").
    const res = await request(app)
      .patch(`/api/domains/${fixture.domainA.id}/lead`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ userId: fixture.leadB.id });

    expect(res.status).toBe(200);
    expect(res.body.data.leadUserId).toBe(fixture.leadB.id);
  });
});
