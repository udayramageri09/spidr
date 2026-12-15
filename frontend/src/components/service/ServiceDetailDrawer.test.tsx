import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ServiceDetailDrawer } from "./ServiceDetailDrawer";
import type { ActivityPage, GraphNode } from "../../types/api";

const { listActivityMock } = vi.hoisted(() => ({ listActivityMock: vi.fn() }));

vi.mock("../../api/activity", () => ({ listActivity: listActivityMock }));

const service: GraphNode = {
  id: 7,
  name: "Payment",
  domainId: 1,
  status: "ACTIVE",
  type: "API",
  tier: "CRITICAL",
  description: "Handles checkout.",
  onCallContact: "oncall@example.com",
  repoUrl: "https://github.com/example/payment",
};

const activityPage: ActivityPage = {
  entries: [
    { id: 1, actorId: 9, actorName: "Jane", action: "UPDATED", entityType: "SERVICE", entityId: 7, entityName: "Payment", createdAt: "2026-01-01T00:00:00.000Z" },
  ],
  nextBefore: null,
};

describe("ServiceDetailDrawer", () => {
  it("shows the service's metadata and fetches its own recent activity, filtered by entityId", async () => {
    listActivityMock.mockResolvedValue(activityPage);
    render(<ServiceDetailDrawer workspaceId={1} service={service} onClose={vi.fn()} />);

    expect(screen.getByText("Critical")).toBeInTheDocument();
    expect(screen.getByText("oncall@example.com")).toBeInTheDocument();
    expect(screen.getByText("Handles checkout.")).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText(/Payment was updated by Jane/)).toBeInTheDocument());
    expect(listActivityMock).toHaveBeenCalledWith(1, { entityType: "SERVICE", entityId: 7, limit: 5 });
  });
});
