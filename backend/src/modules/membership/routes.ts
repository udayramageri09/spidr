import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { requireDomainLead, requireWorkspaceRole, resolveDomainIdFromMembership } from "../../authz/requireRole";
import { joinLimiter } from "../../middleware/rateLimit";
import * as controller from "./controller";

// Mounted at /api/workspaces -- shares the prefix with workspaces/ and invites/.
export const workspaceScopedRoutes = Router();

// Authenticated only, no requireWorkspaceRole: the whole point is that a
// non-member reaches this with a credential (the invite code), not a role
// (docs/architecture/04-api-contracts.md §7).
workspaceScopedRoutes.post("/:id/join", authenticate, joinLimiter, controller.join);

workspaceScopedRoutes.get(
  "/:id/members",
  authenticate,
  requireWorkspaceRole(["LEAD"], (req) => req.params.id),
  controller.list,
);

// B6: self-service -- any confirmed member may call this on themselves (no
// membership id in the body); leaveWorkspace itself enforces the
// owner/lead-handoff/personal-workspace business rules and decides the
// right 409 for each. requireWorkspaceRole still does the real authorization
// work here: it's what turns a non-member's request into a 404 before the
// service layer ever runs (decision A1).
workspaceScopedRoutes.post(
  "/:id/leave",
  authenticate,
  requireWorkspaceRole(["OWNER", "LEAD", "DEVELOPER"], (req) => req.params.id),
  controller.leave,
);

// Mounted at /api/workspace-members -- a different resource root, since the
// surrogate id here is a WorkspaceMember's own id, not a workspace's.
export const memberRoutes = Router();

// Lead of the domain THIS SPECIFIC membership belongs to (04 §7: "scoped to
// the domain of that specific membership") -- resolveDomainIdFromMembership
// gives a clean 404 if the membership itself doesn't exist, before
// requireDomainLead checks whether the caller leads its domain.
memberRoutes.delete(
  "/:id",
  authenticate,
  requireDomainLead((req) => resolveDomainIdFromMembership(req.params.id)),
  controller.remove,
);

export default workspaceScopedRoutes;
