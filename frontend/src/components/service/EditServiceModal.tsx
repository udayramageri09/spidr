import { useState, type FormEvent } from "react";
import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import { FormField } from "../common/FormField";
import { updateService } from "../../api/services";
import { getApiErrorMessage } from "../../lib/apiError";
import type { ServiceStatus } from "../../types/api";

interface EditServiceModalProps {
  serviceId: number;
  initialName: string;
  initialStatus: ServiceStatus;
  onClose: () => void;
  onSaved: () => void;
}

export function EditServiceModal({ serviceId, initialName, initialStatus, onClose, onSaved }: EditServiceModalProps) {
  const [name, setName] = useState(initialName);
  const [status, setStatus] = useState<ServiceStatus>(initialStatus);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await updateService(serviceId, { name: name.trim(), status });
      onSaved();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not save service"));
      setIsSubmitting(false);
    }
  }

  return (
    <Modal title="Edit service" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label="Name" error={error ?? undefined}>
          {(fieldProps) => (
            <input
              {...fieldProps}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="rounded-control border border-rule px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              autoFocus
            />
          )}
        </FormField>

        <FormField label="Status">
          {(fieldProps) => (
            <select
              {...fieldProps}
              value={status}
              onChange={(event) => setStatus(event.target.value as ServiceStatus)}
              className="rounded-control border border-rule px-2 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          )}
        </FormField>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
