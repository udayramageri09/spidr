import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CreateWorkspaceModal } from "./CreateWorkspaceModal";

const { createWorkspaceMock } = vi.hoisted(() => ({ createWorkspaceMock: vi.fn() }));

vi.mock("../../api/workspaces", () => ({ createWorkspace: createWorkspaceMock }));

describe("CreateWorkspaceModal -- form validation", () => {
  it("rejects an empty name without calling the API", () => {
    render(<CreateWorkspaceModal onClose={vi.fn()} onCreated={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Name is required");
    expect(createWorkspaceMock).not.toHaveBeenCalled();
  });

  it("rejects a whitespace-only name without calling the API", () => {
    render(<CreateWorkspaceModal onClose={vi.fn()} onCreated={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Name is required");
    expect(createWorkspaceMock).not.toHaveBeenCalled();
  });

  it("submits the trimmed name and type once valid", async () => {
    createWorkspaceMock.mockResolvedValue({ id: 1, name: "Platform", type: "TEAM", leadInviteCode: "ABC123" });
    render(<CreateWorkspaceModal onClose={vi.fn()} onCreated={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "  Platform  " } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    expect(await screen.findByText("Workspace created")).toBeInTheDocument();
    expect(createWorkspaceMock).toHaveBeenCalledWith({ name: "Platform", type: "TEAM" });
    expect(screen.getByText("ABC123")).toBeInTheDocument();
  });
});
