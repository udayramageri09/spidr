import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ImportExportModal } from "./ImportExportModal";
import type { ImportPreviewResult } from "../../types/api";

const { previewImportMock, applyImportMock } = vi.hoisted(() => ({
  previewImportMock: vi.fn(),
  applyImportMock: vi.fn(),
}));

vi.mock("../../api/servicesAsCode", () => ({
  previewImport: previewImportMock,
  applyImport: applyImportMock,
  exportWorkspaceYaml: vi.fn(),
}));

const validPreview: ImportPreviewResult = {
  valid: true,
  errors: [],
  summary: { domainsToCreate: 1, domainsReused: 0, servicesToCreate: 2, dependenciesToCreate: 1 },
  preview: { domains: ["Core"], services: [], dependencies: [] },
};

const invalidPreview: ImportPreviewResult = {
  valid: false,
  errors: [{ line: 3, column: 5, message: "Duplicate dependency edge" }],
  summary: { domainsToCreate: 0, domainsReused: 0, servicesToCreate: 0, dependenciesToCreate: 0 },
  preview: { domains: [], services: [], dependencies: [] },
};

describe("ImportExportModal -- preview", () => {
  it("shows a plain summary and an Apply button for a valid preview", async () => {
    previewImportMock.mockResolvedValue(validPreview);
    render(<ImportExportModal workspaceId={1} onClose={vi.fn()} onImported={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText("...or paste YAML here"), { target: { value: "domains: []" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));

    await waitFor(() => expect(screen.getByText(/Valid --/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Apply" })).toBeInTheDocument();
  });

  it("shows a line-numbered error list for an invalid preview, with no Apply button", async () => {
    previewImportMock.mockResolvedValue(invalidPreview);
    render(<ImportExportModal workspaceId={1} onClose={vi.fn()} onImported={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText("...or paste YAML here"), { target: { value: "domains: []" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));

    await waitFor(() => expect(screen.getByText(/Line 3:5/)).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Apply" })).not.toBeInTheDocument();
  });

  it("applies a valid import and reports success to the caller", async () => {
    previewImportMock.mockResolvedValue(validPreview);
    applyImportMock.mockResolvedValue({ domainsCreated: 1, servicesCreated: 2, dependenciesCreated: 1 });
    const onImported = vi.fn();
    render(<ImportExportModal workspaceId={1} onClose={vi.fn()} onImported={onImported} />);

    fireEvent.change(screen.getByPlaceholderText("...or paste YAML here"), { target: { value: "domains: []" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    await screen.findByRole("button", { name: "Apply" });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(onImported).toHaveBeenCalled());
    expect(applyImportMock).toHaveBeenCalledWith(1, { format: "spidr-yaml", content: "domains: []" });
  });
});
