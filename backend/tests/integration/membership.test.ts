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

describe("POST /api/workspaces/:id/join", () => {
  it("a valid developer code creates a DEVELOPER membership in that code's domain", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const joiner = await createFixtureUser("membership-join-ok@example.com");
    const invite = await prisma.workspaceInvite.create({
      data: { workspaceId: fixture.workspace.id, domainId: fixture.domainA.id, role: "DEVELOPER", code: "join-code-1", expiresAt: null },
    });

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/join`)
      .set("Authorization", `Bearer ${joiner.token}`)
      .send({ inviteCode: invite.code });

    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ role: "DEVELOPER", domainId: fixture.domainA.id });
    const membership = await prisma.workspaceMember.findFirst({
      where: { workspaceId: fixture.workspace.id, domainId: fixture.domainA.id, userId: joiner.id },
    });
    expect(membership).not.toBeNull();
  });

  it("an invalid, expired, or revoked code gives the identical generic error", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const joiner = await createFixtureUser("membership-join-bad@example.com");

    const wrongRes = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/join`)
      .set("Authorization", `Bearer ${joiner.token}`)
      .send({ inviteCode: "nonexistent-code" });

    const expired = await prisma.workspaceInvite.create({
      data: { workspaceId: fixture.workspace.id, domainId: fixture.domainA.id, role: "DEVELOPER", code: "expired-dev", expiresAt: new Date(Date.now() - 1000) },
    });
    const expiredRes = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/join`)
      .set("Authorization", `Bearer ${joiner.token}`)
      .send({ inviteCode: expired.code });

    const revoked = await prisma.workspaceInvite.create({
      data: {
        workspaceId: fixture.workspace.id,
        domainId: fixture.domainA.id,
        role: "DEVELOPER",
        code: "revoked-dev",
        expiresAt: null,
        revokedAt: new Date(),
      },
    });
    const revokedRes = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/join`)
      .set("Authorization", `Bearer ${joiner.token}`)
      .send({ inviteCode: revoked.code });

    expect(wrongRes.status).toBe(401);
    expect(expiredRes.status).toBe(401);
    expect(revokedRes.status).toBe(401);
    expect(wrongRes.body).toEqual(expiredRes.body);
    expect(wrongRes.body).toEqual(revokedRes.body);
  });

  it("rejects joining a domain the caller is already a member of (409)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const invite = await prisma.workspaceInvite.create({
      data: { workspaceId: fixture.workspace.id, domainId: fixture.domainA.id, role: "DEVELOPER", code: "dup-join", expiresAt: null },
    });

    // fixture.developer is already a member of domainA.
    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/join`)
      .set("Authorization", `Bearer ${fixture.developer.token}`)
      .send({ inviteCode: invite.code });

    expect(res.status).toBe(409);
  });
});

describe("GET /api/workspaces/:id/members", () => {
  it("the lead of domain A sees its members when scoped by domainId", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/members`)
      .query({ domainId: fixture.domainA.id })
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.map((m: { id: number }) => m.id)).toEqual([fixture.membership.id]);
  });

  // Hard requirement: lead of domain A cannot list domain B's members.
  it("the lead of a DIFFERENT domain is forbidden when scoped to that domain (403)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/members`)
      .query({ domainId: fixture.domainB.id })
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(403);
  });

  it("with no domainId, returns members across every domain the caller leads", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/members`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.map((m: { id: number }) => m.id)).toEqual([fixture.membership.id]);
  });
});

describe("DELETE /api/workspace-members/:id -- the headline M5 regression test", () => {
  it("removes the correct membership row given only its surrogate id", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .delete(`/api/workspace-members/${fixture.membership.id}`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(200);
    expect(await prisma.workspaceMember.findUnique({ where: { id: fixture.membership.id } })).toBeNull();
  });

  // Hard requirement: lead of domain A cannot remove a membership in domain B.
  it("the lead of a DIFFERENT domain cannot remove it (403)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .delete(`/api/workspace-members/${fixture.membership.id}`)
      .set("Authorization", `Bearer ${fixture.leadB.token}`);

    expect(res.status).toBe(403);
    expect(await prisma.workspaceMember.findUnique({ where: { id: fixture.membership.id } })).not.toBeNull();
  });

  it("a nonexistent membership id gives 404", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .delete("/api/workspace-members/999999999")
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(404);
  });
});
