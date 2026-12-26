import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  BellRing,
  FileSpreadsheet,
  Loader2,
  Video,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { EcoLogo } from '../components/EcoLogo';
import { ThemeToggle } from '../components/ThemeToggle';

function getSafeRedirectPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return '/dashboard';
  }
  return raw;
}

function formatAuthError(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (typeof err === 'object' && err !== null && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return 'Unable to sign in with Google right now.';
}

const FEATURE_PILLS = [
  { label: 'Instant Rooms', icon: Video },
  { label: 'Smart Action Sheets', icon: FileSpreadsheet },
  { label: 'Automated Knocks', icon: BellRing },
] as const;

export function LandingPage() {
  const { user, loading, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const prefersReducedMotion = useReducedMotion();

  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stateFrom = (location.state as { from?: string } | null)?.from;
  const queryRedirect = searchParams.get('redirect');
  const redirectTarget = getSafeRedirectPath(stateFrom ?? queryRedirect);
  const isRoomRedirect = redirectTarget.startsWith('/room/');

  useEffect(() => {
    document.title = 'ECO — Collaborative Meetings & Intelligence';
  }, []);

  if (!loading && user) {
    return <Navigate to={redirectTarget} replace />;
  }

  const handleGoogleSignIn = async () => {
    setError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-gradient-to-b from-[#F6F7FB] via-[#EFF2FC] to-[#E3ECFF] text-[#1C1B33] dark:from-[#0B0C18] dark:via-[#101225] dark:to-[#151836] dark:text-[#F1F0FB]">
      {/* Micro-grid, soft mesh orb, and subtle tactile film grain */}
      <div aria-hidden="true" className="eco-grid-bg pointer-events-none absolute inset-0" />
      <div
        aria-hidden="true"
        className="eco-mesh-accent pointer-events-none absolute -top-28 right-[8%] h-[26rem] w-[26rem] rounded-full opacity-35 blur-[95px] dark:opacity-22"
      />
      <div
        aria-hidden="true"
        className="eco-mesh-accent pointer-events-none absolute -bottom-24 left-1/2 h-[22rem] w-[42rem] -translate-x-1/2 rounded-full opacity-25 blur-[110px] dark:opacity-20"
      />
      <div aria-hidden="true" className="eco-grain pointer-events-none absolute inset-0" />

      {/* Concentric SVG acoustic ripple arcs radiating from bottom center */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center overflow-hidden"
      >
        <svg
          viewBox="0 0 1200 460"
          fill="none"
          className="h-[260px] w-[1100px] max-w-none sm:h-[340px] sm:w-[1320px]"
        >
          <defs>
            <linearGradient id="ecoRippleStroke" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#7DB9FF" stopOpacity="0.15" />
              <stop offset="50%" stopColor="#6D5EF5" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#9B91FF" stopOpacity="0.15" />
            </linearGradient>
          </defs>
          <circle
            cx="600"
            cy="460"
            r="170"
            stroke="url(#ecoRippleStroke)"
            strokeWidth="1.5"
            className="eco-ripple-arc"
            style={{ animationDelay: '0s' }}
          />
          <circle
            cx="600"
            cy="460"
            r="260"
            stroke="url(#ecoRippleStroke)"
            strokeWidth="1.4"
            className="eco-ripple-arc"
            style={{ animationDelay: '1.1s' }}
          />
          <circle
            cx="600"
            cy="460"
            r="355"
            stroke="url(#ecoRippleStroke)"
            strokeWidth="1.25"
            className="eco-ripple-arc"
            style={{ animationDelay: '2.2s' }}
          />
          <circle
            cx="600"
            cy="460"
            r="450"
            stroke="url(#ecoRippleStroke)"
            strokeWidth="1.15"
            className="eco-ripple-arc"
            style={{ animationDelay: '3.3s' }}
          />
          <circle
            cx="600"
            cy="460"
            r="550"
            stroke="url(#ecoRippleStroke)"
            strokeWidth="1"
            className="eco-ripple-arc"
            style={{ animationDelay: '4.4s' }}
          />
        </svg>
      </div>

      {/* Minimal Top Header */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6 sm:px-8">
        <EcoLogo size="md" />

        <div className="flex items-center gap-3">
          <div className="eco-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-[#5C5E78] dark:text-[#A7AAC8]">
            <span
              aria-hidden="true"
              className="eco-mesh-accent h-2 w-2 rounded-full shadow-[0_0_8px_rgba(109,94,245,0.5)]"
            />
            <span className="hidden sm:inline">AI Meeting Workspace</span>
            <span className="sm:hidden">AI Workspace</span>
          </div>
          <ThemeToggle />
        </div>
      </header>

      {/* Main Editorial Two-Column Hero + Sign-In Card */}
      <main className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-6 pt-6 pb-20 sm:px-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 lg:pt-8">
        {/* Left Column */}
        <motion.section
          aria-labelledby="hero-heading"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-8"
        >
          <div className="space-y-5">
            <h1
              id="hero-heading"
              className="font-display text-4xl leading-[1.08] font-extrabold tracking-tight text-[#1C1B33] sm:text-5xl lg:text-[3.5rem] dark:text-[#F1F0FB]"
            >
              Every meeting,{' '}
              <span className="bg-gradient-to-r from-[#6D5EF5] via-[#7E74FA] to-[#569DF8] bg-clip-text text-transparent dark:from-[#9B91FF] dark:via-[#B2A8FF] dark:to-[#7DB9FF]">
                clearly echoed.
              </span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#5C5E78] sm:text-lg dark:text-[#A7AAC8]">
              Host live video calls with real-time AI notes that distill decisions into clean
              action sheets and automated deadline knocks.
            </p>
          </div>

          <ul className="flex flex-wrap items-center gap-3">
            {FEATURE_PILLS.map(({ label, icon: Icon }) => (
              <li
                key={label}
                className="eco-glass inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-[#1C1B33] dark:text-[#F1F0FB]"
              >
                <Icon className="h-3.5 w-3.5 text-[#6D5EF5] dark:text-[#9B91FF]" aria-hidden="true" />
                <span>{label}</span>
              </li>
            ))}
          </ul>
        </motion.section>

        {/* Right Column: Frosted-Glass Sign-In Card */}
        <motion.section
          aria-labelledby="login-heading"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="w-full"
        >
          <div className="eco-glass relative overflow-hidden rounded-[28px] p-8 sm:p-10">
            {/* Subtle top acoustic accent line */}
            <div
              aria-hidden="true"
              className="eco-mesh-accent pointer-events-none absolute inset-x-0 top-0 h-1.5 opacity-80"
            />

            <div className="space-y-2.5">
              <h2
                id="login-heading"
                className="font-display text-2xl font-bold tracking-tight text-[#1C1B33] dark:text-[#F1F0FB]"
              >
                Welcome to ECO
              </h2>
              <p className="text-sm leading-relaxed text-[#5C5E78] dark:text-[#A7AAC8]">
                {isRoomRedirect
                  ? 'Sign in with Google to step straight into your live meeting room.'
                  : 'Sign in with Google to host rooms, capture notes, and send task sheets.'}
              </p>
            </div>

            {isRoomRedirect && (
              <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-[#6D5EF5]/20 bg-[#6D5EF5]/8 px-4 py-3 text-xs text-[#3F34B8] dark:border-[#9B91FF]/28 dark:bg-[#6D5EF5]/18 dark:text-[#D5D0FF]">
                <span>
                  Destination room:{' '}
                  <code className="font-mono font-semibold text-[#1C1B33] dark:text-[#F1F0FB]">
                    {redirectTarget.replace('/room/', '')}
                  </code>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#6D5EF5] dark:text-[#9B91FF]" aria-hidden="true" />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-6 flex items-start gap-2.5 rounded-2xl border border-rose-500/25 bg-rose-50/90 px-4 py-3.5 text-sm text-rose-900 shadow-sm dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
            )}

            <div className="mt-8 space-y-5">
              <motion.button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn || loading}
                whileHover={
                  prefersReducedMotion || signingIn || loading ? undefined : { y: -2 }
                }
                whileTap={
                  prefersReducedMotion || signingIn || loading ? undefined : { y: 0 }
                }
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-2xl border border-[#6D5EF5]/18 bg-white px-5 py-3.5 text-sm font-semibold text-[#1C1B33] shadow-[0_10px_28px_-10px_rgba(109,94,245,0.28),0_2px_8px_rgba(28,27,51,0.05)] transition-colors hover:border-[#6D5EF5]/35 hover:bg-[#FAF9FF] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#9B91FF]/28 dark:bg-[#1D203B] dark:text-[#F1F0FB] dark:shadow-[0_10px_28px_-10px_rgba(0,0,0,0.55)] dark:hover:border-[#9B91FF]/50 dark:hover:bg-[#242849]"
              >
                {signingIn || loading ? (
                  <>
                    <Loader2
                      className="h-5 w-5 animate-spin text-[#6D5EF5] dark:text-[#9B91FF]"
                      aria-hidden="true"
                    />
                    <span>{loading ? 'Checking session…' : 'Signing in with Google…'}</span>
                  </>
                ) : (
                  <>
                    <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </>
                )}
              </motion.button>

              <p className="text-center text-xs leading-relaxed text-[#5C5E78] dark:text-[#A7AAC8]">
                Protected invite links take you straight into your room right after Google
                sign-in.
              </p>
            </div>
          </div>
        </motion.section>
      </main>
    </div>
  );
}
