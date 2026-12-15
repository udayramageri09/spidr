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

// The literal edge direction, unreversed: adjacency.get(source) = the
// services `source` depends on. Used by algorithms that care about the
// dependency relationship itself rather than "who is impacted by a failure"
// (10-analysis-spec.md §1) -- cycle detection, the condensation DAG, and the
// path finder all walk this, not the reverse adjacency above.
export function buildForwardAdjacency(edges: DependencyEdge[]): Map<ServiceId, ServiceId[]> {
  const forward = new Map<ServiceId, ServiceId[]>();
  for (const { source, target } of edges) {
    if (!forward.has(source)) forward.set(source, []);
    forward.get(source)!.push(target);
  }
  return forward;
}

// An undirected view: both directions, used by bounded-neighborhood ("focus
// mode") traversal, which wants "how far away is this service, regardless of
// which way the arrow points" rather than either reverse or forward alone.
export function buildUndirectedAdjacency(edges: DependencyEdge[]): Map<ServiceId, ServiceId[]> {
  const undirected = new Map<ServiceId, ServiceId[]>();
  const add = (a: ServiceId, b: ServiceId): void => {
    if (!undirected.has(a)) undirected.set(a, []);
    undirected.get(a)!.push(b);
  };
  for (const { source, target } of edges) {
    add(source, target);
    add(target, source);
  }
  return undirected;
}
