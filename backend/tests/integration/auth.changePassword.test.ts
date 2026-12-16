import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app";
import { resetDb } from "../helpers/resetDb";

beforeAll(async () => {
  await resetDb();
});

afterEach(async () => {
  await resetDb();
});

const EMAIL = "changepw@example.com";
const OLD_PASSWORD = "OldStr0ngPassword";
const NEW_PASSWORD = "NewStr0ngPassword";

async function registerAndLogin(): Promise<string> {
  await request(app).post("/api/auth/register").send({ name: "Ada Lovelace", email: EMAIL, password: OLD_PASSWORD });
  const loginRes = await request(app).post("/api/auth/login").send({ email: EMAIL, password: OLD_PASSWORD });
  return loginRes.body.data.token as string;
}

describe("PATCH /api/auth/password", () => {
  it("changes the password, bumps tokenVersion, and returns a fresh token", async () => {
    const oldToken = await registerAndLogin();

    const res = await request(app)
      .patch("/api/auth/password")
      .set("Authorization", `Bearer ${oldToken}`)
      .send({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD });

    expect(res.status).toBe(200);
    expect(typeof res.body.data.token).toBe("string");
    expect(typeof res.body.data.expiresAt).toBe("string");
    const newToken = res.body.data.token as string;
    expect(newToken).not.toBe(oldToken);

    // Regression test for decision A4: a token minted before the bump must
    // now be rejected. This assertion fails without the tokenVersion
    // increment in changePassword -- confirmed by temporarily removing it
    // and re-running, which left this request at 200 instead of 401.
    const oldTokenRes = await request(app).delete("/api/auth/me").set("Authorization", `Bearer ${oldToken}`);
    expect(oldTokenRes.status).toBe(401);
    expect(oldTokenRes.body.error.code).toBe("UNAUTHORIZED");

    // The returned fresh token must still work -- the caller's own session
    // stays signed in through the change.
    const meRes = await request(app).delete("/api/auth/me").set("Authorization", `Bearer ${newToken}`);
    expect(meRes.status).toBe(200);
  });

  it("login works with the new password and fails with the old one", async () => {
    const token = await registerAndLogin();
    await request(app)
      .patch("/api/auth/password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD });

    const newLoginRes = await request(app).post("/api/auth/login").send({ email: EMAIL, password: NEW_PASSWORD });
    expect(newLoginRes.status).toBe(200);

    const oldLoginRes = await request(app).post("/api/auth/login").send({ email: EMAIL, password: OLD_PASSWORD });
    expect(oldLoginRes.status).toBe(401);
  });

  it("rejects the wrong current password with a generic 401, no password change applied", async () => {
    const token = await registerAndLogin();

    const res = await request(app)
      .patch("/api/auth/password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: "WrongPassword1", newPassword: NEW_PASSWORD });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");

    // The original password must still work -- nothing was changed.
    const loginRes = await request(app).post("/api/auth/login").send({ email: EMAIL, password: OLD_PASSWORD });
    expect(loginRes.status).toBe(200);
  });

  it("rejects a newPassword identical to the current one (400)", async () => {
    const token = await registerAndLogin();

    const res = await request(app)
      .patch("/api/auth/password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: OLD_PASSWORD, newPassword: OLD_PASSWORD });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects a newPassword that fails the registration policy (400)", async () => {
    const token = await registerAndLogin();

    const res = await request(app)
      .patch("/api/auth/password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: OLD_PASSWORD, newPassword: "short1A" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects a missing currentPassword (400)", async () => {
    const token = await registerAndLogin();

    const res = await request(app)
      .patch("/api/auth/password")
      .set("Authorization", `Bearer ${token}`)
      .send({ newPassword: NEW_PASSWORD });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("requires authentication", async () => {
    const res = await request(app).patch("/api/auth/password").send({ currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD });
    expect(res.status).toBe(401);
  });

  // Same threshold as login (B7): changePasswordLimiter allows 10 requests
  // per 15-minute window before responding 429. This test fails without
  // that middleware on the route -- confirmed by temporarily removing it
  // and re-running, which left every one of these 11 requests at 401
  // (wrong current password) instead of one eventually being 429.
  it("rate-limits repeated attempts the same way login does", async () => {
    const token = await registerAndLogin();

    let lastStatus = 0;
    for (let i = 0; i < 11; i += 1) {
      const res = await request(app)
        .patch("/api/auth/password")
        .set("Authorization", `Bearer ${token}`)
        .send({ currentPassword: "WrongPassword1", newPassword: NEW_PASSWORD });
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});
