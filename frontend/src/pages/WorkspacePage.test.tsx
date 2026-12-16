import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { WorkspacePage } from "./WorkspacePage";
import type { DomainsListResponse, ImpactReport, WorkspaceGraphResponse } from "../types/api";

const { getWorkspaceGraphMock, generateImpactReportMock, listDomainsMock, leaveWorkspaceMock } = vi.hoisted(() => ({
  getWorkspaceGraphMock: vi.fn(),
  generateImpactReportMock: vi.fn(),
  listDomainsMock: vi.fn(),
  leaveWorkspaceMock: vi.fn(),
}));

vi.mock("../api/workspaces", () => ({
  getWorkspaceGraph: getWorkspaceGraphMock,
  generateImpactReport: generateImpactReportMock,
  cloneWorkspace: vi.fn(),
  renameWorkspace: vi.fn(),
  deleteWorkspace: vi.fn(),
}));

vi.mock("../api/domains", () => ({ listDomains: listDomainsMock }));

vi.mock("../api/membership", () => ({
  leaveWorkspace: leaveWorkspaceMock,
  listMembers: vi.fn(),
  removeMember: vi.fn(),
}));

const graph: WorkspaceGraphResponse = {
  id: 1,
  name: "Test Workspace",
  type: "TEAM",
  roles: ["OWNER"],
  nodes: [
    { id: 1, name: "api-gateway", domainId: 1, status: "ACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
    { id: 2, name: "auth-service", domainId: 1, status: "ACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
    { id: 3, name: "billing-service", domainId: 2, status: "ACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
  ],
  edges: [
    { id: 1, sourceId: 1, targetId: 3 },
    { id: 2, sourceId: 2, targetId: 3 },
  ],
};

const domains: DomainsListResponse = {
  mine: [{ id: 1, name: "Platform", leadUserId: 10 }],
  others: [{ id: 2, name: "Billing", leadUserId: 20 }],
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
        <Route path="/dashboard" element={<p>dashboard page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("WorkspacePage -- impact analysis flow", () => {
  it("lets the user select a service, generates a report, and shows the severity, metrics, and a dependency path", async () => {
    getWorkspaceGraphMock.mockResolvedValue(graph);
    listDomainsMock.mockResolvedValue(domains);
    generateImpactReportMock.mockResolvedValue(report);

    renderWorkspacePage();

    await screen.findByText("Test Workspace");

    fireEvent.change(screen.getByLabelText("If this service fails..."), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate report" }));

    await waitFor(() => expect(generateImpactReportMock).toHaveBeenCalledWith(1, 3));
    expect(await screen.findByText("CRITICAL")).toBeInTheDocument();
    expect(screen.getByText(/2 \(100.0%\)/)).toBeInTheDocument();
    expect(screen.getByText("billing-service → api-gateway")).toBeInTheDocument();
  });

  it("shows an error message if the report request fails", async () => {
    getWorkspaceGraphMock.mockResolvedValue(graph);
    listDomainsMock.mockResolvedValue(domains);
    generateImpactReportMock.mockRejectedValue({
      isAxiosError: true,
      response: { data: { error: { code: "FORBIDDEN", message: "Forbidden" } } },
    });

    renderWorkspacePage();

    await screen.findByText("Test Workspace");
    fireEvent.click(screen.getByRole("button", { name: "Generate report" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Forbidden");
  });
});

describe("WorkspacePage -- leave workspace (B6)", () => {
  it("hides the Leave workspace button for the workspace OWNER", async () => {
    getWorkspaceGraphMock.mockResolvedValue(graph); // roles: ["OWNER"]
    listDomainsMock.mockResolvedValue(domains);

    renderWorkspacePage();

    await screen.findByText("Test Workspace");
    expect(screen.queryByRole("button", { name: /leave workspace/i })).not.toBeInTheDocument();
  });

  it("shows the Leave workspace button for a plain DEVELOPER member, confirms, and navigates to the dashboard", async () => {
    getWorkspaceGraphMock.mockResolvedValue({ ...graph, roles: ["DEVELOPER"] });
    listDomainsMock.mockResolvedValue(domains);
    leaveWorkspaceMock.mockResolvedValue({ message: "You have left the workspace" });

    renderWorkspacePage();

    await screen.findByText("Test Workspace");
    fireEvent.click(screen.getByRole("button", { name: /leave workspace/i }));
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));

    await waitFor(() => expect(leaveWorkspaceMock).toHaveBeenCalledWith(1));
    expect(await screen.findByText("dashboard page")).toBeInTheDocument();
  });

  it("shows the backend's conflict message (e.g. domain-lead handoff) instead of navigating when leaving fails", async () => {
    getWorkspaceGraphMock.mockResolvedValue({ ...graph, roles: ["DEVELOPER", "LEAD"] });
    listDomainsMock.mockResolvedValue(domains);
    leaveWorkspaceMock.mockRejectedValue({
      isAxiosError: true,
      response: { data: { error: { code: "CONFLICT", message: "You lead Platform. Hand off the lead role for that domain before leaving this workspace." } } },
    });

    renderWorkspacePage();

    await screen.findByText("Test Workspace");
    fireEvent.click(screen.getByRole("button", { name: /leave workspace/i }));
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Hand off the lead role");
    expect(screen.queryByText("dashboard page")).not.toBeInTheDocument();
  });
});
