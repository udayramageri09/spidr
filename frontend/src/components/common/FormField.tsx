import { useId, type ReactNode } from "react";

interface FormFieldProps {
  label: string;
  error?: string;
  children: (fieldProps: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => ReactNode;
}

// One place that wires a label to its control and its error message
// consistently (id/htmlFor, aria-describedby, aria-invalid) -- every form in
// this milestone renders through this instead of repeating that wiring by
// hand, which is exactly where accessibility regressions creep in silently.
export function FormField({ label, error, children }: FormFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-slate-700">
        {label}
      </label>
      {children({ id, "aria-describedby": error ? errorId : undefined, "aria-invalid": error ? true : undefined })}
      {error && (
        <p id={errorId} role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
