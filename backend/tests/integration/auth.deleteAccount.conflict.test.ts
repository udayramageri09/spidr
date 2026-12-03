import request from "supertest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app";
import prisma from "../../src/config/prisma";
import { resetDb } from "../helpers/resetDb";

beforeAll(async () => {
  await resetDb();
});

afterEach(async () => {
  await resetDb();
});

async function registerAndLogin(email: string): Promise<{ token: string; userId: number }> {
  const registerRes = await request(app)
    .post("/api/auth/register")
    .send({ name: "Ada Lovelace", email, password: "Str0ngPassword" });
  const loginRes = await request(app).post("/api/auth/login").send({ email, password: "Str0ngPassword" });
  return { token: loginRes.body.data.token as string, userId: registerRes.body.data.id as number };
}

// These two tests reach into the schema directly via Prisma (bypassing the
// not-yet-built workspace/domain API, which doesn't exist until M4/M5) to prove
// deleteAccount's 409 check is real, even though M2's own flows can't create
// these rows through an API yet.
describe("DELETE /api/auth/me -- 409 when owning a workspace or leading a domain", () => {
  it("returns 409 and keeps the user when they own a workspace", async () => {
    const { token, userId } = await registerAndLogin("owner@example.com");
    await prisma.workspace.create({ data: { name: "Engineering", type: "PERSONAL", ownerId: userId } });

    const res = await request(app).delete("/api/auth/me").set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
    const stillExists = await prisma.user.findUnique({ where: { id: userId } });
    expect(stillExists).not.toBeNull();
  });

  it("returns 409 and keeps the user when they lead a domain they don't own the workspace of", async () => {
    const owner = await registerAndLogin("workspace-owner@example.com");
    const { token, userId } = await registerAndLogin("lead-only@example.com");
    const workspace = await prisma.workspace.create({
      data: { name: "Platform", type: "PERSONAL", ownerId: owner.userId },
    });
    await prisma.domain.create({
      data: { workspaceId: workspace.id, name: "Core", leadUserId: userId },
    });

    const res = await request(app).delete("/api/auth/me").set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
    const stillExists = await prisma.user.findUnique({ where: { id: userId } });
    expect(stillExists).not.toBeNull();
  });
});
