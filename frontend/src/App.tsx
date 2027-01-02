import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ConnectionStatusProvider } from './context/ConnectionStatusContext';
import { NotificationProvider } from './context/NotificationContext';
import { DashboardProvider } from './context/DashboardContext';
import ErrorBoundary from './components/ErrorBoundary';
import ProtectedRoute from './components/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import { getPostLoginRoute } from './utils/auth';

const PilihPetugas = lazy(() => import('./pages/PilihPetugas'));
const BerandaPage = lazy(() => import('./pages/BerandaPage'));
const PelayananPage = lazy(() => import('./pages/PelayananPage'));
const TempatTidurPage = lazy(() => import('./pages/TempatTidurPage'));
const FarmasiPage = lazy(() => import('./pages/FarmasiPage'));
const DischargeTracker = lazy(() => import('./pages/DischargeTracker'));

function PageLoader() {
  return (
    <div className="center-loader" role="status" aria-live="polite">
      <Loader2 size={24} className="spin" />
      <span>Memuat halaman...</span>
    </div>
  );
}

function RootRedirect() {
  const { isAuthenticated, isInitializing, user, petugasAktif } = useAuth();

  if (isInitializing) {
    return (
      <div className="center-loader" role="status">
        <Loader2 size={24} className="spin" />
        <span>Memuat aplikasi...</span>
      </div>
    );
  }

  if (isAuthenticated && user) {
    return <Navigate to={getPostLoginRoute(user.role, Boolean(petugasAktif))} replace />;
  }

  return <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ConnectionStatusProvider>
        <AuthProvider>
          <BrowserRouter>
            <DashboardProvider>
              <NotificationProvider>
                <Suspense fallback={<PageLoader />}>
                  <Routes>
                    <Route path="/" element={<RootRedirect />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route
                      path="/pilih-petugas"
                      element={
                        <ProtectedRoute allowedRoles={['farmasi', 'pelayanan_igd', 'admin_it']} requirePetugas={false}>
                          <PilihPetugas />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/beranda"
                      element={
                        <ProtectedRoute allowedRoles={['manajemen', 'farmasi', 'pelayanan_igd', 'kasir', 'dokter', 'admin_it']}>
                          <BerandaPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/pelayanan"
                      element={
                        <ProtectedRoute allowedRoles={['manajemen', 'pelayanan_igd', 'dokter', 'admin_it']}>
                          <PelayananPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/tempat-tidur"
                      element={
                        <ProtectedRoute allowedRoles={['manajemen', 'pelayanan_igd', 'dokter', 'admin_it']}>
                          <TempatTidurPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/farmasi"
                      element={
                        <ProtectedRoute allowedRoles={['manajemen', 'farmasi', 'pelayanan_igd', 'dokter', 'kasir', 'admin_it']}>
                          <FarmasiPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/discharge-tracker"
                      element={
                        <ProtectedRoute allowedRoles={['manajemen', 'farmasi', 'pelayanan_igd', 'kasir', 'dokter', 'admin_it']}>
                          <DischargeTracker />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="*" element={<RootRedirect />} />
                  </Routes>
                </Suspense>
              </NotificationProvider>
            </DashboardProvider>
          </BrowserRouter>
        </AuthProvider>
      </ConnectionStatusProvider>
    </ErrorBoundary>
  );
}
