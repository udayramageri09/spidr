import express from "express";
import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { authenticate } from "../../src/middleware/authenticate";
import { errorHandler } from "../../src/middleware/errorHandler";
import {
  requireWorkspaceRole,
  resolveWorkspaceIdFromDomain,
  resolveWorkspaceIdFromMembership,
  resolveWorkspaceIdFromService,
} from "../../src/authz/requireRole";
import { buildAuthzFixture, type AuthzFixture } from "../helpers/authzFixture";
import { resetDb } from "../helpers/resetDb";

// Proves the wiring of the three §8 resolver helpers -- not the role matrix
// again (that's authz.requireWorkspaceRole.test.ts's job).
function buildTestApp() {
  const app = express();
  app.get(
    "/test/by-domain/:domainId",
    authenticate,
    requireWorkspaceRole(["OWNER", "LEAD"], (req) => resolveWorkspaceIdFromDomain(req.params.domainId)),
    (_req, res) => res.status(200).json({ data: { ok: true } }),
  );
  app.get(
    "/test/by-service/:serviceId",
    authenticate,
    requireWorkspaceRole(["OWNER", "LEAD"], (req) => resolveWorkspaceIdFromService(req.params.serviceId)),
    (_req, res) => res.status(200).json({ data: { ok: true } }),
  );
  app.get(
    "/test/by-membership/:membershipId",
    authenticate,
    requireWorkspaceRole(["OWNER", "LEAD"], (req) => resolveWorkspaceIdFromMembership(req.params.membershipId)),
    (_req, res) => res.status(200).json({ data: { ok: true } }),
  );
  app.use(errorHandler);
  return app;
}

const app = buildTestApp();
const NONEXISTENT_ID = 999_999_999;

async function get(path: string, token: string) {
  return request(app).get(path).set("Authorization", `Bearer ${token}`);
}

describe("resolveWorkspaceId{FromDomain,FromService,FromMembership} -- wiring and fail-closed behavior", () => {
  let fixture: AuthzFixture;

  beforeAll(async () => {
    await resetDb();
    fixture = await buildAuthzFixture();
  });

  afterEach(async () => {
    await resetDb();
    fixture = await buildAuthzFixture();
  });

  it("resolveWorkspaceIdFromDomain: happy path resolves to the real workspace", async () => {
    const res = await get(`/test/by-domain/${fixture.domainA.id}`, fixture.leadA.token);
    expect(res.status).toBe(200);
  });

  it("resolveWorkspaceIdFromDomain: fails closed (404) on a nonexistent domain id, even for a real OWNER elsewhere", async () => {
    const res = await get(`/test/by-domain/${NONEXISTENT_ID}`, fixture.owner.token);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("resolveWorkspaceIdFromService: happy path resolves to the real workspace", async () => {
    const res = await get(`/test/by-service/${fixture.serviceA.id}`, fixture.leadA.token);
    expect(res.status).toBe(200);
  });

  it("resolveWorkspaceIdFromService: fails closed (404) on a nonexistent service id", async () => {
    const res = await get(`/test/by-service/${NONEXISTENT_ID}`, fixture.owner.token);
    expect(res.status).toBe(404);
  });

  it("resolveWorkspaceIdFromMembership: happy path resolves to the real workspace", async () => {
    const res = await get(`/test/by-membership/${fixture.membership.id}`, fixture.leadA.token);
    expect(res.status).toBe(200);
  });

  it("resolveWorkspaceIdFromMembership: fails closed (404) on a nonexistent membership id", async () => {
    const res = await get(`/test/by-membership/${NONEXISTENT_ID}`, fixture.owner.token);
    expect(res.status).toBe(404);
  });
});
