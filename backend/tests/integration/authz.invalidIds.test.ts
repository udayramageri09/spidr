import express from "express";
import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { authenticate } from "../../src/middleware/authenticate";
import { errorHandler } from "../../src/middleware/errorHandler";
import { requireWorkspaceRole, resolveWorkspaceIdFromDomain } from "../../src/authz/requireRole";
import { buildAuthzFixture, type AuthzFixture } from "../helpers/authzFixture";
import { resetDb } from "../helpers/resetDb";

// Regression suite for a real gap found during review: a value that passes a
// naive Number.isInteger() check (e.g. 1e20) but exceeds what MySQL's `Int`
// column -- and Prisma's own validation -- can represent makes Prisma throw
// PrismaClientValidationError, which is not an AppError and would otherwise
// fall through errorHandler's generic 500 branch. No malformed/out-of-range
// id, through any path, must ever produce a 500 -- every one of these must
// fail closed as 404, the same as a well-formed but nonexistent id.
function buildTestApp() {
  const app = express();
  app.get(
    "/test/by-param/:id",
    authenticate,
    requireWorkspaceRole(["OWNER"], (req) => req.params.id),
    (_req, res) => res.status(200).json({ data: { ok: true } }),
  );
  app.get(
    "/test/by-domain/:domainId",
    authenticate,
    requireWorkspaceRole(["OWNER"], (req) => resolveWorkspaceIdFromDomain(req.params.domainId)),
    (_req, res) => res.status(200).json({ data: { ok: true } }),
  );
  app.use(errorHandler);
  return app;
}

const app = buildTestApp();

const INVALID_IDS: Array<[label: string, value: string]> = [
  ["non-numeric", "not-a-number"],
  ["negative", "-5"],
  ["zero", "0"],
  ["decimal", "1.5"],
  ["beyond Number.MAX_SAFE_INTEGER / MySQL Int range", "100000000000000000000"],
  ["Number.MAX_VALUE-scale", "1.7976931348623157e308"],
];

describe("requireWorkspaceRole and resolvers -- malformed/out-of-range ids always fail closed, never 500", () => {
  let fixture: AuthzFixture;

  beforeAll(async () => {
    await resetDb();
    fixture = await buildAuthzFixture();
  });

  afterEach(async () => {
    await resetDb();
    fixture = await buildAuthzFixture();
  });

  it.each(INVALID_IDS)("direct-param path: %s id -> 404, not 500", async (_label, value) => {
    const res = await request(app).get(`/test/by-param/${value}`).set("Authorization", `Bearer ${fixture.owner.token}`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it.each(INVALID_IDS)("resolver path (resolveWorkspaceIdFromDomain): %s id -> 404, not 500", async (_label, value) => {
    const res = await request(app)
      .get(`/test/by-domain/${value}`)
      .set("Authorization", `Bearer ${fixture.owner.token}`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});
