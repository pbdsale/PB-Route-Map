import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, ShieldCheck, WifiOff } from 'lucide-react';
import { AuthUser } from '../types/auth';
import {
  bootstrapFirstAdmin,
  fetchSetupStatus,
  loginWithUsername,
} from '../services/apiClient';

interface LoginPageProps {
  isOnline: boolean;
  onAuthenticated: (user: AuthUser) => void;
  onContinueOffline: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  isOnline,
  onAuthenticated,
  onContinueOffline,
}) => {
  const [needsSetup, setNeedsSetup] = useState<boolean>(false);
  const [checkingSetup, setCheckingSetup] = useState<boolean>(true);

  // Sign-In state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // First-Time Admin Setup state
  const [regUsername, setRegUsername] = useState('');
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetchSetupStatus();
        if (!active) return;
        setNeedsSetup(res.needsSetup);
      } catch {
        // Server unreachable (offline)
      } finally {
        if (active) setCheckingSetup(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const { user } = await loginWithUsername({
        username: loginUsername,
        password: loginPassword,
      });
      onAuthenticated(user);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (regPassword.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const { user } = await bootstrapFirstAdmin({
        username: regUsername,
        password: regPassword,
        displayName: regDisplayName.trim() || regUsername.trim(),
      });
      setNeedsSetup(false);
      onAuthenticated(user);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create Admin account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="h-screen w-screen overflow-y-auto bg-gradient-to-br from-purple-50/50 via-slate-50 to-pink-50/40 text-slate-900 flex flex-col">
      {/* Minimal Header */}
      <header className="h-14 shrink-0 bg-white/90 backdrop-blur-md border-b border-purple-100 px-6 lg:px-10 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 shrink-0">
          <img
            src="/assets/aistudio/PB_Routes_App_Icon_2d0ae118.png"
            alt="PB Routes icon"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-xl object-cover border border-purple-200 shadow-xs shrink-0"
          />
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display">
            PB Route Map
          </span>
        </div>
        <span className="text-xs font-medium text-purple-700 whitespace-nowrap shrink-0">
          Territory &amp; Customer Routing
        </span>
      </header>

      {/* Centered SaaS Login Portal */}
      <main className="flex-1 flex items-center justify-center p-6 lg:p-10">
        <div className="w-full max-w-md border border-purple-100 rounded-2xl bg-white/95 backdrop-blur-sm p-7 sm:p-9 shadow-xl shadow-purple-950/5 space-y-6">
          {/* Centered Large Logo, App Name & Tagline */}
          <div className="flex flex-col items-center text-center pb-5 border-b border-purple-100 space-y-3">
            <img
              src="/assets/aistudio/PB_Routes_App_Icon_2d0ae118.png"
              alt="PB Routes app icon"
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-2xl object-cover border-2 border-purple-200 shadow-md ring-4 ring-purple-50"
            />
            <div className="space-y-1">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-display">
                PB Route Map
              </h1>
              <p className="text-xs font-semibold text-purple-700 tracking-wide uppercase">
                Field Sales &amp; Territory Workspace
              </p>
            </div>
          </div>

          {!isOnline && (
            <div
              role="status"
              className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900"
            >
              <WifiOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                You appear to be offline. Use <strong>Continue Offline</strong> below to open your
                cached map and customer list.
              </span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium"
            >
              {errorMessage}
            </div>
          )}

          {checkingSetup ? (
            <div className="py-12 flex items-center justify-center gap-2.5 text-xs text-purple-700 font-medium">
              <Loader2 className="w-5 h-5 animate-spin text-purple-600" />
              <span>Checking workspace accounts...</span>
            </div>
          ) : needsSetup ? (
            /* FIRST-TIME ADMIN SETUP FORM */
            <form onSubmit={handleSetupSubmit} className="space-y-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-50 text-purple-700 text-[11px] font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5 text-purple-600" />
                  <span>Initial Admin Setup</span>
                </div>
                <h2 className="text-lg font-bold tracking-tight text-slate-900 font-display">
                  Create primary Admin account
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Welcome! Set up your Admin username and password to initialize the workspace.
                </p>
              </div>

              <div>
                <label
                  htmlFor="setup-username"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Admin Username *
                </label>
                <input
                  id="setup-username"
                  type="text"
                  required
                  minLength={3}
                  maxLength={32}
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="e.g. admin"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-600/20 focus:border-purple-600"
                />
              </div>

              <div>
                <label
                  htmlFor="setup-display"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Display Name
                </label>
                <input
                  id="setup-display"
                  type="text"
                  maxLength={80}
                  value={regDisplayName}
                  onChange={(e) => setRegDisplayName(e.target.value)}
                  placeholder="e.g. Administrator"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-600/20 focus:border-purple-600"
                />
              </div>

              <div>
                <label
                  htmlFor="setup-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Password * (min 6 characters)
                </label>
                <div className="relative">
                  <input
                    id="setup-password"
                    type={showRegPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    maxLength={128}
                    autoComplete="new-password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Create secure password"
                    className="w-full min-h-[44px] pl-3.5 pr-10 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-600/20 focus:border-purple-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                    aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                  >
                    {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="setup-confirm-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Confirm Password *
                </label>
                <input
                  id="setup-confirm-password"
                  type={showRegPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  maxLength={128}
                  autoComplete="new-password"
                  value={regConfirmPassword}
                  onChange={(e) => setRegConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-600/20 focus:border-purple-600"
                />
              </div>

              <button
                type="submit"
                disabled={!isOnline || submitting}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl bg-gradient-to-r from-purple-700 to-pink-600 text-white hover:from-purple-800 hover:to-pink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-600 focus-visible:ring-offset-2 transition-all shadow-md shadow-purple-900/10 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Creating Admin...</span>
                  </>
                ) : (
                  <span>Create Admin &amp; Enter Workspace</span>
                )}
              </button>
            </form>
          ) : (
            /* SIGN IN FORM */
            <form onSubmit={handleSignInSubmit} className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-lg font-bold tracking-tight text-slate-900 font-display">
                  Sign in to workspace
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Enter your assigned username and password provided by your Admin.
                </p>
              </div>

              <div>
                <label
                  htmlFor="login-username"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Username
                </label>
                <input
                  id="login-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="e.g. admin or rep01"
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-600/20 focus:border-purple-600"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full min-h-[44px] pl-3.5 pr-10 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-600/20 focus:border-purple-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={!isOnline || submitting}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl bg-gradient-to-r from-purple-700 to-pink-600 text-white hover:from-purple-800 hover:to-pink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-600 focus-visible:ring-offset-2 transition-all shadow-md shadow-purple-900/10 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <span>Sign In</span>
                )}
              </button>
            </form>
          )}

          {/* Offline Local Cache Option */}
          <div className="space-y-3 pt-2">
            <div className="relative flex items-center">
              <div className="flex-grow border-t border-purple-100" />
              <span className="px-3 text-xs text-slate-400">or</span>
              <div className="flex-grow border-t border-purple-100" />
            </div>

            <button
              type="button"
              onClick={onContinueOffline}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl border border-purple-200 bg-white text-purple-900 hover:bg-purple-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-600 focus-visible:ring-offset-2 transition-colors whitespace-nowrap"
            >
              <span>Continue Offline (Local Cache)</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
