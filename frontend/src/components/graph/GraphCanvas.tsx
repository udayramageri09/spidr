import { useMemo, useState, type FormEvent } from "react";
import ReactFlow, {
  Background,
  Controls,
  Panel,
  ReactFlowProvider,
  useReactFlow,
  type Node,
} from "reactflow";
import "reactflow/dist/style.css";
import { buildFlowGraph, type BuildFlowGraphOptions } from "./buildFlowGraph";
import { GraphLegend } from "./GraphLegend";
import type { Domain, GraphEdge, GraphNode } from "../../types/api";

interface GraphCanvasProps extends BuildFlowGraphOptions {
  nodes: GraphNode[];
  edges: GraphEdge[];
  // Only rendered when both are given -- the legend only makes sense once
  // there's more than a trivial, single-domain graph to explain.
  domains?: Domain[];
  // The service detail drawer's trigger -- omit to make nodes inert, same as
  // before this prop existed.
  onNodeClick?: (serviceId: number) => void;
}

// No custom node/edge types are used (buildFlowGraph never sets a `type`),
// but React Flow still warns ("#002 - It looks like you've created a new
// nodeTypes or edgeTypes object") if nodeTypes/edgeTypes aren't passed at
// all, since it then merges its built-ins into a fresh object every render.
// Defined once, at module scope, these stay referentially stable across
// renders, which is what the warning is actually checking for.
const nodeTypes = {};
const edgeTypes = {};

function SearchPanel({ nodes }: { nodes: Node[] }) {
  const { setCenter } = useReactFlow();
  const [query, setQuery] = useState("");
  const [notFound, setNotFound] = useState(false);

  function handleSearch(event: FormEvent) {
    event.preventDefault();
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return;
    }
    const match = nodes.find((node) => {
      const label = (node.data as { label: string }).label;
      return label.toLowerCase().includes(normalized);
    });
    if (match) {
      setNotFound(false);
      setCenter(match.position.x + 86, match.position.y + 24, { zoom: 1.5, duration: 400 });
    } else {
      setNotFound(true);
    }
  }

  return (
    <Panel position="top-left">
      <form onSubmit={handleSearch} className="flex items-center gap-2 rounded bg-white p-2 shadow">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search services..."
          aria-label="Search services"
          className="rounded border border-slate-300 px-2 py-1 text-sm"
        />
        <button type="submit" className="rounded border border-slate-300 px-2 py-1 text-sm">
          Go
        </button>
        {notFound && <span className="text-sm text-red-600">No match</span>}
      </form>
    </Panel>
  );
}

export function GraphCanvas({ nodes, edges, domains, onNodeClick, ...highlightOptions }: GraphCanvasProps) {
  const { flowNodes, flowEdges } = useMemo(
    () => buildFlowGraph(nodes, edges, highlightOptions),
    // highlightOptions is a fresh object every render by construction (rest
    // spread) -- depend on its meaningful fields directly instead, so this
    // doesn't recompute (and re-trigger the CSS transition) on every parent
    // re-render that doesn't actually change any highlight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      nodes,
      edges,
      highlightOptions.impact,
      highlightOptions.multiImpact,
      highlightOptions.cycleMemberIds,
      highlightOptions.pathIds,
      highlightOptions.focusedIds,
      highlightOptions.domainTint,
    ],
  );

  return (
    <div style={{ width: "100%", height: "600px" }} data-testid="graph-canvas" className="relative">
      <ReactFlowProvider>
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
          onNodeClick={onNodeClick ? (_event, node) => onNodeClick(Number(node.id)) : undefined}
        >
          <Background />
          <Controls />
          <SearchPanel nodes={flowNodes} />
        </ReactFlow>
      </ReactFlowProvider>
      {domains && domains.length > 0 && <GraphLegend domains={domains} />}
    </div>
  );
}
