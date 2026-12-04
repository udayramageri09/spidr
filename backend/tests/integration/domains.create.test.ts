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

async function createTeamWorkspace(ownerToken: string, name = "Engineering") {
  const res = await request(app)
    .post("/api/workspaces")
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({ name, type: "TEAM" });
  return res.body.data as { id: number; leadInviteCode: string };
}

describe("POST /api/domains", () => {
  it("OWNER can create a domain directly, becomes its lead, and gets a developer invite code", async () => {
    const owner = await createFixtureUser("domains-create-owner@example.com");
    const workspace = await createTeamWorkspace(owner.token);

    const res = await request(app)
      .post("/api/domains")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ workspaceId: workspace.id, name: "Platform" });

    expect(res.status).toBe(201);
    expect(typeof res.body.data.developerInviteCode).toBe("string");
    const domain = await prisma.domain.findUnique({ where: { id: res.body.data.id } });
    expect(domain?.leadUserId).toBe(owner.id);
  });

  it("an existing LEAD can create an additional domain directly", async () => {
    const owner = await createFixtureUser("domains-create-lead-owner@example.com");
    const lead = await createFixtureUser("domains-create-lead@example.com");
    const workspace = await createTeamWorkspace(owner.token);
    await prisma.domain.create({ data: { workspaceId: workspace.id, name: "Existing", leadUserId: lead.id } });

    const res = await request(app)
      .post("/api/domains")
      .set("Authorization", `Bearer ${lead.token}`)
      .send({ workspaceId: workspace.id, name: "Second Domain" });

    expect(res.status).toBe(201);
  });

  it("a non-member with a valid lead invite code can create a domain and becomes its lead (join-as-lead, B3)", async () => {
    const owner = await createFixtureUser("domains-create-joinlead-owner@example.com");
    const joiner = await createFixtureUser("domains-create-joinlead-joiner@example.com");
    const workspace = await createTeamWorkspace(owner.token);

    const res = await request(app)
      .post("/api/domains")
      .set("Authorization", `Bearer ${joiner.token}`)
      .send({ workspaceId: workspace.id, name: "Joined Domain", inviteCode: workspace.leadInviteCode });

    expect(res.status).toBe(201);
    const domain = await prisma.domain.findUnique({ where: { id: res.body.data.id } });
    expect(domain?.leadUserId).toBe(joiner.id);
  });

  it("a wrong, expired, or revoked invite code gives the identical generic error", async () => {
    const owner = await createFixtureUser("domains-create-badcode-owner@example.com");
    const outsider = await createFixtureUser("domains-create-badcode-outsider@example.com");
    const workspace = await createTeamWorkspace(owner.token);

    const wrongRes = await request(app)
      .post("/api/domains")
      .set("Authorization", `Bearer ${outsider.token}`)
      .send({ workspaceId: workspace.id, name: "D1", inviteCode: "totally-wrong-code" });

    const expiredInvite = await prisma.workspaceInvite.create({
      data: {
        workspaceId: workspace.id,
        domainId: null,
        role: "LEAD",
        code: "expired-code-1",
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    const expiredRes = await request(app)
      .post("/api/domains")
      .set("Authorization", `Bearer ${outsider.token}`)
      .send({ workspaceId: workspace.id, name: "D2", inviteCode: expiredInvite.code });

    const revokedInvite = await prisma.workspaceInvite.create({
      data: {
        workspaceId: workspace.id,
        domainId: null,
        role: "LEAD",
        code: "revoked-code-1",
        expiresAt: null,
        revokedAt: new Date(),
      },
    });
    const revokedRes = await request(app)
      .post("/api/domains")
      .set("Authorization", `Bearer ${outsider.token}`)
      .send({ workspaceId: workspace.id, name: "D3", inviteCode: revokedInvite.code });

    expect(wrongRes.status).toBe(401);
    expect(expiredRes.status).toBe(401);
    expect(revokedRes.status).toBe(401);
    expect(wrongRes.body).toEqual(expiredRes.body);
    expect(wrongRes.body).toEqual(revokedRes.body);
  });

  it("a non-member with no invite code gets 404", async () => {
    const owner = await createFixtureUser("domains-create-nomember-owner@example.com");
    const outsider = await createFixtureUser("domains-create-nomember-outsider@example.com");
    const workspace = await createTeamWorkspace(owner.token);

    const res = await request(app)
      .post("/api/domains")
      .set("Authorization", `Bearer ${outsider.token}`)
      .send({ workspaceId: workspace.id, name: "D" });

    expect(res.status).toBe(404);
  });

  it("a confirmed DEVELOPER member with no invite code gets 403 (member lacking the required role)", async () => {
    const owner = await createFixtureUser("domains-create-dev-owner@example.com");
    const developer = await createFixtureUser("domains-create-dev-developer@example.com");
    const workspace = await createTeamWorkspace(owner.token);
    const domain = await prisma.domain.create({
      data: { workspaceId: workspace.id, name: "Existing", leadUserId: owner.id },
    });
    await prisma.workspaceMember.create({
      data: { workspaceId: workspace.id, domainId: domain.id, userId: developer.id, role: "DEVELOPER" },
    });

    const res = await request(app)
      .post("/api/domains")
      .set("Authorization", `Bearer ${developer.token}`)
      .send({ workspaceId: workspace.id, name: "D" });

    expect(res.status).toBe(403);
  });

  it("rejects a duplicate domain name within the same workspace (409)", async () => {
    const owner = await createFixtureUser("domains-create-dup@example.com");
    const workspace = await createTeamWorkspace(owner.token);
    await prisma.domain.create({ data: { workspaceId: workspace.id, name: "Dup", leadUserId: owner.id } });

    const res = await request(app)
      .post("/api/domains")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ workspaceId: workspace.id, name: "Dup" });

    expect(res.status).toBe(409);
  });
});
