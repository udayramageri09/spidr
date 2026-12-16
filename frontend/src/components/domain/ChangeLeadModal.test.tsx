import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChangeLeadModal } from "./ChangeLeadModal";
import type { WorkspaceMember } from "../../types/api";

const { listMembersMock, changeDomainLeadMock } = vi.hoisted(() => ({
  listMembersMock: vi.fn(),
  changeDomainLeadMock: vi.fn(),
}));

vi.mock("../../api/membership", () => ({ listMembers: listMembersMock, removeMember: vi.fn(), joinWorkspace: vi.fn() }));
vi.mock("../../api/domains", () => ({ changeDomainLead: changeDomainLeadMock }));

const members: WorkspaceMember[] = [
  { id: 1, userId: 42, domainId: 1, role: "DEVELOPER", joinedAt: "2026-01-01" },
  { id: 2, userId: 43, domainId: 1, role: "DEVELOPER", joinedAt: "2026-01-02" },
];

describe("ChangeLeadModal", () => {
  it("disables the confirm button until a candidate is selected, then submits the chosen userId", async () => {
    listMembersMock.mockResolvedValue(members);
    changeDomainLeadMock.mockResolvedValue({ id: 1, name: "Payments", leadUserId: 43 });
    const onChanged = vi.fn();

    render(<ChangeLeadModal workspaceId={1} domainId={1} domainName="Payments" onClose={vi.fn()} onChanged={onChanged} />);

    await screen.findByLabelText("User #42");
    expect(screen.getByRole("button", { name: "Change lead" })).toBeDisabled();

    fireEvent.click(screen.getByLabelText("User #43"));
    expect(screen.getByRole("button", { name: "Change lead" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Change lead" }));

    await waitFor(() => expect(changeDomainLeadMock).toHaveBeenCalledWith(1, 43));
    expect(onChanged).toHaveBeenCalled();
  });

  it("shows an empty state when the domain has no developer members yet", async () => {
    listMembersMock.mockResolvedValue([]);

    render(<ChangeLeadModal workspaceId={1} domainId={1} domainName="Payments" onClose={vi.fn()} onChanged={vi.fn()} />);

    expect(await screen.findByText(/no developers have joined this domain/i)).toBeInTheDocument();
  });

  it("shows the backend's error message and does not call onChanged when the request fails", async () => {
    listMembersMock.mockResolvedValue(members);
    changeDomainLeadMock.mockRejectedValue({
      isAxiosError: true,
      response: { data: { error: { code: "CONFLICT", message: "This user is already the lead of this domain" } } },
    });
    const onChanged = vi.fn();

    render(<ChangeLeadModal workspaceId={1} domainId={1} domainName="Payments" onClose={vi.fn()} onChanged={onChanged} />);

    fireEvent.click(await screen.findByLabelText("User #42"));
    fireEvent.click(screen.getByRole("button", { name: "Change lead" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("already the lead");
    expect(onChanged).not.toHaveBeenCalled();
  });
});
