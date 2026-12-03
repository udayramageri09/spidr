import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { loginLimiter, registerLimiter } from "../../middleware/rateLimit";
import * as controller from "./controller";

const router = Router();

router.post("/register", registerLimiter, controller.register);
router.post("/login", loginLimiter, controller.login);
router.delete("/me", authenticate, controller.deleteMe);

export default router;
