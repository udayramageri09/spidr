import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DomainsPanel } from "./DomainsPanel";
import type { DomainsListResponse, GraphNode, WorkspaceRole } from "../../types/api";

const domains: DomainsListResponse = {
  mine: [{ id: 1, name: "Payments", leadUserId: 10 }],
  others: [{ id: 2, name: "Shipping", leadUserId: 20 }],
};

const nodes: GraphNode[] = [
  { id: 100, name: "payments-api", domainId: 1, status: "ACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
  { id: 200, name: "shipping-api", domainId: 2, status: "ACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
];

function renderPanel(roles: WorkspaceRole[]) {
  return render(<DomainsPanel workspaceId={1} roles={roles} domains={domains} nodes={nodes} onChanged={vi.fn()} />);
}

// Domain rename/add-service are enforced server-side as "lead of THIS
// domain" with no owner override (backend/src/modules/domains/routes.ts);
// delete allows an owner override. These assertions mirror that split.
describe("DomainsPanel -- role-gated rendering", () => {
  it("shows Rename, Change lead, Add service, and Delete for a domain the caller leads", () => {
    renderPanel(["LEAD"]);
    const payments = within(screen.getByRole("group", { name: "Actions for domain Payments" }));
    expect(payments.getByLabelText("Rename domain Payments")).toBeInTheDocument();
    expect(payments.getByLabelText("Change lead of domain Payments")).toBeInTheDocument();
    expect(payments.getByLabelText("Add service to domain Payments")).toBeInTheDocument();
    expect(payments.getByLabelText("Delete domain Payments")).toBeInTheDocument();
  });

  it("hides Rename, Change lead, Add service, and Delete for a domain the caller does not lead and does not own", () => {
    renderPanel(["LEAD"]);
    const shipping = within(screen.getByRole("group", { name: "Actions for domain Shipping" }));
    expect(shipping.queryByLabelText("Rename domain Shipping")).not.toBeInTheDocument();
    expect(shipping.queryByLabelText("Change lead of domain Shipping")).not.toBeInTheDocument();
    expect(shipping.queryByLabelText("Add service to domain Shipping")).not.toBeInTheDocument();
    expect(shipping.queryByLabelText("Delete domain Shipping")).not.toBeInTheDocument();
  });

  it("shows Delete (but not Rename, Change lead, or Add service) on another lead's domain when the caller is the workspace OWNER", () => {
    renderPanel(["OWNER"]);
    const shipping = within(screen.getByRole("group", { name: "Actions for domain Shipping" }));
    expect(shipping.getByLabelText("Delete domain Shipping")).toBeInTheDocument();
    expect(shipping.queryByLabelText("Rename domain Shipping")).not.toBeInTheDocument();
    expect(shipping.queryByLabelText("Change lead of domain Shipping")).not.toBeInTheDocument();
    expect(shipping.queryByLabelText("Add service to domain Shipping")).not.toBeInTheDocument();
  });

  it("hides the members view from a caller who leads no domain in this workspace", () => {
    renderPanel(["OWNER"]);
    expect(screen.queryByLabelText(/view members of domain/i)).not.toBeInTheDocument();
  });

  it("shows the members view on every domain for a caller who leads at least one domain", () => {
    renderPanel(["LEAD"]);
    expect(screen.getByLabelText("View members of domain Payments")).toBeInTheDocument();
    expect(screen.getByLabelText("View members of domain Shipping")).toBeInTheDocument();
  });
});
