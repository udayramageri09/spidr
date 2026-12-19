import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { register } from "../api/auth";
import { getApiErrorMessage } from "../lib/apiError";
import { Logo } from "../components/common/Logo";
import { Button } from "../components/common/Button";
import { FormField } from "../components/common/FormField";

export function RegisterPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await register({ name, email, password });
      navigate("/login");
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not create your account"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper p-6">
      <div className="w-full max-w-sm space-y-6">
        <Logo className="justify-center" />
        <form onSubmit={handleSubmit} className="space-y-4 rounded-panel border border-rule bg-surface p-6 shadow-sm">
          <h1 className="text-xl font-extrabold tracking-tight text-ink">Create your SPIDR account</h1>

          <FormField label="Name">
            {(fieldProps) => (
              <input
                {...fieldProps}
                type="text"
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="w-full rounded-control border border-rule bg-surface px-3 py-2 text-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              />
            )}
          </FormField>

          <FormField label="Email">
            {(fieldProps) => (
              <input
                {...fieldProps}
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-control border border-rule bg-surface px-3 py-2 text-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              />
            )}
          </FormField>

          <FormField label="Password">
            {(fieldProps) => (
              <>
                <input
                  {...fieldProps}
                  type="password"
                  required
                  minLength={10}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-control border border-rule bg-surface px-3 py-2 text-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                />
                <p className="mt-1 text-xs text-slate">At least 10 characters, with an uppercase letter, a lowercase letter, and a digit.</p>
              </>
            )}
          </FormField>

          {error && (
            <p role="alert" className="text-sm text-alert">
              {error}
            </p>
          )}

          <Button type="submit" variant="primary" className="w-full" isLoading={isSubmitting}>
            Register
          </Button>

          <p className="text-sm text-slate">
            Already have an account?{" "}
            <Link to="/login" className="font-medium text-ink underline-offset-4 hover:underline">
              Log in
            </Link>
          </p>
        </form>
      </div>
    </main>
  );
}
