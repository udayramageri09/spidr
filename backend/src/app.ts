import express from "express";

const app = express();

app.get("/health", (_req, res) => {
  res.json({ data: { status: "ok" } });
});

export default app;
