import prisma from "../../src/config/prisma";
import { signToken } from "../../src/modules/auth/service";

export interface FixtureUser {
  id: number;
  token: string;
}

// Users are created directly via Prisma (not through /api/auth/register) and
// tokens are minted via signToken -- faster fixture setup than a real
// register/login HTTP round trip, while every test still exercises real
// authentication through the actual `authenticate` middleware.
export async function createFixtureUser(email: string): Promise<FixtureUser> {
  const user = await prisma.user.create({
    data: { name: email, email, passwordHash: "x" },
  });
  const token = signToken({ userId: user.id, tokenVersion: user.tokenVersion });
  return { id: user.id, token };
}
