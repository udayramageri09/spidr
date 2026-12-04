import type { NextFunction, Request, Response } from "express";
import prisma from "../config/prisma";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "../errors/AppError";
import { getWorkspaceRoles } from "./getWorkspaceRoles";
import type { WorkspaceRole } from "./types";

type WorkspaceIdResolver = (req: Request) => unknown;

function toPositiveInt(value: unknown, label: string): number {
  const id = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new NotFoundError(`Invalid ${label}`);
  }
  return id;
}

export function rolesSatisfy(roles: WorkspaceRole[], allowedRoles: WorkspaceRole[]): boolean {
  return roles.some((role) => allowedRoles.includes(role));
}

// Express middleware factory -- every route that touches workspace-scoped data
// calls this with the roles it allows and a function telling it where to find
// the workspace id (docs/architecture/02-system-architecture.md §4).
//
// Fail closed: the only way out of this function that reaches the real route
// handler is "the resolver succeeded AND the caller has one of the allowed
// roles." Every other outcome -- a missing req.auth, a resolver that throws,
// an empty role list, or a role list with no overlap -- explicitly denies via
// next(err). There is no path that falls through to next() by default.
export function requireWorkspaceRole(allowedRoles: WorkspaceRole[], resolveWorkspaceId: WorkspaceIdResolver) {
  return async function requireWorkspaceRoleMiddleware(req: Request, _res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.auth?.userId;
      if (userId === undefined) {
        // Structurally unreachable through the real chain -- authenticate always
        // runs first and always sets req.auth on success. Kept as defense in
        // depth, not an assumption that every future route composes this
        // correctly.
        next(new UnauthorizedError());
        return;
      }

      const rawWorkspaceId = await resolveWorkspaceId(req);
      const workspaceId = toPositiveInt(rawWorkspaceId, "workspace id");

      const roles = await getWorkspaceRoles(userId, workspaceId);
      if (roles.length === 0) {
        // Deliberately identical outcome for "workspace doesn't exist" and
        // "caller isn't a member" (decision A1 / 06-security-architecture.md §1).
        next(new NotFoundError());
        return;
      }

      if (!rolesSatisfy(roles, allowedRoles)) {
        next(new ForbiddenError());
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

// The three resolver helpers from docs/architecture/04-api-contracts.md §8 --
// one-query lookups, not new authorization logic. Every route that resolves a
// workspace id through more than one hop uses one of these three; there is no
// other way to do it, which is what makes "never trust a workspace id without
// verifying access" enforceable by code review rather than by convention.

export async function resolveWorkspaceIdFromDomain(domainId: unknown): Promise<number> {
  const id = toPositiveInt(domainId, "domain id");
  const domain = await prisma.domain.findUnique({ where: { id }, select: { workspaceId: true } });
  if (!domain) {
    throw new NotFoundError("Domain not found");
  }
  return domain.workspaceId;
}

export async function resolveWorkspaceIdFromService(serviceId: unknown): Promise<number> {
  const id = toPositiveInt(serviceId, "service id");
  const service = await prisma.service.findUnique({ where: { id }, select: { workspaceId: true } });
  if (!service) {
    throw new NotFoundError("Service not found");
  }
  return service.workspaceId;
}

export async function resolveWorkspaceIdFromMembership(membershipId: unknown): Promise<number> {
  const id = toPositiveInt(membershipId, "membership id");
  const membership = await prisma.workspaceMember.findUnique({ where: { id }, select: { workspaceId: true } });
  if (!membership) {
    throw new NotFoundError("Workspace membership not found");
  }
  return membership.workspaceId;
}
