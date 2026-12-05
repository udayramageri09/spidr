import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog";

// Regression test: ConfirmDialog used to show axios's generic
// "Request failed with status code 409" instead of the backend's actual
// error.message (e.g. "Delete the services in this domain first") --
// getApiErrorMessage is the one place that unwraps the real envelope.
describe("ConfirmDialog -- error display", () => {
  it("shows the backend's error.message on a 409 conflict, not the generic axios message", async () => {
    const onConfirm = vi.fn().mockRejectedValue({
      isAxiosError: true,
      message: "Request failed with status code 409",
      response: {
        status: 409,
        data: { error: { code: "CONFLICT", message: "Delete the services in this domain first" } },
      },
    });

    render(<ConfirmDialog title="Delete domain" message="Are you sure?" onConfirm={onConfirm} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Delete the services in this domain first");
    expect(alert).not.toHaveTextContent("Request failed with status code 409");
  });

  it("falls back to a generic message when the error has no backend envelope", async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error("network down"));

    render(<ConfirmDialog title="Delete domain" message="Are you sure?" onConfirm={onConfirm} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
  });
});
