import jwt from "jsonwebtoken";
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

async function registerAndLogin(email: string): Promise<string> {
  await request(app).post("/api/auth/register").send({ name: "Ada Lovelace", email, password: "Str0ngPassword" });
  const res = await request(app).post("/api/auth/login").send({ email, password: "Str0ngPassword" });
  return res.body.data.token as string;
}

describe("DELETE /api/auth/me", () => {
  it("returns 401 with no Authorization header", async () => {
    const res = await request(app).delete("/api/auth/me");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("returns 401 with a malformed token", async () => {
    const res = await request(app).delete("/api/auth/me").set("Authorization", "Bearer garbage-not-a-jwt");
    expect(res.status).toBe(401);
  });

  it("returns 401 with an expired token", async () => {
    const expired = jwt.sign({ userId: 1, tokenVersion: 0 }, process.env.JWT_SECRET as string, {
      algorithm: "HS256",
      expiresIn: "-1s",
    });
    const res = await request(app).delete("/api/auth/me").set("Authorization", `Bearer ${expired}`);
    expect(res.status).toBe(401);
  });

  it("returns 200 with a valid token and actually deletes the user row", async () => {
    const token = await registerAndLogin("deleteme@example.com");

    const res = await request(app).delete("/api/auth/me").set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { message: "Account deleted" } });

    const stillExists = await prisma.user.findUnique({ where: { email: "deleteme@example.com" } });
    expect(stillExists).toBeNull();
  });
});
