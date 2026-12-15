import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app";
import prisma from "../../src/config/prisma";
import { buildAuthzFixture, NONEXISTENT_WORKSPACE_ID, type AuthzFixture } from "../helpers/authzFixture";
import { resetDb } from "../helpers/resetDb";

beforeAll(async () => {
  await resetDb();
});

afterEach(async () => {
  await resetDb();
});

describe("GET /api/workspaces/:id/activity -- authorization", () => {
  it("a non-member gets 404, same as every other workspace-scoped read", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/activity`)
      .set("Authorization", `Bearer ${fixture.outsider.token}`);

    expect(res.status).toBe(404);
  });

  it("a nonexistent workspace also gets 404", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .get(`/api/workspaces/${NONEXISTENT_WORKSPACE_ID}/activity`)
      .set("Authorization", `Bearer ${fixture.owner.token}`);

    expect(res.status).toBe(404);
  });

  it("a plain DEVELOPER member can read it (decision B18: any member may read)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/activity`)
      .set("Authorization", `Bearer ${fixture.developer.token}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.entries)).toBe(true);
  });
});

describe("GET /api/workspaces/:id/activity -- content", () => {
  it("records CREATED/UPDATED/DELETED on services and dependencies, newest first, with a human-readable entityName", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const createRes = await request(app)
      .post("/api/services")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ domainId: fixture.domainA.id, name: "logged-service" });
    const serviceId = createRes.body.data.id;

    await request(app)
      .patch(`/api/services/${serviceId}`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ tier: "HIGH" });

    const depRes = await request(app)
      .post("/api/dependencies")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ workspaceId: fixture.workspace.id, sourceServiceId: serviceId, targetServiceId: fixture.serviceA.id });

    await request(app)
      .delete(`/api/dependencies/${depRes.body.data.id}`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/activity`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(200);
    const actions = res.body.data.entries.map((e: { action: string; entityType: string }) => `${e.action}:${e.entityType}`);
    // Newest first -- the DELETE on the dependency is the very last thing
    // that happened, so it must be entries[0].
    expect(actions).toEqual(["DELETED:DEPENDENCY", "CREATED:DEPENDENCY", "UPDATED:SERVICE", "CREATED:SERVICE"]);
    expect(res.body.data.entries[1].entityName).toBe("logged-service -> service-a");

    const leadA = await prisma.user.findUnique({ where: { id: fixture.leadA.id } });
    expect(res.body.data.entries.every((e: { actorName: string }) => e.actorName === leadA?.name)).toBe(true);
  });

  it("filters to one entity's own history with entityType/entityId (M14: the service detail drawer)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    const serviceRes = await request(app)
      .post("/api/services")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ domainId: fixture.domainA.id, name: "watched-service" });
    const serviceId = serviceRes.body.data.id;

    await request(app)
      .patch(`/api/services/${serviceId}`)
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ tier: "HIGH" });

    // Noise: a second service's own activity must not leak into the filtered result.
    await request(app)
      .post("/api/services")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ domainId: fixture.domainA.id, name: "other-service" });

    const res = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/activity`)
      .query({ entityType: "SERVICE", entityId: serviceId })
      .set("Authorization", `Bearer ${fixture.leadA.token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.entries).toHaveLength(2);
    expect(res.body.data.entries.every((e: { entityId: number }) => e.entityId === serviceId)).toBe(true);
    expect(res.body.data.entries.map((e: { action: string }) => e.action)).toEqual(["UPDATED", "CREATED"]);
  });

  it("paginates with `limit`/`before`, newest first, no gaps or duplicates across pages", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    for (let i = 0; i < 5; i += 1) {
      await request(app)
        .post("/api/services")
        .set("Authorization", `Bearer ${fixture.leadA.token}`)
        .send({ domainId: fixture.domainA.id, name: `svc-${i}` });
    }

    const firstPage = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/activity`)
      .query({ limit: 3 })
      .set("Authorization", `Bearer ${fixture.leadA.token}`);
    expect(firstPage.body.data.entries).toHaveLength(3);
    expect(firstPage.body.data.nextBefore).not.toBeNull();

    const secondPage = await request(app)
      .get(`/api/workspaces/${fixture.workspace.id}/activity`)
      .query({ limit: 3, before: firstPage.body.data.nextBefore })
      .set("Authorization", `Bearer ${fixture.leadA.token}`);
    // 5 created services total; page 1 took 3, page 2 has the remaining 2.
    expect(secondPage.body.data.entries).toHaveLength(2);
    expect(secondPage.body.data.nextBefore).toBeNull();

    const firstIds = firstPage.body.data.entries.map((e: { id: number }) => e.id);
    const secondIds = secondPage.body.data.entries.map((e: { id: number }) => e.id);
    expect(new Set([...firstIds, ...secondIds]).size).toBe(5);
  });

  it("keeps the actor's name snapshot after the actor's own account is deleted (decision B18)", async () => {
    const fixture: AuthzFixture = await buildAuthzFixture();

    await request(app)
      .post("/api/services")
      .set("Authorization", `Bearer ${fixture.leadA.token}`)
      .send({ domainId: fixture.domainA.id, name: "snapshot-test" });

    const leadABeforeDelete = await prisma.user.findUnique({ where: { id: fixture.leadA.id } });

    // leadA leads domainA, so deleteAccount's existing ledDomainCount check
    // would block them -- reassign the domain's lead first so the only thing
    // left referencing leadA is the ActivityLog row (actorId, SetNull).
    await prisma.domain.update({ where: { id: fixture.domainA.id }, data: { leadUserId: fixture.owner.id } });

    const deleteRes = await request(app).delete("/api/auth/me").set("Authorization", `Bearer ${fixture.leadA.token}`);
    expect(deleteRes.status).toBe(200);

    const entry = await prisma.activityLog.findFirst({ where: { entityName: "snapshot-test" } });
    expect(entry?.actorId).toBeNull();
    expect(entry?.actorName).toBe(leadABeforeDelete?.name);
  });
});
