import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "../common/Button";
import { EmptyState } from "../common/EmptyState";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { deleteDependency } from "../../api/dependencies";
import type { GraphEdge, GraphNode } from "../../types/api";

interface DependenciesPanelProps {
  edges: GraphEdge[];
  nodes: GraphNode[];
  /** Domains the caller leads -- a dependency's delete is enforced
   * server-side as "lead of the source's domain OR the target's domain"
   * (backend/src/modules/dependencies, an OR no single middleware
   * expresses), so that's exactly what gates the button here too. */
  myDomainIds: Set<number>;
  onChanged: () => void;
}

export function DependenciesPanel({ edges, nodes, myDomainIds, onChanged }: DependenciesPanelProps) {
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  const nodesById = new Map(nodes.map((node) => [node.id, node]));

  if (edges.length === 0) {
    return <EmptyState message="No dependencies yet. Add one to start mapping blast radius." />;
  }

  return (
    <>
      <ul className="space-y-2">
        {edges.map((edge) => {
          const source = nodesById.get(edge.sourceId);
          const target = nodesById.get(edge.targetId);
          const canDelete =
            (source && myDomainIds.has(source.domainId)) || (target && myDomainIds.has(target.domainId));
          return (
            <li
              key={edge.id}
              className="flex items-center justify-between rounded-control border border-rule px-3 py-2 text-sm"
            >
              <span className="text-slate-700">
                <span className="font-medium text-slate-900">{source?.name ?? `#${edge.sourceId}`}</span> depends on{" "}
                <span className="font-medium text-slate-900">{target?.name ?? `#${edge.targetId}`}</span>
              </span>
              {canDelete && (
                <Button variant="ghost" onClick={() => setPendingDeleteId(edge.id)} aria-label="Delete dependency">
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
            </li>
          );
        })}
      </ul>

      {pendingDeleteId !== null && (
        <ConfirmDialog
          title="Delete dependency"
          message="This removes the dependency edge. It does not delete either service."
          onClose={() => setPendingDeleteId(null)}
          onConfirm={async () => {
            await deleteDependency(pendingDeleteId);
            setPendingDeleteId(null);
            onChanged();
          }}
        />
      )}
    </>
  );
}
