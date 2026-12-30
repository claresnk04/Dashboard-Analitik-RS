import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  SquarePlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getPostLoginRoute, isValidEmail } from '../utils/auth';
import { Button } from '../components/Button';

export default function LoginPage() {
  const { login, isAuthenticated, isInitializing, user, petugasAktif, sessionNotice, clearSessionNotice } =
    useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Jika sudah login dengan sesi aktif, arahkan ke /pilih-petugas (farmasi/admin_it) atau halaman utama role
  useEffect(() => {
    if (!isInitializing && isAuthenticated && user) {
      navigate(getPostLoginRoute(user.role, Boolean(petugasAktif)), { replace: true });
    }
  }, [isAuthenticated, isInitializing, navigate, petugasAktif, user]);

  // Tampilkan pesan jika diarahkan kembali karena sesi berakhir
  useEffect(() => {
    const redirectReason = location.state?.reason || sessionNotice;
    if (redirectReason) {
      setFormError(redirectReason);
    }
  }, [location.state, sessionNotice]);

  const validateForm = (trimmedEmail: string, rawPassword: string) => {
    const errors: { email?: string; password?: string } = {};

    if (!trimmedEmail) {
      errors.email = 'Email wajib diisi.';
    } else if (!isValidEmail(trimmedEmail)) {
      errors.email = 'Format email tidak valid (contoh: nama@rumahsakit.go.id).';
    }

    if (!rawPassword) {
      errors.password = 'Password wajib diisi.';
    }

    return errors;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedEmail = email.trim();
    // Simpan hasil trim ke input agar terlihat bersih oleh user
    if (trimmedEmail !== email) {
      setEmail(trimmedEmail);
    }

    const errors = validateForm(trimmedEmail, password);
    setFieldErrors(errors);
    setFormError('');
    clearSessionNotice();

    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsSubmitting(true);
    try {
      const loggedInUser = await login(trimmedEmail, password);
      navigate(getPostLoginRoute(loggedInUser.role), { replace: true });
    } catch (err) {
      if (!err.response) {
        // Server mati, koneksi putus, atau diblokir CORS
        setFormError('Gagal terhubung ke server, coba lagi.');
      } else if (err.response.status === 401) {
        setFormError(err.response.data?.message || 'Email atau password salah.');
      } else {
        setFormError(
          err.response.data?.message || 'Terjadi kesalahan saat masuk. Silakan coba lagi.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEmailChange = (e) => {
    setEmail(e.target.value);
    if (fieldErrors.email) {
      setFieldErrors((prev) => ({ ...prev, email: '' }));
    }
    if (formError) setFormError('');
  };

  const handlePasswordChange = (e) => {
    setPassword(e.target.value);
    if (fieldErrors.password) {
      setFieldErrors((prev) => ({ ...prev, password: '' }));
    }
    if (formError) setFormError('');
  };

  return (
    <main className="login-page">
      <div className="login-wrapper">
        <header className="login-header">
          <div className="logo-box" aria-label="Logo RS">
            <SquarePlus size={22} strokeWidth={2} aria-hidden="true" />
            <span className="logo-box-text">RS</span>
          </div>
          <h1 className="login-title">Dashboard Analitik RS</h1>
          <p className="login-subtitle">Sistem Monitoring Operasional (PWA)</p>
        </header>

        <section className="login-card" aria-labelledby="login-card-heading">
          <h2 id="login-card-heading" className="login-card-title">
            Masuk ke Sistem
          </h2>
          <p className="login-card-subtitle">Gunakan akun sesuai hak akses Anda.</p>

          <form onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label htmlFor="email" className="form-label">
                Email
              </label>
              <div className="input-wrapper">
                <span className="input-icon-left" aria-hidden="true">
                  <Mail size={16} strokeWidth={2} />
                </span>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  className={`form-input${fieldErrors.email ? ' is-invalid' : ''}`}
                  placeholder="nama@rumahsakit.go.id"
                  value={email}
                  onChange={handleEmailChange}
                  onBlur={() => setEmail((prev) => prev.trim())}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                />
              </div>
              {fieldErrors.email && (
                <p id="email-error" className="field-error" role="alert">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="password" className="form-label">
                Password
              </label>
              <div className="input-wrapper">
                <span className="input-icon-left" aria-hidden="true">
                  <Lock size={16} strokeWidth={2} />
                </span>
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className={`form-input has-right-action${
                    fieldErrors.password ? ' is-invalid' : ''
                  }`}
                  placeholder="••••••••"
                  value={password}
                  onChange={handlePasswordChange}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                />
                <Button
                  type="button"
                  className="password-toggle-btn"
                  variant="secondary"
                  size="icon"
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={isSubmitting}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                  title={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </Button>
              </div>
              {fieldErrors.password && (
                <p id="password-error" className="field-error" role="alert">
                  {fieldErrors.password}
                </p>
              )}
            </div>

            {formError && (
              <div className="alert-box alert-box--danger" role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}

            <Button
              type="submit"
              className="btn-primary"
              variant="primary"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={16} className="spin" aria-hidden="true" />
                  <span>Memproses...</span>
                </>
              ) : (
                <>
                  <span>Masuk</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </>
              )}
            </Button>
          </form>
        </section>

        <footer className="role-banner" aria-label="Daftar hak akses">
          Peran: Manajemen &middot; Farmasi &middot; Perawat / Pelayanan &middot; Dokter &middot; Kasir &middot; Admin IT
        </footer>
      </div>
    </main>
  );
}
