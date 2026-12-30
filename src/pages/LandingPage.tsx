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
import { RippleHalo } from '../components/RippleHalo';
import { MagneticButton } from '../components/MagneticButton';
import { PillGlideTabs } from '../components/motion';

type LandingNavTab = 'home' | 'calendar' | 'features';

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

const FEATURES = [
  {
    title: 'Instant Rooms',
    description:
      'Launch high-definition video calls in one click and share clean invite links that drop teammates right in.',
    icon: Video,
  },
  {
    title: 'Smart Action Sheets',
    description:
      'Capture live speech or manual notes, then turn discussions into assigned tasks with deadlines automatically.',
    icon: FileSpreadsheet,
  },
  {
    title: 'Automated Knocks',
    description:
      'Send summary task sheets by email and trigger gentle 48-hour and 24-hour reminders before work is due.',
    icon: BellRing,
  },
] as const;

export function LandingPage() {
  const { user, loading, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const prefersReducedMotion = useReducedMotion();

  const [activeNav, setActiveNav] = useState<LandingNavTab>('home');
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

  const handleNavChange = (next: LandingNavTab) => {
    if (next === 'calendar') {
      navigate('/calendar');
      return;
    }

    setActiveNav(next);
    if (next === 'features') {
      document
        .getElementById('eco-features')
        ?.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      return;
    }

    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  };

  return (
    <div className="eco-canvas-bg relative flex min-h-dvh flex-col overflow-x-clip text-[#1D4ED8] dark:text-[#FFFFFF]">
      {/* Fixed sky + royal-blue ambient glow washes & ultra-faint dark starlight */}
      <div aria-hidden="true" className="eco-aurora-layer" />
      <div aria-hidden="true" className="eco-starlight" />
      <div aria-hidden="true" className="eco-grain pointer-events-none fixed inset-0 z-0" />

      {/* Floating Minimal Header (height & horizontal container locked to Dashboard header) */}
      <header className="relative z-20 border-b border-transparent">
        <div className="mx-auto w-full max-w-6xl px-6 py-3.5 sm:px-8">
          <div className="flex min-h-[42px] items-center justify-between gap-3 md:grid md:grid-cols-[1fr_auto_1fr]">
          {/* Left: Brand Lockup */}
          <div className="flex items-center justify-start">
            <EcoLogo size="md" />
          </div>

          {/* Center: Frosted Pill Nav (desktop) */}
          <div className="hidden justify-center md:flex">
            <PillGlideTabs<LandingNavTab>
              ariaLabel="Primary navigation"
              value={activeNav}
              onChange={handleNavChange}
              size="sm"
              items={[
                { id: 'home', label: 'Home' },
                { id: 'calendar', label: 'Calendar' },
                { id: 'features', label: 'Features' },
              ]}
            />
          </div>

          {/* Right: Theme Toggle + Sign in Pill */}
          <div className="flex items-center justify-end gap-2.5 sm:gap-3">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={signingIn || loading}
              className="eco-cta-pill inline-flex min-h-9 cursor-pointer items-center justify-center rounded-full px-4 py-1.5 text-xs font-semibold text-white transition-[transform,box-shadow,background] duration-200 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-65 sm:px-5"
            >
              {signingIn ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <span>Sign in</span>
              )}
            </button>
          </div>
        </div>

        {/* Compact Centered Pill Nav (mobile) */}
        <div className="mt-3 flex justify-center md:hidden">
          <PillGlideTabs<LandingNavTab>
            ariaLabel="Primary navigation"
            value={activeNav}
            onChange={handleNavChange}
            size="sm"
            items={[
              { id: 'home', label: 'Home' },
              { id: 'calendar', label: 'Calendar' },
              { id: 'features', label: 'Features' },
            ]}
          />
        </div>
        </div>
      </header>

      {/* Top-Anchored Hero Stage (coords locked to /dashboard) */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-col items-center justify-start px-6 pt-10 pb-4 text-center sm:px-8 sm:pt-[clamp(5.25rem,11.5dvh,7.25rem)] sm:pb-5">
        <motion.section
          aria-labelledby="hero-heading"
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="flex w-full max-w-2xl flex-col items-center text-center"
        >
          <h1
            id="hero-heading"
            className="eco-gradient-heading font-display -mb-1 pb-1 text-4xl leading-[1.1] font-extrabold tracking-[-0.03em] sm:text-5xl"
          >
            From spoken words to
            <br className="hidden sm:block" /> signed-off tasks.
          </h1>

          <p className="mt-4 max-w-xl text-base leading-relaxed text-[#2563EB] sm:text-lg dark:text-[#B1B8D6]">
            No more post-meeting chaos.
          </p>

          {isRoomRedirect && (
            <div className="eco-glass mt-6 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs text-[#2563EB] dark:text-[#D5D0FF]">
              <span>
                Destination room:{' '}
                <code className="font-mono font-semibold text-[#1D4ED8] dark:text-[#FFFFFF]">
                  {redirectTarget.replace('/room/', '')}
                </code>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#8F82FF]" aria-hidden="true" />
            </div>
          )}

          {/* Concentric Stadium-Pill Ripple Halo framing the primary CTA */}
          <div className="mt-6 sm:mt-7">
            <MagneticButton disabled={signingIn || loading}>
              {({ targetRef, surfaceRef, contentRef, ringRef, surfaceStyle, contentStyle, ringStyle }) => (
                <RippleHalo
                  variant="hero"
                  ctaContainerRef={targetRef}
                  ringRef={ringRef}
                  ringStyle={ringStyle}
                >
                  <div
                    ref={surfaceRef}
                    style={surfaceStyle}
                    className="inline-flex overflow-visible"
                  >
                    <button
                      type="button"
                      onClick={() => void handleGoogleSignIn()}
                      disabled={signingIn || loading}
                      className="eco-cta-pill inline-flex min-h-12 min-w-[204px] cursor-pointer items-center justify-center rounded-full px-7 py-3 text-sm font-semibold text-white whitespace-nowrap transition-[box-shadow,background,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-65 sm:min-h-[52px] sm:min-w-[212px] sm:px-8 sm:text-[15px]"
                    >
                      <span
                        ref={contentRef}
                        style={contentStyle}
                        className="inline-flex items-center justify-center gap-2"
                      >
                        {signingIn || loading ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>{loading ? 'Checking session…' : 'Signing in…'}</span>
                          </>
                        ) : (
                          <>
                            <span>Get started</span>
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </>
                        )}
                      </span>
                    </button>
                  </div>
                </RippleHalo>
              )}
            </MagneticButton>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 flex max-w-md items-start gap-2.5 rounded-2xl border border-rose-500/25 bg-rose-50/90 px-4 py-3 text-left text-xs text-rose-900 shadow-sm dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}
        </motion.section>
      </main>

      {/* Clean Minimal Features Section */}
      <section
        id="eco-features"
        aria-labelledby="features-heading"
        className="relative z-10 mx-auto w-full max-w-6xl scroll-mt-8 px-6 pb-6 sm:px-8 sm:pb-6"
      >
        <div className="mb-4 text-center">
          <h2
            id="features-heading"
            className="font-display text-xl font-bold tracking-tight text-[#1D4ED8] md:text-2xl dark:text-[#FFFFFF]"
          >
            Built for meetings that ship.
          </h2>
          <p className="mx-auto mt-1 max-w-lg text-xs text-[#2563EB] sm:text-sm dark:text-[#B1B8D6]">
            Every call stays organized from hello to follow-through.
          </p>
        </div>

        <div className="grid gap-3.5 sm:gap-4 md:grid-cols-3">
          {FEATURES.map(({ title, description, icon: Icon }) => (
            <article
              key={title}
              className="eco-glass flex flex-col gap-2 rounded-2xl p-4 transition-transform duration-200 hover:-translate-y-0.5 motion-reduce:transition-none"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#2563EB]/20 bg-[#EFF6FF] text-[#2563EB] dark:border-[rgba(180,190,255,0.18)] dark:bg-[#8F82FF]/15 dark:text-[#C8C2FF]">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <h3 className="font-display text-sm font-semibold text-[#1D4ED8] dark:text-[#FFFFFF]">
                {title}
              </h3>
              <p className="text-xs leading-relaxed text-[#2563EB] dark:text-[#B1B8D6]">
                {description}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
