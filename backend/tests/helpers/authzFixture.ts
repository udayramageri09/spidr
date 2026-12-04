import prisma from "../../src/config/prisma";
import { signToken } from "../../src/modules/auth/service";

// Safe as a "guaranteed nonexistent" id: resetDb()'s deleteMany never resets
// MySQL's AUTO_INCREMENT counter, but ids won't approach this within one run.
export const NONEXISTENT_WORKSPACE_ID = 999_999_999;

interface FixtureUser {
  id: number;
  token: string;
}

export interface AuthzFixture {
  workspace: { id: number };
  domainA: { id: number };
  domainB: { id: number };
  serviceA: { id: number };
  membership: { id: number };
  owner: FixtureUser;
  leadA: FixtureUser;
  leadB: FixtureUser;
  developer: FixtureUser;
  outsider: FixtureUser;
}

async function createUser(email: string): Promise<FixtureUser> {
  const user = await prisma.user.create({
    data: { name: email, email, passwordHash: "x" },
  });
  const token = signToken({ userId: user.id, tokenVersion: user.tokenVersion });
  return { id: user.id, token };
}

// Builds one workspace with two domains (each led by a different user), a
// developer membership in domain A, a service under domain A, and one
// completely unrelated outsider -- everything the M3 authz test suites need.
export async function buildAuthzFixture(): Promise<AuthzFixture> {
  const owner = await createUser("authz-owner@example.com");
  const leadA = await createUser("authz-lead-a@example.com");
  const leadB = await createUser("authz-lead-b@example.com");
  const developer = await createUser("authz-developer@example.com");
  const outsider = await createUser("authz-outsider@example.com");

  const workspace = await prisma.workspace.create({
    data: { name: "Authz Fixture Workspace", type: "TEAM", ownerId: owner.id },
  });
  const domainA = await prisma.domain.create({
    data: { workspaceId: workspace.id, name: "Domain A", leadUserId: leadA.id },
  });
  const domainB = await prisma.domain.create({
    data: { workspaceId: workspace.id, name: "Domain B", leadUserId: leadB.id },
  });
  const serviceA = await prisma.service.create({
    data: { workspaceId: workspace.id, domainId: domainA.id, name: "service-a" },
  });
  const membership = await prisma.workspaceMember.create({
    data: {
      workspaceId: workspace.id,
      domainId: domainA.id,
      userId: developer.id,
      role: "DEVELOPER",
    },
  });

  return { workspace, domainA, domainB, serviceA, membership, owner, leadA, leadB, developer, outsider };
}
