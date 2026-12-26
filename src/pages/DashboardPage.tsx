import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  Calendar,
  Keyboard,
  LogOut,
  Sparkles,
  Video,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import { generateRoomId, parseRoomIdInput } from '../lib/roomUtils';
import { EcoLogo } from '../components/EcoLogo';
import { ThemeToggle } from '../components/ThemeToggle';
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
  const prefersReducedMotion = useReducedMotion();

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
    <div className="relative flex min-h-dvh flex-col overflow-x-clip bg-gradient-to-b from-[#F6F7FB] via-[#F2F4FC] to-[#E9EFFD] text-[#1C1B33] dark:from-[#0B0C18] dark:via-[#101225] dark:to-[#131730] dark:text-[#F1F0FB]">
      {/* Subtle micro-grid & atmospheric glow */}
      <div aria-hidden="true" className="eco-grid-bg pointer-events-none absolute inset-0" />
      <div
        aria-hidden="true"
        className="eco-mesh-accent pointer-events-none absolute -top-32 right-[10%] h-[24rem] w-[26rem] rounded-full opacity-25 blur-[100px] dark:opacity-18"
      />
      <div aria-hidden="true" className="eco-grain pointer-events-none absolute inset-0" />

      {/* Minimal Top Bar */}
      <header className="relative z-10 border-b border-[#6D5EF5]/10 bg-white/65 backdrop-blur-xl dark:border-[#9B91FF]/14 dark:bg-[#101223]/78">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3.5 sm:px-8">
          <EcoLogo size="md" />

          <div className="flex flex-wrap items-center gap-3">
            <time
              dateTime={now.toISOString()}
              className="hidden text-sm font-medium text-[#5C5E78] tabular-nums sm:inline-block dark:text-[#A7AAC8]"
            >
              {formatLiveClock(now)}
            </time>

            <Link
              to="/calendar"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#6D5EF5]/18 bg-white/85 px-3.5 py-1.5 text-xs font-semibold text-[#1C1B33] shadow-xs transition hover:border-[#6D5EF5]/40 hover:bg-white hover:text-[#6D5EF5] dark:border-[#9B91FF]/24 dark:bg-[#181B33]/85 dark:text-[#F1F0FB] dark:hover:border-[#9B91FF]/45 dark:hover:bg-[#1E2240] dark:hover:text-[#C5BFFF]"
            >
              <Calendar className="h-3.5 w-3.5 text-[#6D5EF5] dark:text-[#9B91FF]" aria-hidden="true" />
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
                  className="h-7 w-7 rounded-full object-cover ring-1 ring-[#6D5EF5]/20 dark:ring-[#9B91FF]/30"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#6D5EF5]/15 text-xs font-semibold text-[#6D5EF5] dark:bg-[#6D5EF5]/25 dark:text-[#C5BFFF]"
                >
                  {initials || 'U'}
                </div>
              )}

              <div className="min-w-0 text-left">
                <p className="max-w-[140px] truncate text-xs font-semibold text-[#1C1B33] dark:text-[#F1F0FB]">
                  {user?.displayName || 'ECO User'}
                </p>
                <p className="max-w-[140px] truncate text-[11px] text-[#5C5E78] dark:text-[#A7AAC8]">
                  {user?.email}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[#6D5EF5]/16 bg-white/80 px-3.5 py-1.5 text-xs font-medium text-[#5C5E78] transition hover:border-[#6D5EF5]/35 hover:bg-white hover:text-[#1C1B33] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#9B91FF]/22 dark:bg-[#181B33]/80 dark:text-[#A7AAC8] dark:hover:border-[#9B91FF]/42 dark:hover:bg-[#1E2240] dark:hover:text-[#F1F0FB]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{loggingOut ? 'Signing out…' : 'Logout'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-10 sm:px-8 lg:py-14">
        {/* Primary Two-Column Hero (Google Meet Style) */}
        <section
          aria-labelledby="dashboard-hero-heading"
          className="grid w-full items-center gap-10 lg:grid-cols-[1.08fr_0.92fr] lg:gap-14"
        >
          {/* Left Column */}
          <div className="space-y-6">
            <div className="space-y-3.5">
              <h1
                id="dashboard-hero-heading"
                className="font-display text-3xl leading-[1.12] font-extrabold tracking-tight text-[#1C1B33] sm:text-4xl lg:text-[2.85rem] dark:text-[#F1F0FB]"
              >
                Video calls that{' '}
                <span className="bg-gradient-to-r from-[#6D5EF5] via-[#7E74FA] to-[#569DF8] bg-clip-text text-transparent dark:from-[#9B91FF] dark:via-[#B2A8FF] dark:to-[#7DB9FF]">
                  finish the work.
                </span>
              </h1>
              <p className="max-w-lg text-base leading-relaxed text-[#5C5E78] dark:text-[#A7AAC8]">
                Start a meeting room in one click or paste an invite code. ECO captures live
                notes and turns discussions into assigned task sheets automatically.
              </p>
            </div>

            <div className="space-y-4">
              {/* Optional Meeting Title + New Meeting Form */}
              <form onSubmit={handleHostMeeting} className="space-y-3">
                <div className="max-w-md space-y-1.5">
                  <label
                    htmlFor="meeting-title-input"
                    className="block text-xs font-medium text-[#5C5E78] dark:text-[#A7AAC8]"
                  >
                    Meeting title <span className="text-[#8B8FA8] dark:text-[#7C80A2]">(optional)</span>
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
                    className="w-full rounded-2xl border border-[#6D5EF5]/18 bg-white/85 px-4 py-2.5 text-sm text-[#1C1B33] placeholder:text-[#8B8FA8] shadow-xs backdrop-blur-md transition focus:border-[#6D5EF5] focus:bg-white dark:border-[#9B91FF]/22 dark:bg-[#13162B]/90 dark:text-[#F1F0FB] dark:placeholder:text-[#7C80A2] dark:focus:border-[#9B91FF] dark:focus:bg-[#181B35]"
                  />
                </div>

                {createError && (
                  <div
                    role="alert"
                    className="flex max-w-md items-start gap-2 rounded-2xl border border-rose-500/25 bg-rose-50/90 px-3.5 py-2.5 text-xs text-rose-900 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200"
                  >
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300"
                      aria-hidden="true"
                    />
                    <span>{createError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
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
                  />
                </div>
              </form>

              {/* Inline Enter Code or Link + Join Button */}
              <form
                onSubmit={handleJoinMeeting}
                noValidate
                className="max-w-md space-y-1.5 pt-1"
              >
                <label htmlFor="join-room-input" className="visually-hidden">
                  Enter a code or link
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Keyboard
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#8B8FA8] dark:text-[#7C80A2]"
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
                      className="w-full rounded-full border border-[#6D5EF5]/18 bg-white/85 py-3 pr-4 pl-10 text-sm text-[#1C1B33] placeholder:text-[#8B8FA8] shadow-xs backdrop-blur-md transition focus:border-[#6D5EF5] focus:bg-white dark:border-[#9B91FF]/22 dark:bg-[#13162B]/90 dark:text-[#F1F0FB] dark:placeholder:text-[#7C80A2] dark:focus:border-[#9B91FF] dark:focus:bg-[#181B35]"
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
            </div>
          </div>

          {/* Right Column: Serene Frosted Showcase Card */}
          <div className="w-full">
            <div className="eco-glass relative flex min-h-[320px] items-center justify-center overflow-hidden rounded-[28px] p-8 sm:min-h-[360px]">
              {/* Concentric translucent echo ripples */}
              <svg
                aria-hidden="true"
                viewBox="0 0 420 420"
                fill="none"
                className="pointer-events-none absolute inset-0 m-auto h-[340px] w-[340px]"
              >
                <circle
                  cx="210"
                  cy="210"
                  r="82"
                  stroke="rgba(109, 94, 245, 0.22)"
                  strokeWidth="1.25"
                />
                <circle
                  cx="210"
                  cy="210"
                  r="128"
                  stroke="rgba(125, 185, 255, 0.28)"
                  strokeWidth="1.2"
                />
                <circle
                  cx="210"
                  cy="210"
                  r="176"
                  stroke="rgba(155, 145, 255, 0.18)"
                  strokeWidth="1"
                />
              </svg>

              {/* Soft translucent 3D-style floating discs */}
              <motion.div
                aria-hidden="true"
                animate={prefersReducedMotion ? undefined : { y: [0, -8, 0] }}
                transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
                className="relative flex items-center justify-center"
              >
                {/* Back icy-blue translucent disc */}
                <div className="absolute -top-10 -left-14 h-36 w-36 rounded-full border border-white/60 bg-gradient-to-br from-[#7DB9FF]/55 via-[#9B91FF]/35 to-white/40 shadow-[0_20px_40px_-14px_rgba(125,185,255,0.45)] backdrop-blur-md dark:border-white/15 dark:from-[#7DB9FF]/30 dark:via-[#9B91FF]/25 dark:to-white/5" />

                {/* Main acoustic violet 3D disc */}
                <div className="relative flex h-44 w-44 items-center justify-center rounded-full border border-white/75 bg-gradient-to-br from-[#9B91FF]/80 via-[#6D5EF5]/70 to-[#7DB9FF]/75 shadow-[0_24px_50px_-14px_rgba(109,94,245,0.48),inset_0_2px_12px_rgba(255,255,255,0.65)] backdrop-blur-xl dark:border-white/20 dark:shadow-[0_24px_50px_-14px_rgba(0,0,0,0.6),inset_0_2px_14px_rgba(255,255,255,0.22)]">
                  <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-white/70 bg-white/80 shadow-sm backdrop-blur-md dark:border-[#9B91FF]/25 dark:bg-[#14162A]/85">
                    <EcoLogo size="md" showWordmark={false} />
                  </div>
                </div>

                {/* Warm coral-orchid accent orb */}
                <div className="eco-mesh-accent absolute -right-10 -bottom-6 h-20 w-20 rounded-full border border-white/70 opacity-80 shadow-[0_14px_30px_-10px_rgba(251,146,60,0.4)] backdrop-blur-md dark:border-white/20" />
              </motion.div>

              {/* Floating Glass Extracted Task Preview Chip */}
              <motion.div
                animate={prefersReducedMotion ? undefined : { y: [0, 6, 0] }}
                transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
                className="eco-glass absolute right-5 bottom-5 inline-flex items-center gap-2.5 rounded-2xl px-4 py-2.5 text-xs font-medium text-[#1C1B33] dark:text-[#F1F0FB]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#6D5EF5]/12 text-[#6D5EF5] dark:bg-[#6D5EF5]/25 dark:text-[#C5BFFF]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span>Design review &bull; Fri 5 PM</span>
              </motion.div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
