import { Route, Routes, useParams } from "react-router-dom";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { DashboardPage } from "./pages/DashboardPage";
import { AccountSettingsPage } from "./pages/AccountSettingsPage";
import { WorkspacePage } from "./pages/WorkspacePage";
import { IncidentPage } from "./pages/IncidentPage";
import { IncidentPrintView } from "./pages/IncidentPrintView";
import { HealthDashboardPage } from "./pages/HealthDashboardPage";
import { HealthPrintView } from "./pages/HealthPrintView";
import { ProtectedRoute } from "./components/common/ProtectedRoute";

// Keyed by :id so navigating from one workspace straight to another (via a
// Link, not a full page load) unmounts and remounts WorkspacePage instead of
// re-rendering the same instance -- it then never needs an id-watching
// effect of its own to reset state, since every mount already starts fresh.
function WorkspacePageRoute() {
  const { id } = useParams<{ id: string }>();
  return <WorkspacePage key={id} />;
}

// Router only -- page components hold their own state and data fetching.
function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/account"
        element={
          <ProtectedRoute>
            <AccountSettingsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/workspaces/:id"
        element={
          <ProtectedRoute>
            <WorkspacePageRoute />
          </ProtectedRoute>
        }
      />
      <Route
        path="/workspaces/:id/incident"
        element={
          <ProtectedRoute>
            <IncidentPage />
          </ProtectedRoute>
        }
      />
      {/* Print views are not gated behind the normal app chrome -- they're
          meant to be opened in their own tab and printed/saved as PDF -- but
          still require a valid session, since they re-fetch real workspace
          data by id. */}
      <Route
        path="/workspaces/:id/incident/print"
        element={
          <ProtectedRoute>
            <IncidentPrintView />
          </ProtectedRoute>
        }
      />
      <Route
        path="/workspaces/:id/health"
        element={
          <ProtectedRoute>
            <HealthDashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/workspaces/:id/health/print"
        element={
          <ProtectedRoute>
            <HealthPrintView />
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

export default App;
