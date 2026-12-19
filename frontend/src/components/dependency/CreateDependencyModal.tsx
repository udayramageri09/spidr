import { useMemo, useState, type FormEvent } from "react";
import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import { FormField } from "../common/FormField";
import { ChangeSafetyBadge } from "../analysis/ChangeSafetyBadge";
import { createDependency } from "../../api/dependencies";
import { getApiErrorMessage } from "../../lib/apiError";
import type { GraphNode, WhatIfEdit } from "../../types/api";

interface CreateDependencyModalProps {
  workspaceId: number;
  nodes: GraphNode[];
  onClose: () => void;
  onCreated: () => void;
}

// A depends on B, so if B fails A is impacted -- the source is the one with
// the dependency, the target is the one it depends on (docs/architecture
// /03-graph-algorithms.md's edge convention, same direction the graph canvas
// draws arrows in).
export function CreateDependencyModal({ workspaceId, nodes, onClose, onCreated }: CreateDependencyModalProps) {
  const [sourceId, setSourceId] = useState<string>(nodes[0] ? String(nodes[0].id) : "");
  const [targetId, setTargetId] = useState<string>(nodes[1] ? String(nodes[1].id) : "");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Memoized on the actual ids, not recreated as a fresh object every render
  // (e.g. while isSubmitting flips) -- ChangeSafetyBadge compares `edit` by
  // reference to tell "still checking the current selection" apart from "a
  // newer selection superseded this in-flight check", so a stable identity
  // here is what keeps it from re-querying on every unrelated re-render.
  const safetyEdit: WhatIfEdit | null = useMemo(
    () =>
      sourceId && targetId && sourceId !== targetId
        ? { type: "ADD_EDGE", sourceId: Number(sourceId), targetId: Number(targetId) }
        : null,
    [sourceId, targetId],
  );

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!sourceId || !targetId) {
      setError("Choose both a source and a target service");
      return;
    }
    if (sourceId === targetId) {
      setError("A service cannot depend on itself");
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await createDependency({ workspaceId, sourceServiceId: Number(sourceId), targetServiceId: Number(targetId) });
      onCreated();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not create dependency"));
      setIsSubmitting(false);
    }
  }

  return (
    <Modal title="Add dependency" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label="This service..." error={error ?? undefined}>
          {(fieldProps) => (
            <select
              {...fieldProps}
              value={sourceId}
              onChange={(event) => setSourceId(event.target.value)}
              className="rounded-control border border-rule px-2 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              {nodes.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.name}
                </option>
              ))}
            </select>
          )}
        </FormField>

        <FormField label="...depends on this service">
          {(fieldProps) => (
            <select
              {...fieldProps}
              value={targetId}
              onChange={(event) => setTargetId(event.target.value)}
              className="rounded-control border border-rule px-2 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              {nodes.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.name}
                </option>
              ))}
            </select>
          )}
        </FormField>

        <ChangeSafetyBadge workspaceId={workspaceId} edit={safetyEdit} />

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting}>
            Add
          </Button>
        </div>
      </form>
    </Modal>
  );
}
