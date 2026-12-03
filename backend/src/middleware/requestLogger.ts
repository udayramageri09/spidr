import type { NextFunction, Request, Response } from "express";

// Logs method/path/status/duration only -- never headers, body, or query values,
// any of which could carry a token or password.
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  res.on("finish", () => {
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`);
  });
  next();
}
