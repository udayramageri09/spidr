import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { IncidentPage } from "./IncidentPage";
import type { IncidentAnalysisResult, WorkspaceGraphResponse } from "../types/api";

const { getWorkspaceGraphMock, postIncidentMock } = vi.hoisted(() => ({
  getWorkspaceGraphMock: vi.fn(),
  postIncidentMock: vi.fn(),
}));

vi.mock("../api/workspaces", () => ({ getWorkspaceGraph: getWorkspaceGraphMock }));
vi.mock("../api/analysis", () => ({ postIncident: postIncidentMock, exportIncident: vi.fn() }));

const graph: WorkspaceGraphResponse = {
  id: 1,
  name: "Test Workspace",
  type: "TEAM",
  roles: ["OWNER"],
  nodes: [
    { id: 1, name: "Payment", domainId: 1, status: "ACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
    { id: 2, name: "Database", domainId: 1, status: "ACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
  ],
  edges: [{ id: 1, sourceId: 1, targetId: 2 }],
};

function singleCauseResult(): IncidentAnalysisResult {
  return {
    failedServices: [{ id: 2, name: "Database" }],
    impact: { affectedServices: [{ id: 1, name: "Payment", hopDepth: 1, domainId: 1 }], affectedServiceCount: 1 },
    rootCauses: [
      {
        serviceId: 2,
        serviceName: "Database",
        isObservedFailing: true,
        confidence: "HIGH",
        coverage: 1,
        evidence: "Explains 1/1 observed failure(s) within 0 hop(s); 0 unexplained; 0 unconfirmed/false-positive service(s) predicted.",
        recentActivity: [],
      },
    ],
    teamsToNotify: [{ domainId: 1, domainName: "Core", leadUserId: 9, leadName: "Jane" }],
    recommendations: [],
  };
}

function renderIncidentPage() {
  return render(
    <MemoryRouter initialEntries={["/workspaces/1/incident"]}>
      <Routes>
        <Route path="/workspaces/:id/incident" element={<IncidentPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("IncidentPage", () => {
  it("runs incident analysis for the selected services and shows the ranked root cause", async () => {
    getWorkspaceGraphMock.mockResolvedValue(graph);
    postIncidentMock.mockResolvedValue(singleCauseResult());
    renderIncidentPage();

    await screen.findByRole("checkbox", { name: "Payment" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Database" }));
    fireEvent.click(screen.getByRole("button", { name: "Run incident analysis" }));

    await waitFor(() => expect(screen.getByText("HIGH")).toBeInTheDocument());
    expect(postIncidentMock).toHaveBeenCalledWith(1, [2]);
    expect(screen.getByText("Core")).toBeInTheDocument();
    // A HIGH-confidence top candidate means the single-origin caveat must not show.
    expect(screen.queryByText(/independent incidents/)).not.toBeInTheDocument();
  });

  it("shows the single-origin caveat when the top root cause is not HIGH confidence", async () => {
    getWorkspaceGraphMock.mockResolvedValue(graph);
    const result = singleCauseResult();
    result.rootCauses[0]!.confidence = "MEDIUM";
    postIncidentMock.mockResolvedValue(result);
    renderIncidentPage();

    await screen.findByText("Payment");
    fireEvent.click(screen.getByRole("checkbox", { name: "Database" }));
    fireEvent.click(screen.getByRole("button", { name: "Run incident analysis" }));

    await waitFor(() => expect(screen.getByText(/independent incidents/)).toBeInTheDocument());
  });
});
