import { Router } from "express";
import { requireWorkspaceRole } from "../../authz/requireRole";
import { authenticate } from "../../middleware/authenticate";
import * as controller from "./controller";

// Mounted at /api/workspaces, same convention as impact-analysis/ and
// activity/. Every endpoint is read-only -- no DB writes anywhere in this
// module (what-if and change-safety are explicitly in-memory simulations,
// edits.ts) -- so every one of them uses the same member-readable role set
// as impact-report and activity, not a stricter one.
const router = Router();
const READ_ROLES = ["OWNER", "LEAD", "DEVELOPER"] as const;

router.post("/:id/analysis/incident", authenticate, requireWorkspaceRole([...READ_ROLES], (req) => req.params.id), controller.incident);
router.post(
  "/:id/analysis/incident/export",
  authenticate,
  requireWorkspaceRole([...READ_ROLES], (req) => req.params.id),
  controller.incidentExport,
);
router.get("/:id/analysis/health", authenticate, requireWorkspaceRole([...READ_ROLES], (req) => req.params.id), controller.health);
router.get(
  "/:id/analysis/health/export",
  authenticate,
  requireWorkspaceRole([...READ_ROLES], (req) => req.params.id),
  controller.healthExport,
);
router.post("/:id/analysis/what-if", authenticate, requireWorkspaceRole([...READ_ROLES], (req) => req.params.id), controller.whatIf);
router.post(
  "/:id/analysis/change-safety",
  authenticate,
  requireWorkspaceRole([...READ_ROLES], (req) => req.params.id),
  controller.changeSafety,
);
router.get("/:id/analysis/path", authenticate, requireWorkspaceRole([...READ_ROLES], (req) => req.params.id), controller.path);
router.get("/:id/analysis/focus", authenticate, requireWorkspaceRole([...READ_ROLES], (req) => req.params.id), controller.focus);

export default router;
