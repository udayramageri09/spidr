import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WorkspaceActionBar } from "./WorkspaceActionBar";
import type { WorkspaceRole } from "../../types/api";

const noop = vi.fn();

function renderBar(roles: WorkspaceRole[]) {
  return render(<WorkspaceActionBar roles={roles} onRename={noop} onDelete={noop} onClone={noop} onInvites={noop} />);
}

// These assertions are a UX convenience only -- the backend's
// requireWorkspaceRole re-checks every one of these actions regardless of
// what renders here (see the component's own comment). The real security
// boundary is tested on the backend; this proves the UI matches it.
describe("WorkspaceActionBar -- role-gated rendering", () => {
  it("shows Rename and Delete to an OWNER", () => {
    renderBar(["OWNER"]);
    expect(screen.getByRole("button", { name: /rename/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /delete/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /invite codes/i })).toBeInTheDocument();
  });

  it("hides Rename and Delete from a LEAD", () => {
    renderBar(["LEAD"]);
    expect(screen.queryByRole("button", { name: /rename/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /invite codes/i })).toBeInTheDocument();
  });

  it("hides Rename, Delete, and Invite codes from a plain DEVELOPER", () => {
    renderBar(["DEVELOPER"]);
    expect(screen.queryByRole("button", { name: /rename/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /invite codes/i })).not.toBeInTheDocument();
  });

  it("always shows Clone to personal, regardless of role", () => {
    renderBar(["DEVELOPER"]);
    expect(screen.getByRole("button", { name: /clone to personal/i })).toBeInTheDocument();
  });

  it("shows both Rename/Delete and Invite codes for a PERSONAL-workspace owner, who is also its domain lead", () => {
    renderBar(["OWNER", "LEAD"]);
    expect(screen.getByRole("button", { name: /rename/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /delete/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /invite codes/i })).toBeInTheDocument();
  });
});
