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

describe("GET /api/workspaces/:id/invites", () => {
  it("OWNER sees the workspace's active lead invite code", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const leadInvite = await prisma.workspaceInvite.create({
      data: { workspaceId: fixture.workspace.id, domainId: null, role: "LEAD", code: "lead-code-1", expiresAt: null },
    });

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/invites`)
      .set("Authorization", `Bearer ${fixture.owner.token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.leadInviteCode).toBe(leadInvite.code);
  });

  it("LEAD sees their own domain's developer code, but never a different domain's (hard requirement)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    await prisma.workspaceInvite.create({
      data: { workspaceId: fixture.workspace.id, domainId: fixture.domainA.id, role: "DEVELOPER", code: "dev-code-a", expiresAt: null },
    });
    await prisma.workspaceInvite.create({
      data: { workspaceId: fixture.workspace.id, domainId: fixture.domainB.id, role: "DEVELOPER", code: "dev-code-b", expiresAt: null },
    });

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/invites`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.leadInviteCode).toBeUndefined(); // leadA isn't OWNER
    const codes = res.body.data.developerInviteCodes as Array<{ domainId: number; code: string }>;
    expect(codes.map((c) => c.domainId)).toEqual([fixture.domainA.id]);
    expect(codes.map((c) => c.code)).not.toContain("dev-code-b");
  });

  it("a revoked code is excluded from the list", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    await prisma.workspaceInvite.create({
      data: {
        workspaceId: fixture.workspace.id,
        domainId: fixture.domainA.id,
        role: "DEVELOPER",
        code: "revoked-dev-code",
        expiresAt: null,
        revokedAt: new Date(),
      },
    });

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/invites`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.body.data.developerInviteCodes).toEqual([]);
  });

  it("a DEVELOPER (not OWNER or LEAD) is forbidden", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/invites`)
      .set("Authorization", `Bearer ${fixture.developer.token}`);

    expect(res.status).toBe(403);
  });
});
