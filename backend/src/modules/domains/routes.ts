import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { requireDomainLead, requireWorkspaceRole } from "../../authz/requireRole";
import * as controller from "./controller";

const router = Router();

// No requireWorkspaceRole here -- the join-as-lead flow means a non-member
// can legitimately reach this with a valid invite code. The role-vs-invite-
// code decision is made inside the service itself (docs/architecture/04-api-contracts.md §3).
router.post("/", authenticate, controller.create);

router.get(
  "/",
  authenticate,
  requireWorkspaceRole(["OWNER", "LEAD", "DEVELOPER"], (req) => req.query.workspaceId),
  controller.list,
);

// Rename: lead of THIS domain specifically, no OWNER override (04 §3 lists
// only LEAD for PATCH).
router.patch("/:id", authenticate, requireDomainLead((req) => req.params.id), controller.rename);

// Delete: lead of THIS domain, OR the workspace OWNER (decision B4: "the
// OWNER can create and delete domains").
router.delete("/:id", authenticate, requireDomainLead((req) => req.params.id, ["OWNER"]), controller.remove);

export default router;
