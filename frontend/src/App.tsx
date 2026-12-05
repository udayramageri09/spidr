import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { DashboardPage } from "./pages/DashboardPage";
import { WorkspacePage } from "./pages/WorkspacePage";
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
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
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
        path="/workspaces/:id"
        element={
          <ProtectedRoute>
            <WorkspacePageRoute />
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

export default App;
