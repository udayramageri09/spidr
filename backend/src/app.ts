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

const app = express();

app.use(helmet());
app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
app.use(express.json({ limit: "10kb" }));
app.use(requestLogger);

app.get("/health", (_req, res) => {
  res.json({ data: { status: "ok" } });
});

app.use("/api/auth", authRoutes);
app.use("/api/workspaces", workspaceRoutes);
app.use("/api/workspaces", inviteRoutes);
app.use("/api/workspaces", membershipRoutes);
app.use("/api/workspaces", impactAnalysisRoutes);
app.use("/api/workspace-members", memberRoutes);
app.use("/api/domains", domainRoutes);
app.use("/api/services", serviceRoutes);
app.use("/api/dependencies", dependencyRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
});

app.use(errorHandler);

export default app;
