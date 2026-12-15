import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { LandingPage } from "./LandingPage";
import { AUTH_TOKEN_STORAGE_KEY } from "../api/client";

const { createDemoSessionMock } = vi.hoisted(() => ({ createDemoSessionMock: vi.fn() }));

vi.mock("../api/demo", () => ({ createDemoSession: createDemoSessionMock }));

function renderLandingPage() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/workspaces/:id" element={<p>workspace page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("LandingPage -- try the demo", () => {
  it("starts a demo session, stores the token, and navigates to the new workspace", async () => {
    createDemoSessionMock.mockResolvedValue({ token: "demo-token", expiresAt: "2099-01-01", workspaceId: 42, template: "ecommerce" });
    renderLandingPage();

    fireEvent.click(screen.getByRole("button", { name: "Try the demo" }));

    await waitFor(() => expect(screen.getByText("workspace page")).toBeInTheDocument());
    expect(localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)).toBe("demo-token");
  });

  it("shows an error and does not navigate if starting a demo session fails", async () => {
    createDemoSessionMock.mockRejectedValue(new Error("network error"));
    renderLandingPage();

    fireEvent.click(screen.getByRole("button", { name: "Try the demo" }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.queryByText("workspace page")).not.toBeInTheDocument();
  });
});
