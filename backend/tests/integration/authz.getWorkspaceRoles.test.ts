import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { getWorkspaceRoles } from "../../src/authz/getWorkspaceRoles";
import prisma from "../../src/config/prisma";
import { buildAuthzFixture, NONEXISTENT_WORKSPACE_ID, type AuthzFixture } from "../helpers/authzFixture";
import { resetDb } from "../helpers/resetDb";

// Direct function-level assertions, not HTTP -- this is the one place the
// *exact, complete* role set is checked, decoupled from status-code concerns.
// A bug here (wrong where-clause, wrong count column) is a different failure
// class than "something between computation and response is wrong", which is
// what authz.requireWorkspaceRole.test.ts covers.
describe("getWorkspaceRoles", () => {
  let fixture: AuthzFixture;

  beforeAll(async () => {
    await resetDb();
    fixture = await buildAuthzFixture();
  });

  afterEach(async () => {
    await resetDb();
    fixture = await buildAuthzFixture();
  });

  it("OWNER returns exactly ['OWNER']", async () => {
    const roles = await getWorkspaceRoles(fixture.owner.id, fixture.workspace.id);
    expect(roles).toEqual(["OWNER"]);
  });

  it("LEAD of domain A returns exactly ['LEAD']", async () => {
    const roles = await getWorkspaceRoles(fixture.leadA.id, fixture.workspace.id);
    expect(roles).toEqual(["LEAD"]);
  });

  it("LEAD of domain B (different domain, same workspace) also returns exactly ['LEAD']", async () => {
    const roles = await getWorkspaceRoles(fixture.leadB.id, fixture.workspace.id);
    expect(roles).toEqual(["LEAD"]);
  });

  it("DEVELOPER returns exactly ['DEVELOPER']", async () => {
    const roles = await getWorkspaceRoles(fixture.developer.id, fixture.workspace.id);
    expect(roles).toEqual(["DEVELOPER"]);
  });

  it("a non-member of a real workspace returns []", async () => {
    const roles = await getWorkspaceRoles(fixture.outsider.id, fixture.workspace.id);
    expect(roles).toEqual([]);
  });

  it("a nonexistent workspace id returns [] for anyone", async () => {
    const roles = await getWorkspaceRoles(fixture.owner.id, NONEXISTENT_WORKSPACE_ID);
    expect(roles).toEqual([]);
  });

  // The scenario 02-system-architecture.md §4 cites by name as the reason the
  // return type is a plural array: in a PERSONAL workspace, decision B2 makes
  // the owner the lead of every domain they create, so they must get back
  // BOTH roles at once, not whichever one a single-role design would pick.
  it("a PERSONAL-workspace owner who also leads a domain there returns ['OWNER','LEAD']", async () => {
    const personalWorkspace = await prisma.workspace.create({
      data: { name: "Personal Fixture Workspace", type: "PERSONAL", ownerId: fixture.owner.id },
    });
    await prisma.domain.create({
      data: { workspaceId: personalWorkspace.id, name: "Personal Domain", leadUserId: fixture.owner.id },
    });

    const roles = await getWorkspaceRoles(fixture.owner.id, personalWorkspace.id);
    expect(roles).toEqual(["OWNER", "LEAD"]);
  });
});
