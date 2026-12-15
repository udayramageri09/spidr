import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app";
import prisma from "../../src/config/prisma";
import { buildAuthzFixture, NONEXISTENT_WORKSPACE_ID, type AuthzFixture } from "../helpers/authzFixture";
import { resetDb } from "../helpers/resetDb";

async function getGraph(workspaceId: number, token: string) {
  return request(app).get(`/api/workspaces/${workspaceId}/graph`).set("Authorization", `Bearer ${token}`);
}

// Acceptance criterion from docs/roadmap/implementation-roadmap.md's M4 section:
// "the full GET /workspaces/:id/graph role-derivation path (owner + lead +
// developer roles combined correctly, matching the original's correct
// multi-role logic, Audit §6)".
describe("GET /api/workspaces/:id/graph -- role derivation", () => {
  let fixture: AuthzFixture;

  beforeAll(async () => {
    await resetDb();
    fixture = await buildAuthzFixture();
  });

  afterEach(async () => {
    await resetDb();
    fixture = await buildAuthzFixture();
  });

  it("OWNER sees roles: ['OWNER']", async () => {
    const res = await getGraph(fixture.workspace.id, fixture.owner.token);
    expect(res.status).toBe(200);
    expect(res.body.data.roles).toEqual(["OWNER"]);
  });

  it("LEAD of domain A sees roles: ['LEAD']", async () => {
    const res = await getGraph(fixture.workspace.id, fixture.leadA.token);
    expect(res.status).toBe(200);
    expect(res.body.data.roles).toEqual(["LEAD"]);
  });

  it("DEVELOPER sees roles: ['DEVELOPER']", async () => {
    const res = await getGraph(fixture.workspace.id, fixture.developer.token);
    expect(res.status).toBe(200);
    expect(res.body.data.roles).toEqual(["DEVELOPER"]);
  });

  it("a caller who is both LEAD and DEVELOPER (of a different domain) sees both roles combined, not collapsed to one", async () => {
    // leadA leads domain A already; also give them a developer membership in
    // domain B, matching the original's correct multi-role combination logic.
    await prisma.workspaceMember.create({
      data: { workspaceId: fixture.workspace.id, domainId: fixture.domainB.id, userId: fixture.leadA.id, role: "DEVELOPER" },
    });

    const res = await getGraph(fixture.workspace.id, fixture.leadA.token);
    expect(res.status).toBe(200);
    expect(res.body.data.roles.sort()).toEqual(["DEVELOPER", "LEAD"]);
  });

  it("non-member gets 404", async () => {
    const res = await getGraph(fixture.workspace.id, fixture.outsider.token);
    expect(res.status).toBe(404);
  });

  it("nonexistent workspace gets 404", async () => {
    const res = await getGraph(NONEXISTENT_WORKSPACE_ID, fixture.owner.token);
    expect(res.status).toBe(404);
  });

  it("nodes and edges reflect real services/dependencies in the workspace", async () => {
    const res = await getGraph(fixture.workspace.id, fixture.owner.token);
    expect(res.status).toBe(200);
    expect(res.body.data.nodes).toEqual([
      {
        id: fixture.serviceA.id,
        name: "service-a",
        domainId: fixture.domainA.id,
        status: "ACTIVE",
        // M14: the service detail drawer reads these (decision B17's
        // metadata, previously queried but never mapped onto a graph node).
        type: null,
        tier: null,
        description: null,
        onCallContact: null,
        repoUrl: null,
      },
    ]);
    expect(res.body.data.edges).toEqual([]);
  });
});
