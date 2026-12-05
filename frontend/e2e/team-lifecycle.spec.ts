import { test, expect, type Page, type Locator } from "@playwright/test";

// The one high-value E2E journey this project calls for
// (docs/architecture/07-testing-strategy.md §2 item 8): two real users, a
// real backend, a real (throwaway) database -- not mocks. It reuses
// 05-graph-algorithm-spec.md's Example 2 (branching graph) end-to-end:
//   Payment -> Database, Payment -> Cache, Checkout -> Payment
// Database failing must impact Payment (1 hop) and Checkout (2 hops) and
// must NOT impact Cache -- Cache is a sibling dependency of Payment, not a
// dependent of Database, which is exactly the inversion a naive forward
// traversal (the original project's bug) would have gotten wrong.

function unique(label: string): string {
  return `${label}-${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
}

const PASSWORD = "Lifecycle9Pass";

async function registerAndLogIn(page: Page, name: string, email: string) {
  await page.goto("/register");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

// Every modal in this app renders as a single role="dialog" -- scoping every
// in-modal interaction to it is what keeps e.g. a modal's "Create" submit
// button from colliding with the "Create workspace" button still sitting
// behind it on the page (Playwright's accessible-name matching is substring
// by default, so `getByRole("button", { name: "Create" })` alone would match
// both).
function dialog(page: Page): Locator {
  return page.getByRole("dialog");
}

async function createWorkspace(page: Page, name: string) {
  await page.getByRole("button", { name: "Create workspace", exact: true }).click();
  const modal = dialog(page);
  await modal.getByLabel("Name").fill(name);
  await modal.getByRole("button", { name: "Create", exact: true }).click();
  await expect(modal.getByText("Workspace created")).toBeVisible();
  await modal.getByRole("button", { name: "Go to workspace", exact: true }).click();
  await expect(page).toHaveURL(/\/workspaces\/\d+$/);
}

async function createDomain(page: Page, name: string): Promise<string> {
  await page.getByRole("button", { name: "Add domain", exact: true }).click();
  const modal = dialog(page);
  await modal.getByLabel("Name").fill(name);
  await modal.getByRole("button", { name: "Create", exact: true }).click();
  await expect(modal.getByText("Domain created")).toBeVisible();
  const code = await modal.getByTestId("developer-invite-code").innerText();
  await modal.getByRole("button", { name: "Done", exact: true }).click();
  return code;
}

async function addService(page: Page, domainName: string, serviceName: string) {
  await page.getByLabel(`Add service to domain ${domainName}`).click();
  const modal = dialog(page);
  await modal.getByLabel("Name").fill(serviceName);
  await modal.getByRole("button", { name: "Create", exact: true }).click();
  // No success sub-screen for a service -- the modal closes immediately on
  // success, so waiting for it to disappear is the signal the create+reload
  // round trip finished.
  await expect(dialog(page)).toHaveCount(0);
  // Scoped to the Domains region specifically: the same service name also
  // appears in the graph canvas and in the impact panel's service selector,
  // so an unscoped getByText would be ambiguous once more than one widget
  // has rendered it.
  await expect(page.getByRole("region", { name: "Domains" }).getByText(serviceName)).toBeVisible();
}

async function addDependency(page: Page, sourceName: string, targetName: string) {
  await page.getByRole("button", { name: "Add dependency", exact: true }).click();
  const modal = dialog(page);
  await modal.getByLabel("This service...").selectOption({ label: sourceName });
  await modal.getByLabel("...depends on this service").selectOption({ label: targetName });
  await modal.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
}

async function joinWorkspaceAsDeveloper(page: Page, workspaceName: string, developerInviteCode: string) {
  await page.getByRole("button", { name: "Join a workspace", exact: true }).click();
  const modal = dialog(page);
  await modal.getByLabel("Workspace name").fill(workspaceName);
  await modal.getByRole("button", { name: "Search", exact: true }).click();
  await modal.getByRole("button", { name: "Join", exact: true }).click();
  await modal.getByLabel("Developer invite code").fill(developerInviteCode);
  await modal.getByRole("button", { name: "Join", exact: true }).click();
  await expect(page).toHaveURL(/\/workspaces\/\d+$/);
}

async function assertAllServicesVisibleOnGraph(page: Page) {
  const canvas = page.getByTestId("graph-canvas");
  for (const serviceName of ["Payment", "Database", "Cache", "Checkout"]) {
    await expect(canvas.getByText(serviceName)).toBeVisible();
  }
}

async function assertDatabaseImpactReport(page: Page) {
  await page.getByLabel("If this service fails...").selectOption({ label: "Database" });
  await page.getByRole("button", { name: "Generate report", exact: true }).click();

  const impactPanel = page.locator("aside", { hasText: "Blast-radius analysis" });
  await expect(impactPanel.getByText("CRITICAL")).toBeVisible();
  // 2 affected out of (4 total - 1 root) = 66.7%, all within the one domain.
  await expect(impactPanel.getByText("2 (66.7%)")).toBeVisible();
  await expect(impactPanel.getByText("1 (100.0%)")).toBeVisible();

  const affectedServices = impactPanel.locator("h3:has-text('Affected services') + ul");
  await expect(affectedServices.getByText("Payment")).toBeVisible();
  await expect(affectedServices.getByText("direct")).toBeVisible();
  await expect(affectedServices.getByText("Checkout")).toBeVisible();
  await expect(affectedServices.getByText("2 hops")).toBeVisible();
  // The headline assertion from Example 2: Cache is a sibling of Payment,
  // not a dependent of Database, so it must be absent here even though it
  // exists in the same workspace and domain.
  await expect(affectedServices.getByText("Cache")).toHaveCount(0);

  const paths = impactPanel.locator("h3:has-text('Dependency paths') + ul");
  await expect(paths.getByText("Database → Payment", { exact: true })).toBeVisible();
  await expect(paths.getByText("Database → Payment → Checkout", { exact: true })).toBeVisible();
}

test("team lifecycle: workspace creation, developer invite + join, graph, and role-gated impact analysis", async ({
  browser,
}) => {
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  const workspaceName = unique("Lifecycle Workspace");
  const domainName = "Core";

  try {
    // --- User A: registers, creates a TEAM workspace, becomes its domain lead ---
    await registerAndLogIn(pageA, "Lead User", unique("lead") + "@example.com");
    await createWorkspace(pageA, workspaceName);

    // --- Domain + the four services from Example 2 ---
    const developerInviteCode = await createDomain(pageA, domainName);
    for (const serviceName of ["Payment", "Database", "Cache", "Checkout"]) {
      await addService(pageA, domainName, serviceName);
    }

    // --- Dependencies: Payment->Database, Payment->Cache, Checkout->Payment ---
    await addDependency(pageA, "Payment", "Database");
    await addDependency(pageA, "Payment", "Cache");
    await addDependency(pageA, "Checkout", "Payment");

    // --- The graph renders all four services ---
    await assertAllServicesVisibleOnGraph(pageA);

    // --- Impact report, as the lead: full detail, asserted against Example 2 ---
    await assertDatabaseImpactReport(pageA);

    // --- User B: registers, joins the SAME workspace as a developer via the domain's invite code ---
    await registerAndLogIn(pageB, "Developer User", unique("dev") + "@example.com");
    await joinWorkspaceAsDeveloper(pageB, workspaceName, developerInviteCode);

    // --- B has read access: the same graph, the same impact report ---
    await assertAllServicesVisibleOnGraph(pageB);
    await assertDatabaseImpactReport(pageB);

    // --- But B, a plain DEVELOPER with no domain lead of their own, sees no
    //     edit controls anywhere -- this is the UI mirroring the backend's
    //     authorization exactly (role-gating is UX only; the backend's own
    //     requireWorkspaceRole/requireDomainLead is what actually enforces
    //     it, and would 403/404 any of these actions if attempted directly). ---
    await expect(pageB.getByRole("button", { name: "Rename", exact: true })).toHaveCount(0);
    await expect(pageB.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
    await expect(pageB.getByRole("button", { name: "Invite codes", exact: true })).toHaveCount(0);
    await expect(pageB.getByRole("button", { name: "Add dependency", exact: true })).toHaveCount(0);
    await expect(pageB.getByLabel(`Rename domain ${domainName}`)).toHaveCount(0);
    await expect(pageB.getByLabel(`Delete domain ${domainName}`)).toHaveCount(0);
    await expect(pageB.getByLabel(`Add service to domain ${domainName}`)).toHaveCount(0);
    await expect(pageB.getByLabel(`View members of domain ${domainName}`)).toHaveCount(0);
    await expect(pageB.getByLabel("Edit service Payment")).toHaveCount(0);
    await expect(pageB.getByLabel("Delete service Payment")).toHaveCount(0);
  } finally {
    await contextA.close();
    await contextB.close();
  }
});
