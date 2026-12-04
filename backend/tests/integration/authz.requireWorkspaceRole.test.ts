import express from "express";
import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { authenticate } from "../../src/middleware/authenticate";
import { errorHandler } from "../../src/middleware/errorHandler";
import { requireWorkspaceRole } from "../../src/authz/requireRole";
import { buildAuthzFixture, NONEXISTENT_WORKSPACE_ID, type AuthzFixture } from "../helpers/authzFixture";
import { resetDb } from "../helpers/resetDb";

// Mirrors exactly how a real M4+ route composes these two middlewares -- no
// route like this exists in the real app yet, since no workspace module is
// built until M4, but the chain itself (authenticate -> requireWorkspaceRole
// -> handler) is the real integration seam this milestone exists to prove.
function buildTestApp() {
  const app = express();
  app.get(
    "/test/owner-or-lead/:id",
    authenticate,
    requireWorkspaceRole(["OWNER", "LEAD"], (req) => req.params.id),
    (_req, res) => res.status(200).json({ data: { ok: true } }),
  );
  app.get(
    "/test/developer-only/:id",
    authenticate,
    requireWorkspaceRole(["DEVELOPER"], (req) => req.params.id),
    (_req, res) => res.status(200).json({ data: { ok: true } }),
  );
  app.use(errorHandler);
  return app;
}

const app = buildTestApp();

async function get(path: string, token: string) {
  return request(app).get(path).set("Authorization", `Bearer ${token}`);
}

describe("requireWorkspaceRole -- full role matrix", () => {
  let fixture: AuthzFixture;

  beforeAll(async () => {
    await resetDb();
    fixture = await buildAuthzFixture();
  });

  afterEach(async () => {
    await resetDb();
    fixture = await buildAuthzFixture();
  });

  it("OWNER: allowed on owner-or-lead, forbidden on developer-only", async () => {
    const ownerOrLead = await get(`/test/owner-or-lead/${fixture.workspace.id}`, fixture.owner.token);
    expect(ownerOrLead.status).toBe(200);

    const developerOnly = await get(`/test/developer-only/${fixture.workspace.id}`, fixture.owner.token);
    expect(developerOnly.status).toBe(403);
    expect(developerOnly.body.error.code).toBe("FORBIDDEN");
  });

  it("LEAD of domain A: allowed on owner-or-lead, forbidden on developer-only", async () => {
    const ownerOrLead = await get(`/test/owner-or-lead/${fixture.workspace.id}`, fixture.leadA.token);
    expect(ownerOrLead.status).toBe(200);

    const developerOnly = await get(`/test/developer-only/${fixture.workspace.id}`, fixture.leadA.token);
    expect(developerOnly.status).toBe(403);
  });

  // Regression guard: this proves the LEAD check in getWorkspaceRoles is
  // scoped to the whole workspace (domain.count({ workspaceId, leadUserId }))
  // and not accidentally narrowed to one hard-coded domain
  // (domain.findFirst({ id: domainA.id, leadUserId })). leadB leads domain B,
  // not domain A, but must get the exact same outcome as leadA here -- M3 has
  // no notion of "lead of THIS specific domain" yet (that's M5's
  // requireResourceOwnership-style helper, built on top of this primitive).
  it("LEAD of domain B (different domain, same workspace): identical outcome to leadA", async () => {
    const ownerOrLead = await get(`/test/owner-or-lead/${fixture.workspace.id}`, fixture.leadB.token);
    expect(ownerOrLead.status).toBe(200);

    const developerOnly = await get(`/test/developer-only/${fixture.workspace.id}`, fixture.leadB.token);
    expect(developerOnly.status).toBe(403);
  });

  it("DEVELOPER: forbidden on owner-or-lead, allowed on developer-only", async () => {
    const ownerOrLead = await get(`/test/owner-or-lead/${fixture.workspace.id}`, fixture.developer.token);
    expect(ownerOrLead.status).toBe(403);

    const developerOnly = await get(`/test/developer-only/${fixture.workspace.id}`, fixture.developer.token);
    expect(developerOnly.status).toBe(200);
  });

  it("non-member: 404 on both routes -- not a member, never reaches the role check", async () => {
    const ownerOrLead = await get(`/test/owner-or-lead/${fixture.workspace.id}`, fixture.outsider.token);
    expect(ownerOrLead.status).toBe(404);
    expect(ownerOrLead.body.error.code).toBe("NOT_FOUND");

    const developerOnly = await get(`/test/developer-only/${fixture.workspace.id}`, fixture.outsider.token);
    expect(developerOnly.status).toBe(404);
  });

  it("nonexistent workspace: 404 on both routes, byte-identical to the non-member response", async () => {
    const nonMember = await get(`/test/owner-or-lead/${fixture.workspace.id}`, fixture.outsider.token);
    const nonexistent = await get(`/test/owner-or-lead/${NONEXISTENT_WORKSPACE_ID}`, fixture.owner.token);

    expect(nonexistent.status).toBe(404);
    // Deliberately the same response as a confirmed non-member (decision A1) --
    // asserted as literal body equality, not just "both are 404".
    expect(nonexistent.body).toEqual(nonMember.body);
  });

  it("no Authorization header: 401, before requireWorkspaceRole ever runs", async () => {
    const res = await request(app).get(`/test/owner-or-lead/${fixture.workspace.id}`);
    expect(res.status).toBe(401);
  });
});
