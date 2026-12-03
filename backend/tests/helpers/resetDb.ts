import prisma from "../../src/config/prisma";

// Deletion order is child-before-parent to satisfy every Restrict FK. Only `user`
// rows are populated by M2's own tests, but this helper is written for the shape
// M3+'s integration tests will reuse.
export async function resetDb(): Promise<void> {
  await prisma.workspaceInvite.deleteMany();
  await prisma.workspaceMember.deleteMany();
  await prisma.dependency.deleteMany();
  await prisma.service.deleteMany();
  await prisma.domain.deleteMany();
  await prisma.workspace.deleteMany();
  await prisma.user.deleteMany();
}
