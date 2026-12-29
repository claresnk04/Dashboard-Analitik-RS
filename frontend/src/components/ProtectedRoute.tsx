import React from 'react';
import { Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getHomeRouteForRole, needsPetugasSelection, UserRole } from '../utils/auth';

type ProtectedRouteProps = {
  allowedRoles: UserRole[];
  requirePetugas?: boolean;
  children: React.ReactNode;
};

export default function ProtectedRoute({
  allowedRoles,
  requirePetugas = true,
  children,
}: ProtectedRouteProps) {
  const { isAuthenticated, isInitializing, user, petugasAktif, sessionNotice } = useAuth();

  if (isInitializing) {
    return (
      <div className="center-loader" role="status" aria-live="polite">
        <Loader2 size={24} className="spin" />
        <span>Memeriksa sesi...</span>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <Navigate
        to="/login"
        replace
        state={sessionNotice ? { reason: sessionNotice } : undefined}
      />
    );
  }

  // Arahkan otomatis ke halaman sesuai role agar tidak error 403 / nyasar
  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={getHomeRouteForRole(user.role)} replace />;
  }

  // Farmasi & admin_it wajib mengisi petugas shift sebelum masuk ke modul operasional
  if (requirePetugas && needsPetugasSelection(user.role) && !petugasAktif) {
    return <Navigate to="/pilih-petugas" replace />;
  }

  return children;
}
