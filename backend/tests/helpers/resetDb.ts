import prisma from "../../src/config/prisma";

const TEST_DATABASE_NAME = "spidr_test";

// This helper deletes every row in every table -- it must never be able to run
// against anything but the disposable test schema, no matter which .env file a
// future test run happens to load.
function assertTargetsTestDatabase(): void {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("resetDb refused to run: DATABASE_URL is not set.");
  }
  const databaseName = new URL(url).pathname.replace(/^\//, "");
  if (databaseName !== TEST_DATABASE_NAME) {
    throw new Error(
      `resetDb refused to run: DATABASE_URL targets "${databaseName}", not "${TEST_DATABASE_NAME}". ` +
        "This helper deletes all rows in all tables and must never run against any other schema.",
    );
  }
}

// Deletion order is child-before-parent to satisfy every Restrict FK. Only `user`
// rows are populated by M2's own tests, but this helper is written for the shape
// M3+'s integration tests will reuse.
export async function resetDb(): Promise<void> {
  assertTargetsTestDatabase();
  await prisma.workspaceInvite.deleteMany();
  await prisma.workspaceMember.deleteMany();
  await prisma.dependency.deleteMany();
  await prisma.service.deleteMany();
  await prisma.domain.deleteMany();
  await prisma.workspace.deleteMany();
  await prisma.user.deleteMany();
}
