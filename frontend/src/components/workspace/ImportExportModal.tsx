import { useRef, useState, type ChangeEvent } from "react";
import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import { applyImport, exportWorkspaceYaml, previewImport } from "../../api/servicesAsCode";
import { getApiErrorMessage } from "../../lib/apiError";
import { downloadFile } from "../../utils/downloadFile";
import type { ImportPreviewResult } from "../../types/api";

interface ImportExportModalProps {
  workspaceId: number;
  onClose: () => void;
  onImported: () => void;
}

type PreviewState = { status: "idle" } | { status: "loading" } | { status: "error"; message: string } | { status: "loaded"; result: ImportPreviewResult };

// One modal for both directions: paste/upload a services-as-code YAML (or a
// docker-compose.yml) and preview -> apply it, or export the current
// workspace back out to YAML. Preview never writes (backend decision B20);
// apply re-validates from scratch, so a stale preview can never be trusted
// into a write here either.
export function ImportExportModal({ workspaceId, onClose, onImported }: ImportExportModalProps) {
  const [content, setContent] = useState("");
  const [format, setFormat] = useState<"spidr-yaml" | "docker-compose">("spidr-yaml");
  const [previewState, setPreviewState] = useState<PreviewState>({ status: "idle" });
  const [isApplying, setIsApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFileChosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    file.text().then(setContent).catch(() => undefined);
  }

  function handlePreview() {
    if (!content.trim()) return;
    setPreviewState({ status: "loading" });
    setApplyError(null);
    previewImport(workspaceId, { format, content })
      .then((result) => setPreviewState({ status: "loaded", result }))
      .catch((err: unknown) => setPreviewState({ status: "error", message: getApiErrorMessage(err, "Could not preview this file") }));
  }

  function handleApply() {
    setIsApplying(true);
    setApplyError(null);
    applyImport(workspaceId, { format, content })
      .then(() => onImported())
      .catch((err: unknown) => setApplyError(getApiErrorMessage(err, "Could not apply this import")))
      .finally(() => setIsApplying(false));
  }

  function handleExport() {
    setIsExporting(true);
    exportWorkspaceYaml(workspaceId)
      .then((yaml) => downloadFile("workspace-export.yaml", yaml, "application/x-yaml"))
      .catch(() => undefined)
      .finally(() => setIsExporting(false));
  }

  return (
    <Modal title="Import / export services-as-code" onClose={onClose}>
      <div className="space-y-4 text-sm">
        <div>
          <h3 className="font-medium text-slate-900">Export</h3>
          <p className="mt-1 text-slate-600">Download this workspace's domains, services and dependencies as YAML.</p>
          <Button variant="secondary" className="mt-2" onClick={handleExport} isLoading={isExporting}>
            Export as YAML
          </Button>
        </div>

        <div className="border-t border-slate-200 pt-4">
          <h3 className="font-medium text-slate-900">Import</h3>
          <div className="mt-2 flex items-center gap-3">
            <label className="flex items-center gap-2 text-slate-700">
              <input type="radio" checked={format === "spidr-yaml"} onChange={() => setFormat("spidr-yaml")} />
              SPIDR YAML
            </label>
            <label className="flex items-center gap-2 text-slate-700">
              <input type="radio" checked={format === "docker-compose"} onChange={() => setFormat("docker-compose")} />
              docker-compose.yml
            </label>
          </div>
          <input ref={fileInputRef} type="file" accept=".yaml,.yml" onChange={handleFileChosen} className="mt-2 text-xs" aria-label="Upload a YAML file" />
          <textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            rows={6}
            placeholder="...or paste YAML here"
            className="mt-2 w-full rounded border border-slate-300 p-2 font-mono text-xs"
          />
          <Button variant="secondary" className="mt-2" onClick={handlePreview} isLoading={previewState.status === "loading"} disabled={!content.trim()}>
            Preview
          </Button>

          {previewState.status === "error" && (
            <p role="alert" className="mt-2 text-red-600">
              {previewState.message}
            </p>
          )}

          {previewState.status === "loaded" && (
            <div className="mt-3 rounded border border-slate-200 p-3">
              {previewState.result.valid ? (
                <>
                  <p className="text-emerald-700">
                    Valid -- {previewState.result.summary.domainsToCreate} domain(s) to create,{" "}
                    {previewState.result.summary.domainsReused} reused, {previewState.result.summary.servicesToCreate} service(s),{" "}
                    {previewState.result.summary.dependenciesToCreate} dependenc{previewState.result.summary.dependenciesToCreate === 1 ? "y" : "ies"}.
                  </p>
                  <Button variant="primary" className="mt-2" onClick={handleApply} isLoading={isApplying}>
                    Apply
                  </Button>
                </>
              ) : (
                <ul className="space-y-1 text-red-600">
                  {previewState.result.errors.map((error, index) => (
                    <li key={index}>
                      Line {error.line}:{error.column} -- {error.message}
                    </li>
                  ))}
                </ul>
              )}
              {applyError && (
                <p role="alert" className="mt-2 text-red-600">
                  {applyError}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
