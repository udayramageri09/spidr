import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { requireWorkspaceRole } from "../../authz/requireRole";
import * as controller from "./controller";

const router = Router();

router.post(
  "/:id/impact-report",
  authenticate,
  requireWorkspaceRole(["OWNER", "LEAD", "DEVELOPER"], (req) => req.params.id),
  controller.generateImpactReport,
);

export default router;
