# M9 Click-Through Test Script — Frontend Pages & Accessibility

Manual script for exercising every M9 UI surface in a real browser. Run the backend (`npm run dev` in `backend/`) and frontend (`npm run dev` in `frontend/`) first. Use two browser profiles or an incognito window to act as a second user where noted.

Keyboard-navigation and accessibility checks are interleaved rather than left for the end, since they're easy to skip once the functional path works.

## 1. Auth and dashboard

1. Register two users, A and B (existing M2 flow). Log in as A.
2. On the dashboard, confirm **Personal** and **Team** sections render, both empty, each showing the dashed-border empty state, not a blank gap.
3. Tab through the page using only the keyboard. Confirm focus visibly outlines "Join a workspace," "Create workspace," and "Log out," in that order, before reaching any workspace link.

## 2. Create workspace

4. Click **Create workspace**. Confirm focus moves into the modal (onto the Name field) automatically.
5. Submit with an empty name. Confirm an inline "Name is required" error appears and no request is sent (Network tab: no `POST /workspaces`).
6. Press `Escape`. Confirm the modal closes and focus returns to the "Create workspace" button.
7. Reopen it, type a name, leave type as **Team**, submit. Confirm the success screen shows a **lead invite code** and a "Go to workspace" button. Copy the code somewhere (you'll need it in step 11).
8. Click "Go to workspace." Confirm you land on `/workspaces/:id` showing the new workspace, empty domains and dependencies sections, and no graph yet.
9. Repeat steps 4–8 choosing **Personal** instead of Team. Confirm the success screen shows no invite code (personal workspaces don't have one).

## 3. Domains, services, dependencies (as the Team workspace's owner)

10. Back on the Team workspace, click **Add domain**. Confirm the invite-code field is marked optional (you're already OWNER). Create a domain, e.g. "Payments."
11. Confirm the success screen shows a **developer invite code**; the new domain appears tagged "You lead this."
12. Click the **+** icon next to the domain to add a service, e.g. "payments-api." Confirm it's required (empty submit shows an error) and appears under the domain with an "Active" badge afterward.
13. Add a second service, "billing-worker," under the same domain.
14. Click the pencil icon on a service, change its status to **Inactive**, save. Confirm the badge updates immediately without a full page reload.
15. Click **Add dependency**. Pick "payments-api" depends on "billing-worker." Confirm picking the same service for both and submitting shows "A service cannot depend on itself" and sends no request.
16. Submit a valid pair. Confirm the dependency appears in the Dependencies list as "payments-api depends on billing-worker," and the graph canvas below now shows both nodes and an arrow from payments-api to billing-worker.
17. Use the graph's search box to find "billing-worker" by name; confirm the canvas centers and zooms to it.

## 4. Invite codes and joining as a developer

18. Click **Invite codes** in the workspace action bar. Confirm it shows the lead invite code and the "Payments" developer code, each with a working **Copy** button (button label flips to "Copied" briefly).
19. Open a second browser profile, register/log in as user B. On B's dashboard, click **Join a workspace**, search for the Team workspace by name, select it, and paste the developer code from step 18. Confirm B lands on the workspace page as a developer (no Rename/Delete/Invite-codes buttons visible, since B holds no role beyond DEVELOPER).
20. As A, open **Invite codes** again and confirm the "Members" view for Payments now lists user B's row with a working "Remove" button (since A leads that domain); confirm B's own domain view, if B opens it, shows no Remove buttons.

## 5. Join-as-lead via a domain invite code

21. As B, click **Add domain** on the same Team workspace. Confirm the invite-code field is now marked *required* (B holds no OWNER/LEAD role yet). Submitting without a code shows a validation error; submitting with a wrong code shows a server error; submitting with A's lead invite code (from step 7) succeeds and B becomes lead of a new domain, visible as "You lead this" on B's own view.

## 6. Blast-radius / impact panel

22. As A, with at least 3 services and 2 dependencies in place (from section 3), use the impact panel's "If this service fails..." selector to pick "billing-worker," click **Generate report**.
23. Confirm the panel shows: a severity badge, services-affected and domains-affected counts with percentages, a list of affected services each tagged "direct" or "N hops," a list of affected domains, and a list of dependency paths rendered as `root → ... → service` chains.
24. Click **Clear**. Confirm the panel resets to the selector with no stale report content left behind.
25. Generate a report for a service with no dependents. Confirm the panel shows "No other services depend on this one..." instead of empty lists.

## 7. Rename / delete / clone

26. Click **Rename** in the workspace action bar (OWNER only — confirm it's not visible to B). Rename the workspace; confirm the heading updates after the modal closes.
27. Click **Clone to personal**. Confirm a brief "Cloning workspace..." message appears, then you're navigated to a new personal workspace containing the same domains/services/dependencies with different ids (open Invite codes there — a cloned PERSONAL workspace has none, since clones generate no new invite codes).
28. Back on the original Team workspace, click **Delete**. Confirm the confirmation dialog names the workspace and warns that domains/services/dependencies go with it. Confirm, and confirm you land back on the dashboard with the workspace gone from the list.

## 8. Accessibility pass (repeat quickly on any one modal, e.g. Create domain)

29. Open the modal with a mouse click; confirm focus starts on its first field.
30. Press `Tab` repeatedly; confirm focus cycles only within the modal (never escapes to the page behind it) and wraps from the last control back to the first.
31. Press `Shift+Tab` from the first control; confirm it wraps to the last control.
32. Press `Escape`; confirm the modal closes and focus returns to whatever button opened it.
33. Resize the browser window to a narrow (phone-width) viewport. Confirm the workspace page's action bar wraps instead of overflowing, and the graph canvas and impact panel stack vertically instead of being squeezed side by side.
34. Using a screen reader (or the browser's accessibility tree inspector), confirm every icon-only button (copy, rename, delete, remove-member icons) exposes a non-empty accessible name, not just a bare icon.
