import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CreateDependencyModal } from "./CreateDependencyModal";
import type { GraphNode } from "../../types/api";

const { createDependencyMock } = vi.hoisted(() => ({ createDependencyMock: vi.fn() }));

vi.mock("../../api/dependencies", () => ({ createDependency: createDependencyMock }));

const nodes: GraphNode[] = [
  { id: 1, name: "api-gateway", domainId: 1, status: "ACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
  { id: 2, name: "auth-service", domainId: 1, status: "ACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
];

describe("CreateDependencyModal -- form validation", () => {
  it("rejects a service depending on itself, client-side, without calling the API", () => {
    render(<CreateDependencyModal workspaceId={1} nodes={nodes} onClose={vi.fn()} onCreated={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("...depends on this service"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(screen.getByRole("alert")).toHaveTextContent("A service cannot depend on itself");
    expect(createDependencyMock).not.toHaveBeenCalled();
  });

  it("submits source and target service ids once they differ", async () => {
    createDependencyMock.mockResolvedValue({ id: 1, workspaceId: 1, sourceId: 1, targetId: 2 });
    const onCreated = vi.fn();
    render(<CreateDependencyModal workspaceId={1} nodes={nodes} onClose={vi.fn()} onCreated={onCreated} />);

    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(createDependencyMock).toHaveBeenCalledWith({ workspaceId: 1, sourceServiceId: 1, targetServiceId: 2 });
  });
});
