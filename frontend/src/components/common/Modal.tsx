import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

const FOCUSABLE_SELECTOR = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** "drawer" slides in from the right edge instead of a centered dialog --
   * the brief's "detail drawer slides over the map and never replaces it"
   * (docs/design/design-brief.md §4). Shares this component's focus-trap/
   * Escape/backdrop-click behavior rather than duplicating it. */
  variant?: "dialog" | "drawer";
}

// Hand-rolled instead of a library dialog (CLAUDE.md §20 lists shadcn/ui etc.
// as *potential* sources, not mandatory) -- small enough to own directly, and
// doing so is the actual accessibility exercise CLAUDE.md §9/§17 asks for:
// focus moves into the dialog on open, Tab/Shift+Tab cycle within it instead
// of escaping to the page behind it, Escape and a backdrop click both close
// it, and focus returns to whatever triggered it on close.
export function Modal({ title, onClose, children, variant = "dialog" }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    previouslyFocused.current = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    const firstFocusable = dialog?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
    firstFocusable?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab" || !dialog) {
        return;
      }
      const focusables = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => !el.hasAttribute("disabled"),
      );
      if (focusables.length === 0) {
        return;
      }
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previouslyFocused.current?.focus();
    };
  }, [onClose]);

  const isDrawer = variant === "drawer";

  return (
    <div
      className={
        isDrawer
          ? "fixed inset-0 z-50 flex justify-end bg-black/20"
          : "fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      }
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={
          isDrawer
            ? "h-full w-full max-w-sm overflow-y-auto rounded-l-panel bg-surface p-6 shadow-xl motion-safe:animate-[spidr-drawer-in_200ms_cubic-bezier(0.2,0.8,0.2,1)] sm:max-w-md"
            : "w-full max-w-md rounded-panel bg-surface p-6 shadow-xl motion-safe:animate-[spidr-modal-in_200ms_cubic-bezier(0.2,0.8,0.2,1)]"
        }
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id={titleId} className="text-lg font-semibold text-ink">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="flex h-9 w-9 items-center justify-center rounded-control text-slate transition-colors duration-150 hover:bg-paper hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
