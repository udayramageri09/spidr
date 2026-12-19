import { render, type RenderResult } from "@testing-library/react";
import { MemoryRouter, Routes } from "react-router-dom";
import type { ReactNode } from "react";
import { CommandRegistryProvider } from "../lib/commandRegistry";

interface RenderWithProvidersOptions {
  /** The URL the MemoryRouter starts on, e.g. "/workspaces/1". */
  path: string;
}

// Wraps a page in the same provider tree it really runs under in production
// -- a real router, and CommandRegistryProvider around it -- instead of a
// bare `render(<Page />)`. Without CommandRegistryProvider, useRegisterCommands's
// context is null and the hook silently no-ops (commandRegistry.tsx's own
// documented fallback), which is exactly what let a real bug through
// Vitest during the M16 build: a command list recreated by a fresh array
// identity on every render, inside a *working* context, triggered an
// infinite render loop that only Playwright (a real browser, a real
// provider) ever caught. Use this for any page that calls
// useRegisterCommands, passing the `<Route>` elements it needs as children.
export function renderWithProviders(routes: ReactNode, { path }: RenderWithProvidersOptions): RenderResult {
  return render(
    <CommandRegistryProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>{routes}</Routes>
      </MemoryRouter>
    </CommandRegistryProvider>,
  );
}
