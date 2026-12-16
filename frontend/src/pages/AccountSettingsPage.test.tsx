import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountSettingsPage } from "./AccountSettingsPage";
import { AUTH_TOKEN_STORAGE_KEY } from "../api/client";

const { changePasswordMock } = vi.hoisted(() => ({ changePasswordMock: vi.fn() }));

vi.mock("../api/auth", () => ({ changePassword: changePasswordMock }));

// localStorage isn't reset between tests by test/setup.ts (only the DOM is,
// via RTL's cleanup) -- clear it here so one test's stored token can't leak
// into the next one's assertions.
beforeEach(() => localStorage.clear());

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/account"]}>
      <Routes>
        <Route path="/account" element={<AccountSettingsPage />} />
        <Route path="/dashboard" element={<p>dashboard page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function fillForm(current: string, next: string, confirm: string) {
  fireEvent.change(screen.getByLabelText("Current password"), { target: { value: current } });
  fireEvent.change(screen.getByLabelText("New password"), { target: { value: next } });
  fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: confirm } });
}

describe("AccountSettingsPage -- change password", () => {
  it("rejects a mismatched confirmation without calling the API", () => {
    renderPage();
    fillForm("OldPassword1", "NewPassword1", "SomethingElse1");

    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    expect(screen.getByRole("alert")).toHaveTextContent("don't match");
    expect(changePasswordMock).not.toHaveBeenCalled();
  });

  it("submits, stores the fresh token, and shows a success message on success", async () => {
    changePasswordMock.mockResolvedValue({ token: "fresh-token", expiresAt: "2099-01-01" });
    renderPage();
    fillForm("OldPassword1", "NewPassword1", "NewPassword1");

    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    await waitFor(() =>
      expect(changePasswordMock).toHaveBeenCalledWith({ currentPassword: "OldPassword1", newPassword: "NewPassword1" }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Password changed");
    expect(localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)).toBe("fresh-token");
  });

  it("shows the backend's error message and does not stay signed out of this session on failure", async () => {
    changePasswordMock.mockRejectedValue({
      isAxiosError: true,
      response: { data: { error: { code: "UNAUTHORIZED", message: "Current password is incorrect" } } },
    });
    renderPage();
    fillForm("WrongPassword1", "NewPassword1", "NewPassword1");

    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Current password is incorrect");
    expect(localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("navigates back to the dashboard on Cancel", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("dashboard page")).toBeInTheDocument();
  });
});
