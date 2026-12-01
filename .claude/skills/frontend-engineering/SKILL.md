---
name: frontend-engineering
description: React + TypeScript + Vite + Tailwind + React Flow/Dagre frontend work for SPIDR. Use when building or reviewing pages, components, API client modules, graph visualization, forms, loading/empty/error states, accessibility, or when debugging UI behaviour with DevTools.
---

# Frontend Engineering — SPIDR

## When to invoke

- Any change under `frontend/`.
- Graph canvas work (pair with `graph-algorithms` only if impact data shape changes).
- UI design reviews against CLAUDE.md §9 and §20.F.
- Debugging rendering, state, network or layout issues.

## Structure (from `docs/architecture/02-system-architecture.md` §1)

- `pages/` compose components and hold page-level state; `App.tsx` is routing only.
- `components/{graph,workspace,domain,service,dependency,common}` — `common/` holds shared primitives (Modal, ConfirmDialog, Button, Input) so modals aren't hand-rolled each time.
- `api/client.ts` = one axios instance + auth interceptor; one typed module per resource.
- `types/api.ts` = hand-written DTOs matching `04-api-contracts.md`; the single frontend source of truth for response shapes.
- `utils/graphLayout.ts` = pure Dagre wrapper, **no React Flow imports**. React Flow owns rendering only.
- Impact reporting lives inside `WorkspacePage`, not a separate route. No `AutoContext`, no `jspdf`/`html-to-image` unless explicitly requested.

## Standards

- Strict TypeScript; component props typed; no `any` for API data.
- API calls never live inside JSX components directly — call the `api/` module, from a page or hook.
- Every async view has **loading, empty, error and success** states.
- **Role-gated UI is UX only, never security.** Hiding a button does not protect an endpoint; the backend `authz` layer does (CLAUDE.md §8).
- Accessibility: semantic elements, labels for icon-only buttons, visible focus states, keyboard-operable modals (focus trap + Escape), sufficient contrast.
- Design: restrained palette, consistent spacing/typography/radii, subtle transitions; no excessive gradients, glassmorphism or animation (CLAUDE.md §9, §20). Any third-party UI asset must be licensed for this use (§20.D).
- Keep client state minimal; derive instead of duplicating server data.

## Graph view rules

- Edge direction rendered `source → target` with the arrowhead at the target = "source depends on target". Never flip the arrow to make an impact view "look right".
- Impact highlighting uses the API's `affectedServices[].hopDepth` to distinguish direct (1) vs transitive (>1); don't recompute blast radius in the browser.
- Layout is computed from nodes/edges data before render; re-layout only when graph data changes.

## Workflow

1. Confirm the DTO in `types/api.ts` matches the contract.
2. Sketch states (loading/empty/error/success) and keyboard flow before styling.
3. Owner implements stateful logic and forms (see `learning-mentor`); Claude reviews.
4. Component tests (React Testing Library) for role-gated rendering and validation feedback.
5. Manual check in the browser: run the dev server, use the feature, tab through it.
6. Lighthouse accessibility pass at milestone boundaries (M9).

## DevTools exercises to attach to frontend work

- Network: inspect the `Authorization` header and response envelope; diagnose a 401 vs 403/404.
- Elements: find the React Flow edge `<path>` and confirm which end has the marker.
- React DevTools: watch props/state change as a service is selected; find an unnecessary re-render.
- Application: inspect where the token is stored and discuss the XSS trade-off of `localStorage`.

## Anti-patterns

- Trusting hidden buttons as authorization.
- Fetching in `useEffect` without handling unmount/race or error state.
- Duplicating server data into multiple pieces of local state.
- `dangerouslySetInnerHTML` with user-supplied names.
- Div-buttons without keyboard support; removing focus outlines.
- Copying the original's 984-line `GraphView.jsx` rather than using it as a reference.

## Verification checklist

- [ ] Types match `04-api-contracts.md`; no untyped API data.
- [ ] Loading/empty/error/success states exist and were seen in the browser.
- [ ] Keyboard-only navigation works through every new interactive element.
- [ ] Role-gated rendering tested; backend still enforces the rule.
- [ ] Lint, typecheck, component tests, `vite build` pass (actual output reported).

## Interview questions

- "Why is layout (Dagre) kept separate from rendering (React Flow)?"
- "What's the difference between controlled and uncontrolled inputs, and which did you use for the service form?"
- "Where do you store the JWT on the client, what attack does that expose, and what's the alternative?"
- "How would you find out why a component re-renders on every keystroke?"
