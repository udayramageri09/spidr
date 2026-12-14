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

describe("POST /api/services -- lead of the target domain", () => {
  it("the lead of the domain can create a service in it", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .post("/api/services")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ domainId: fixture.domainA.id, name: "new-service" });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: "new-service", status: "ACTIVE" });
  });

  // Hard requirement: lead of domain A cannot create a service in domain B.
  it("the lead of a DIFFERENT domain cannot create a service in it (403)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .post("/api/services")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ domainId: fixture.domainB.id, name: "intruding-service" });

    expect(res.status).toBe(403);
  });

  it("rejects a duplicate service name within the same workspace (409)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .post("/api/services")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ domainId: fixture.domainA.id, name: "service-a" }); // already exists in the fixture

    expect(res.status).toBe(409);
  });
});

describe("Service metadata (decision B17)", () => {
  it("accepts full metadata on create and returns it unmodified", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .post("/api/services")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({
        domainId: fixture.domainA.id,
        name: "metadata-service",
        type: "DATABASE",
        tier: "CRITICAL",
        description: "Primary datastore.",
        onCallContact: "oncall@example.com",
        repoUrl: "https://github.com/example-org/db",
      });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      type: "DATABASE",
      tier: "CRITICAL",
      description: "Primary datastore.",
      onCallContact: "oncall@example.com",
      repoUrl: "https://github.com/example-org/db",
    });
  });

  it("defaults every metadata field to null when none is given -- pre-M12 behavior is unchanged", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .post("/api/services")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ domainId: fixture.domainA.id, name: "bare-service" });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ type: null, tier: null, description: null, onCallContact: null, repoUrl: null });
  });

  it("rejects an invalid repoUrl (400)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .post("/api/services")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ domainId: fixture.domainA.id, name: "bad-url-service", repoUrl: "not-a-url" });

    expect(res.status).toBe(400);
  });

  it("the lead of the domain can update only metadata, leaving name/status untouched", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .patch(`/api/services/${fixture.serviceA.id}`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ tier: "LOW", onCallContact: "new-oncall@example.com" });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: "service-a", status: "ACTIVE", tier: "LOW", onCallContact: "new-oncall@example.com" });
  });
});

describe("GET /api/services?workspaceId= -- mine/others by domain leadership", () => {
  it("splits services by whether the caller leads their domain", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .get("/api/services")
      .query({ workspaceId: fixture.workspace.id })
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.mine.map((s: { id: number }) => s.id)).toEqual([fixture.serviceA.id]);
  });
});

describe("PATCH /api/services/:id -- lead of the service's domain", () => {
  it("the lead of the domain can update name and status", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .patch(`/api/services/${fixture.serviceA.id}`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ name: "renamed-service", status: "INACTIVE" });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: "renamed-service", status: "INACTIVE" });
  });

  // Hard requirement: lead of domain A cannot update a service in domain B.
  it("the lead of a DIFFERENT domain cannot update it (403)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .patch(`/api/services/${fixture.serviceA.id}`)
      .set("Authorization", `Bearer ${fixture.leadB.token}`)
      .send({ name: "hijacked" });

    expect(res.status).toBe(403);
  });
});

describe("DELETE /api/services/:id", () => {
  it("is blocked (409) while a dependency references the service", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();
    const serviceB = await prisma.service.create({
      data: { workspaceId: fixture.workspace.id, domainId: fixture.domainA.id, name: "service-b" },
    });
    await prisma.dependency.create({
      data: { workspaceId: fixture.workspace.id, sourceId: fixture.serviceA.id, targetId: serviceB.id },
    });

    const res = await request(app)
      .delete(`/api/services/${fixture.serviceA.id}`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(409);
  });

  it("the lead of the domain can delete a service with no dependencies", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .delete(`/api/services/${fixture.serviceA.id}`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(200);
    expect(await prisma.service.findUnique({ where: { id: fixture.serviceA.id } })).toBeNull();
  });

  // Hard requirement: lead of domain A cannot delete a service in domain B.
  it("the lead of a DIFFERENT domain cannot delete it (403)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .delete(`/api/services/${fixture.serviceA.id}`)
      .set("Authorization", `Bearer ${fixture.leadB.token}`);

    expect(res.status).toBe(403);
  });
});
