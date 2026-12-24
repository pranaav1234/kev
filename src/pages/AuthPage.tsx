import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BOOTSTRAP_ADMIN_EMAIL, formatFriendlyAuthError } from '../services/firebase';

function resolveSafeNext(raw: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }
  return null;
}

export function AuthPage({
  defaultMode = 'login',
}: {
  defaultMode?: 'login' | 'forgot';
  adminOnly?: boolean;
}) {
  const {
    user,
    siteContent,
    signInWithEmail,
    signInWithGoogle,
    sendPasswordReset,
    resendVerificationEmail,
    refreshSession,
    logout,
  } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const safeNext = resolveSafeNext(searchParams.get('next'));
  const deniedParam = searchParams.get('denied') === '1';

  const [mode, setMode] = useState<'login' | 'forgot'>(defaultMode === 'forgot' ? 'forgot' : 'login');
  const [email, setEmail] = useState(BOOTSTRAP_ADMIN_EMAIL);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState(BOOTSTRAP_ADMIN_EMAIL);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    deniedParam
      ? {
          type: 'err',
          text: `Access denied. Sign in with your verified administrator account (${BOOTSTRAP_ADMIN_EMAIL}).`,
        }
      : null
  );

  useEffect(() => {
    if (user && (user.role === 'admin' || user.role === 'staff')) {
      navigate(safeNext || '/admin', { replace: true });
    }
  }, [user, navigate, safeNext]);

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setBusy(true);
    try {
      const signedIn = await signInWithEmail(email, password);
      if (signedIn.role === 'admin' || signedIn.role === 'staff') {
        navigate(safeNext || '/admin', { replace: true });
      } else if (!signedIn.emailVerified) {
        setNotice({
          type: 'err',
          text: 'Your email address is not verified yet. Verify it using the link sent to your inbox (or use Continue with Google below).',
        });
      } else {
        setNotice({
          type: 'err',
          text: `${signedIn.email} is not authorized as an administrator. Sign in with ${BOOTSTRAP_ADMIN_EMAIL}.`,
        });
      }
    } catch (err) {
      setNotice({ type: 'err', text: formatFriendlyAuthError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setNotice(null);
    setBusy(true);
    try {
      const signedIn = await signInWithGoogle();
      if (signedIn.role === 'admin' || signedIn.role === 'staff') {
        navigate(safeNext || '/admin', { replace: true });
      } else {
        setNotice({
          type: 'err',
          text: `${signedIn.email} is not authorized as an administrator. Sign in with ${BOOTSTRAP_ADMIN_EMAIL}.`,
        });
      }
    } catch (err) {
      setNotice({ type: 'err', text: formatFriendlyAuthError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setBusy(true);
    try {
      await sendPasswordReset(resetEmail);
      setNotice({
        type: 'ok',
        text: `If an account exists for ${resetEmail.trim()}, a password reset link has been sent to that inbox.`,
      });
    } catch (err) {
      setNotice({ type: 'err', text: formatFriendlyAuthError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setNotice(null);
    setBusy(true);
    try {
      await resendVerificationEmail();
      setNotice({ type: 'ok', text: 'Verification email sent. Open the link in your inbox, then click Refresh Status.' });
    } catch (err) {
      setNotice({ type: 'err', text: formatFriendlyAuthError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    setBusy(true);
    try {
      await refreshSession();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-[460px]">
        <div className="mb-8 flex items-center justify-between text-xs font-medium text-[#5A544C]">
          <Link to="/" className="inline-flex items-center gap-1.5 hover:text-[#1C1B19]">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </Link>
          <span className="text-[#8D867B]">{siteContent?.companyName || 'Kaveri Buildcraft'}</span>
        </div>

        <div className="text-center">
          <p className="text-xs font-semibold tracking-wide text-[#B85C38]">Private Staff &amp; Admin Console</p>
          <h1 className="mt-2 font-display text-3xl font-medium text-[#1C1B19]">
            {mode === 'login' ? 'Administrator sign in' : 'Reset admin password'}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#6A645B]">
            Restricted to authorized administrators only. Customers do not need an account to book a site visit.
          </p>
        </div>

        <div className="mt-8 rounded-lg border border-[#E4DFD8] bg-[#FFFFFF] p-8">
          {notice && (
            <div
              className={`mb-5 rounded-md border p-3.5 text-xs leading-relaxed ${
                notice.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              {notice.text}
            </div>
          )}

          {user && user.role !== 'admin' && user.role !== 'staff' ? (
            <div className="space-y-4 text-sm text-[#5A544C]">
              <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
                <p className="font-semibold">Signed in as {user.email}</p>
                {!user.emailVerified ? (
                  <p className="mt-1">
                    Please verify this email address first before accessing customer enquiries and bookings.
                  </p>
                ) : (
                  <p className="mt-1">
                    This account does not have administrator access. Sign out and sign in with{' '}
                    <span className="font-mono">{BOOTSTRAP_ADMIN_EMAIL}</span>.
                  </p>
                )}
              </div>
              {!user.emailVerified && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleResendVerification}
                    className="flex-1 rounded-md border border-[#D4CEC4] px-3 py-2 text-xs font-medium text-[#1C1B19] hover:border-[#1C1B19]"
                  >
                    Resend Verification Email
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRefreshVerification}
                    className="flex-1 rounded-md bg-[#1C1B19] px-3 py-2 text-xs font-medium text-white hover:bg-[#B85C38]"
                  >
                    Refresh Status
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => logout()}
                className="w-full rounded-md border border-[#D4CEC4] py-2.5 text-xs font-medium text-[#1C1B19] hover:border-[#1C1B19]"
              >
                Sign Out &amp; Switch Account
              </button>
            </div>
          ) : mode === 'login' ? (
            <div className="space-y-5">
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleSignIn}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#1C1B19] py-3 text-sm font-medium text-white hover:bg-[#B85C38] disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4 text-[#E6A484]" />
                Continue with Google
              </button>

              <div className="flex items-center gap-3 text-[11px] text-[#8D867B]">
                <div className="h-px flex-1 bg-[#E4DFD8]" />
                <span>or sign in with email &amp; password</span>
                <div className="h-px flex-1 bg-[#E4DFD8]" />
              </div>

              <form onSubmit={handleEmailSignIn} className="space-y-4">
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
                        setResetEmail(email);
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
                  className="flex w-full items-center justify-center gap-2 rounded-md border border-[#D4CEC4] bg-[#FFFFFF] py-2.5 text-sm font-medium text-[#1C1B19] hover:border-[#1C1B19] disabled:opacity-50"
                >
                  <KeyRound className="h-4 w-4" />
                  {busy ? 'Signing in...' : 'Sign In'}
                </button>
              </form>

              <p className="text-center text-[11px] leading-relaxed text-[#6A645B]">
                Connected directly to Firebase Cloud. First time using Email &amp; Password? Enable it under{' '}
                <span className="font-medium text-[#1C1B19]">Firebase Console → Authentication → Sign-in method</span>,
                or use <span className="font-medium text-[#1C1B19]">Continue with Google</span> with{' '}
                <span className="font-mono">{BOOTSTRAP_ADMIN_EMAIL}</span>.
              </p>
            </div>
          ) : (
            <form onSubmit={handlePasswordReset} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Administrator Email</label>
                <input
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-md bg-[#1C1B19] py-3 text-sm font-medium text-white hover:bg-[#B85C38] disabled:opacity-50"
              >
                {busy ? 'Sending reset link...' : 'Send Password Reset Email'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setNotice(null);
                }}
                className="w-full text-center text-xs font-medium text-[#5A544C] hover:text-[#1C1B19] hover:underline"
              >
                Back to Sign In
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
