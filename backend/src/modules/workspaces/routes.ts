import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { requireWorkspaceRole } from "../../authz/requireRole";
import * as controller from "./controller";

const router = Router();

router.post("/", authenticate, controller.create);
router.get("/", authenticate, controller.listMine);
router.get("/search", authenticate, controller.search);
router.get(
  "/:id/graph",
  authenticate,
  requireWorkspaceRole(["OWNER", "LEAD", "DEVELOPER"], (req) => req.params.id),
  controller.graph,
);
router.patch("/:id", authenticate, requireWorkspaceRole(["OWNER"], (req) => req.params.id), controller.rename);
router.delete("/:id", authenticate, requireWorkspaceRole(["OWNER"], (req) => req.params.id), controller.remove);
router.post(
  "/:id/clone",
  authenticate,
  requireWorkspaceRole(["OWNER", "LEAD", "DEVELOPER"], (req) => req.params.id),
  controller.clone,
);

export default router;
