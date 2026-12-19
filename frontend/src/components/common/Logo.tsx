import { useTheme } from "../../lib/theme";

interface LogoProps {
  size?: number;
  withWordmark?: boolean;
  className?: string;
}

// Mark swaps file by theme (light/dark background variants, brief §8); the
// wordmark is real text, not baked into the SVG, so it inherits the page's
// own font/colour tokens and stays selectable/screen-reader-friendly.
export function Logo({ size = 28, withWordmark = true, className = "" }: LogoProps) {
  const { isDark } = useTheme();
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <img
        src={isDark ? "/spidr-mark-dark.svg" : "/spidr-mark.svg"}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        style={{ minWidth: size }}
      />
      {withWordmark && <span className="text-lg font-extrabold tracking-tight text-ink">SPIDR</span>}
    </span>
  );
}
