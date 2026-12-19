import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { login } from "../api/auth";
import { setToken } from "../lib/session";
import { getApiErrorMessage } from "../lib/apiError";
import { Logo } from "../components/common/Logo";
import { Button } from "../components/common/Button";
import { FormField } from "../components/common/FormField";

export function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await login({ email, password });
      setToken(result.token);
      navigate("/dashboard");
    } catch (err) {
      setError(getApiErrorMessage(err, "Invalid email or password"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper p-6">
      <div className="w-full max-w-sm space-y-6">
        <Logo className="justify-center" />
        <form onSubmit={handleSubmit} className="space-y-4 rounded-panel border border-rule bg-surface p-6 shadow-sm">
          <h1 className="text-xl font-extrabold tracking-tight text-ink">Log in to SPIDR</h1>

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
              <input
                {...fieldProps}
                type="password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-control border border-rule bg-surface px-3 py-2 text-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              />
            )}
          </FormField>

          {error && (
            <p role="alert" className="text-sm text-alert">
              {error}
            </p>
          )}

          <Button type="submit" variant="primary" className="w-full" isLoading={isSubmitting}>
            Log in
          </Button>

          <p className="text-sm text-slate">
            No account?{" "}
            <Link to="/register" className="font-medium text-ink underline-offset-4 hover:underline">
              Register
            </Link>
          </p>
        </form>
      </div>
    </main>
  );
}
