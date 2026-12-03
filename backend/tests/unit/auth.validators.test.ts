import { describe, expect, it } from "vitest";
import { loginSchema, registerSchema } from "../../src/modules/auth/validators";

describe("registerSchema", () => {
  it("accepts a valid payload and normalizes the email", () => {
    const result = registerSchema.parse({
      name: "  Ada Lovelace  ",
      email: "  Ada@Example.com  ",
      password: "Str0ngPassword",
    });
    expect(result).toEqual({
      name: "Ada Lovelace",
      email: "ada@example.com",
      password: "Str0ngPassword",
    });
  });

  it("rejects a password under 10 characters", () => {
    expect(() => registerSchema.parse({ name: "A", email: "a@b.com", password: "Sh0rt" })).toThrow();
  });

  it("rejects a password with no uppercase letter", () => {
    expect(() => registerSchema.parse({ name: "A", email: "a@b.com", password: "lowercase1" })).toThrow();
  });

  it("rejects a password with no lowercase letter", () => {
    expect(() => registerSchema.parse({ name: "A", email: "a@b.com", password: "UPPERCASE1" })).toThrow();
  });

  it("rejects a password with no digit", () => {
    expect(() => registerSchema.parse({ name: "A", email: "a@b.com", password: "NoDigitsHere" })).toThrow();
  });

  it("rejects a password over 128 characters", () => {
    const tooLong = `Aa1${"x".repeat(130)}`;
    expect(() => registerSchema.parse({ name: "A", email: "a@b.com", password: tooLong })).toThrow();
  });

  it("rejects an empty name", () => {
    expect(() => registerSchema.parse({ name: "", email: "a@b.com", password: "Str0ngPassword" })).toThrow();
  });

  it("rejects a name over 100 characters", () => {
    expect(() =>
      registerSchema.parse({ name: "x".repeat(101), email: "a@b.com", password: "Str0ngPassword" }),
    ).toThrow();
  });
});

describe("loginSchema", () => {
  it("accepts a valid payload", () => {
    const result = loginSchema.parse({ email: "Ada@Example.com", password: "anything" });
    expect(result).toEqual({ email: "ada@example.com", password: "anything" });
  });

  it("rejects an empty password", () => {
    expect(() => loginSchema.parse({ email: "a@b.com", password: "" })).toThrow();
  });

  // Deliberate asymmetry: a password that would fail register's policy still
  // passes login's schema -- a user whose password predates a policy tightening
  // must still be able to log in.
  it("accepts a password that would fail the register policy", () => {
    expect(() => loginSchema.parse({ email: "a@b.com", password: "short" })).not.toThrow();
  });
});
