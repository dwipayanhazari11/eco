import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  Calendar,
  Keyboard,
  LogOut,
  Video,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import { generateRoomId, parseRoomIdInput } from '../lib/roomUtils';
import { EcoLogo } from '../components/EcoLogo';
import { ThemeToggle } from '../components/ThemeToggle';
import { RippleHalo } from '../components/RippleHalo';
import { MagneticButton } from '../components/MagneticButton';
import { ProgressButton, type ProgressButtonStatus } from '../components/motion';

function formatLiveClock(date: Date): string {
  const time = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
  const day = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
  return `${time} • ${day}`;
}

export function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [now, setNow] = useState(() => new Date());
  const [meetingTitle, setMeetingTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [createStatus, setCreateStatus] = useState<ProgressButtonStatus>('idle');
  const [createError, setCreateError] = useState<string | null>(null);

  const [joinInput, setJoinInput] = useState('');
  const [joinStatus, setJoinStatus] = useState<ProgressButtonStatus>('idle');
  const [joinError, setJoinError] = useState<string | null>(null);

  const [avatarFailed, setAvatarFailed] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    document.title = 'Dashboard | ECO';
  }, []);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNow(new Date());
    }, 15000);
    return () => window.clearInterval(intervalId);
  }, []);

  const handleHostMeeting = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || creating) return;

    setCreateError(null);
    setCreating(true);
    setCreateStatus('loading');

    const roomId = generateRoomId();
    const cleanTitle = meetingTitle.trim() || `ECO Meeting (${roomId})`;

    try {
      await setDoc(doc(db, 'meetings', roomId), {
        roomId,
        title: cleanTitle,
        hostUid: user.uid,
        hostName: user.displayName || 'ECO Host',
        hostEmail: user.email || '',
        participants: [],
        createdAt: serverTimestamp(),
        status: 'live',
        liveNotes: [],
        tasks: [],
        summary: '',
      });

      setCreateStatus('success');
      window.setTimeout(() => {
        navigate(`/room/${roomId}`);
      }, 220);
    } catch (err) {
      setCreateError(
        err instanceof Error
          ? err.message
          : 'Could not create the meeting room in Firestore.'
      );
      setCreateStatus('error');
      setCreating(false);
    }
  };

  const handleJoinMeeting = (e: FormEvent) => {
    e.preventDefault();
    setJoinError(null);

    const parsedRoomId = parseRoomIdInput(joinInput);
    if (!parsedRoomId) {
      setJoinError('Enter a valid Room ID or paste a full ECO invite URL.');
      setJoinStatus('error');
      return;
    }

    setJoinStatus('success');
    window.setTimeout(() => {
      navigate(`/room/${encodeURIComponent(parsedRoomId)}`);
    }, 180);
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const initials = (user?.displayName || user?.email || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="eco-canvas-bg relative flex min-h-dvh flex-col overflow-x-clip text-[#1D4ED8] dark:text-[#FFFFFF]">
      {/* Fixed sky + royal-blue ambient glow washes & ultra-faint dark starlight */}
      <div aria-hidden="true" className="eco-aurora-layer" />
      <div aria-hidden="true" className="eco-starlight" />
      <div aria-hidden="true" className="eco-grain pointer-events-none fixed inset-0 z-0" />

      {/* Seamless Translucent Top Bar */}
      <header className="relative z-10 border-b border-blue-100/85 bg-white/60 backdrop-blur-md dark:border-[rgba(180,190,255,0.12)] dark:bg-[rgba(10,12,26,0.68)]">
        <div className="mx-auto flex min-h-[42px] w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3.5 sm:px-8">
          <EcoLogo size="md" />

          <div className="flex flex-wrap items-center gap-3">
            <time
              dateTime={now.toISOString()}
              className="hidden text-sm font-medium text-[#2563EB] tabular-nums sm:inline-block dark:text-[#A7AAC8]"
            >
              {formatLiveClock(now)}
            </time>

            <Link
              to="/calendar"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-blue-200/80 bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-[#1D4ED8] shadow-xs transition hover:border-[#2563EB]/45 hover:bg-white hover:text-[#2563EB] dark:border-[#9B91FF]/24 dark:bg-[#181B33]/85 dark:text-[#F1F0FB] dark:hover:border-[#9B91FF]/45 dark:hover:bg-[#1E2240] dark:hover:text-[#C5BFFF]"
            >
              <Calendar className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#9B91FF]" aria-hidden="true" />
              <span>Calendar</span>
            </Link>

            <ThemeToggle />

            <div className="eco-glass flex items-center gap-2.5 rounded-full py-1 pr-3.5 pl-1.5 shadow-none">
              {user?.photoURL && !avatarFailed ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName ? `${user.displayName} avatar` : 'User avatar'}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-7 w-7 rounded-full object-cover ring-1 ring-[#2563EB]/20 dark:ring-[#9B91FF]/30"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#EFF6FF] text-xs font-semibold text-[#1D4ED8] dark:bg-[#6D5EF5]/25 dark:text-[#C5BFFF]"
                >
                  {initials || 'U'}
                </div>
              )}

              <div className="min-w-0 text-left">
                <p className="max-w-[140px] truncate text-xs font-semibold text-[#1D4ED8] dark:text-[#F1F0FB]">
                  {user?.displayName || 'ECO User'}
                </p>
                <p className="max-w-[140px] truncate text-[11px] text-[#2563EB] dark:text-[#A7AAC8]">
                  {user?.email}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-blue-200/80 bg-white/90 px-3.5 py-1.5 text-xs font-medium text-[#2563EB] transition hover:border-[#2563EB]/40 hover:bg-white hover:text-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#9B91FF]/22 dark:bg-[#181B33]/80 dark:text-[#A7AAC8] dark:hover:border-[#9B91FF]/42 dark:hover:bg-[#1E2240] dark:hover:text-[#F1F0FB]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{loggingOut ? 'Signing out…' : 'Logout'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-start px-6 pt-10 pb-12 text-center sm:px-8 sm:pt-[clamp(5.25rem,11.5dvh,7.25rem)] sm:pb-14">
        {/* Top-Anchored Hero (coords locked to /) */}
        <section
          aria-labelledby="dashboard-hero-heading"
          className="flex w-full max-w-2xl flex-col items-center text-center"
        >
          <div>
            <h1
              id="dashboard-hero-heading"
              className="eco-gradient-heading font-display -mb-1 pb-1 text-4xl leading-[1.1] font-extrabold tracking-[-0.03em] sm:text-5xl"
            >
              From spoken words to{' '}
              <br className="hidden sm:block" /> signed-off tasks.
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-[#2563EB] sm:text-lg dark:text-[#B1B8D6]">
              No more post-meeting chaos.
            </p>
          </div>

          {/* Primary CTA anchored immediately below subtitle at exact same (x, y) & ring dimensions as / */}
          <form
            onSubmit={handleHostMeeting}
            className="mt-6 flex w-full flex-col items-center sm:mt-7"
          >
            <MagneticButton
              disabled={creating || createStatus === 'loading'}
              className="justify-center"
            >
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
                    <ProgressButton
                      type="submit"
                      variant="primary"
                      size="lg"
                      status={createStatus}
                      idleLabel="New meeting"
                      loadingLabel="Creating room…"
                      successLabel="Room ready!"
                      errorLabel="Try again"
                      idleIcon={<Video className="h-4 w-4" aria-hidden="true" />}
                      successDurationMs={1200}
                      contentRef={contentRef}
                      contentStyle={contentStyle}
                      className={`min-h-12 min-w-[204px] px-7 py-3 text-sm sm:min-h-[52px] sm:min-w-[212px] sm:px-8 sm:text-[15px] ${
                        createStatus === 'idle' ? 'eco-cta-pill' : ''
                      }`}
                    />
                  </div>
                </RippleHalo>
              )}
            </MagneticButton>

            {/* Optional Meeting Title below outer halo rings with generous pull clearance */}
            <div className="mt-5 w-full max-w-md space-y-3 text-left sm:mt-6">
              <div className="space-y-1.5">
                <label
                  htmlFor="meeting-title-input"
                  className="block text-xs font-medium text-[#2563EB] dark:text-[#B1B8D6]"
                >
                  Meeting title <span className="text-[#6482AD] dark:text-[#7C84AA]">(optional)</span>
                </label>
                <input
                  id="meeting-title-input"
                  type="text"
                  value={meetingTitle}
                  onChange={(e) => {
                    setMeetingTitle(e.target.value);
                    if (createStatus === 'error') setCreateStatus('idle');
                  }}
                  placeholder="e.g., Weekly Product Sync"
                  maxLength={120}
                  className="w-full rounded-2xl border border-blue-200 bg-white/92 px-4 py-2.5 text-sm text-[#1D4ED8] placeholder:text-[#6482AD] shadow-[0_6px_20px_-10px_rgba(37,99,235,0.14)] backdrop-blur-md transition focus:border-[#2563EB] focus:bg-white dark:border-[#9B91FF]/22 dark:bg-[#13162B]/90 dark:text-[#FFFFFF] dark:placeholder:text-[#7C84AA] dark:focus:border-[#9B91FF] dark:focus:bg-[#181B35]"
                />
              </div>

              {createError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl border border-rose-500/25 bg-rose-50/90 px-3.5 py-2.5 text-xs text-rose-900 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300"
                    aria-hidden="true"
                  />
                  <span>{createError}</span>
                </div>
              )}
            </div>
          </form>

          {/* Inline Enter Code or Link + Join Button */}
          <form
            onSubmit={handleJoinMeeting}
            noValidate
            className="mt-4 w-full max-w-md space-y-1.5 pt-1 text-left"
          >
            <label htmlFor="join-room-input" className="visually-hidden">
              Enter a code or link
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Keyboard
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6482AD] dark:text-[#7C80A2]"
                  aria-hidden="true"
                />
                <input
                  id="join-room-input"
                  type="text"
                  value={joinInput}
                  onChange={(e) => {
                    setJoinInput(e.target.value);
                    if (joinError) setJoinError(null);
                    if (joinStatus !== 'idle') setJoinStatus('idle');
                  }}
                  aria-invalid={joinError ? 'true' : undefined}
                  aria-describedby={joinError ? 'join-room-error' : undefined}
                  placeholder="Enter a code or link"
                  className="w-full rounded-full border border-blue-200 bg-white/92 py-3 pr-4 pl-10 text-sm text-[#1D4ED8] placeholder:text-[#6482AD] shadow-[0_6px_20px_-10px_rgba(37,99,235,0.14)] backdrop-blur-md transition focus:border-[#2563EB] focus:bg-white dark:border-[#9B91FF]/22 dark:bg-[#13162B]/90 dark:text-[#FFFFFF] dark:placeholder:text-[#7C84AA] dark:focus:border-[#9B91FF] dark:focus:bg-[#181B35]"
                />
              </div>
              <ProgressButton
                type="submit"
                variant={joinInput.trim() ? 'soft' : 'ghost'}
                size="md"
                status={joinStatus}
                idleLabel="Join"
                loadingLabel="Joining…"
                successLabel="Joining!"
                errorLabel="Invalid"
                successDurationMs={1000}
                className="min-h-11 px-5 text-sm"
              />
            </div>

            {joinError && (
              <p
                id="join-room-error"
                role="alert"
                className="flex items-center gap-1.5 pt-1 pl-2 text-xs text-rose-700 dark:text-rose-300"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{joinError}</span>
              </p>
            )}
          </form>
        </section>
      </main>
    </div>
  );
}
