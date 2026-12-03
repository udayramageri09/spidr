import jwt from "jsonwebtoken";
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

async function registerUser(email: string): Promise<void> {
  await request(app).post("/api/auth/register").send({ name: "Ada Lovelace", email, password: "Str0ngPassword" });
}

describe("POST /api/auth/login", () => {
  it("returns 200 with {token, expiresAt}, token payload is exactly {userId, tokenVersion, iat, exp}", async () => {
    await registerUser("login@example.com");

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "login@example.com", password: "Str0ngPassword" });

    expect(res.status).toBe(200);
    expect(typeof res.body.data.token).toBe("string");
    expect(typeof res.body.data.expiresAt).toBe("string");

    const decoded = jwt.decode(res.body.data.token) as object;
    expect(Object.keys(decoded).sort()).toEqual(["exp", "iat", "tokenVersion", "userId"]);
  });

  it("gives byte-identical responses for wrong password and nonexistent email", async () => {
    await registerUser("exists@example.com");

    const wrongPassword = await request(app)
      .post("/api/auth/login")
      .send({ email: "exists@example.com", password: "WrongPassword1" });

    const noSuchUser = await request(app)
      .post("/api/auth/login")
      .send({ email: "nosuchuser@example.com", password: "WrongPassword1" });

    expect(wrongPassword.status).toBe(401);
    expect(noSuchUser.status).toBe(401);
    expect(wrongPassword.body).toEqual(noSuchUser.body);
  });
});
