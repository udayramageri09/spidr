import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download } from "lucide-react";
import { Button } from "../common/Button";
import type { ExportFormat } from "../../types/api";

interface DownloadMenuProps {
  onDownload: (format: ExportFormat) => void;
  downloadingFormat: ExportFormat | null;
  printHref: string;
}

const MENU_ITEMS: Array<{ format: ExportFormat; label: string }> = [
  { format: "markdown", label: "Markdown" },
  { format: "json", label: "JSON" },
  { format: "csv", label: "CSV" },
];

// A single "Download report" menu, not four separate buttons -- the panel
// closes on outside click, Escape, or after a choice, and is reachable
// entirely from the keyboard (button opens on Enter/Space, arrow keys move
// through the items, Escape returns focus to the trigger).
export function DownloadMenu({ onDownload, downloadingFormat, printHref }: DownloadMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | HTMLAnchorElement | null>>([]);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setIsOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const items = itemRefs.current.filter((el): el is HTMLButtonElement | HTMLAnchorElement => el != null);
        const currentIndex = items.findIndex((el) => el === document.activeElement);
        const delta = event.key === "ArrowDown" ? 1 : -1;
        const nextIndex = (currentIndex + delta + items.length) % items.length;
        items[nextIndex]?.focus();
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    itemRefs.current[0]?.focus();
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative">
      <Button ref={triggerRef} variant="secondary" onClick={() => setIsOpen((open) => !open)} aria-haspopup="menu" aria-expanded={isOpen}>
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Download report
        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Download report as"
          className="absolute right-0 z-20 mt-1 w-48 rounded-panel border border-rule bg-surface p-1 shadow-lg"
        >
          {MENU_ITEMS.map((item, index) => (
            <button
              key={item.format}
              ref={(el) => {
                itemRefs.current[index] = el;
              }}
              role="menuitem"
              type="button"
              disabled={downloadingFormat === item.format}
              onClick={() => {
                onDownload(item.format);
                setIsOpen(false);
              }}
              className="block w-full rounded-control px-3 py-1.5 text-left text-sm text-ink hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50"
            >
              {downloadingFormat === item.format ? "Downloading…" : item.label}
            </button>
          ))}
          <a
            ref={(el) => {
              itemRefs.current[MENU_ITEMS.length] = el;
            }}
            role="menuitem"
            href={printHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setIsOpen(false)}
            className="block w-full rounded-control px-3 py-1.5 text-left text-sm text-ink hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            PDF (print view)
          </a>
        </div>
      )}
    </div>
  );
}
