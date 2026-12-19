import { useEffect, useState } from "react";

// Shared timing/easing so every animated surface (incident ripple, root-cause
// reveal, what-if before/after) moves at the same pace instead of each
// component picking its own numbers (CLAUDE.md §9's "consistent component
// behavior," applied to motion specifically per this change's requirement).
// One signature easing, design-brief.md §5.1: fast start, soft landing.
// Exported both as the array form `motion` wants and the CSS string form
// Tailwind arbitrary values / plain `transition` properties want, so there's
// exactly one place the curve's four numbers are typed out.
export const EASE_SPIDR = [0.2, 0.8, 0.2, 1] as const;
export const EASE_SPIDR_CSS = "cubic-bezier(0.2, 0.8, 0.2, 1)";

// Brief §5.1's duration scale, named by what each is for rather than by
// milliseconds, so a call site reads as a decision ("this is a drawer") and
// not a magic number.
export const DURATION = {
  colorMs: 150,
  liftMs: 200,
  drawerMs: 200,
  entranceMs: 500,
} as const;

export const MOTION_DURATION_S = DURATION.liftMs / 1000;
export const MOTION_EASE = EASE_SPIDR;
export const STAGE_DELAY_MS = 250; // gap between each hop's reveal in the incident ripple (brief §5)
export const LIST_STAGGER_S = 0.08; // gap between each item in a staggered list (root causes, recommendations)

export const fadeInUp = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: DURATION.entranceMs / 1000, ease: MOTION_EASE },
};

// Brief §5.1 "hover lift": only on things that are clickable.
export const hoverLift = {
  whileHover: { y: -2 },
  whileTap: { scale: 0.97 },
  transition: { duration: DURATION.liftMs / 1000, ease: MOTION_EASE },
};

// Every graph-wide animation (the ripple's own staging) and every list/panel
// reveal checks this first. The graph canvas itself never runs continuous
// per-frame motion regardless (see frontend/README-less note in
// GraphCanvas.tsx / buildFlowGraph.ts: hop reveal is CSS-transition-driven,
// not motion-value-tracked, specifically so it stays cheap at 100+ nodes) --
// this hook only controls whether reveals are staged over time or shown all
// at once, for both the graph's staged CSS classes and motion's own list/panel
// animations.
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handler = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener("change", handler);
    return () => query.removeEventListener("change", handler);
  }, []);

  return reduced;
}
