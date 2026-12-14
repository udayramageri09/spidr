import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { requireWorkspaceRole } from "../../authz/requireRole";
import * as controller from "./controller";

// Mounted at /api/workspaces. Decision B20: preview/apply are workspace-level
// OWNER/LEAD (not per-domain requireDomainLead) because an import can create
// domains that don't exist yet to be led of; export is read-gated the same
// as every other list endpoint.
const router = Router();

router.post(
  "/:id/import/preview",
  authenticate,
  requireWorkspaceRole(["OWNER", "LEAD"], (req) => req.params.id),
  controller.preview,
);

router.post(
  "/:id/import/apply",
  authenticate,
  requireWorkspaceRole(["OWNER", "LEAD"], (req) => req.params.id),
  controller.apply,
);

router.get(
  "/:id/export",
  authenticate,
  requireWorkspaceRole(["OWNER", "LEAD", "DEVELOPER"], (req) => req.params.id),
  controller.exportYaml,
);

export default router;
