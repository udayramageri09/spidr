import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { requireWorkspaceRole } from "../../authz/requireRole";
import * as controller from "./controller";

// Mounted at /api/workspaces -- shares the prefix with workspaces/, invites/,
// membership/ and impact-analysis/ (04-api-contracts.md's convention).
const router = Router();

router.get(
  "/:id/activity",
  authenticate,
  requireWorkspaceRole(["OWNER", "LEAD", "DEVELOPER"], (req) => req.params.id),
  controller.list,
);

export default router;
