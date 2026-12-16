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

describe("POST /api/workspaces/:id/leave", () => {
  it("a plain developer member can leave; their membership is removed", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/leave`)
      .set("Authorization", `Bearer ${fixture.developer.token}`);

    expect(res.status).toBe(200);

    const membership = await prisma.workspaceMember.findUnique({ where: { id: fixture.membership.id } });
    expect(membership).toBeNull();
  });

  it("removes every membership the caller holds in this workspace, across domains, in one call", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    // developer is already a member of domainA (from the fixture) -- also
    // join domainB, so leaving must remove both rows, not just one.
    const domainBInvite = await prisma.workspaceInvite.create({
      data: { workspaceId: fixture.workspace.id, domainId: fixture.domainB.id, role: "DEVELOPER", code: "domainb-dev-code" },
    });
    await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/join`)
      .set("Authorization", `Bearer ${fixture.developer.token}`)
      .send({ inviteCode: domainBInvite.code });

    const beforeCount = await prisma.workspaceMember.count({ where: { workspaceId: fixture.workspace.id, userId: fixture.developer.id } });
    expect(beforeCount).toBe(2);

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/leave`)
      .set("Authorization", `Bearer ${fixture.developer.token}`);
    expect(res.status).toBe(200);

    const afterCount = await prisma.workspaceMember.count({ where: { workspaceId: fixture.workspace.id, userId: fixture.developer.id } });
    expect(afterCount).toBe(0);
  });

  it("writes one ActivityLog entry for the leave", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/leave`)
      .set("Authorization", `Bearer ${fixture.developer.token}`);

    const entry = await prisma.activityLog.findFirst({
      where: { workspaceId: fixture.workspace.id, entityType: "WORKSPACE_MEMBER", entityId: fixture.developer.id },
    });
    expect(entry).not.toBeNull();
    expect(entry?.action).toBe("DELETED");
    expect(entry?.actorId).toBe(fixture.developer.id);
  });

  it("the workspace OWNER cannot leave (409, told to delete the workspace instead)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/leave`)
      .set("Authorization", `Bearer ${fixture.owner.token}`);

    expect(res.status).toBe(409);
    expect(res.body.error.message.toLowerCase()).toContain("delete the workspace");
  });

  it("a user who leads a domain cannot leave (409, naming the domain)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/leave`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain("Domain A");

    // Unaffected -- leadA is still the lead, nothing was deleted.
    const domain = await prisma.domain.findUnique({ where: { id: fixture.domainA.id } });
    expect(domain?.leadUserId).toBe(fixture.leadA.id);
  });

  it("a non-member gets 404", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .post(`/api/workspaces/${fixture.workspace.id}/leave`)
      .set("Authorization", `Bearer ${fixture.outsider.token}`);

    expect(res.status).toBe(404);
  });

  it("personal workspaces cannot be left (409)", async () => {
    const owner = await createFixtureUser("personal-leave-owner@example.com");
    const personalWorkspace = await prisma.workspace.create({
      data: { name: "Solo Space", type: "PERSONAL", ownerId: owner.id },
    });

    const res = await request(app)
      .post(`/api/workspaces/${personalWorkspace.id}/leave`)
      .set("Authorization", `Bearer ${owner.token}`);

    expect(res.status).toBe(409);
    expect(res.body.error.message.toLowerCase()).toContain("personal");
  });

  it("requires authentication", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const res = await request(app).post(`/api/workspaces/${fixture.workspace.id}/leave`);
    expect(res.status).toBe(401);
  });
});
