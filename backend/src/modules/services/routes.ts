import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { requireDomainLead, requireWorkspaceRole, resolveDomainIdFromService } from "../../authz/requireRole";
import * as controller from "./controller";

const router = Router();

// Lead of the TARGET domain specifically -- decision B4: service edits
// require being the lead of that domain, no OWNER override. req.body is
// typed `any` by Express; cast before the member access rather than
// disabling the lint rule project-wide for one resolver.
router.post(
  "/",
  authenticate,
  requireDomainLead((req) => (req.body as Record<string, unknown>).domainId),
  controller.create,
);

router.get(
  "/",
  authenticate,
  requireWorkspaceRole(["OWNER", "LEAD", "DEVELOPER"], (req) => req.query.workspaceId),
  controller.list,
);

router.patch(
  "/:id",
  authenticate,
  requireDomainLead((req) => resolveDomainIdFromService(req.params.id)),
  controller.update,
);
router.delete(
  "/:id",
  authenticate,
  requireDomainLead((req) => resolveDomainIdFromService(req.params.id)),
  controller.remove,
);

export default router;
