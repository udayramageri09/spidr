import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { requireWorkspaceRole } from "../../authz/requireRole";
import * as controller from "./controller";

const router = Router();

router.get(
  "/:id/invites",
  authenticate,
  requireWorkspaceRole(["OWNER", "LEAD"], (req) => req.params.id),
  controller.list,
);

export default router;
