import { lazy, Suspense } from "react";
import { Route, Routes, useParams } from "react-router-dom";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { ProtectedRoute } from "./components/common/ProtectedRoute";
import { CommandRegistryProvider } from "./lib/commandRegistry";
import { CommandPalette } from "./components/common/CommandPalette";

// Route-level code splitting (design-brief.md §4's performance requirement):
// only Landing/Login/Register -- the pages an unauthenticated visitor can
// actually reach -- are in the initial bundle. Every other page, including
// Dashboard and Account, is loaded lazily, so a first-time visitor's bundle
// never pulls in reactflow/dagre, motion, or any page they haven't opened
// yet (second-pass request #9).
const DashboardPage = lazy(() => import("./pages/DashboardPage").then((m) => ({ default: m.DashboardPage })));
const AccountSettingsPage = lazy(() => import("./pages/AccountSettingsPage").then((m) => ({ default: m.AccountSettingsPage })));
const WorkspacePage = lazy(() => import("./pages/WorkspacePage").then((m) => ({ default: m.WorkspacePage })));
const IncidentPage = lazy(() => import("./pages/IncidentPage").then((m) => ({ default: m.IncidentPage })));
const IncidentPrintView = lazy(() => import("./pages/IncidentPrintView").then((m) => ({ default: m.IncidentPrintView })));
const HealthDashboardPage = lazy(() => import("./pages/HealthDashboardPage").then((m) => ({ default: m.HealthDashboardPage })));
const HealthPrintView = lazy(() => import("./pages/HealthPrintView").then((m) => ({ default: m.HealthPrintView })));
const ImportPage = lazy(() => import("./pages/ImportPage").then((m) => ({ default: m.ImportPage })));

// Keyed by :id so navigating from one workspace straight to another (via a
// Link, not a full page load) unmounts and remounts WorkspacePage instead of
// re-rendering the same instance -- it then never needs an id-watching
// effect of its own to reset state, since every mount already starts fresh.
function WorkspacePageRoute() {
  const { id } = useParams<{ id: string }>();
  return <WorkspacePage key={id} />;
}

function RouteFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper">
      <p className="text-sm text-slate">Loading...</p>
    </div>
  );
}

// Router only -- page components hold their own state and data fetching.
function App() {
  return (
    <CommandRegistryProvider>
      <Suspense fallback={<RouteFallback />}>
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
          <Route
            path="/workspaces/:id/import"
            element={
              <ProtectedRoute>
                <ImportPage />
              </ProtectedRoute>
            }
          />
        </Routes>
      </Suspense>
      <CommandPalette />
    </CommandRegistryProvider>
  );
}

export default App;
