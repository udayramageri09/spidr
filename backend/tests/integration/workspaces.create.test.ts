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

describe("POST /api/workspaces", () => {
  it("creates a PERSONAL workspace with no invite code", async () => {
    const user = await createFixtureUser("ws-create-personal@example.com");

    const res = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ name: "My Personal Space", type: "PERSONAL" });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: "My Personal Space", type: "PERSONAL" });
    expect(res.body.data).not.toHaveProperty("leadInviteCode");
  });

  it("creates a TEAM workspace with a lead invite code generated in the same transaction", async () => {
    const user = await createFixtureUser("ws-create-team@example.com");

    const res = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ name: "Engineering", type: "TEAM" });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: "Engineering", type: "TEAM" });
    expect(typeof res.body.data.leadInviteCode).toBe("string");
    expect(res.body.data.leadInviteCode.length).toBeGreaterThan(0);

    // The invite row genuinely exists, role LEAD, scoped to the workspace only
    // (no domain yet), with an expiry set -- not just a string in the response.
    const invite = await prisma.workspaceInvite.findUnique({ where: { code: res.body.data.leadInviteCode } });
    expect(invite).not.toBeNull();
    expect(invite?.workspaceId).toBe(res.body.data.id);
    expect(invite?.role).toBe("LEAD");
    expect(invite?.domainId).toBeNull();
    expect(invite?.expiresAt).not.toBeNull();
  });

  it("rejects a duplicate TEAM name with 409, even for a different owner", async () => {
    const userA = await createFixtureUser("ws-create-team-dup-a@example.com");
    const userB = await createFixtureUser("ws-create-team-dup-b@example.com");

    await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ name: "Shared Name Co", type: "TEAM" });

    const res = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${userB.token}`)
      .send({ name: "Shared Name Co", type: "TEAM" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });

  it("rejects a duplicate PERSONAL name for the same owner with 409", async () => {
    const user = await createFixtureUser("ws-create-personal-dup@example.com");

    await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ name: "My Space", type: "PERSONAL" });

    const res = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ name: "My Space", type: "PERSONAL" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });

  it("allows two different owners to use the same PERSONAL workspace name", async () => {
    const userA = await createFixtureUser("ws-create-personal-samename-a@example.com");
    const userB = await createFixtureUser("ws-create-personal-samename-b@example.com");

    const resA = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ name: "Home", type: "PERSONAL" });
    const resB = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${userB.token}`)
      .send({ name: "Home", type: "PERSONAL" });

    expect(resA.status).toBe(201);
    expect(resB.status).toBe(201);
  });

  it("rejects an invalid type with 400 VALIDATION_ERROR", async () => {
    const user = await createFixtureUser("ws-create-invalid-type@example.com");

    const res = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ name: "Whatever", type: "NOT_A_TYPE" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});
