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

describe("POST /api/auth/register", () => {
  it("returns 201 with exactly {id, name, email} -- no passwordHash leak", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ name: "Ada Lovelace", email: "ada@example.com", password: "Str0ngPassword" });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: "Ada Lovelace", email: "ada@example.com" });
    expect(typeof res.body.data.id).toBe("number");
    expect(Object.keys(res.body.data).sort()).toEqual(["email", "id", "name"]);
  });

  it("returns 400 VALIDATION_ERROR on a policy-violating password", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ name: "Ada Lovelace", email: "ada2@example.com", password: "weak" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 409 CONFLICT on a duplicate email", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({ name: "Ada Lovelace", email: "dup@example.com", password: "Str0ngPassword" });

    const res = await request(app)
      .post("/api/auth/register")
      .send({ name: "Someone Else", email: "dup@example.com", password: "Str0ngPassword" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });
});
