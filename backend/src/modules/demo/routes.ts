import { Router } from "express";
import { demoLimiter } from "../../middleware/rateLimit";
import * as controller from "./controller";

const router = Router();

// No `authenticate` -- the whole point is that a caller with no account yet
// reaches this (same shape as POST /api/auth/register), and gets a real,
// immediately-usable token back.
router.post("/session", demoLimiter, controller.createSession);

export default router;
