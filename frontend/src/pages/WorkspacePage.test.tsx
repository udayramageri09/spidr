import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { WorkspacePage } from "./WorkspacePage";
import type { ImpactReport, WorkspaceGraphResponse } from "../types/api";

const { getWorkspaceGraphMock, generateImpactReportMock } = vi.hoisted(() => ({
  getWorkspaceGraphMock: vi.fn(),
  generateImpactReportMock: vi.fn(),
}));

vi.mock("../api/workspaces", () => ({
  getWorkspaceGraph: getWorkspaceGraphMock,
  generateImpactReport: generateImpactReportMock,
}));

const graph: WorkspaceGraphResponse = {
  id: 1,
  name: "Test Workspace",
  type: "TEAM",
  roles: ["OWNER"],
  nodes: [
    { id: 1, name: "api-gateway", domainId: 1, status: "ACTIVE" },
    { id: 2, name: "auth-service", domainId: 1, status: "ACTIVE" },
    { id: 3, name: "billing-service", domainId: 2, status: "ACTIVE" },
  ],
  edges: [
    { id: 1, sourceId: 1, targetId: 3 },
    { id: 2, sourceId: 2, targetId: 3 },
  ],
};

const report: ImpactReport = {
  rootService: { id: 3, name: "billing-service" },
  affectedServices: [
    { id: 1, name: "api-gateway", hopDepth: 1 },
    { id: 2, name: "auth-service", hopDepth: 1 },
  ],
  affectedDomains: [{ id: 1, name: "Domain A" }],
  paths: [
    { serviceId: 1, path: [3, 1] },
    { serviceId: 2, path: [3, 2] },
  ],
  metrics: {
    affectedServiceCount: 2,
    affectedDomainCount: 1,
    serviceImpactPercentage: 100,
    domainImpactPercentage: 100,
    severity: "CRITICAL",
  },
};

function renderWorkspacePage() {
  return render(
    <MemoryRouter initialEntries={["/workspaces/1"]}>
      <Routes>
        <Route path="/workspaces/:id" element={<WorkspacePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("WorkspacePage -- impact analysis flow", () => {
  it("lets the user select a service, generates a report, and shows the severity and affected count", async () => {
    getWorkspaceGraphMock.mockResolvedValue(graph);
    generateImpactReportMock.mockResolvedValue(report);

    renderWorkspacePage();

    await screen.findByText("Test Workspace");

    fireEvent.change(screen.getByLabelText("Analyze blast radius if this service fails"), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate impact report" }));

    await waitFor(() => expect(generateImpactReportMock).toHaveBeenCalledWith(1, 3));
    expect(await screen.findByText("CRITICAL")).toBeInTheDocument();
    expect(screen.getByText(/2 service\(s\) affected/)).toBeInTheDocument();
  });

  it("shows an error message if the report request fails", async () => {
    getWorkspaceGraphMock.mockResolvedValue(graph);
    generateImpactReportMock.mockRejectedValue({
      isAxiosError: true,
      response: { data: { error: { code: "FORBIDDEN", message: "Forbidden" } } },
    });

    renderWorkspacePage();

    await screen.findByText("Test Workspace");
    fireEvent.click(screen.getByRole("button", { name: "Generate impact report" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Forbidden");
  });
});
