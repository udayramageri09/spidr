import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WorkspaceActionBar } from "./WorkspaceActionBar";
import type { WorkspaceRole } from "../../types/api";

const noop = vi.fn();

function renderBar(roles: WorkspaceRole[]) {
  const result = render(<WorkspaceActionBar roles={roles} onRename={noop} onDelete={noop} onClone={noop} onInvites={noop} />);
  fireEvent.click(screen.getByRole("button", { name: "Workspace actions" }));
  return result;
}

// These assertions are a UX convenience only -- the backend's
// requireWorkspaceRole re-checks every one of these actions regardless of
// what renders here (see the component's own comment). The real security
// boundary is tested on the backend; this proves the UI matches it.
describe("WorkspaceActionBar -- role-gated rendering", () => {
  it("shows Rename and Delete to an OWNER", () => {
    renderBar(["OWNER"]);
    expect(screen.getByRole("menuitem", { name: /rename/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /delete/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /invite codes/i })).toBeInTheDocument();
  });

  it("hides Rename and Delete from a LEAD", () => {
    renderBar(["LEAD"]);
    expect(screen.queryByRole("menuitem", { name: /rename/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /delete/i })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /invite codes/i })).toBeInTheDocument();
  });

  it("hides Rename, Delete, and Invite codes from a plain DEVELOPER", () => {
    renderBar(["DEVELOPER"]);
    expect(screen.queryByRole("menuitem", { name: /rename/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /delete/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /invite codes/i })).not.toBeInTheDocument();
  });

  it("always shows Clone to personal, regardless of role", () => {
    renderBar(["DEVELOPER"]);
    expect(screen.getByRole("menuitem", { name: /clone to personal/i })).toBeInTheDocument();
  });

  it("shows both Rename/Delete and Invite codes for a PERSONAL-workspace owner, who is also its domain lead", () => {
    renderBar(["OWNER", "LEAD"]);
    expect(screen.getByRole("menuitem", { name: /rename/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /delete/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /invite codes/i })).toBeInTheDocument();
  });

  it("puts Delete last in the menu", () => {
    renderBar(["OWNER"]);
    const labels = screen.getAllByRole("menuitem").map((el) => el.textContent);
    expect(labels[labels.length - 1]).toMatch(/delete/i);
  });
});
