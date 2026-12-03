import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import { computeExpiresAt, signToken, toPublicUser } from "../../src/modules/auth/service";

describe("computeExpiresAt", () => {
  it("returns exactly 24 hours after the given date", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    expect(computeExpiresAt(from)).toBe("2026-01-02T00:00:00.000Z");
  });
});

describe("toPublicUser", () => {
  it("returns only id, name, and email -- never passwordHash or tokenVersion", () => {
    const userWithSecrets = {
      id: 1,
      name: "Ada Lovelace",
      email: "ada@example.com",
      passwordHash: "secret-hash",
      tokenVersion: 3,
    };
    const result = toPublicUser(userWithSecrets);
    expect(result).toEqual({ id: 1, name: "Ada Lovelace", email: "ada@example.com" });
    expect(result).not.toHaveProperty("passwordHash");
    expect(result).not.toHaveProperty("tokenVersion");
  });
});

describe("signToken", () => {
  it("round-trips to exactly { userId, tokenVersion, iat, exp } -- never roles", () => {
    const token = signToken({ userId: 42, tokenVersion: 2 });
    const decoded = jwt.verify(token, process.env.JWT_SECRET as string, { algorithms: ["HS256"] });
    expect(decoded).toMatchObject({ userId: 42, tokenVersion: 2 });
    expect(Object.keys(decoded as object).sort()).toEqual(["exp", "iat", "tokenVersion", "userId"]);
  });
});
