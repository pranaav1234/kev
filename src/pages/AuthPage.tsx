import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, KeyRound, ShieldCheck, Smartphone } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, extractErrorMessage } from '../services/api';

type AuthMode = 'login' | 'register' | 'otp' | 'admin_otp' | 'forgot' | 'claim_admin';

function resolveSafeNext(raw: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }
  return null;
}

export function AuthPage({
  defaultMode = 'login',
  adminOnly = false,
}: {
  defaultMode?: AuthMode;
  adminOnly?: boolean;
}) {
  const { user, applyAuthResponse, systemStatus, apiError, statusLoaded, refreshContent, siteContent } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const safeNext = resolveSafeNext(searchParams.get('next'));
  const redirectedForQuote = Boolean(safeNext && safeNext.startsWith('/quote'));

  const [mode, setMode] = useState<AuthMode>(defaultMode);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMode(defaultMode);
    setNotice(null);
  }, [defaultMode]);

  useEffect(() => {
    if (!adminOnly || !systemStatus) return;
    if (!systemStatus.adminConfigured) {
      setMode('claim_admin');
    } else if (!systemStatus.smsConfigured && defaultMode === 'admin_otp') {
      setMode('login');
    }
  }, [adminOnly, systemStatus, defaultMode]);

  useEffect(() => {
    if (adminOnly && user && (user.role === 'admin' || user.role === 'staff')) {
      navigate(safeNext || '/admin', { replace: true });
    }
  }, [adminOnly, user, navigate, safeNext]);

  // Email/password login
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registration
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);

  // OTP Login (Customer)
  const [otpPhone, setOtpPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');

  // Restricted Admin OTP Login
  const [adminOtpPhone, setAdminOtpPhone] = useState('');
  const [adminOtpSent, setAdminOtpSent] = useState(false);
  const [adminOtpCode, setAdminOtpCode] = useState('');

  // Forgot/Reset
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetRequested, setResetRequested] = useState(false);

  // Inline first-run Admin Setup
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminSetupToken, setAdminSetupToken] = useState('');

  const handlePostAuthRedirect = (role: string) => {
    if (safeNext) {
      navigate(safeNext, { replace: true });
      return;
    }
    navigate(role === 'admin' || role === 'staff' ? '/admin' : '/dashboard', { replace: true });
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setBusy(true);
    try {
      const res = await api.post('/auth/login', { email, password });
      applyAuthResponse(res.data.user, res.data.token);
      handlePostAuthRedirect(res.data.user.role);
    } catch (err) {
      setNotice({ type: 'err', text: extractErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (regPassword !== regConfirm) {
      setNotice({ type: 'err', text: 'Passwords do not match.' });
      return;
    }
    setBusy(true);
    try {
      const res = await api.post('/auth/register', {
        name: regName,
        email: regEmail,
        phone: regPhone,
        password: regPassword,
        acceptTerms,
      });
      applyAuthResponse(res.data.user, res.data.token);
      handlePostAuthRedirect(res.data.user.role);
    } catch (err) {
      setNotice({ type: 'err', text: extractErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async () => {
    setNotice(null);
    setBusy(true);
    try {
      const res = await api.post('/auth/otp/send', { phone: otpPhone });
      setOtpSent(true);
      setNotice({ type: 'ok', text: res.data.message });
    } catch (err) {
      setNotice({ type: 'err', text: extractErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setBusy(true);
    try {
      const res = await api.post('/auth/otp/verify', { phone: otpPhone, otp: otpCode });
      applyAuthResponse(res.data.user, res.data.token);
      handlePostAuthRedirect(res.data.user.role);
    } catch (err) {
      setNotice({ type: 'err', text: extractErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleSendAdminOtp = async () => {
    setNotice(null);
    setBusy(true);
    try {
      const res = await api.post('/auth/admin/otp/send', { phone: adminOtpPhone });
      setAdminOtpSent(true);
      setNotice({ type: 'ok', text: res.data.message });
    } catch (err) {
      setNotice({ type: 'err', text: extractErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyAdminOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setBusy(true);
    try {
      const res = await api.post('/auth/admin/otp/verify', { phone: adminOtpPhone, otp: adminOtpCode });
      applyAuthResponse(res.data.user, res.data.token);
      navigate('/admin', { replace: true });
    } catch (err) {
      setNotice({ type: 'err', text: extractErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setBusy(true);
    try {
      const res = await api.post('/auth/forgot-password', { email: forgotEmail });
      if (res.data?.emailSent === false) {
        setResetRequested(false);
        setNotice({ type: 'err', text: res.data.error || 'Password reset email delivery is unavailable.' });
        return;
      }
      setResetRequested(true);
      setNotice({ type: 'ok', text: res.data.message });
    } catch (err) {
      setResetRequested(false);
      setNotice({ type: 'err', text: extractErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setBusy(true);
    try {
      const res = await api.post('/auth/reset-password', {
        email: forgotEmail,
        token: resetToken,
        newPassword,
      });
      setNotice({ type: 'ok', text: res.data.message });
      setMode('login');
    } catch (err) {
      setNotice({ type: 'err', text: extractErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setBusy(true);
    try {
      const res = await api.post('/auth/claim-admin', {
        name: adminName,
        email: adminEmail,
        phone: adminPhone,
        password: adminPassword,
        ...(adminSetupToken.trim() ? { setupToken: adminSetupToken.trim() } : {}),
      });
      applyAuthResponse(res.data.user, res.data.token);
      await refreshContent();
      navigate('/admin');
    } catch (err) {
      setNotice({ type: 'err', text: extractErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-[460px]">
        {adminOnly && (
          <div className="mb-8 text-center">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A544C] hover:text-[#1C1B19]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to {siteContent?.companyName || 'Kaveri Buildcraft'}
            </Link>
          </div>
        )}

        <div className="text-center">
          <p className="text-xs font-semibold tracking-wide text-[#B85C38]">
            {adminOnly ? 'Private Staff & Admin Console' : 'Customer & Staff Portal'}
          </p>
          <h1 className="mt-2 font-display text-3xl font-medium text-[#1C1B19]">
            {mode === 'login' && (adminOnly ? 'Administrator sign in' : 'Sign in to your account')}
            {mode === 'register' && 'Create a customer account'}
            {mode === 'otp' && 'Sign in with mobile OTP'}
            {mode === 'admin_otp' && 'Administrator mobile OTP login'}
            {mode === 'forgot' && 'Reset your password'}
            {mode === 'claim_admin' && 'First-run administrator setup'}
          </h1>
          {adminOnly && (
            <p className="mt-2 text-xs text-[#6A645B]">
              This page is restricted to authorized administrators only. Customers do not need an account to book a site visit.
            </p>
          )}
          {!adminOnly && redirectedForQuote && (
            <p className="mt-3 text-sm text-[#5A544C]">
              Please sign in or create an account before requesting a quotation so you can upload documents and track your estimate securely.
            </p>
          )}
        </div>

        {/* Mode Switcher */}
        {adminOnly ? (
          <div className="mt-8 grid grid-cols-2 gap-1 rounded-lg bg-[#ECE8E1] p-1 text-xs font-medium">
            {systemStatus && !systemStatus.smsConfigured ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setNotice(null);
                  }}
                  className={`rounded-md py-2 whitespace-nowrap ${
                    mode === 'login' ? 'bg-[#1C1B19] text-white shadow-xs' : 'text-[#5A544C]'
                  }`}
                >
                  Email &amp; Password
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('admin_otp');
                    setNotice(null);
                  }}
                  className={`rounded-md py-2 whitespace-nowrap ${
                    mode === 'admin_otp' ? 'bg-[#1C1B19] text-white shadow-xs' : 'text-[#5A544C]'
                  }`}
                >
                  Mobile OTP (SMS Off)
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMode('admin_otp');
                    setNotice(null);
                  }}
                  className={`rounded-md py-2 whitespace-nowrap ${
                    mode === 'admin_otp' ? 'bg-[#1C1B19] text-white shadow-xs' : 'text-[#5A544C]'
                  }`}
                >
                  Admin Mobile OTP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setNotice(null);
                  }}
                  className={`rounded-md py-2 whitespace-nowrap ${
                    mode === 'login' ? 'bg-white text-[#1C1B19] shadow-xs' : 'text-[#5A544C]'
                  }`}
                >
                  Email &amp; Password
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-4 gap-1 rounded-lg bg-[#ECE8E1] p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setNotice(null);
              }}
              className={`rounded-md py-2 whitespace-nowrap ${mode === 'login' ? 'bg-white text-[#1C1B19] shadow-xs' : 'text-[#5A544C]'}`}
            >
              Email
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('otp');
                setNotice(null);
              }}
              className={`rounded-md py-2 whitespace-nowrap ${mode === 'otp' ? 'bg-white text-[#1C1B19] shadow-xs' : 'text-[#5A544C]'}`}
            >
              Mobile OTP
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setNotice(null);
              }}
              className={`rounded-md py-2 whitespace-nowrap ${mode === 'register' ? 'bg-white text-[#1C1B19] shadow-xs' : 'text-[#5A544C]'}`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('admin_otp');
                setNotice(null);
              }}
              className={`rounded-md py-2 whitespace-nowrap ${mode === 'admin_otp' ? 'bg-[#1C1B19] text-white shadow-xs' : 'text-[#5A544C]'}`}
            >
              Admin OTP
            </button>
          </div>
        )}

      <div className="mt-6 rounded-lg border border-[#E4DFD8] bg-[#FFFFFF] p-8">
        {apiError && (
          <div className="mb-5 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
            <p className="font-semibold">Backend Connection Unavailable</p>
            <p className="mt-1">{apiError}</p>
            <button
              type="button"
              onClick={() => refreshContent()}
              className="mt-2 font-semibold underline hover:text-[#B85C38]"
            >
              Retry Connection
            </button>
          </div>
        )}
        {notice && (
          <div
            className={`mb-5 rounded-md border p-3 text-sm ${
              notice.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            {notice.text}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            {adminOnly && systemStatus?.envAdminOverride && (
              <div className="rounded-md border border-[#E4DFD8] bg-[#FAF8F5] p-3 text-xs leading-relaxed text-[#5A544C]">
                <p className="font-semibold text-[#1C1B19]">Administrator Credentials Active</p>
                <p className="mt-1">
                  Sign in with the <span className="font-mono text-[#1C1B19]">ADMIN_EMAIL</span> and{' '}
                  <span className="font-mono text-[#1C1B19]">ADMIN_PASSWORD</span> saved in your server secrets.
                </p>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#1C1B19]">Email Address</label>
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
              />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-[#1C1B19]">Password</label>
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot');
                    setNotice(null);
                  }}
                  className="text-xs text-[#B85C38] hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative mt-1.5">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 pr-10 text-sm focus:border-[#B85C38] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-[#6A645B] hover:text-[#1C1B19]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-md bg-[#1C1B19] py-3 text-sm font-medium text-white hover:bg-[#B85C38] disabled:opacity-50"
            >
              <KeyRound className="h-4 w-4" />
              {busy ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        )}

        {mode === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="text-xs leading-relaxed text-[#6A645B]">
              Enter your 10-digit Indian mobile number. OTPs are dispatched server-side via MSG91 and expire after 5
              minutes.
              {systemStatus && !systemStatus.smsConfigured && (
                <p className="mt-2 text-[#944628]">
                  Note: MSG91 credentials are not configured yet on the server, so live SMS delivery is currently paused.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C1B19]">Mobile Number</label>
              <div className="mt-1.5 flex gap-2">
                <input
                  value={otpPhone}
                  onChange={(e) => setOtpPhone(e.target.value)}
                  placeholder="9840123456"
                  className="flex-1 rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm font-mono focus:border-[#B85C38] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSendOtp}
                  className="rounded-md bg-[#1C1B19] px-4 text-xs font-medium text-white hover:bg-[#B85C38] whitespace-nowrap"
                >
                  Send OTP
                </button>
              </div>
            </div>
            {otpSent && (
              <>
                <div>
                  <label className="block text-xs font-medium text-[#1C1B19]">6-Digit OTP</label>
                  <input
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    maxLength={6}
                    placeholder="••••••"
                    className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm font-mono tracking-widest focus:border-[#B85C38] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-[#B85C38] py-3 text-sm font-medium text-white"
                >
                  <Smartphone className="h-4 w-4" />
                  Verify &amp; Sign In
                </button>
              </>
            )}
          </form>
        )}

        {mode === 'admin_otp' && (
          <form onSubmit={handleVerifyAdminOtp} className="space-y-4">
            <div className="space-y-2 rounded-md border border-[#E4DFD8] bg-[#FAF8F5] p-3 text-xs leading-relaxed text-[#5A544C]">
              <p className="flex items-center gap-1.5 font-semibold text-[#1C1B19]">
                <ShieldCheck className="h-4 w-4 text-[#B85C38]" />
                Restricted Administrator Access
              </p>
              <p>
                Only mobile numbers registered for administrator/staff accounts or configured via{' '}
                <span className="font-mono text-[#1C1B19]">ADMIN_PHONE</span> /{' '}
                <span className="font-mono text-[#1C1B19]">ADMIN_PHONES</span> can receive an admin OTP.
              </p>
              {systemStatus && !systemStatus.adminOtpConfigured && (
                <div className="space-y-1.5 text-[#944628]">
                  <p>
                    No authorized admin mobile number is registered yet. Add <span className="font-mono">ADMIN_PHONE</span> in
                    server secrets or complete the one-time admin account setup with your mobile number.
                  </p>
                  {!systemStatus.adminConfigured && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('claim_admin');
                        setNotice(null);
                      }}
                      className="font-semibold underline hover:text-[#1C1B19]"
                    >
                      Set up your Administrator Account now
                    </button>
                  )}
                </div>
              )}
              {systemStatus && !systemStatus.smsConfigured && (
                <p className="text-[#944628]">
                  MSG91 SMS credentials are not configured yet, so live SMS OTP delivery is currently paused. Use Email &amp; Password to sign in immediately.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C1B19]">Authorized Admin Mobile Number</label>
              <div className="mt-1.5 flex gap-2">
                <input
                  value={adminOtpPhone}
                  onChange={(e) => setAdminOtpPhone(e.target.value)}
                  placeholder="9840123456"
                  className="flex-1 rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm font-mono focus:border-[#B85C38] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSendAdminOtp}
                  className="rounded-md bg-[#1C1B19] px-4 text-xs font-medium text-white hover:bg-[#B85C38] whitespace-nowrap disabled:opacity-50"
                >
                  Send Admin OTP
                </button>
              </div>
            </div>
            {adminOtpSent && (
              <>
                <div>
                  <label className="block text-xs font-medium text-[#1C1B19]">6-Digit Administrator OTP</label>
                  <input
                    value={adminOtpCode}
                    onChange={(e) => setAdminOtpCode(e.target.value)}
                    maxLength={6}
                    placeholder="••••••"
                    className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm font-mono tracking-widest focus:border-[#B85C38] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-[#B85C38] py-3 text-sm font-medium text-white hover:bg-[#944628] disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {busy ? 'Verifying...' : 'Verify & Open Executive Dashboard'}
                </button>
              </>
            )}
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#1C1B19]">Full Name</label>
              <input
                required
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Email Address</label>
                <input
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Mobile Number</label>
                <input
                  required
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="9840123456"
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm font-mono focus:border-[#B85C38] focus:outline-none"
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Confirm Password</label>
                <input
                  type="password"
                  required
                  value={regConfirm}
                  onChange={(e) => setRegConfirm(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                />
              </div>
            </div>
            <label className="flex items-start gap-2.5 text-xs text-[#5A544C]">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="mt-0.5 accent-[#B85C38]"
              />
              I agree to the quotation, billing, and privacy terms.
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-md bg-[#1C1B19] py-3 text-sm font-medium text-white hover:bg-[#B85C38] disabled:opacity-50"
            >
              {busy ? 'Creating account...' : 'Create Customer Account'}
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={resetRequested ? handleReset : handleForgot} className="space-y-4">
            {adminOnly && systemStatus?.envAdminOverride && (
              <div className="rounded-md border border-[#E4DFD8] bg-[#FAF8F5] p-3 text-xs leading-relaxed text-[#5A544C]">
                Your administrator password is controlled by <span className="font-mono text-[#1C1B19]">ADMIN_PASSWORD</span>{' '}
                in server secrets. Update it there to change your login password.
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#1C1B19]">Registered Email</label>
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
              />
            </div>
            {resetRequested && (
              <>
                <div>
                  <label className="block text-xs font-medium text-[#1C1B19]">Reset Code</label>
                  <input
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm font-mono focus:border-[#B85C38] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1C1B19]">New Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                  />
                </div>
              </>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-md bg-[#1C1B19] py-3 text-sm font-medium text-white hover:bg-[#B85C38]"
            >
              {resetRequested ? 'Update Password' : 'Send Reset Code'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setResetRequested(false);
                setNotice(null);
              }}
              className="w-full text-center text-xs font-medium text-[#5A544C] hover:text-[#1C1B19] hover:underline"
            >
              Back to Sign In
            </button>
          </form>
        )}

        {mode === 'claim_admin' && (
          <form onSubmit={handleClaimAdmin} className="space-y-4">
            <p className="text-xs leading-relaxed text-[#5A544C]">
              No administrator account is configured yet. Complete this one-time setup to claim the protected admin
              console. It locks automatically once saved.
            </p>
            <input
              required
              placeholder="Admin Full Name"
              value={adminName}
              onChange={(e) => setAdminName(e.target.value)}
              className="w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm"
            />
            <input
              required
              type="email"
              placeholder="Admin Email"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              className="w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm"
            />
            <input
              required
              placeholder="Admin 10-digit Mobile"
              value={adminPhone}
              onChange={(e) => setAdminPhone(e.target.value)}
              className="w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm font-mono"
            />
            <input
              required
              type="password"
              minLength={8}
              placeholder="Choose Strong Password (min 8 chars)"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              className="w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm"
            />
            {systemStatus?.setupTokenRequired && (
              <input
                required
                type="password"
                placeholder="One-time Admin Setup Token (ADMIN_SETUP_TOKEN)"
                value={adminSetupToken}
                onChange={(e) => setAdminSetupToken(e.target.value)}
                className="w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm font-mono"
              />
            )}
            <button
              type="submit"
              disabled={busy || !systemStatus}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-[#B85C38] py-3 text-sm font-medium text-white disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              Complete Admin Setup
            </button>
          </form>
        )}
      </div>

      {/* First-run Admin Setup entry (also shown with connection warning when status cannot be reached) */}
      {systemStatus && !systemStatus.adminConfigured && mode !== 'claim_admin' && (
        <div className="mt-6 rounded-lg border border-[#E4DFD8] bg-[#FFFFFF] p-4 text-center">
          <p className="text-xs text-[#5A544C]">Setting up this platform for the first time?</p>
          <button
            type="button"
            onClick={() => {
              setMode('claim_admin');
              setNotice(null);
            }}
            className="mt-1.5 text-xs font-semibold text-[#B85C38] hover:underline"
          >
            Claim the Administrator Account
          </button>
        </div>
      )}
      {statusLoaded && !systemStatus && (
        <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-center">
          <p className="text-xs font-semibold text-amber-950">Administrator Setup Status Unavailable</p>
          <p className="mt-1 text-xs leading-relaxed text-amber-900">
            First-run admin setup cannot be verified or completed until the backend API server is connected and responds.
          </p>
        </div>
      )}
      </div>
    </div>
  );
}
