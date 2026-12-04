import type { DependencyEdge, ServiceId } from "./types";

// The one-line conceptual fix for the original project's bug
// (05-algorithm-spec.md §3): the original built graph.get(source).push(target)
// (forward) and traversed forward from the root; this builds
// reverse.get(target).push(source) instead, so traversing it from the root
// below reaches every service that transitively depends on the root.
export function buildReverseAdjacency(edges: DependencyEdge[]): Map<ServiceId, ServiceId[]> {
  const reverse = new Map<ServiceId, ServiceId[]>();
  for (const { source, target } of edges) {
    // target is depended on BY source, so from target's perspective, source is a dependent
    if (!reverse.has(target)) reverse.set(target, []);
    reverse.get(target)!.push(source);
  }
  return reverse;
}
