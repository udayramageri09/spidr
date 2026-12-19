import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { LandingPage } from "./LandingPage";
import { AUTH_TOKEN_STORAGE_KEY } from "../api/client";
import type { WorkspaceGraphResponse } from "../types/api";

const { createDemoSessionMock, getWorkspaceGraphMock } = vi.hoisted(() => ({
  createDemoSessionMock: vi.fn(),
  getWorkspaceGraphMock: vi.fn(),
}));

vi.mock("../api/demo", () => ({ createDemoSession: createDemoSessionMock }));
vi.mock("../api/workspaces", () => ({ getWorkspaceGraph: getWorkspaceGraphMock }));

const demoGraph: WorkspaceGraphResponse = {
  id: 42,
  name: "Demo",
  type: "TEAM",
  roles: ["OWNER"],
  nodes: [
    { id: 1, name: "PaymentsDB", domainId: 1, status: "ACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
    { id: 2, name: "Checkout", domainId: 1, status: "ACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
  ],
  edges: [{ id: 1, sourceId: 2, targetId: 1 }],
};

function renderLandingPage() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/workspaces/:id/incident" element={<p>incident page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("LandingPage -- run this incident in the demo", () => {
  it("starts a demo session, stores the token, and navigates straight into incident mode", async () => {
    createDemoSessionMock.mockResolvedValue({ token: "demo-token", expiresAt: "2099-01-01", workspaceId: 42, template: "ecommerce" });
    getWorkspaceGraphMock.mockResolvedValue(demoGraph);
    renderLandingPage();

    fireEvent.click(screen.getByRole("button", { name: "Run the demo incident" }));

    await waitFor(() => expect(screen.getByText("incident page")).toBeInTheDocument());
    expect(localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)).toBe("demo-token");
  });

  it("shows an error and does not navigate if starting a demo session fails", async () => {
    createDemoSessionMock.mockRejectedValue(new Error("network error"));
    renderLandingPage();

    fireEvent.click(screen.getByRole("button", { name: "Run the demo incident" }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.queryByText("incident page")).not.toBeInTheDocument();
  });
});
