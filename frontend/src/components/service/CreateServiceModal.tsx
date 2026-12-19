import { useState, type FormEvent } from "react";
import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import { FormField } from "../common/FormField";
import { createService } from "../../api/services";
import { getApiErrorMessage } from "../../lib/apiError";

interface CreateServiceModalProps {
  domainId: number;
  domainName: string;
  onClose: () => void;
  onCreated: () => void;
}

export function CreateServiceModal({ domainId, domainName, onClose, onCreated }: CreateServiceModalProps) {
  const [name, setName] = useState("");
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
      await createService({ domainId, name: name.trim() });
      onCreated();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not create service"));
      setIsSubmitting(false);
    }
  }

  return (
    <Modal title={`Add service to ${domainName}`} onClose={onClose}>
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
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting}>
            Create
          </Button>
        </div>
      </form>
    </Modal>
  );
}
