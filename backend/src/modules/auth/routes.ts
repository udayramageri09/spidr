import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { changePasswordLimiter, loginLimiter, registerLimiter } from "../../middleware/rateLimit";
import * as controller from "./controller";

const router = Router();

router.post("/register", registerLimiter, controller.register);
router.post("/login", loginLimiter, controller.login);
// Same rate limit as login (B7) -- a password-change attempt is exactly the
// kind of credential-guessing target login's limiter already exists for.
router.patch("/password", authenticate, changePasswordLimiter, controller.changePassword);
router.delete("/me", authenticate, controller.deleteMe);

export default router;
