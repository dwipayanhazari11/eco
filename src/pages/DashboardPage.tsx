import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  FileSpreadsheet,
  Keyboard,
  Loader2,
  LogOut,
  Mail,
  Radio,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import {
  formatTimestamp,
  generateRoomId,
  parseRoomIdInput,
  timestampToMillis,
} from '../lib/roomUtils';
import type { MeetingDocument } from '../types/meeting';
import { EcoLogo } from '../components/EcoLogo';
import { PastMeetingDialog } from '../components/PastMeetingDialog';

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
  const [createError, setCreateError] = useState<string | null>(null);

  const [joinInput, setJoinInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  const [meetings, setMeetings] = useState<MeetingDocument[]>([]);
  const [loadingMeetings, setLoadingMeetings] = useState(true);
  const [meetingsError, setMeetingsError] = useState<string | null>(null);

  const [selectedMeeting, setSelectedMeeting] = useState<MeetingDocument | null>(null);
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

  useEffect(() => {
    if (!user) return;

    setLoadingMeetings(true);
    setMeetingsError(null);

    const meetingsQuery = query(
      collection(db, 'meetings'),
      where('hostUid', '==', user.uid)
    );

    const unsubscribe = onSnapshot(
      meetingsQuery,
      (snapshot) => {
        const docs: MeetingDocument[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data() as Omit<MeetingDocument, 'id'>;
          return {
            id: docSnap.id,
            ...data,
            roomId: data.roomId || docSnap.id,
          };
        });

        docs.sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
        setMeetings(docs);
        setLoadingMeetings(false);
      },
      (err) => {
        setMeetingsError(err.message || 'Failed to load past meetings from Firestore.');
        setLoadingMeetings(false);
      }
    );

    return () => unsubscribe();
  }, [user]);

  const handleHostMeeting = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || creating) return;

    setCreateError(null);
    setCreating(true);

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

      navigate(`/room/${roomId}`);
    } catch (err) {
      setCreateError(
        err instanceof Error
          ? err.message
          : 'Could not create the meeting room in Firestore.'
      );
      setCreating(false);
    }
  };

  const handleJoinMeeting = (e: FormEvent) => {
    e.preventDefault();
    setJoinError(null);

    const parsedRoomId = parseRoomIdInput(joinInput);
    if (!parsedRoomId) {
      setJoinError('Enter a valid Room ID or paste a full ECO invite URL.');
      return;
    }

    navigate(`/room/${encodeURIComponent(parsedRoomId)}`);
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
    <div className="relative min-h-dvh overflow-x-clip bg-gradient-to-b from-[#F6F7FB] via-[#F2F4FC] to-[#E9EFFD] text-[#1C1B33]">
      {/* Subtle micro-grid & atmospheric glow */}
      <div aria-hidden="true" className="eco-grid-bg pointer-events-none absolute inset-0" />
      <div
        aria-hidden="true"
        className="eco-mesh-accent pointer-events-none absolute -top-32 right-[10%] h-[24rem] w-[26rem] rounded-full opacity-25 blur-[100px]"
      />
      <div aria-hidden="true" className="eco-grain pointer-events-none absolute inset-0" />

      {/* Minimal Top Bar */}
      <header className="relative z-10 border-b border-[#6D5EF5]/10 bg-white/65 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3.5 sm:px-8">
          <EcoLogo size="md" />

          <div className="flex flex-wrap items-center gap-3">
            <time
              dateTime={now.toISOString()}
              className="hidden text-sm font-medium text-[#5C5E78] tabular-nums sm:inline-block"
            >
              {formatLiveClock(now)}
            </time>

            <Link
              to="/calendar"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#6D5EF5]/18 bg-white/85 px-3.5 py-1.5 text-xs font-semibold text-[#1C1B33] shadow-xs transition hover:border-[#6D5EF5]/40 hover:bg-white hover:text-[#6D5EF5]"
            >
              <Calendar className="h-3.5 w-3.5 text-[#6D5EF5]" aria-hidden="true" />
              <span>Calendar</span>
            </Link>

            <div className="eco-glass flex items-center gap-2.5 rounded-full py-1 pr-3.5 pl-1.5 shadow-none">
              {user?.photoURL && !avatarFailed ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName ? `${user.displayName} avatar` : 'User avatar'}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-7 w-7 rounded-full object-cover ring-1 ring-[#6D5EF5]/20"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#6D5EF5]/15 text-xs font-semibold text-[#6D5EF5]"
                >
                  {initials || 'U'}
                </div>
              )}

              <div className="min-w-0 text-left">
                <p className="max-w-[140px] truncate text-xs font-semibold text-[#1C1B33]">
                  {user?.displayName || 'ECO User'}
                </p>
                <p className="max-w-[140px] truncate text-[11px] text-[#5C5E78]">
                  {user?.email}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[#6D5EF5]/16 bg-white/80 px-3.5 py-1.5 text-xs font-medium text-[#5C5E78] transition hover:border-[#6D5EF5]/35 hover:bg-white hover:text-[#1C1B33] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{loggingOut ? 'Signing out…' : 'Logout'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-6xl space-y-16 px-6 pt-10 pb-20 sm:px-8 lg:pt-14">
        {/* Primary Two-Column Hero (Google Meet Style) */}
        <section
          aria-labelledby="dashboard-hero-heading"
          className="grid items-center gap-10 lg:grid-cols-[1.08fr_0.92fr] lg:gap-14"
        >
          {/* Left Column */}
          <div className="space-y-6">
            <div className="space-y-3.5">
              <h1
                id="dashboard-hero-heading"
                className="font-display text-3xl leading-[1.12] font-extrabold tracking-tight text-[#1C1B33] sm:text-4xl lg:text-[2.85rem]"
              >
                Video calls that{' '}
                <span className="bg-gradient-to-r from-[#6D5EF5] via-[#7E74FA] to-[#569DF8] bg-clip-text text-transparent">
                  finish the work.
                </span>
              </h1>
              <p className="max-w-lg text-base leading-relaxed text-[#5C5E78]">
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
                    className="block text-xs font-medium text-[#5C5E78]"
                  >
                    Meeting title <span className="text-[#8B8FA8]">(optional)</span>
                  </label>
                  <input
                    id="meeting-title-input"
                    type="text"
                    value={meetingTitle}
                    onChange={(e) => setMeetingTitle(e.target.value)}
                    placeholder="e.g., Weekly Product Sync"
                    maxLength={120}
                    className="w-full rounded-2xl border border-[#6D5EF5]/18 bg-white/85 px-4 py-2.5 text-sm text-[#1C1B33] placeholder:text-[#8B8FA8] shadow-xs backdrop-blur-md transition focus:border-[#6D5EF5] focus:bg-white"
                  />
                </div>

                {createError && (
                  <div
                    role="alert"
                    className="flex max-w-md items-start gap-2 rounded-2xl border border-rose-500/25 bg-rose-50/90 px-3.5 py-2.5 text-xs text-rose-900"
                  >
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                      aria-hidden="true"
                    />
                    <span>{createError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={creating}
                    className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#6D5EF5] px-6 py-3 text-sm font-semibold text-white shadow-[0_14px_30px_-10px_rgba(109,94,245,0.58)] transition hover:-translate-y-0.5 hover:bg-[#5E4EE6] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {creating ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Creating room…</span>
                      </>
                    ) : (
                      <>
                        <Video className="h-4 w-4" aria-hidden="true" />
                        <span>New meeting</span>
                      </>
                    )}
                  </button>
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
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#8B8FA8]"
                      aria-hidden="true"
                    />
                    <input
                      id="join-room-input"
                      type="text"
                      value={joinInput}
                      onChange={(e) => {
                        setJoinInput(e.target.value);
                        if (joinError) setJoinError(null);
                      }}
                      aria-invalid={joinError ? 'true' : undefined}
                      aria-describedby={joinError ? 'join-room-error' : undefined}
                      placeholder="Enter a code or link"
                      className="w-full rounded-full border border-[#6D5EF5]/18 bg-white/85 py-3 pr-4 pl-10 text-sm text-[#1C1B33] placeholder:text-[#8B8FA8] shadow-xs backdrop-blur-md transition focus:border-[#6D5EF5] focus:bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className={`min-h-11 cursor-pointer rounded-full px-5 py-2.5 text-sm font-semibold transition ${
                      joinInput.trim()
                        ? 'bg-white text-[#6D5EF5] ring-1 ring-[#6D5EF5]/30 shadow-sm hover:bg-[#6D5EF5]/8'
                        : 'text-[#5C5E78] hover:bg-white/70 hover:text-[#1C1B33]'
                    }`}
                  >
                    Join
                  </button>
                </div>

                {joinError && (
                  <p
                    id="join-room-error"
                    role="alert"
                    className="flex items-center gap-1.5 pt-1 pl-2 text-xs text-rose-700"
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
                <div className="absolute -top-10 -left-14 h-36 w-36 rounded-full border border-white/60 bg-gradient-to-br from-[#7DB9FF]/55 via-[#9B91FF]/35 to-white/40 shadow-[0_20px_40px_-14px_rgba(125,185,255,0.45)] backdrop-blur-md" />

                {/* Main acoustic violet 3D disc */}
                <div className="relative flex h-44 w-44 items-center justify-center rounded-full border border-white/75 bg-gradient-to-br from-[#9B91FF]/80 via-[#6D5EF5]/70 to-[#7DB9FF]/75 shadow-[0_24px_50px_-14px_rgba(109,94,245,0.48),inset_0_2px_12px_rgba(255,255,255,0.65)] backdrop-blur-xl">
                  <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-white/70 bg-white/80 shadow-sm backdrop-blur-md">
                    <EcoLogo size="md" showWordmark={false} />
                  </div>
                </div>

                {/* Warm coral-orchid accent orb */}
                <div className="eco-mesh-accent absolute -right-10 -bottom-6 h-20 w-20 rounded-full border border-white/70 opacity-80 shadow-[0_14px_30px_-10px_rgba(251,146,60,0.4)] backdrop-blur-md" />
              </motion.div>

              {/* Floating Glass Extracted Task Preview Chip */}
              <motion.div
                animate={prefersReducedMotion ? undefined : { y: [0, 6, 0] }}
                transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
                className="eco-glass absolute right-5 bottom-5 inline-flex items-center gap-2.5 rounded-2xl px-4 py-2.5 text-xs font-medium text-[#1C1B33]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#6D5EF5]/12 text-[#6D5EF5]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span>Design review &bull; Fri 5 PM</span>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Past Meetings Archive */}
        <section aria-labelledby="past-meetings-heading" className="space-y-5 border-t border-[#6D5EF5]/10 pt-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                id="past-meetings-heading"
                className="font-display text-xl font-bold tracking-tight text-[#1C1B33]"
              >
                Past Meetings
              </h2>
              <p className="mt-0.5 text-xs text-[#5C5E78]">
                Meetings hosted by {user?.email || 'your account'}. Select any card to review its
                saved summary, task spreadsheet, and delivery statuses.
              </p>
            </div>

            <span className="eco-glass rounded-full px-3.5 py-1 text-xs font-semibold text-[#5C5E78] shadow-none">
              {meetings.length} {meetings.length === 1 ? 'meeting' : 'meetings'}
            </span>
          </div>

          {meetingsError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-rose-500/25 bg-rose-50/90 p-4 text-sm text-rose-900"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                aria-hidden="true"
              />
              <span>{meetingsError}</span>
            </div>
          )}

          {loadingMeetings ? (
            <div className="eco-glass flex items-center justify-center gap-2.5 rounded-3xl py-14 text-sm text-[#5C5E78]">
              <Loader2 className="h-5 w-5 animate-spin text-[#6D5EF5]" aria-hidden="true" />
              <span>Loading your hosted meetings…</span>
            </div>
          ) : meetings.length === 0 ? (
            <div className="eco-glass rounded-3xl border-dashed px-6 py-14 text-center">
              <CalendarClock
                className="mx-auto mb-3 h-8 w-8 text-[#8B8FA8]"
                aria-hidden="true"
              />
              <p className="font-display text-sm font-semibold text-[#1C1B33]">
                No hosted meetings yet
              </p>
              <p className="mt-1 text-xs text-[#5C5E78]">
                Start your first meeting above to generate a room and track summaries and action
                items.
              </p>
            </div>
          ) : (
            <ul className="grid gap-3.5">
              {meetings.map((meeting) => {
                const taskList = Array.isArray(meeting.tasks)
                  ? meeting.tasks
                  : Array.isArray(meeting.actionItems)
                    ? meeting.actionItems
                    : [];
                const taskCount = taskList.length;
                const participantCount = Array.isArray(meeting.participants)
                  ? meeting.participants.length
                  : 0;
                const isLive = meeting.status === 'live';
                const isScheduled = meeting.status === 'scheduled';

                return (
                  <li key={meeting.id || meeting.roomId}>
                    <button
                      type="button"
                      onClick={() => setSelectedMeeting(meeting)}
                      className="eco-glass group flex w-full cursor-pointer flex-col justify-between gap-4 rounded-2xl p-5 text-left transition duration-200 hover:-translate-y-0.5 hover:border-[#6D5EF5]/35 hover:bg-white/90 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-display truncate text-base font-bold text-[#1C1B33] group-hover:text-[#6D5EF5]">
                            {meeting.title || 'Untitled Meeting'}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                              isLive
                                ? 'border-[#6D5EF5]/25 bg-[#6D5EF5]/10 text-[#5344DE]'
                                : isScheduled
                                  ? 'border-sky-500/25 bg-sky-500/12 text-sky-800'
                                  : 'border-emerald-600/20 bg-emerald-500/10 text-emerald-800'
                            }`}
                          >
                            {isLive ? (
                              <Radio className="h-3 w-3 text-[#6D5EF5]" aria-hidden="true" />
                            ) : isScheduled ? (
                              <Calendar className="h-3 w-3 text-sky-600" aria-hidden="true" />
                            ) : (
                              <CheckCircle2
                                className="h-3 w-3 text-emerald-600"
                                aria-hidden="true"
                              />
                            )}
                            <span className="capitalize">
                              {isLive ? 'Live' : isScheduled ? 'Scheduled' : meeting.status || 'Completed'}
                            </span>
                          </span>
                        </div>

                        <p className="line-clamp-1 text-xs text-[#5C5E78]">
                          {meeting.summary?.trim()
                            ? meeting.summary
                            : meeting.description?.trim()
                              ? meeting.description
                              : isScheduled
                                ? 'Scheduled meeting — click to inspect details or open the room.'
                                : 'No saved summary yet — click to inspect tasks and delivery logs.'}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-[11px] text-[#5C5E78]">
                          <span className="font-mono font-medium text-[#1C1B33]">
                            {meeting.roomId}
                          </span>
                          <span>
                            {formatTimestamp(
                              isScheduled
                                ? (meeting.scheduledAt ?? meeting.createdAt)
                                : meeting.createdAt
                            )}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3.5 w-3.5 text-[#8B8FA8]" aria-hidden="true" />
                            {participantCount} participants
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <FileSpreadsheet
                              className="h-3.5 w-3.5 text-[#8B8FA8]"
                              aria-hidden="true"
                            />
                            {taskCount} tasks
                          </span>
                          {(meeting.emailDeliveryStatus || meeting.summaryEmailSent) && (
                            <span className="inline-flex items-center gap-1 capitalize">
                              <Mail className="h-3.5 w-3.5 text-[#8B8FA8]" aria-hidden="true" />
                              Email: {meeting.emailDeliveryStatus || 'sent'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[#5C5E78] group-hover:text-[#6D5EF5]">
                        <span>Inspect details</span>
                        <ChevronRight
                          className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>

      <PastMeetingDialog
        meeting={selectedMeeting}
        onClose={() => setSelectedMeeting(null)}
        onOpenRoom={(roomId) => navigate(`/room/${encodeURIComponent(roomId)}`)}
      />
    </div>
  );
}
