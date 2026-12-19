import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { addDependency, addService, createDomain, createWorkspace, registerAndLogIn, unique } from "./helpers";

// M14's required acceptance journey: fail a service, see the likely root
// cause rendered, download the Markdown incident report, and confirm it
// contains the remediation checklist (`- [ ]` items) -- real backend, real
// (throwaway) database, no mocks, same convention as team-lifecycle.spec.ts.
// Reuses 05-graph-algorithm-spec.md's Example 2 branching graph:
//   Payment -> Database, Payment -> Cache, Checkout -> Payment

test("incident mode: failing a service surfaces a likely root cause and a downloadable Markdown report", async ({ page }) => {
  const workspaceName = unique("Incident Workspace");
  const domainName = "Core";

  await registerAndLogIn(page, "Responder", unique("responder") + "@example.com");
  await createWorkspace(page, workspaceName);

  await createDomain(page, domainName);
  for (const serviceName of ["Payment", "Database", "Cache", "Checkout"]) {
    await addService(page, domainName, serviceName);
  }
  await addDependency(page, "Payment", "Database");
  await addDependency(page, "Payment", "Cache");
  await addDependency(page, "Checkout", "Payment");

  await page.getByRole("link", { name: "Incident", exact: true }).click();
  await expect(page).toHaveURL(/\/workspaces\/\d+\/incident$/);

  await page.getByRole("checkbox", { name: "Database" }).check();
  await page.getByRole("button", { name: "Run incident analysis", exact: true }).click();

  const analysisPanel = page.getByRole("complementary", { name: "Incident analysis" });
  await expect(analysisPanel.getByRole("heading", { name: "Likely root cause" })).toBeVisible();
  await expect(analysisPanel.getByText("Database", { exact: true })).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download report", exact: true }).click();
  await page.getByRole("menuitem", { name: "Markdown", exact: true }).click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).not.toBeNull();
  const content = readFileSync(path!, "utf-8");

  expect(content).toContain("# Incident Report");
  expect(content).toContain("## Remediation Checklist");
  expect(content).toContain("- [ ]");
});
