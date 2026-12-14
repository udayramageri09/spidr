import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import prisma from "../config/prisma";
import { UnauthorizedError } from "../errors/AppError";

interface TokenPayload {
  userId: number;
  tokenVersion: number;
}

function isTokenPayload(value: unknown): value is TokenPayload {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Record<string, unknown>).userId === "number" &&
    typeof (value as Record<string, unknown>).tokenVersion === "number"
  );
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    next(new UnauthorizedError("Missing or malformed Authorization header"));
    return;
  }

  let decoded: unknown;
  try {
    // Algorithm pinned explicitly -- never trust the token's own "alg" header claim,
    // which is the classic JWT algorithm-confusion attack surface.
    decoded = jwt.verify(header.slice(7), env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    next(new UnauthorizedError("Invalid or expired token"));
    return;
  }

  if (!isTokenPayload(decoded)) {
    next(new UnauthorizedError("Invalid token payload"));
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.userId },
    select: { id: true, tokenVersion: true, isDemo: true, demoExpiresAt: true },
  });

  if (!user || user.tokenVersion !== decoded.tokenVersion) {
    next(new UnauthorizedError("Token no longer valid"));
    return;
  }

  // Decision B19: an expired demo session's token is rejected the same way a
  // tokenVersion mismatch is -- same family of check, same response, so a
  // demo user sees nothing different from "your session expired, log in
  // again" (there is no "log in again" for a demo account; the frontend's
  // only option is to start a new demo session). The underlying row itself
  // is cleaned up lazily, by the next POST /api/demo/session call, not here.
  if (user.isDemo && user.demoExpiresAt !== null && user.demoExpiresAt < new Date()) {
    next(new UnauthorizedError("Demo session expired"));
    return;
  }

  req.auth = { userId: user.id };
  next();
}
