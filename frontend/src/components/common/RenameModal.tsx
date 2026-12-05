import { useState, type FormEvent } from "react";
import { Modal } from "./Modal";
import { Button } from "./Button";
import { FormField } from "./FormField";
import { getApiErrorMessage } from "../../lib/apiError";

interface RenameModalProps {
  title: string;
  label: string;
  initialValue: string;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
}

// Workspace, domain, and service rename all reduce to the exact same shape
// (one name field, one PATCH call) -- written once instead of three times.
export function RenameModal({ title, label, initialValue, onClose, onSubmit }: RenameModalProps) {
  const [name, setName] = useState(initialValue);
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
      await onSubmit(name.trim());
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not rename"));
      setIsSubmitting(false);
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label={label} error={error ?? undefined}>
          {(fieldProps) => (
            <input
              {...fieldProps}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="rounded border border-slate-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              autoFocus
            />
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
