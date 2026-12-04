import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { requireWorkspaceRole } from "../../src/authz/requireRole";
import { UnauthorizedError } from "../../src/errors/AppError";

// The one branch that cannot be produced through real HTTP composition --
// `authenticate` always sets req.auth before requireWorkspaceRole runs in any
// real chain -- so it's exercised here by invoking the middleware directly,
// not via supertest.
describe("requireWorkspaceRole", () => {
  it("denies with UnauthorizedError when req.auth is missing", async () => {
    const req = {} as unknown as Request;
    const res = {} as unknown as Response;
    const next = vi.fn();

    const middleware = requireWorkspaceRole(["OWNER"], () => 1);
    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0]?.[0]).toBeInstanceOf(UnauthorizedError);
  });
});
