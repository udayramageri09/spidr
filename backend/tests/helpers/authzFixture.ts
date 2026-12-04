import prisma from "../../src/config/prisma";
import { createFixtureUser, type FixtureUser } from "./userFixture";

// Safe as a "guaranteed nonexistent" id: resetDb()'s deleteMany never resets
// MySQL's AUTO_INCREMENT counter, but ids won't approach this within one run.
export const NONEXISTENT_WORKSPACE_ID = 999_999_999;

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

// Builds one workspace with two domains (each led by a different user), a
// developer membership in domain A, a service under domain A, and one
// completely unrelated outsider -- everything the M3 authz test suites need.
export async function buildAuthzFixture(): Promise<AuthzFixture> {
  const owner = await createFixtureUser("authz-owner@example.com");
  const leadA = await createFixtureUser("authz-lead-a@example.com");
  const leadB = await createFixtureUser("authz-lead-b@example.com");
  const developer = await createFixtureUser("authz-developer@example.com");
  const outsider = await createFixtureUser("authz-outsider@example.com");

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
