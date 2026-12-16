import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { changePassword } from "../api/auth";
import { setToken } from "../lib/session";
import { getApiErrorMessage } from "../lib/apiError";
import { Button } from "../components/common/Button";
import { FormField } from "../components/common/FormField";

// Confirm-new-password is a client-side-only convenience (catches a typo
// before the request even goes out) -- the backend contract is still just
// { currentPassword, newPassword } (B7).
export function AccountSettingsPage() {
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(false);

    if (newPassword !== confirmPassword) {
      setError("The new password and confirmation don't match");
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await changePassword({ currentPassword, newPassword });
      // A fresh token comes back so this session stays signed in -- every
      // other session is signed out the moment it next hits the API
      // (decision A4/B28: the server's tokenVersion was just bumped).
      setToken(result.token);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess(true);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not change your password"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-white p-6">
      <div className="mx-auto max-w-md space-y-6">
        <Link to="/dashboard" className="text-sm text-slate-600 underline">
          Back to dashboard
        </Link>

        <h1 className="text-2xl font-semibold text-slate-900">Account settings</h1>

        <section aria-label="Change password" className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Change password</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <FormField label="Current password">
              {(fieldProps) => (
                <input
                  {...fieldProps}
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  className="rounded border border-slate-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                  autoComplete="current-password"
                />
              )}
            </FormField>
            <FormField label="New password">
              {(fieldProps) => (
                <input
                  {...fieldProps}
                  type="password"
                  required
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  className="rounded border border-slate-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                  autoComplete="new-password"
                />
              )}
            </FormField>
            <FormField label="Confirm new password">
              {(fieldProps) => (
                <input
                  {...fieldProps}
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="rounded border border-slate-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                  autoComplete="new-password"
                />
              )}
            </FormField>

            <p className="text-xs text-slate-500">
              At least 10 characters, with an uppercase letter, a lowercase letter, and a digit.
            </p>

            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}
            {success && (
              <p role="status" className="text-sm text-emerald-700">
                Password changed. You're still signed in here; every other session has been signed out.
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => navigate("/dashboard")} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isSubmitting}>
                Change password
              </Button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
