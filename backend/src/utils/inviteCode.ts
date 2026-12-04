import { randomBytes } from "crypto";

const INVITE_CODE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days (docs/architecture/06-security-architecture.md §3)

// Cryptographically random, URL-safe, ~8 characters from a large alphabet --
// the direct fix for the original's 6-digit (~900,000-value) invite codes
// (Audit §9 item 6). base64url uses [A-Za-z0-9-_], safe to embed in a URL
// with no further encoding.
export function generateInviteCode(): string {
  return randomBytes(6).toString("base64url");
}

export function inviteExpiresAt(from: Date = new Date()): Date {
  return new Date(from.getTime() + INVITE_CODE_TTL_MS);
}
