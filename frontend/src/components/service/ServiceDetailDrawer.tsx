import { useEffect, useState } from "react";
import { Modal } from "../common/Modal";
import { listActivity } from "../../api/activity";
import type { ActivityEntry, GraphNode } from "../../types/api";

interface ServiceDetailDrawerProps {
  workspaceId: number;
  service: GraphNode;
  onClose: () => void;
}

type ActivityState = { status: "loading" } | { status: "error" } | { status: "loaded"; entries: ActivityEntry[] };

const TIER_LABEL: Record<string, string> = { CRITICAL: "Critical", HIGH: "High", MEDIUM: "Medium", LOW: "Low" };

// Reuses the existing Modal rather than a bespoke slide-over mechanism --
// same focus-trap/Escape/backdrop-click behavior every other dialog in this
// app already has, for one more kind of content. Recent activity is fetched
// filtered to this one service (M14's entityType/entityId extension to
// listActivity) instead of pulling the whole workspace feed and filtering
// client-side.
//
// The caller renders this with `key={service.id}` (WorkspacePage.tsx) so
// that switching which service is selected remounts a fresh instance --
// the initial `useState` below already starts at "loading", so there's no
// need for this effect to reset it synchronously on every service change.
export function ServiceDetailDrawer({ workspaceId, service, onClose }: ServiceDetailDrawerProps) {
  const [activity, setActivity] = useState<ActivityState>({ status: "loading" });

  useEffect(() => {
    listActivity(workspaceId, { entityType: "SERVICE", entityId: service.id, limit: 5 })
      .then((page) => setActivity({ status: "loaded", entries: page.entries }))
      .catch(() => setActivity({ status: "error" }));
  }, [workspaceId, service.id]);

  return (
    <Modal title={service.name} onClose={onClose}>
      <div className="space-y-4 text-sm">
        <dl className="grid grid-cols-2 gap-2">
          <div>
            <dt className="text-xs text-slate-500">Status</dt>
            <dd>{service.status}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Type</dt>
            <dd>{service.type ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Tier</dt>
            <dd>{service.tier ? TIER_LABEL[service.tier] : "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">On-call contact</dt>
            <dd>{service.onCallContact ?? "—"}</dd>
          </div>
        </dl>
        {service.description && (
          <div>
            <dt className="text-xs text-slate-500">Description</dt>
            <dd className="mt-0.5 text-slate-700">{service.description}</dd>
          </div>
        )}
        {service.repoUrl && (
          <div>
            <dt className="text-xs text-slate-500">Repository</dt>
            <dd className="mt-0.5">
              <a href={service.repoUrl} target="_blank" rel="noopener noreferrer" className="text-slate-700 underline">
                {service.repoUrl}
              </a>
            </dd>
          </div>
        )}

        <div>
          <h3 className="font-medium text-slate-900">Recent activity</h3>
          {activity.status === "loading" && <p className="mt-1 text-slate-500">Loading...</p>}
          {activity.status === "error" && <p className="mt-1 text-red-600">Could not load activity.</p>}
          {activity.status === "loaded" &&
            (activity.entries.length > 0 ? (
              <ul className="mt-1 space-y-1 text-slate-600">
                {activity.entries.map((entry) => (
                  <li key={entry.id}>
                    {entry.entityName} was {entry.action.toLowerCase()} by {entry.actorName}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-slate-500">No recorded activity for this service.</p>
            ))}
        </div>
      </div>
    </Modal>
  );
}
