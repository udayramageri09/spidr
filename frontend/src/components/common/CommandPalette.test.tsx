import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPalette } from "./CommandPalette";
import { setToken, clearToken } from "../../lib/session";
import { setThemePreference } from "../../lib/theme";

const { listMyWorkspacesMock } = vi.hoisted(() => ({ listMyWorkspacesMock: vi.fn() }));
vi.mock("../../api/workspaces", () => ({ listMyWorkspaces: listMyWorkspacesMock }));

function renderPalette() {
  return render(
    <MemoryRouter>
      <CommandPalette />
    </MemoryRouter>,
  );
}

describe("CommandPalette", () => {
  beforeEach(() => {
    clearToken();
    localStorage.removeItem("spidr-theme");
    setThemePreference("light");
    listMyWorkspacesMock.mockResolvedValue({ personal: [], team: [] });
  });

  it("is closed until Ctrl/Cmd+K is pressed, then opens with a search field", () => {
    renderPalette();
    expect(screen.queryByRole("dialog", { name: "Command palette" })).not.toBeInTheDocument();

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });

    expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();
    expect(screen.getByLabelText("Command palette search")).toHaveFocus();
  });

  it("closes on Escape", () => {
    renderPalette();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog", { name: "Command palette" })).not.toBeInTheDocument();
  });

  it("only offers 'Go to dashboard' once signed in", async () => {
    renderPalette();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(screen.queryByText("Go to dashboard")).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });

    setToken("a-token");
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await waitFor(() => expect(screen.getByText("Go to dashboard")).toBeInTheDocument());
  });

  it("toggles the theme and closes when its command is run", () => {
    renderPalette();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });

    fireEvent.click(screen.getByText("Switch to dark mode"));

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(screen.queryByRole("dialog", { name: "Command palette" })).not.toBeInTheDocument();
  });

  it("filters commands by the typed query", () => {
    renderPalette();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });

    fireEvent.change(screen.getByLabelText("Command palette search"), { target: { value: "zzz-no-match" } });

    expect(screen.getByText("No matches.")).toBeInTheDocument();
  });
});
