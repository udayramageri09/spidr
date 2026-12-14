import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app";
import prisma from "../../src/config/prisma";
import { signToken } from "../../src/modules/auth/service";
import { cleanupExpiredDemoSessions, DEMO_SESSION_TTL_MS } from "../../src/modules/demo/service";
import { resetDb } from "../helpers/resetDb";

beforeAll(async () => {
  await resetDb();
});

afterEach(async () => {
  await resetDb();
});

// Keeps this file's total POST /api/demo/session calls at 4, under
// demoLimiter's limit of 5/hour (middleware/rateLimit.ts) -- the limiter is a
// real, shared-per-file module instance (not reset by resetDb(), which only
// clears the database), so every test below is written to use the minimum
// number of real HTTP calls needed, with Prisma used directly wherever a
// test's point is the expiry/cleanup logic, not the endpoint itself.
describe("POST /api/demo/session", () => {
  it("creates an isolated demo session with the default (e-commerce) template", async () => {
    const res = await request(app).post("/api/demo/session").send({});

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ template: "ecommerce" });
    expect(typeof res.body.data.token).toBe("string");
    expect(typeof res.body.data.workspaceId).toBe("number");

    const user = await prisma.user.findFirst({ where: { isDemo: true } });
    expect(user).not.toBeNull();
    expect(user?.demoExpiresAt).not.toBeNull();

    const workspace = await prisma.workspace.findUnique({ where: { id: res.body.data.workspaceId } });
    expect(workspace?.type).toBe("PERSONAL");
    expect(workspace?.ownerId).toBe(user?.id);

    const services = await prisma.service.findMany({ where: { workspaceId: res.body.data.workspaceId } });
    expect(services.length).toBe(14);
    // Every seeded service in this template carries its full metadata --
    // confirms the template data actually flows through createDemoSession,
    // not just that rows exist.
    expect(services.every((s) => s.type !== null && s.tier !== null && s.description !== null)).toBe(true);

    const dependencies = await prisma.dependency.count({ where: { workspaceId: res.body.data.workspaceId } });
    expect(dependencies).toBeGreaterThan(0);
  });

  it("supports the ride-hailing template, and fully isolates two demo sessions from each other", async () => {
    const ecommerceRes = await request(app).post("/api/demo/session").send({});
    const ridehailingRes = await request(app).post("/api/demo/session").send({ template: "ridehailing" });

    expect(ridehailingRes.status).toBe(201);
    expect(ridehailingRes.body.data.template).toBe("ridehailing");
    const ridehailingServiceCount = await prisma.service.count({ where: { workspaceId: ridehailingRes.body.data.workspaceId } });
    expect(ridehailingServiceCount).toBe(12);

    // Cross-access: neither demo session's token can resolve a role in the
    // other's workspace -- the same structural guarantee every other
    // workspace-scoped route relies on (requireWorkspaceRole), not anything
    // demo-specific.
    const aReadsOwnGraph = await request(app)
      .get(`/api/workspaces/${ecommerceRes.body.data.workspaceId}/graph`)
      .set("Authorization", `Bearer ${ecommerceRes.body.data.token}`);
    expect(aReadsOwnGraph.status).toBe(200);

    const bTriesAsGraph = await request(app)
      .get(`/api/workspaces/${ecommerceRes.body.data.workspaceId}/graph`)
      .set("Authorization", `Bearer ${ridehailingRes.body.data.token}`);
    expect(bTriesAsGraph.status).toBe(404);

    const aTriesBsGraph = await request(app)
      .get(`/api/workspaces/${ridehailingRes.body.data.workspaceId}/graph`)
      .set("Authorization", `Bearer ${ecommerceRes.body.data.token}`);
    expect(aTriesBsGraph.status).toBe(404);
  });
});

describe("Demo session expiry and cleanup", () => {
  it("rejects an already-expired demo session's token (401), independent of cleanup", async () => {
    const demoUser = await prisma.user.create({
      data: {
        name: "Demo User",
        email: "demo-expired-fixture@spidr.demo",
        passwordHash: "x",
        isDemo: true,
        demoExpiresAt: new Date(Date.now() - 60_000), // 1 minute in the past
      },
    });
    const token = signToken({ userId: demoUser.id, tokenVersion: demoUser.tokenVersion });

    const res = await request(app).get("/api/workspaces").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it("cleanupExpiredDemoSessions removes the expired user, everything they owned, and their activity log (Cascade)", async () => {
    const demoUser = await prisma.user.create({
      data: {
        name: "Demo User",
        email: "demo-cleanup-fixture@spidr.demo",
        passwordHash: "x",
        isDemo: true,
        demoExpiresAt: new Date(Date.now() - 60_000),
      },
    });
    const workspace = await prisma.workspace.create({
      data: { name: "Expired Demo Workspace", type: "PERSONAL", ownerId: demoUser.id },
    });
    const domain = await prisma.domain.create({ data: { workspaceId: workspace.id, name: "D", leadUserId: demoUser.id } });
    const serviceA = await prisma.service.create({ data: { workspaceId: workspace.id, domainId: domain.id, name: "A" } });
    const serviceB = await prisma.service.create({ data: { workspaceId: workspace.id, domainId: domain.id, name: "B" } });
    await prisma.dependency.create({ data: { workspaceId: workspace.id, sourceId: serviceA.id, targetId: serviceB.id } });
    await prisma.activityLog.create({
      data: {
        workspaceId: workspace.id,
        actorId: demoUser.id,
        actorName: demoUser.name,
        action: "CREATED",
        entityType: "SERVICE",
        entityId: serviceA.id,
        entityName: serviceA.name,
      },
    });

    await cleanupExpiredDemoSessions();

    expect(await prisma.user.findUnique({ where: { id: demoUser.id } })).toBeNull();
    expect(await prisma.workspace.findUnique({ where: { id: workspace.id } })).toBeNull();
    expect(await prisma.domain.findMany({ where: { workspaceId: workspace.id } })).toHaveLength(0);
    expect(await prisma.service.findMany({ where: { workspaceId: workspace.id } })).toHaveLength(0);
    // ActivityLog has no explicit delete step in cleanupExpiredDemoSessions --
    // it relies entirely on the workspaceId -> Workspace `onDelete: Cascade`
    // (schema.prisma) firing when the workspace row above is deleted.
    expect(await prisma.activityLog.findMany({ where: { workspaceId: workspace.id } })).toHaveLength(0);
  });

  it("cleanupExpiredDemoSessions handles multiple simultaneous expired sessions in one transaction", async () => {
    const users = await Promise.all(
      [0, 1, 2].map((i) =>
        prisma.user.create({
          data: {
            name: "Demo User",
            email: `demo-multi-${i}@spidr.demo`,
            passwordHash: "x",
            isDemo: true,
            demoExpiresAt: new Date(Date.now() - 60_000),
          },
        }),
      ),
    );
    const workspaces = await Promise.all(
      users.map((u, i) => prisma.workspace.create({ data: { name: `Expired Demo ${i}`, type: "PERSONAL", ownerId: u.id } })),
    );
    // One still-valid (non-expired) demo session, to confirm the cleanup is
    // selective, not a blanket "delete every demo user" sweep.
    const freshUser = await prisma.user.create({
      data: {
        name: "Demo User",
        email: "demo-multi-fresh@spidr.demo",
        passwordHash: "x",
        isDemo: true,
        demoExpiresAt: new Date(Date.now() + DEMO_SESSION_TTL_MS),
      },
    });
    const freshWorkspace = await prisma.workspace.create({
      data: { name: "Fresh Demo", type: "PERSONAL", ownerId: freshUser.id },
    });

    await cleanupExpiredDemoSessions();

    for (const [i, u] of users.entries()) {
      expect(await prisma.user.findUnique({ where: { id: u.id } })).toBeNull();
      expect(await prisma.workspace.findUnique({ where: { id: workspaces[i]!.id } })).toBeNull();
    }
    expect(await prisma.user.findUnique({ where: { id: freshUser.id } })).not.toBeNull();
    expect(await prisma.workspace.findUnique({ where: { id: freshWorkspace.id } })).not.toBeNull();
  });

  it("a real POST /api/demo/session call lazily cleans up a pre-existing expired session first", async () => {
    const staleUser = await prisma.user.create({
      data: {
        name: "Demo User",
        email: "demo-stale-fixture@spidr.demo",
        passwordHash: "x",
        isDemo: true,
        demoExpiresAt: new Date(Date.now() - 60_000),
      },
    });
    const staleWorkspace = await prisma.workspace.create({
      data: { name: "Stale Demo Workspace", type: "PERSONAL", ownerId: staleUser.id },
    });

    const res = await request(app).post("/api/demo/session").send({});
    expect(res.status).toBe(201);

    expect(await prisma.user.findUnique({ where: { id: staleUser.id } })).toBeNull();
    expect(await prisma.workspace.findUnique({ where: { id: staleWorkspace.id } })).toBeNull();
    // The brand-new session from this same call must be unaffected.
    expect(await prisma.workspace.findUnique({ where: { id: res.body.data.workspaceId } })).not.toBeNull();
  });

  it("POST /auth/login with a demo account's email fails cleanly (401), never 500 -- demo accounts carry a non-bcrypt placeholder hash", async () => {
    const demoUser = await prisma.user.create({
      data: {
        name: "Demo User",
        email: "demo-login-attempt@spidr.demo",
        passwordHash: "demo-session-no-password-login",
        isDemo: true,
        demoExpiresAt: new Date(Date.now() + DEMO_SESSION_TTL_MS),
      },
    });

    const res = await request(app).post("/api/auth/login").send({ email: demoUser.email, password: "anything" });

    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe("Invalid email or password");
  });
});
