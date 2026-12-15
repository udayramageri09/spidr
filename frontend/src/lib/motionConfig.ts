import { useEffect, useState } from "react";

// Shared timing/easing so every animated surface (incident ripple, root-cause
// reveal, what-if before/after) moves at the same pace instead of each
// component picking its own numbers (CLAUDE.md §9's "consistent component
// behavior," applied to motion specifically per this change's requirement).
export const MOTION_DURATION_S = 0.3;
export const MOTION_EASE = [0.22, 1, 0.36, 1] as const; // "easeOutExpo"-ish, no overshoot
export const STAGE_DELAY_MS = 220; // gap between each hop's reveal in the incident ripple
export const LIST_STAGGER_S = 0.08; // gap between each item in a staggered list (root causes, recommendations)

export const fadeInUp = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: MOTION_DURATION_S, ease: MOTION_EASE },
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
