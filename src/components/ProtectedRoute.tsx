import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { AppLoader } from "@/components/AppLoader";

export function ProtectedRoute() {
  const { user, loading } = useAuth();

  if (loading) return <AppLoader />;

  if (!user) {
    return <Navigate to="/ref" replace />;
  }

  return <Outlet />;
}
