import { describe, expect, it } from "vitest";
import { rolesSatisfy } from "../../src/authz/requireRole";

describe("rolesSatisfy", () => {
  it("returns false when roles is empty, regardless of what's allowed", () => {
    expect(rolesSatisfy([], ["OWNER"])).toBe(false);
  });

  it("returns false when there is no overlap", () => {
    expect(rolesSatisfy(["DEVELOPER"], ["OWNER", "LEAD"])).toBe(false);
  });

  it("returns true when a plural role array satisfies an allow-list naming only one of them", () => {
    expect(rolesSatisfy(["OWNER", "LEAD"], ["LEAD"])).toBe(true);
  });

  it("returns true when any single role is in the allow-list", () => {
    expect(rolesSatisfy(["LEAD"], ["OWNER", "LEAD", "DEVELOPER"])).toBe(true);
  });
});
