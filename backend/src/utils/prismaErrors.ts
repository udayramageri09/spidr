import { Prisma } from "@prisma/client";

// Unmapped Prisma error classes fall through errorHandler's generic 500
// branch instead of a clean, intended response -- the same category of gap
// found and fixed in M3 (an out-of-range id caused PrismaClientValidationError
// to leak through as a 500). These two codes are the ones every write path in
// this project can realistically hit: a unique constraint (two rows claiming
// the same name/code) or a foreign-key restrict (deleting something still
// referenced elsewhere). Both are business-rule conflicts from the caller's
// perspective, not server failures, so both map to ConflictError.

export function isUniqueConstraintViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

export function isForeignKeyConstraintViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003";
}

export function isKnownConstraintViolation(err: unknown): boolean {
  return isUniqueConstraintViolation(err) || isForeignKeyConstraintViolation(err);
}
