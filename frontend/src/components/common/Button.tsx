import { forwardRef, type ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "danger" | "ghost";

// Disabled uses its own flat, desaturated fill rather than just fading the
// variant's own colour -- a dimmed accent/border can still read as "a duller
// version of the real button"; a disabled button should read as inert at a
// glance, not as low-contrast text (design-brief.md second-pass request #4).
const VARIANT_CLASS: Record<Variant, string> = {
  // --color-accent is a fixed token (same #16202c in both themes, see below)
  // -- fine for *text* contrast against it (white text stays ~16.5:1), but as
  // a *fill* it measures only ~1.08:1 against dark mode's own Paper
  // background (#121821) and ~1.03:1 against Surface (#1a222d): WCAG 1.4.11
  // non-text contrast needs >=3:1 for a UI component's boundary, and a
  // near-black button on a near-black page is close to invisible. Dark mode
  // swaps to the theme's own Ink/Paper pair instead (already flipped to
  // light-on-dark under `.dark`, see index.css) -- a light fill with dark
  // text that measures ~15.1:1 against Paper and ~13.6:1 against Surface.
  primary:
    "bg-accent text-white hover:bg-accent/85 dark:bg-ink dark:text-paper dark:hover:bg-ink/85 disabled:bg-slate-300 disabled:text-slate-500 disabled:dark:bg-slate-700 disabled:dark:text-slate-400",
  secondary: "border border-rule text-ink hover:bg-paper disabled:border-rule disabled:bg-slate-100 disabled:text-slate-400 disabled:dark:bg-slate-800",
  danger: "bg-disruption text-white hover:bg-disruption/90 disabled:bg-slate-300 disabled:text-slate-500 disabled:dark:bg-slate-700 disabled:dark:text-slate-400",
  ghost: "text-slate hover:bg-paper hover:text-ink disabled:text-slate-400",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  isLoading?: boolean;
}

// One button component, one consistent set of states (hover, disabled,
// visible keyboard focus) -- CLAUDE.md §9's "consistent button behavior,"
// instead of every modal/panel hand-rolling its own className string. Press
// feedback (scale 0.97, 100ms) is design-brief.md §5.1's "all buttons" rule;
// min-h-11 keeps every primary control at the ≥44px hit-target the brief's
// §1.1 "Generous space" principle asks for. Pill-shaped (rounded-pill) per
// the brief's button shape; white text on --color-accent is a fixed-token
// pairing (not theme-swapped) with a ~16.5:1 contrast ratio in both themes --
// far past WCAG AA's 4.5:1 and AAA's 7:1 for normal text.
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", isLoading, disabled, className = "", children, title, ...rest },
  ref,
) {
  // A visible tooltip, not just an aria-label, on every button -- essential
  // for an icon-only one (no visible text to fall back on), and harmless on
  // a labelled one. Defaults to the aria-label so most call sites don't need
  // to say the same thing twice (second-pass request #7).
  const resolvedTitle = title ?? rest["aria-label"];

  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled || isLoading}
      title={resolvedTitle}
      className={`inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-pill px-4 py-1.5 text-sm font-medium transition-colors duration-150 ease-[cubic-bezier(0.2,0.8,0.2,1)] active:scale-[0.97] disabled:cursor-not-allowed disabled:active:scale-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${VARIANT_CLASS[variant]} ${className}`}
      {...rest}
    >
      {isLoading && (
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {children}
    </button>
  );
});
