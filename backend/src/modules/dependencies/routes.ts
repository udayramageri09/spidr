import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { requireWorkspaceRole } from "../../authz/requireRole";
import * as controller from "./controller";

const router = Router();

// No requireWorkspaceRole/requireDomainLead middleware here -- the real rule
// ("lead of source OR target service's domain") is an OR over two domains
// that no single composable middleware expresses, same as domain creation's
// join-as-lead OR in M5. Handled explicitly in the service.
router.post("/", authenticate, controller.create);
router.delete("/:id", authenticate, controller.remove);

router.get(
  "/",
  authenticate,
  requireWorkspaceRole(["OWNER", "LEAD", "DEVELOPER"], (req) => req.query.workspaceId),
  controller.list,
);

export default router;
