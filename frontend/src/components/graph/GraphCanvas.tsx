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
import { buildFlowGraph, type ImpactHighlight } from "./buildFlowGraph";
import type { GraphEdge, GraphNode } from "../../types/api";

interface GraphCanvasProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  impact?: ImpactHighlight;
}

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

export function GraphCanvas({ nodes, edges, impact }: GraphCanvasProps) {
  const { flowNodes, flowEdges } = useMemo(() => buildFlowGraph(nodes, edges, impact), [nodes, edges, impact]);

  return (
    <div style={{ width: "100%", height: "600px" }} data-testid="graph-canvas">
      <ReactFlowProvider>
        <ReactFlow nodes={flowNodes} edges={flowEdges} fitView>
          <Background />
          <Controls />
          <SearchPanel nodes={flowNodes} />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}
