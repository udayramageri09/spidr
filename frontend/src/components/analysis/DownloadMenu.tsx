import { Download } from "lucide-react";
import { Button } from "../common/Button";
import type { ExportFormat } from "../../types/api";

interface DownloadMenuProps {
  onDownload: (format: ExportFormat) => void;
  downloadingFormat: ExportFormat | null;
  printHref: string;
}

// A plain row of actions rather than a popover menu -- there's no existing
// popover/dropdown primitive in this codebase to build on, and four buttons
// don't need one. PDF opens the print-optimised view in a new tab (decision:
// browser print, not a backend PDF library) instead of calling onDownload.
export function DownloadMenu({ onDownload, downloadingFormat, printHref }: DownloadMenuProps) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Download report">
      <span className="flex items-center gap-1 text-xs font-medium text-slate-500">
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Download
      </span>
      <Button variant="secondary" onClick={() => onDownload("markdown")} isLoading={downloadingFormat === "markdown"}>
        Markdown
      </Button>
      <Button variant="secondary" onClick={() => onDownload("json")} isLoading={downloadingFormat === "json"}>
        JSON
      </Button>
      <Button variant="secondary" onClick={() => onDownload("csv")} isLoading={downloadingFormat === "csv"}>
        CSV
      </Button>
      <a href={printHref} target="_blank" rel="noopener noreferrer">
        <Button variant="secondary">PDF (print view)</Button>
      </a>
    </div>
  );
}
