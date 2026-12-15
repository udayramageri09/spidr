import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { HealthDashboardPage } from "./HealthDashboardPage";
import type { HealthReportResult, WorkspaceGraphResponse } from "../types/api";

const { getWorkspaceGraphMock, getHealthMock } = vi.hoisted(() => ({
  getWorkspaceGraphMock: vi.fn(),
  getHealthMock: vi.fn(),
}));

vi.mock("../api/workspaces", () => ({ getWorkspaceGraph: getWorkspaceGraphMock }));
vi.mock("../api/analysis", () => ({ getHealth: getHealthMock, exportHealth: vi.fn() }));

const graph: WorkspaceGraphResponse = {
  id: 1,
  name: "Test Workspace",
  type: "TEAM",
  roles: ["OWNER"],
  nodes: [
    { id: 1, name: "X", domainId: 1, status: "ACTIVE", type: null, tier: "CRITICAL", description: null, onCallContact: null, repoUrl: null },
    { id: 2, name: "Y", domainId: 1, status: "ACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
  ],
  edges: [
    { id: 1, sourceId: 1, targetId: 2 },
    { id: 2, sourceId: 2, targetId: 1 },
  ],
};

const health: HealthReportResult = {
  totalServices: 2,
  totalDependencies: 2,
  cycles: [{ members: [{ id: 1, name: "X" }, { id: 2, name: "Y" }], hasCriticalMember: true }],
  longestChain: { chain: [[{ id: 1, name: "X" }, { id: 2, name: "Y" }]], length: 1, totalServiceCount: 2 },
  criticalityRanking: [{ serviceId: 1, serviceName: "X", blastRadiusSize: 1 }],
  riskRanking: [{ serviceId: 1, serviceName: "X", blastRadiusSize: 1, tierWeight: 4, riskScore: 4 }],
  ownershipGaps: [{ serviceId: 1, serviceName: "X", tier: "CRITICAL" }],
  recommendations: [],
};

function renderHealthDashboardPage() {
  return render(
    <MemoryRouter initialEntries={["/workspaces/1/health"]}>
      <Routes>
        <Route path="/workspaces/:id/health" element={<HealthDashboardPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("HealthDashboardPage", () => {
  it("renders cycles, ownership gaps, and risk ranking from the health report", async () => {
    getWorkspaceGraphMock.mockResolvedValue(graph);
    getHealthMock.mockResolvedValue(health);
    renderHealthDashboardPage();

    await waitFor(() => expect(screen.getByText(/1 cycle\(s\) detected/)).toBeInTheDocument());
    expect(screen.getByText(/no on-call contact/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Risk ranking" })).toBeInTheDocument();
  });
});
