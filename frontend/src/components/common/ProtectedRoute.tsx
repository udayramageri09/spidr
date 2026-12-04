import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { isAuthenticated } from "../../lib/session";

// Role-gated UI rendering is a UX convenience only, never a security boundary
// (CLAUDE.md §8/§9) -- this check exists so a logged-out user sees the login
// page instead of a broken dashboard, not as the actual access control. The
// backend's authz layer is the real boundary; it would reject these same
// requests with 401 regardless of what this component does.
export function ProtectedRoute({ children }: { children: ReactNode }) {
  if (!isAuthenticated()) {
    return <Navigate to="/login" replace />;
  }
  return children;
}
