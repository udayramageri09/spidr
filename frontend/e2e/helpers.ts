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

// Every modal in this app renders as a role="dialog" -- scoping every
// in-modal interaction to it is what keeps e.g. a modal's "Create" submit
// button from colliding with the "Create workspace" button still sitting
// behind it on the page (Playwright's accessible-name matching is substring
// by default, so `getByRole("button", { name: "Create" })` alone would match
// both). `.last()` because the "Services" drawer (opened by
// openServicesDrawer below) is itself a dialog that a create-domain/service/
// dependency modal then opens on top of -- the later one in DOM order is
// always the one actually being interacted with; with no drawer open, it's
// the only match, so this is a no-op there.
export function dialog(page: Page): Locator {
  return page.getByRole("dialog").last();
}

// Domain/service/dependency management (second-pass request #1) moved off
// the main workspace page into a "Services" side drawer -- every helper that
// touches those controls needs the drawer open first. Idempotent: a no-op if
// it's already open from an earlier helper call in the same test.
//
// Every mutation here (create domain/service/dependency) ends in a
// WorkspacePage `reload()` that briefly swaps the whole page for a bare
// "Loading..." state and back -- the drawer (and everything else) is
// unmounted for that instant, then remounts automatically once `modal`
// state (untouched by reload) re-renders. A plain "is it open?" check right
// after one of those mutations can land inside that window, see 0 dialogs,
// and decide to click the (real but about-to-be-covered) "Services"
// trigger -- which then gets blocked by the drawer's own backdrop once it
// reappears, because the click target chosen a moment ago already lies
// underneath it. Rather than detect-then-click, just attempt the click
// (succeeds if the drawer was really closed) and swallow the failure if
// it's blocked (already open); the trailing assertion is the actual source
// of truth and converges on the right answer either way.
export async function openServicesDrawer(page: Page) {
  await page.getByRole("button", { name: "Services", exact: true }).click({ timeout: 3000 }).catch(() => {});
  await expect(page.getByRole("dialog", { name: "Services", exact: true })).toBeVisible();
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
  await openServicesDrawer(page);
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
  await openServicesDrawer(page);
  await page.getByLabel(`Add service to domain ${domainName}`).click();
  const modal = dialog(page);
  await modal.getByLabel("Name").fill(serviceName);
  await modal.getByRole("button", { name: "Create", exact: true }).click();
  // No success sub-screen for a service -- the modal closes immediately on
  // success, so waiting for it to disappear is the signal the create+reload
  // round trip finished. Named specifically (not "every dialog") because the
  // "Services" drawer this opens inside of is itself a dialog that stays
  // open underneath.
  await expect(page.getByRole("dialog", { name: `Add service to ${domainName}` })).toHaveCount(0);
  // Scoped to the Domains region specifically: the same service name also
  // appears in the graph canvas and in the impact panel's service selector,
  // so an unscoped getByText would be ambiguous once more than one widget
  // has rendered it.
  await expect(page.getByRole("region", { name: "Domains" }).getByText(serviceName)).toBeVisible();
}

export async function addDependency(page: Page, sourceName: string, targetName: string) {
  await openServicesDrawer(page);
  await page.getByRole("button", { name: "Add dependency", exact: true }).click();
  const modal = dialog(page);
  await modal.getByLabel("This service...").selectOption({ label: sourceName });
  await modal.getByLabel("...depends on this service").selectOption({ label: targetName });
  await modal.getByRole("button", { name: "Add", exact: true }).click();
  // Named specifically, not "every dialog" -- see addService's comment above.
  await expect(page.getByRole("dialog", { name: "Add dependency" })).toHaveCount(0);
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
