import { findStronglyConnectedComponents } from "./scc";
import type {
  CondensationEdge,
  CondensationNode,
  DependencyEdge,
  LongestChainResult,
  ServiceId,
  StronglyConnectedComponent,
} from "./types";

// Contracts every SCC down to a single node ("condensation" -- 10-analysis-
// spec.md §4/§5): every edge between two DIFFERENT components becomes one
// condensation edge (deduplicated); every edge within the SAME component
// (the cycle's own internal edges) disappears, because collapsing a cycle to
// a point is exactly what makes the result a DAG -- a condensation graph is
// always acyclic, which is what makes "longest path" well-defined on it in
// the first place (a cyclic graph has no longest path at all, since you
// could loop forever).
export function buildCondensation(
  components: StronglyConnectedComponent[],
  edges: DependencyEdge[],
): { nodes: CondensationNode[]; edges: CondensationEdge[] } {
  const componentIndexOf = new Map<ServiceId, number>();
  components.forEach((component, index) => {
    for (const member of component.members) componentIndexOf.set(member, index);
  });

  const nodes: CondensationNode[] = components.map((component, index) => ({ componentIndex: index, members: component.members }));

  const seen = new Set<string>();
  const condensationEdges: CondensationEdge[] = [];
  for (const { source, target } of edges) {
    const sourceComponent = componentIndexOf.get(source);
    const targetComponent = componentIndexOf.get(target);
    if (sourceComponent === undefined || targetComponent === undefined || sourceComponent === targetComponent) continue;
    const key = `${sourceComponent}->${targetComponent}`;
    if (seen.has(key)) continue;
    seen.add(key);
    condensationEdges.push({ source: sourceComponent, target: targetComponent });
  }

  return { nodes, edges: condensationEdges };
}

// Longest simple path through a DAG, measured in number of NODES visited
// (10-analysis-spec.md §5) -- standard DAG longest-path dynamic programming:
// process nodes in topological order (Kahn's algorithm, reusing the same
// in-degree-queue shape as a BFS), and for every edge u->v relax
// dp[v] = max(dp[v], dp[u] + 1). Because the nodes are processed in
// topological order, dp[u] is already final by the time any edge out of u is
// relaxed -- this is exactly what makes the DP correct in one O(V+E) pass,
// the same complexity class as every other traversal in this module.
function longestPathInCondensation(nodes: CondensationNode[], edges: CondensationEdge[]): { path: number[]; length: number } {
  const forward = new Map<number, number[]>();
  const inDegree = new Map<number, number>();
  for (const node of nodes) {
    forward.set(node.componentIndex, []);
    inDegree.set(node.componentIndex, 0);
  }
  for (const { source, target } of edges) {
    forward.get(source)!.push(target);
    inDegree.set(target, inDegree.get(target)! + 1);
  }

  const queue: number[] = [];
  for (const node of nodes) if (inDegree.get(node.componentIndex) === 0) queue.push(node.componentIndex);

  const dp = new Map<number, number>(nodes.map((n) => [n.componentIndex, 1]));
  const predecessor = new Map<number, number>();
  const topoOrder: number[] = [];

  let head = 0;
  while (head < queue.length) {
    const u = queue[head++]!;
    topoOrder.push(u);
    for (const v of forward.get(u) ?? []) {
      if (dp.get(u)! + 1 > dp.get(v)!) {
        dp.set(v, dp.get(u)! + 1);
        predecessor.set(v, u);
      }
      inDegree.set(v, inDegree.get(v)! - 1);
      if (inDegree.get(v) === 0) queue.push(v);
    }
  }

  // Pick the node with the largest dp value; ties broken by smallest
  // componentIndex, which (since components are emitted by Tarjan in reverse
  // topological order -- scc.ts) keeps the result deterministic without
  // needing a separate explicit tie-break rule.
  let best = nodes[0]!.componentIndex;
  for (const node of nodes) if (dp.get(node.componentIndex)! > dp.get(best)!) best = node.componentIndex;

  const path: number[] = [best];
  let current = best;
  while (predecessor.has(current)) {
    current = predecessor.get(current)!;
    path.push(current);
  }
  path.reverse();

  return { path, length: dp.get(best)! };
}

// Composes SCC + condensation + longest-path into the one function callers
// actually need: "what is the longest chain of dependencies in this
// workspace, treating any cycle as a single unbreakable link in that chain."
export function findLongestDependencyChain(serviceIds: ServiceId[], edges: DependencyEdge[]): LongestChainResult {
  if (serviceIds.length === 0) {
    return { chain: [], length: 0, totalServiceCount: 0 };
  }
  const components = findStronglyConnectedComponents(serviceIds, edges);
  const { nodes, edges: condensationEdges } = buildCondensation(components, edges);
  const { path } = longestPathInCondensation(nodes, condensationEdges);

  const nodesByIndex = new Map(nodes.map((n) => [n.componentIndex, n]));
  const chain = path.map((componentIndex) => nodesByIndex.get(componentIndex)!.members);
  const totalServiceCount = chain.reduce((sum, members) => sum + members.length, 0);

  return { chain, length: chain.length, totalServiceCount };
}
