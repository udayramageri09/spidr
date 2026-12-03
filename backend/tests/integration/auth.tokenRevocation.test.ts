import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app";
import prisma from "../../src/config/prisma";
import { resetDb } from "../helpers/resetDb";

beforeAll(async () => {
  await resetDb();
});

afterEach(async () => {
  await resetDb();
});

// Named regression test for decision log A4: a token issued before a tokenVersion
// bump must be rejected after the bump. No password-change endpoint exists yet
// (B7, deferred), so the bump is simulated directly against the database -- this
// still proves authenticate.ts checks the live DB value, not just the token's
// own signature.
describe("tokenVersion revocation", () => {
  it("rejects a token that was valid before the user's tokenVersion was bumped", async () => {
    const email = "revoke@example.com";
    await request(app).post("/api/auth/register").send({ name: "Ada Lovelace", email, password: "Str0ngPassword" });
    const loginRes = await request(app).post("/api/auth/login").send({ email, password: "Str0ngPassword" });
    const staleToken = loginRes.body.data.token as string;

    await prisma.user.update({ where: { email }, data: { tokenVersion: { increment: 1 } } });

    const res = await request(app).delete("/api/auth/me").set("Authorization", `Bearer ${staleToken}`);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });
});
