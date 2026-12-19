import { useEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from "react";
import ReactFlow, {
  Background,
  Controls,
  Panel,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  type Node,
} from "reactflow";
import "reactflow/dist/style.css";
import { buildFlowGraph, type BuildFlowGraphOptions } from "./buildFlowGraph";
import { GraphLegend } from "./GraphLegend";
import { STATION_BOX_WIDTH, STATION_CENTER_Y, StationNode } from "./StationNode";
import type { Domain, GraphEdge, GraphNode } from "../../types/api";

interface GraphCanvasProps extends BuildFlowGraphOptions {
  nodes: GraphNode[];
  edges: GraphEdge[];
  // Only rendered when both are given -- the legend only makes sense once
  // there's more than a trivial, single-domain graph to explain.
  domains?: Domain[];
}

// "station" is the only custom node type (buildFlowGraph always sets
// `type: "station"`); edges use React Flow's own default type, styled
// per-edge via buildFlowGraph's inline `style`. Defined once, at module
// scope, so both objects stay referentially stable across renders -- React
// Flow warns ("#002 - It looks like you've created a new nodeTypes or
// edgeTypes object") otherwise, since it would merge its built-ins into a
// fresh object every render.
const nodeTypes = { station: StationNode };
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
      setCenter(match.position.x + STATION_BOX_WIDTH / 2, match.position.y + STATION_CENTER_Y, { zoom: 1.5, duration: 400 });
    } else {
      setNotFound(true);
    }
  }

  return (
    <Panel position="top-left">
      <form onSubmit={handleSearch} className="flex items-center gap-2 rounded-panel border border-rule bg-surface p-2 shadow-sm">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search services..."
          aria-label="Search services"
          className="rounded-control border border-rule bg-surface px-2 py-1 text-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        />
        <button
          type="submit"
          className="min-h-9 rounded-control border border-rule px-2 py-1 text-sm text-ink transition-colors duration-150 hover:bg-paper"
        >
          Go
        </button>
        {notFound && <span className="text-sm text-alert">No match</span>}
      </form>
    </Panel>
  );
}

// A station's label is a fixed 12px (StationNode.tsx) in React Flow's own
// un-zoomed coordinate space, so once `fitView` (a graph with enough nodes
// zooms out to fit them all) picks a zoom below 1, the label's *effective*
// on-screen size shrinks below 12px -- unreadable (second-pass follow-up
// #1). Compensates by writing the inverse scale as a CSS custom property on
// the canvas wrapper, which StationNode's label reads via `calc()`: a plain
// style-property write re-paints without re-rendering a single node
// component, so this stays cheap on continuous pan/zoom even with 100+
// stations on screen, unlike feeding zoom through buildFlowGraph's own
// per-node data (which would recompute the whole layout on every frame).
// Capped at 2x so an extremely zoomed-out huge graph doesn't blow labels up
// past the station's own 120px width budget.
const LABEL_SCALE_CAP = 2;

function LabelScaleSync({ target }: { target: RefObject<HTMLDivElement | null> }) {
  const { zoom } = useViewport();
  useEffect(() => {
    const scale = zoom > 0 && zoom < 1 ? Math.min(1 / zoom, LABEL_SCALE_CAP) : 1;
    target.current?.style.setProperty("--spidr-label-scale", String(scale));
  }, [zoom, target]);
  return null;
}

export function GraphCanvas({ nodes, edges, domains, ...highlightOptions }: GraphCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { flowNodes, flowEdges } = useMemo(
    () => buildFlowGraph(nodes, edges, highlightOptions),
    // highlightOptions is a fresh object every render by construction (rest
    // spread) -- depend on its meaningful fields directly instead, so this
    // doesn't recompute (and re-trigger the CSS transition) on every parent
    // re-render that doesn't actually change any highlight. onStationActivate
    // is deliberately excluded (see BuildFlowGraphOptions's own comment).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      nodes,
      edges,
      highlightOptions.impact,
      highlightOptions.multiImpact,
      highlightOptions.cycleMemberIds,
      highlightOptions.pathIds,
      highlightOptions.focusedIds,
      highlightOptions.selectedIds,
    ],
  );

  return (
    <div ref={wrapperRef} style={{ width: "100%", height: "600px" }} data-testid="graph-canvas" className="relative">
      <ReactFlowProvider>
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
        >
          <Background />
          <Controls />
          <SearchPanel nodes={flowNodes} />
          <LabelScaleSync target={wrapperRef} />
        </ReactFlow>
      </ReactFlowProvider>
      {domains && domains.length > 0 && <GraphLegend domains={domains} />}
    </div>
  );
}
