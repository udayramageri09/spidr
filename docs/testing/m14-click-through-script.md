# M14 Click-Through Test Script — Experience: Landing, Incident, Health, What-If, Focus/Path/Change-Safety, Import/Export

Manual script for exercising every M14 UI surface in a real browser. Run the backend (`npm run dev` in `backend/`) and frontend (`npm run dev` in `frontend/`) first. You'll need a workspace with a non-trivial graph — the demo button in section 1 gives you one in a few seconds, so you don't need to build one by hand first.

Reduced-motion and accessibility checks are interleaved rather than left for the end.

## 1. Landing page and the demo

1. Open `/` while logged out. Confirm you see the one-line pitch, the highlights strip, and a **"Try the demo"** button — not a redirect straight to `/login`.
2. Click **Try the demo**. Confirm a brief loading state appears, then you land on `/workspaces/:id` for a freshly provisioned demo workspace (either the e-commerce or ride-hailing template) with domains, services, and a non-trivial dependency graph already populated.
3. Open a second tab, log out, and reload `/`. Confirm the header CTA now shows "Log in / Register" (not "Go to dashboard") now that you're signed out again, and that the landing page itself still renders without requiring auth.
4. Log back in (or re-click the demo button) before continuing.

## 2. Incident mode

5. From the workspace page, click **Incident mode**. Confirm you land on `/workspaces/:id/incident` with a list of checkboxes, one per service in the workspace.
6. Check 1–2 services that have real dependents in this graph (in the demo templates, `Auth Service` is the deliberate single point of failure — a good choice), then click **Run incident analysis**.
7. Confirm the graph shows the checked service(s) pulsing, then a staged, hop-by-hop reveal of affected downstream services — each wave appearing a beat after the last, not all at once. Confirm edges along the revealed impact paths show a moving/flowing dashed-line treatment once both endpoints are revealed.
8. In your OS or browser settings, enable **"reduce motion"** (macOS: System Settings → Accessibility → Display → Reduce Motion; Windows: Settings → Ease of Access → Visual effects → Animation effects off; or override via DevTools' rendering panel → "Emulate CSS prefers-reduced-motion"). Re-run the same analysis. Confirm the graph jumps straight to the fully-revealed end state with no staged reveal, and the root-cause list appears without a staggered animation. Turn the setting back off afterward.
9. Confirm the "Likely root cause" panel lists candidates with a confidence badge and a short evidence explanation each. If the top candidate's confidence isn't HIGH, confirm the single-origin caveat text is visible; if it is HIGH, confirm the caveat is absent.
10. Confirm a side panel shows the impact summary, a list of teams/on-call contacts to notify, and a recommendations list (each with a priority badge and immediate/permanent/verification text).
11. Click **Copy incident summary**. Paste into a text editor; confirm it's a readable plain-text summary, not raw JSON.
12. Open the download menu. Download **Markdown**; open the file and confirm it has a `# Incident Report` heading, a root-cause section, and a `## Remediation Checklist` section with `- [ ]` items. Download **JSON** and **CSV**; confirm both open without error and contain the same underlying data in their respective formats.
13. Click the **PDF** option. Confirm a new tab opens at a print-view route, the same incident data renders in a plain, print-optimized layout, and the browser's print dialog opens automatically after a moment. Cancel the print dialog; confirm the page is still readable on its own (useful if you want to look at it instead of printing).

## 3. Health dashboard

14. Back on the workspace page, click **Health dashboard**. Confirm you land on `/workspaces/:id/health`.
15. Confirm a critical-services ranking and a risk-score ranking render as two tables.
16. If this workspace has a cycle (both demo templates have one deliberately), confirm the graph highlights the cyclic services with a distinct dashed border, different from any impact highlight color.
17. Confirm a "longest dependency chain" section renders as a step list (`A → B → C → ...`).
18. Confirm an "Ownership gaps" section lists any `CRITICAL`/`HIGH`-tier service with no on-call contact set, each tagged with its tier. Edit one such service (via the service detail drawer or the existing edit-service modal) to add an on-call contact, refresh the health dashboard, and confirm it drops out of the list.
19. Confirm recommendations render below, same card style as incident mode.
20. Repeat the download menu / PDF check from steps 12–13 for the health report.

## 4. What-if simulation

21. On the health dashboard, find a ranking row or cycle with a **"Simulate a fix"** action. Click it.
22. Confirm two metric cards (e.g. largest blast radius, single-point-of-failure count) animate from a "before" value to an "after" value rather than just snapping — a smooth cross-fade or count transition, not a jarring jump.
23. Confirm no second graph is rendered and nothing on the real graph changes — this is explicitly a read-only simulation. Refresh the page and confirm the "before" numbers are back (nothing was persisted).

## 5. Focus mode, path finder, change-safety, service detail drawer, domain legend

24. Back on the main workspace graph, find the focus-mode control. Pick a service and a hop count (e.g. 1). Confirm the graph dims every node/edge outside that bounded neighborhood, leaving the focused set at full opacity.
25. Clear focus mode, then use the path-finder "From → To" form with two connected services. Confirm the graph highlights a specific chain of nodes/edges and a plain-text breadcrumb (`A → B → C`) appears. Try a pair with no path; confirm a clear "No path" message, not an empty/broken UI state.
26. Open **Create dependency**, pick a source and target. Confirm a change-safety badge appears inline (e.g. "Safe" or "Introduces a cycle" / "Increases the largest blast radius") shortly after both are selected, before you submit. Confirm submitting still goes through the real validation regardless of what the badge says (e.g. try a pair you know the backend will reject and confirm it's still rejected server-side).
27. Click a service node (or its info affordance) to open the **service detail drawer**. Confirm it shows the service's metadata (type, tier, on-call contact, description, repo URL if set) and its 5 most recent activity entries. Confirm it opens in the existing accessible modal pattern: focus moves into it on open, `Escape` closes it, focus returns to whatever you clicked.
28. Confirm a small legend near the graph lists each domain name next to a colour swatch, and that unhighlighted nodes are tinted by their domain's colour rather than all being the same flat grey.

## 6. Import / export

29. Click **Import / export** on the workspace page. Confirm a modal opens with a file upload or paste box and a format choice (spidr-yaml / docker-compose).
30. Paste or upload a deliberately invalid document (e.g. a duplicate service name, or malformed YAML). Click **Preview**. Confirm a line-numbered error list appears (`line:column — message`), and that **Apply** stays disabled.
31. Paste or upload a valid document. Click **Preview**. Confirm a plain-language summary (domains/services/dependencies to be created) appears and **Apply** becomes enabled.
32. Click **Apply**. Confirm the modal closes (or shows success) and the workspace's domain/service/graph view reloads to include the newly imported entities.
33. Click **Export as YAML**. Confirm a `.yaml` file downloads and, opened in a text editor, matches the documented schema (`docs/architecture/09-services-as-code.md`) and reflects the workspace's actual current domains/services/dependencies.

## 7. Accessibility and reduced-motion pass

34. Tab through the incident-mode page using only the keyboard. Confirm the failing-service checkboxes, "Run incident analysis," the download buttons, and the print-view link are all reachable and visibly focused in a sensible order.
35. Resize the browser to a narrow (phone-width) viewport on the health dashboard. Confirm the ranking tables and panels stack vertically instead of overflowing or being squeezed unreadably.
36. With reduced-motion enabled (step 8), revisit the health dashboard's what-if panel. Confirm the before/after metric change is instant rather than animated, and the root-node pulse on the incident page (if revisited) is similarly suppressed (Tailwind's `motion-reduce:animate-none` should apply).
