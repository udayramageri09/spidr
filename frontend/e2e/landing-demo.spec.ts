import { test, expect } from "@playwright/test";

// M16's required acceptance journey (design-brief.md's primary CTA): a
// recruiter or visitor with no account can click one button on the public
// landing page and land on a real incident result -- no registration, no
// manual setup. "Run the demo incident" creates a throwaway demo
// workspace (M12's /demo/session), signs the browser into it, and deep-links
// straight into incident mode with a failure preselected (LandingPage.tsx's
// handleTryDemo); IncidentPage's own auto-run effect (the `?fail=` query
// param) takes it the rest of the way to a rendered result with no further
// clicks.

test("landing: running the demo lands on a real incident result", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "PaymentsDB just failed." })).toBeVisible();

  await page.getByRole("button", { name: "Run the demo incident", exact: true }).click();
  await expect(page).toHaveURL(/\/workspaces\/\d+\/incident(\?fail=\d+)?$/);

  const analysisPanel = page.getByRole("complementary", { name: "Incident analysis" });
  await expect(analysisPanel.getByRole("heading", { name: "Likely root cause" })).toBeVisible();
  await expect(page.getByRole("status")).toBeVisible();
});
