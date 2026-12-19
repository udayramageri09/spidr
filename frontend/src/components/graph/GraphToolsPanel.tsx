import { useState, type FormEvent } from "react";
import { getFocus, getPath } from "../../api/analysis";
import { getApiErrorMessage } from "../../lib/apiError";
import { Button } from "../common/Button";
import type { GraphNode } from "../../types/api";

interface GraphToolsPanelProps {
  workspaceId: number;
  nodes: GraphNode[];
  onFocusChange: (focusedIds: Set<number> | undefined) => void;
  onPathChange: (pathIds: number[] | undefined) => void;
}

// Two independent, read-only graph tools sharing one panel: focus mode
// (bounded neighborhood, 10-analysis-spec.md §8) and the forward-direction
// path finder (same section, the opposite convention from blast radius).
// Both just compute a highlight set/list that the caller (WorkspacePage)
// feeds into GraphCanvas -- neither owns the graph itself.
export function GraphToolsPanel({ workspaceId, nodes, onFocusChange, onPathChange }: GraphToolsPanelProps) {
  const [focusServiceId, setFocusServiceId] = useState<string>("");
  const [focusHops, setFocusHops] = useState(1);
  const [focusError, setFocusError] = useState<string | null>(null);
  const [focusActive, setFocusActive] = useState(false);

  const [fromId, setFromId] = useState<string>("");
  const [toId, setToId] = useState<string>("");
  const [pathResult, setPathResult] = useState<{ names: string[] } | null | "not-found">(null);
  const [pathError, setPathError] = useState<string | null>(null);

  function handleFocus(event: FormEvent) {
    event.preventDefault();
    if (!focusServiceId) return;
    setFocusError(null);
    getFocus(workspaceId, Number(focusServiceId), focusHops)
      .then((result) => {
        onFocusChange(new Set(result.nodes.map((n) => n.id)));
        setFocusActive(true);
      })
      .catch((err: unknown) => setFocusError(getApiErrorMessage(err, "Could not compute the focus view")));
  }

  function clearFocus() {
    onFocusChange(undefined);
    setFocusActive(false);
  }

  function handlePath(event: FormEvent) {
    event.preventDefault();
    if (!fromId || !toId) return;
    setPathError(null);
    getPath(workspaceId, Number(fromId), Number(toId))
      .then((result) => {
        if (result.path === null) {
          setPathResult("not-found");
          onPathChange(undefined);
        } else {
          setPathResult({ names: result.path.map((s) => s.name) });
          onPathChange(result.path.map((s) => s.id));
        }
      })
      .catch((err: unknown) => setPathError(getApiErrorMessage(err, "Could not find a path")));
  }

  function clearPath() {
    setPathResult(null);
    onPathChange(undefined);
  }

  return (
    <div className="flex flex-col gap-4 rounded-panel border border-rule p-4 sm:flex-row sm:gap-8">
      <form onSubmit={handleFocus} className="flex flex-1 flex-col gap-2">
        <h3 className="text-sm font-semibold text-slate-900">Focus mode</h3>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Focus on service"
            value={focusServiceId}
            onChange={(event) => setFocusServiceId(event.target.value)}
            className="rounded-control border border-rule px-2 py-1.5 text-sm"
          >
            <option value="">Select a service...</option>
            {nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.name}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            hops
            <input
              type="number"
              min={0}
              max={10}
              value={focusHops}
              onChange={(event) => setFocusHops(Number(event.target.value))}
              className="w-16 rounded-control border border-rule px-2 py-1.5 text-sm"
            />
          </label>
          <Button type="submit" variant="secondary" disabled={!focusServiceId}>
            Apply
          </Button>
          {focusActive && (
            <Button type="button" variant="ghost" onClick={clearFocus}>
              Clear
            </Button>
          )}
        </div>
        {focusError && (
          <p role="alert" className="text-xs text-red-600">
            {focusError}
          </p>
        )}
      </form>

      <form onSubmit={handlePath} className="flex flex-1 flex-col gap-2">
        <h3 className="text-sm font-semibold text-slate-900">Path finder</h3>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="From service" value={fromId} onChange={(event) => setFromId(event.target.value)} className="rounded-control border border-rule px-2 py-1.5 text-sm">
            <option value="">From...</option>
            {nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.name}
              </option>
            ))}
          </select>
          <span className="text-slate-400">&rarr;</span>
          <select aria-label="To service" value={toId} onChange={(event) => setToId(event.target.value)} className="rounded-control border border-rule px-2 py-1.5 text-sm">
            <option value="">To...</option>
            {nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.name}
              </option>
            ))}
          </select>
          <Button type="submit" variant="secondary" disabled={!fromId || !toId}>
            Find
          </Button>
          {pathResult !== null && (
            <Button type="button" variant="ghost" onClick={clearPath}>
              Clear
            </Button>
          )}
        </div>
        {pathError && (
          <p role="alert" className="text-xs text-red-600">
            {pathError}
          </p>
        )}
        {pathResult === "not-found" && <p className="text-xs text-slate-500">No path — nothing points that way.</p>}
        {pathResult !== null && pathResult !== "not-found" && (
          <p className="text-xs text-slate-700">{pathResult.names.join(" → ")}</p>
        )}
      </form>
    </div>
  );
}
