import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { UploadCloud } from "lucide-react";
import { Button } from "../common/Button";
import { applyImport, exportWorkspaceYaml, previewImport } from "../../api/servicesAsCode";
import { getApiErrorMessage } from "../../lib/apiError";
import { downloadFile } from "../../utils/downloadFile";
import { countWord } from "../../utils/pluralize";
import type { ImportPreviewResult } from "../../types/api";

interface ImportExportPanelProps {
  workspaceId: number;
  onImported: () => void;
}

type PreviewState = { status: "idle" } | { status: "loading" } | { status: "error"; message: string } | { status: "loaded"; result: ImportPreviewResult };

// Both directions, one panel: paste/upload a services-as-code YAML (or a
// docker-compose.yml) and preview -> apply it, or export the current
// workspace back out to YAML. Preview never writes (backend decision B20);
// apply re-validates from scratch, so a stale preview can never be trusted
// into a write here either. A standalone rail destination (ImportPage), not
// a modal -- design-brief.md §4 lists Import alongside Map/Incident/Health as
// one of the four views, not a dialog on top of one of them (decision B29).
export function ImportExportPanel({ workspaceId, onImported }: ImportExportPanelProps) {
  const [content, setContent] = useState("");
  const [format, setFormat] = useState<"spidr-yaml" | "docker-compose">("spidr-yaml");
  const [previewState, setPreviewState] = useState<PreviewState>({ status: "idle" });
  const [isApplying, setIsApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function loadFile(file: File) {
    file.text().then(setContent).catch(() => undefined);
  }

  function handleFileChosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) loadFile(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDraggingOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) loadFile(file);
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
    <div className="grid gap-6 lg:grid-cols-2">
      <section aria-label="Export" className="h-fit rounded-panel border border-rule bg-surface p-4 text-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink">Export</h2>
            <p className="mt-1 text-slate">Domains, services and dependencies as YAML.</p>
          </div>
          <Button variant="secondary" onClick={handleExport} isLoading={isExporting}>
            Export as YAML
          </Button>
        </div>
      </section>

      <section aria-label="Import" className="rounded-panel border border-rule bg-surface p-4 text-sm">
        <h2 className="text-base font-semibold text-ink">Import services</h2>
        <div className="mt-2 flex items-center gap-3">
          <label className="flex items-center gap-2 text-ink">
            <input type="radio" checked={format === "spidr-yaml"} onChange={() => setFormat("spidr-yaml")} />
            SPIDR YAML
          </label>
          <label className="flex items-center gap-2 text-ink">
            <input type="radio" checked={format === "docker-compose"} onChange={() => setFormat("docker-compose")} />
            docker-compose.yml
          </label>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={handleDrop}
          aria-label="Drop a YAML file here, or click to browse"
          className={`mt-2 flex cursor-pointer flex-col items-center gap-1 rounded-control border-2 border-dashed p-4 text-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
            isDraggingOver ? "border-ink bg-ink/5" : "border-rule hover:border-slate"
          }`}
        >
          <UploadCloud className="h-5 w-5 text-slate" aria-hidden="true" />
          <p className="text-ink">Drag and drop a YAML file here, or click to browse</p>
          <p className="text-xs text-slate">.yaml or .yml</p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".yaml,.yml"
          onChange={handleFileChosen}
          className="sr-only"
          aria-label="Upload a YAML file"
        />
        <textarea
          value={content}
          onChange={(event) => setContent(event.target.value)}
          rows={6}
          placeholder="...or paste YAML here"
          className="mt-2 w-full rounded-control border border-rule bg-surface p-2 font-mono text-xs text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        />
        <Button variant="secondary" className="mt-2" onClick={handlePreview} isLoading={previewState.status === "loading"} disabled={!content.trim()}>
          Preview
        </Button>

        {previewState.status === "error" && (
          <p role="alert" className="mt-2 text-alert">
            {previewState.message}
          </p>
        )}

        {previewState.status === "loaded" && (
          <div className="mt-3 rounded-control border border-rule p-3">
            {previewState.result.valid ? (
              <>
                <p className="text-emerald-700">
                  Valid — {countWord(previewState.result.summary.domainsToCreate, "domain")} to create,{" "}
                  {previewState.result.summary.domainsReused} reused, {countWord(previewState.result.summary.servicesToCreate, "service")},{" "}
                  {countWord(previewState.result.summary.dependenciesToCreate, "dependency", "dependencies")}.
                </p>
                <Button variant="primary" className="mt-2" onClick={handleApply} isLoading={isApplying}>
                  Apply
                </Button>
              </>
            ) : (
              <ul className="space-y-1 text-alert">
                {previewState.result.errors.map((error, index) => (
                  <li key={index}>
                    Line {error.line}:{error.column} — {error.message}
                  </li>
                ))}
              </ul>
            )}
            {applyError && (
              <p role="alert" className="mt-2 text-alert">
                {applyError}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
