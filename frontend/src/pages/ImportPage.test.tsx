import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ImportPage } from "./ImportPage";
import type { WorkspaceGraphResponse } from "../types/api";

const { getWorkspaceGraphMock } = vi.hoisted(() => ({ getWorkspaceGraphMock: vi.fn() }));
vi.mock("../api/workspaces", () => ({ getWorkspaceGraph: getWorkspaceGraphMock }));

const graph: WorkspaceGraphResponse = {
  id: 1,
  name: "Test Workspace",
  type: "TEAM",
  roles: ["OWNER"],
  nodes: [],
  edges: [],
};

function renderImportPage() {
  return render(
    <MemoryRouter initialEntries={["/workspaces/1/import"]}>
      <Routes>
        <Route path="/workspaces/:id/import" element={<ImportPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ImportPage", () => {
  it("loads the workspace and renders the import/export panel inside the app shell", async () => {
    getWorkspaceGraphMock.mockResolvedValue(graph);
    renderImportPage();

    await screen.findByRole("heading", { name: "Import / export" });
    expect(screen.getByRole("button", { name: "Export as YAML" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Map" })).toBeInTheDocument();
  });
});
