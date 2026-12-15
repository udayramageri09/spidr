import { expect, type Locator, type Page } from "@playwright/test";

export const PASSWORD = "Lifecycle9Pass";

export function unique(label: string): string {
  return `${label}-${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
}

export async function registerAndLogIn(page: Page, name: string, email: string) {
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
export function dialog(page: Page): Locator {
  return page.getByRole("dialog");
}

export async function createWorkspace(page: Page, name: string) {
  await page.getByRole("button", { name: "Create workspace", exact: true }).click();
  const modal = dialog(page);
  await modal.getByLabel("Name").fill(name);
  await modal.getByRole("button", { name: "Create", exact: true }).click();
  await expect(modal.getByText("Workspace created")).toBeVisible();
  await modal.getByRole("button", { name: "Go to workspace", exact: true }).click();
  await expect(page).toHaveURL(/\/workspaces\/\d+$/);
}

export async function createDomain(page: Page, name: string): Promise<string> {
  await page.getByRole("button", { name: "Add domain", exact: true }).click();
  const modal = dialog(page);
  await modal.getByLabel("Name").fill(name);
  await modal.getByRole("button", { name: "Create", exact: true }).click();
  await expect(modal.getByText("Domain created")).toBeVisible();
  const code = await modal.getByTestId("developer-invite-code").innerText();
  await modal.getByRole("button", { name: "Done", exact: true }).click();
  return code;
}

export async function addService(page: Page, domainName: string, serviceName: string) {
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

export async function addDependency(page: Page, sourceName: string, targetName: string) {
  await page.getByRole("button", { name: "Add dependency", exact: true }).click();
  const modal = dialog(page);
  await modal.getByLabel("This service...").selectOption({ label: sourceName });
  await modal.getByLabel("...depends on this service").selectOption({ label: targetName });
  await modal.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
}

export async function joinWorkspaceAsDeveloper(page: Page, workspaceName: string, developerInviteCode: string) {
  await page.getByRole("button", { name: "Join a workspace", exact: true }).click();
  const modal = dialog(page);
  await modal.getByLabel("Workspace name").fill(workspaceName);
  await modal.getByRole("button", { name: "Search", exact: true }).click();
  await modal.getByRole("button", { name: "Join", exact: true }).click();
  await modal.getByLabel("Developer invite code").fill(developerInviteCode);
  await modal.getByRole("button", { name: "Join", exact: true }).click();
  await expect(page).toHaveURL(/\/workspaces\/\d+$/);
}
