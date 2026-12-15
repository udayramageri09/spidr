import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { errorHandler } from "./middleware/errorHandler";
import { requestLogger } from "./middleware/requestLogger";
import authRoutes from "./modules/auth/routes";
import workspaceRoutes from "./modules/workspaces/routes";
import domainRoutes from "./modules/domains/routes";
import serviceRoutes from "./modules/services/routes";
import inviteRoutes from "./modules/invites/routes";
import { memberRoutes, workspaceScopedRoutes as membershipRoutes } from "./modules/membership/routes";
import dependencyRoutes from "./modules/dependencies/routes";
import impactAnalysisRoutes from "./modules/impact-analysis/routes";
import analysisRoutes from "./modules/analysis/routes";
import activityRoutes from "./modules/activity/routes";
import demoRoutes from "./modules/demo/routes";
import servicesAsCodeRoutes from "./modules/servicesAsCode/routes";

const app = express();

app.use(helmet());
app.use(cors({ origin: env.CLIENT_URL, credentials: true }));

// Services-as-code import bodies carry a whole YAML/Compose file (zod caps
// the `content` field itself at MAX_IMPORT_CONTENT_LENGTH -- servicesAsCode/
// limits.ts); every other route keeps the much smaller global default
// below. express.json() no-ops if a body was already parsed, so stacking a
// bigger, path-scoped limit ahead of the generic one is safe (decision B22).
app.use("/api/workspaces/:id/import", express.json({ limit: "300kb" }));
app.use(express.json({ limit: "10kb" }));
app.use(requestLogger);

app.get("/health", (_req, res) => {
  res.json({ data: { status: "ok" } });
});

app.use("/api/auth", authRoutes);
app.use("/api/demo", demoRoutes);
app.use("/api/workspaces", workspaceRoutes);
app.use("/api/workspaces", inviteRoutes);
app.use("/api/workspaces", membershipRoutes);
app.use("/api/workspaces", impactAnalysisRoutes);
app.use("/api/workspaces", analysisRoutes);
app.use("/api/workspaces", activityRoutes);
app.use("/api/workspaces", servicesAsCodeRoutes);
app.use("/api/workspace-members", memberRoutes);
app.use("/api/domains", domainRoutes);
app.use("/api/services", serviceRoutes);
app.use("/api/dependencies", dependencyRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
});

app.use(errorHandler);

export default app;
