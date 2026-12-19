import { test, expect, type Page } from "@playwright/test";
import {
  addDependency,
  addService,
  createDomain,
  createWorkspace,
  joinWorkspaceAsDeveloper,
  openServicesDrawer,
  registerAndLogIn,
  unique,
} from "./helpers";

// The one high-value E2E journey this project calls for
// (docs/architecture/07-testing-strategy.md §2 item 8): two real users, a
// real backend, a real (throwaway) database -- not mocks. It reuses
// 05-graph-algorithm-spec.md's Example 2 (branching graph) end-to-end:
//   Payment -> Database, Payment -> Cache, Checkout -> Payment
// Database failing must impact Payment (1 hop) and Checkout (2 hops) and
// must NOT impact Cache -- Cache is a sibling dependency of Payment, not a
// dependent of Database, which is exactly the inversion a naive forward
// traversal (the original project's bug) would have gotten wrong.
//
// Shared registration/workspace/domain/service/dependency helpers live in
// ./helpers.ts (M14: incident-flow.spec.ts needs the same setup steps).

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
    //     it, and would 403/404 any of these actions if attempted directly).
    //     Opening the overflow menu and the Services drawer first so these
    //     checks actually exercise the role-gating, not just the fact that
    //     B never opened either one. ---
    await pageB.getByRole("button", { name: "Workspace actions", exact: true }).click();
    await expect(pageB.getByRole("menuitem", { name: "Rename", exact: true })).toHaveCount(0);
    await expect(pageB.getByRole("menuitem", { name: "Delete", exact: true })).toHaveCount(0);
    await expect(pageB.getByRole("menuitem", { name: "Invite codes", exact: true })).toHaveCount(0);
    await pageB.keyboard.press("Escape");

    await openServicesDrawer(pageB);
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
