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

async function addServiceB(fixture: AuthzFixture) {
  return prisma.service.create({
    data: { workspaceId: fixture.workspace.id, domainId: fixture.domainB.id, name: "service-b" },
  });
}

describe("POST /api/dependencies", () => {
  it("the lead of the SOURCE service's domain can create the edge", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const serviceB = await addServiceB(fixture);

    const res = await request(app)
      .post("/api/dependencies")
      .set("Authorization", `Bearer ${fixture.leadA.token}`) // leads serviceA's domain (source)
      .send({ workspaceId: fixture.workspace.id, sourceServiceId: fixture.serviceA.id, targetServiceId: serviceB.id });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ sourceId: fixture.serviceA.id, targetId: serviceB.id });
  });

  it("the lead of the TARGET service's domain can also create the edge", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const serviceB = await addServiceB(fixture);

    const res = await request(app)
      .post("/api/dependencies")
      .set("Authorization", `Bearer ${fixture.leadB.token}`) // leads serviceB's domain (target)
      .send({ workspaceId: fixture.workspace.id, sourceServiceId: fixture.serviceA.id, targetServiceId: serviceB.id });

    expect(res.status).toBe(201);
  });

  it("a lead of NEITHER domain is forbidden (403)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const serviceB = await addServiceB(fixture);

    const res = await request(app)
      .post("/api/dependencies")
      .set("Authorization", `Bearer ${fixture.developer.token}`) // a developer in domain A, leads nothing
      .send({ workspaceId: fixture.workspace.id, sourceServiceId: fixture.serviceA.id, targetServiceId: serviceB.id });

    expect(res.status).toBe(403);
  });

  it("a non-member gets 404", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const serviceB = await addServiceB(fixture);

    const res = await request(app)
      .post("/api/dependencies")
      .set("Authorization", `Bearer ${fixture.outsider.token}`)
      .send({ workspaceId: fixture.workspace.id, sourceServiceId: fixture.serviceA.id, targetServiceId: serviceB.id });

    expect(res.status).toBe(404);
  });

  it("rejects a self-dependency (409)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .post("/api/dependencies")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ workspaceId: fixture.workspace.id, sourceServiceId: fixture.serviceA.id, targetServiceId: fixture.serviceA.id });

    expect(res.status).toBe(409);
  });

  it("rejects a duplicate edge at the application level (409)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const serviceB = await addServiceB(fixture);
    await prisma.dependency.create({
      data: { workspaceId: fixture.workspace.id, sourceId: fixture.serviceA.id, targetId: serviceB.id },
    });

    const res = await request(app)
      .post("/api/dependencies")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ workspaceId: fixture.workspace.id, sourceServiceId: fixture.serviceA.id, targetServiceId: serviceB.id });

    expect(res.status).toBe(409);
  });

  it("the duplicate-edge rejection is also enforced at the database level (uq_dependency_edge)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const serviceB = await addServiceB(fixture);
    await prisma.dependency.create({
      data: { workspaceId: fixture.workspace.id, sourceId: fixture.serviceA.id, targetId: serviceB.id },
    });

    // Bypass the app-level pre-check by calling Prisma directly, proving the
    // DB constraint itself -- not just application code -- rejects the dup.
    await expect(
      prisma.dependency.create({
        data: { workspaceId: fixture.workspace.id, sourceId: fixture.serviceA.id, targetId: serviceB.id },
      }),
    ).rejects.toThrow();
  });

  it("rejects a service that doesn't belong to the claimed workspace (404)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const stranger = await createFixtureUser("dependencies-cross-workspace@example.com");
    const otherWorkspace = await prisma.workspace.create({
      data: { name: "Other Workspace", type: "PERSONAL", ownerId: stranger.id },
    });
    const otherDomain = await prisma.domain.create({
      data: { workspaceId: otherWorkspace.id, name: "Other Domain", leadUserId: stranger.id },
    });
    const foreignService = await prisma.service.create({
      data: { workspaceId: otherWorkspace.id, domainId: otherDomain.id, name: "foreign-service" },
    });

    const res = await request(app)
      .post("/api/dependencies")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ workspaceId: fixture.workspace.id, sourceServiceId: fixture.serviceA.id, targetServiceId: foreignService.id });

    expect(res.status).toBe(404);
  });
});

describe("DELETE /api/dependencies/:id", () => {
  it("the lead of either endpoint's domain can delete it", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const serviceB = await addServiceB(fixture);
    const dependency = await prisma.dependency.create({
      data: { workspaceId: fixture.workspace.id, sourceId: fixture.serviceA.id, targetId: serviceB.id },
    });

    const res = await request(app)
      .delete(`/api/dependencies/${dependency.id}`)
      .set("Authorization", `Bearer ${fixture.leadB.token}`);

    expect(res.status).toBe(200);
    expect(await prisma.dependency.findUnique({ where: { id: dependency.id } })).toBeNull();
  });

  it("a lead of neither endpoint's domain is forbidden (403)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const serviceB = await addServiceB(fixture);
    const dependency = await prisma.dependency.create({
      data: { workspaceId: fixture.workspace.id, sourceId: fixture.serviceA.id, targetId: serviceB.id },
    });

    const res = await request(app)
      .delete(`/api/dependencies/${dependency.id}`)
      .set("Authorization", `Bearer ${fixture.developer.token}`);

    expect(res.status).toBe(403);
    expect(await prisma.dependency.findUnique({ where: { id: dependency.id } })).not.toBeNull();
  });
});

describe("GET /api/dependencies?workspaceId=", () => {
  it("splits dependencies into mine/others by domain leadership, and requires membership", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const serviceB = await addServiceB(fixture);
    const dependency = await prisma.dependency.create({
      data: { workspaceId: fixture.workspace.id, sourceId: fixture.serviceA.id, targetId: serviceB.id },
    });

    const res = await request(app)
      .get("/api/dependencies")
      .query({ workspaceId: fixture.workspace.id })
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.mine.map((d: { id: number }) => d.id)).toEqual([dependency.id]);

    const outsiderRes = await request(app)
      .get("/api/dependencies")
      .query({ workspaceId: fixture.workspace.id })
      .set("Authorization", `Bearer ${fixture.outsider.token}`);
    expect(outsiderRes.status).toBe(404);
  });
});
