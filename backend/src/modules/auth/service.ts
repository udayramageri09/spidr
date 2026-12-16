import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import prisma from "../../config/prisma";
import { env } from "../../config/env";
import { ConflictError, UnauthorizedError, ValidationError } from "../../errors/AppError";
import type { ChangePasswordInput, LoginInput, RegisterInput } from "./validators";

const BCRYPT_COST_FACTOR = 12;
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

interface UserRecord {
  id: number;
  name: string;
  email: string;
}

export function toPublicUser(user: UserRecord): UserRecord {
  return { id: user.id, name: user.name, email: user.email };
}

export function computeExpiresAt(from: Date = new Date()): string {
  return new Date(from.getTime() + TOKEN_TTL_MS).toISOString();
}

export function signToken(payload: { userId: number; tokenVersion: number }): string {
  // Algorithm pinned explicitly on both sign and verify (see middleware/authenticate.ts) --
  // never rely on jsonwebtoken's default algorithm selection.
  return jwt.sign(payload, env.JWT_SECRET, { algorithm: "HS256", expiresIn: "1d" });
}

export async function register(input: RegisterInput): Promise<UserRecord> {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new ConflictError("An account with this email already exists");
  }
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST_FACTOR);
  const user = await prisma.user.create({
    data: { name: input.name, email: input.email, passwordHash },
  });
  return toPublicUser(user);
}

export async function login(input: LoginInput): Promise<{ token: string; expiresAt: string }> {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user) {
    // Nonexistent-email and wrong-password take the identical path below --
    // byte-for-byte the same error, not just "both errors" -- so a caller can
    // never learn from the response which one was wrong.
    throw new UnauthorizedError("Invalid email or password");
  }
  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new UnauthorizedError("Invalid email or password");
  }
  const token = signToken({ userId: user.id, tokenVersion: user.tokenVersion });
  return { token, expiresAt: computeExpiresAt() };
}

// B7: verifies the current password against the stored hash (never the
// submitted currentPassword string against newPassword -- the only trustworthy
// check is against what's actually in the database), then writes the new hash
// and bumps tokenVersion in the SAME update call, so there is no window where
// a reader could see one change applied without the other. A fresh token is
// returned so the caller's own session stays signed in; every other
// outstanding token for this user fails `authenticate`'s tokenVersion check
// on its very next request (decision A4).
export async function changePassword(
  userId: number,
  input: ChangePasswordInput,
): Promise<{ token: string; expiresAt: string }> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    // Unreachable in practice -- `authenticate` already confirmed this user
    // exists before this ever runs (same defensive pattern as
    // domains/service.ts's createDomain).
    throw new UnauthorizedError();
  }

  const currentIsValid = await bcrypt.compare(input.currentPassword, user.passwordHash);
  if (!currentIsValid) {
    throw new UnauthorizedError("Current password is incorrect");
  }

  const isSameAsCurrent = await bcrypt.compare(input.newPassword, user.passwordHash);
  if (isSameAsCurrent) {
    throw new ValidationError("New password must be different from your current password");
  }

  const newPasswordHash = await bcrypt.hash(input.newPassword, BCRYPT_COST_FACTOR);
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: newPasswordHash, tokenVersion: { increment: 1 } },
  });

  const token = signToken({ userId: updated.id, tokenVersion: updated.tokenVersion });
  return { token, expiresAt: computeExpiresAt() };
}

export async function deleteAccount(userId: number): Promise<{ message: string }> {
  const [ownedWorkspaceCount, ledDomainCount] = await Promise.all([
    prisma.workspace.count({ where: { ownerId: userId } }),
    prisma.domain.count({ where: { leadUserId: userId } }),
  ]);
  if (ownedWorkspaceCount > 0 || ledDomainCount > 0) {
    throw new ConflictError(
      "Delete or transfer your owned workspaces and led domains before deleting your account",
    );
  }
  await prisma.user.delete({ where: { id: userId } });
  return { message: "Account deleted" };
}
