import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { deleteDoc, doc, onSnapshot, runTransaction } from 'firebase/firestore';
import {
  AlertCircle,
  Copy,
  LogOut,
  Users,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import type {
  MeetingDocument,
  MeetingParticipant,
  RaisedHandRecord,
} from '../types/meeting';
import { EcoLogo } from '../components/EcoLogo';
import { ThemeToggle } from '../components/ThemeToggle';
import {
  ProgressButton,
  Skeleton,
  SkeletonCard,
  SkeletonHandoff,
  SkeletonLine,
} from '../components/motion';
import { ZegoCallPane } from '../components/ZegoCallPane';
import { EcoAssistantPanel } from '../components/EcoAssistantPanel';
import { RaiseHandControls } from '../components/RaiseHandControls';
import { RoomCalendarPopover } from '../components/RoomCalendarPopover';

export function MeetingRoomPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [meeting, setMeeting] = useState<MeetingDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [raisedHands, setRaisedHands] = useState<RaisedHandRecord[]>([]);

  const syncedParticipantKeyRef = useRef<string | null>(null);

  useEffect(() => {
    document.title = meeting?.title
      ? `${meeting.title} | ECO`
      : roomId
        ? `Room ${roomId} | ECO`
        : 'Meeting Room | ECO';
  }, [meeting?.title, roomId]);

  useEffect(() => {
    if (!roomId) {
      setLoading(false);
      setNotFound(true);
      return;
    }

    setLoading(true);
    setNotFound(false);
    setError(null);
    syncedParticipantKeyRef.current = null;

    const unsubscribe = onSnapshot(
      doc(db, 'meetings', roomId),
      (snapshot) => {
        if (!snapshot.exists()) {
          setMeeting(null);
          setNotFound(true);
          setLoading(false);
          return;
        }

        const data = snapshot.data() as Omit<MeetingDocument, 'id'>;
        setMeeting({
          id: snapshot.id,
          ...data,
          roomId: data.roomId || snapshot.id,
        });
        setNotFound(false);
        setLoading(false);
      },
      (err) => {
        setError(err.message || 'Unable to connect to meeting document in Firestore.');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [roomId]);

  // Atomically register authenticated participant in meetings/{roomId}.participants without duplicates
  useEffect(() => {
    if (!roomId || !user || !meeting) return;

    const syncKey = `${roomId}:${user.uid}`;
    if (syncedParticipantKeyRef.current === syncKey) return;
    syncedParticipantKeyRef.current = syncKey;

    const meetingRef = doc(db, 'meetings', roomId);

    void runTransaction(db, async (transaction) => {
      const snap = await transaction.get(meetingRef);
      if (!snap.exists()) return;

      const data = snap.data() as Partial<MeetingDocument>;
      const existingList = Array.isArray(data.participants) ? data.participants : [];

      const alreadyPresent = existingList.some((entry) => {
        if (typeof entry === 'string') return entry === user.uid;
        return entry?.uid === user.uid;
      });

      if (alreadyPresent) return;

      const participantRecord: MeetingParticipant = {
        uid: user.uid,
        name: user.displayName || user.email || 'Participant',
        email: user.email || '',
        photoURL: user.photoURL || '',
      };

      transaction.update(meetingRef, {
        participants: [...existingList, participantRecord],
      });
    }).catch(() => {
      // Allow retry if transient transaction error occurred
      syncedParticipantKeyRef.current = null;
    });
  }, [roomId, user, meeting]);

  const handleCopyInvite = async () => {
    if (!roomId) return;
    const inviteUrl = `${window.location.origin}/room/${roomId}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore if clipboard permissions are restricted
    }
  };

  const handleLeaveRoom = useCallback(() => {
    if (roomId && user?.uid) {
      void deleteDoc(doc(db, 'meetings', roomId, 'raisedHands', user.uid)).catch(() => {});
    }
    navigate('/dashboard');
  }, [navigate, roomId, user?.uid]);

  const userId = user?.uid ?? '';
  const userName = user?.displayName || 'Participant';

  const zegoVideoStage = useMemo(() => {
    if (!roomId || !userId) return null;
    return (
      <ZegoCallPane
        roomId={roomId}
        userId={userId}
        userName={userName}
        onLeaveRoom={handleLeaveRoom}
      />
    );
  }, [roomId, userId, userName, handleLeaveRoom]);

  const raisedHandSummaryChip = (() => {
    if (raisedHands.length === 0) return null;
    const preview = raisedHands
      .slice(0, 2)
      .map((entry, idx) => `${entry.displayName} (#${idx + 1})`)
      .join(', ');
    const remaining = raisedHands.length - 2;
    return remaining > 0 ? `${preview} +${remaining} more` : preview;
  })();

  const participantCount = (() => {
    if (!meeting) return 0;
    const uniqueIds = new Set<string>();
    if (Array.isArray(meeting.participants)) {
      for (const entry of meeting.participants) {
        if (typeof entry === 'string') {
          if (entry.trim()) uniqueIds.add(entry.trim());
        } else if (entry && typeof entry === 'object') {
          const key = entry.uid || entry.email || entry.name;
          if (key) uniqueIds.add(key);
        }
      }
    }
    if (user?.uid) {
      uniqueIds.add(user.uid);
    }
    return uniqueIds.size;
  })();

  return (
    <div className="eco-canvas-bg relative flex h-dvh flex-col overflow-hidden text-[#1D4ED8] dark:text-[#FFFFFF]">
      <div aria-hidden="true" className="eco-aurora-layer" />
      <div aria-hidden="true" className="eco-starlight" />

      {/* Seamless Translucent Top Bar */}
      <header className="relative z-50 shrink-0 overflow-visible border-b border-blue-100/85 bg-white/60 backdrop-blur-md dark:border-[rgba(180,190,255,0.12)] dark:bg-[rgba(10,12,26,0.74)]">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <EcoLogo size="sm" />

            <div className="min-w-0 flex flex-wrap items-center gap-2.5">
              <h1 className="font-display truncate text-sm font-bold tracking-tight text-[#1D4ED8] sm:text-base dark:text-[#F1F0FB]">
                {meeting?.title || 'ECO Live Room'}
              </h1>

              {roomId && (
                <div className="inline-flex items-center gap-1 rounded-full border border-blue-100 bg-[#EFF6FF] py-0.5 pr-1 pl-2.5 dark:border-[#9B91FF]/18 dark:bg-[#181B33]">
                  <code className="font-mono text-[11px] font-medium text-[#2563EB] dark:text-[#A7AAC8]">
                    {roomId}
                  </code>
                  <ProgressButton
                    variant="outline"
                    size="xs"
                    status={copied ? 'success' : 'idle'}
                    idleLabel="Copy Invite Link"
                    successLabel="Copied!"
                    idleIcon={<Copy className="h-3 w-3 text-[#2563EB] dark:text-[#C5BFFF]" aria-hidden="true" />}
                    successDurationMs={2000}
                    onClick={() => void handleCopyInvite()}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {meeting && roomId && user && (
              <>
                <RoomCalendarPopover currentUser={user} currentMeeting={meeting} />
                <RaiseHandControls
                  roomId={roomId}
                  hostUid={meeting.hostUid}
                  currentUser={user}
                  onRaisedHandsChange={setRaisedHands}
                />
              </>
            )}

            {meeting && (
              <span
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-blue-100 bg-white/95 px-3 py-1 text-xs font-semibold text-[#1D4ED8] shadow-xs tabular-nums dark:border-[#9B91FF]/20 dark:bg-[#181B33]/90 dark:text-[#F1F0FB]"
                title="Participants in room"
              >
                <Users className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#9B91FF]" aria-hidden="true" />
                <span>{participantCount}</span>
              </span>
            )}

            <ThemeToggle compact />

            <button
              type="button"
              onClick={handleLeaveRoom}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50/90 px-3.5 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Leave</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Workspace with Skeleton Handoff (only during initial room load) */}
      <SkeletonHandoff
        loading={loading}
        className="relative z-10 flex min-h-0 flex-1 flex-col"
        skeleton={
          <main
            aria-label="Loading meeting room"
            className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:flex-row lg:gap-4 lg:p-4"
          >
            {/* Left 70% Video Stage Skeleton */}
            <section className="relative h-[50dvh] w-full shrink-0 lg:h-full lg:w-[70%]">
              <div className="flex h-full w-full flex-col justify-between overflow-hidden rounded-2xl border border-blue-100 bg-white/85 p-5 dark:border-[#9B91FF]/18 dark:bg-[#14162A]/85">
                <div className="flex items-center justify-between">
                  <Skeleton rounded="full" className="h-7 w-36" />
                  <Skeleton rounded="full" className="h-7 w-20" />
                </div>
                <div className="flex flex-col items-center gap-3">
                  <Skeleton rounded="full" className="h-16 w-16" />
                  <SkeletonLine widthClass="w-40" heightClass="h-3" />
                </div>
                <div className="flex items-center justify-center gap-3">
                  <Skeleton rounded="full" className="h-10 w-10" />
                  <Skeleton rounded="full" className="h-10 w-10" />
                  <Skeleton rounded="full" className="h-10 w-10" />
                  <Skeleton rounded="full" className="h-10 w-14" />
                </div>
              </div>
            </section>

            {/* Right 30% ECO Assistant Sidebar Skeleton */}
            <section className="min-h-0 w-full flex-1 lg:h-full lg:w-[30%] lg:flex-none">
              <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-blue-100 bg-white/92 p-4 dark:border-[#9B91FF]/18 dark:bg-[#13162A]/88">
                <div className="flex items-center justify-between border-b border-blue-100/80 pb-3 dark:border-[#9B91FF]/14">
                  <div className="flex items-center gap-2.5">
                    <Skeleton rounded="xl" className="h-8 w-8" />
                    <div className="space-y-1.5">
                      <SkeletonLine widthClass="w-28" heightClass="h-3" />
                      <SkeletonLine widthClass="w-20" heightClass="h-2.5" />
                    </div>
                  </div>
                  <Skeleton rounded="full" className="h-5 w-12" />
                </div>
                <Skeleton rounded="xl" className="mt-3 h-10 w-full" />
                <div className="mt-4 flex-1 space-y-2.5">
                  <SkeletonCard />
                  <SkeletonCard />
                  <SkeletonCard />
                </div>
                <Skeleton rounded="full" className="mt-4 h-11 w-full" />
              </div>
            </section>
          </main>
        }
      >
        {error ? (
          <main className="flex flex-1 items-center justify-center p-6">
            <div
              role="alert"
              className="eco-glass max-w-md space-y-3 rounded-3xl border-rose-200 bg-rose-50/90 p-7 text-sm text-rose-900 dark:border-rose-400/30 dark:bg-rose-950/55 dark:text-rose-100"
            >
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="h-5 w-5 text-rose-600 dark:text-rose-300" aria-hidden="true" />
                <span>Unable to load meeting room</span>
              </div>
              <p className="text-xs text-rose-800 dark:text-rose-200">{error}</p>
              <Link
                to="/dashboard"
                className="inline-flex min-h-9 items-center rounded-full bg-[#2563EB] px-4 py-1.5 text-xs font-semibold text-white eco-text-on-solid transition hover:bg-[#1D4ED8] dark:bg-[#6D5EF5] dark:hover:bg-[#5E4EE6]"
              >
                Return to Dashboard
              </Link>
            </div>
          </main>
        ) : notFound || !meeting || !roomId || !user ? (
          <main className="flex flex-1 items-center justify-center p-6">
            <div className="eco-glass max-w-md rounded-3xl p-8 text-center">
              <h2 className="font-display text-xl font-bold text-[#1D4ED8] dark:text-[#F1F0FB]">
                Meeting room not found
              </h2>
              <p className="mt-2 text-sm text-[#2563EB] dark:text-[#A7AAC8]">
                No meeting document exists for room{' '}
                <code className="font-mono font-medium text-[#1D4ED8] dark:text-[#F1F0FB]">
                  {roomId}
                </code>
                .
              </p>
              <Link
                to="/dashboard"
                className="mt-6 inline-flex min-h-10 items-center gap-2 rounded-full bg-[#2563EB] px-5 py-2 text-sm font-semibold text-white eco-text-on-solid shadow-sm transition hover:bg-[#1D4ED8] dark:bg-[#6D5EF5] dark:hover:bg-[#5E4EE6]"
              >
                Return to Dashboard
              </Link>
            </div>
          </main>
        ) : (
          <main className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:flex-row lg:gap-4 lg:p-4">
            {/* Left 70% — Video Stage */}
            <section
              aria-label="Video Call"
              className="relative h-[50dvh] w-full shrink-0 lg:h-full lg:w-[70%]"
            >
              {raisedHandSummaryChip && (
                <div
                  aria-live="polite"
                  className="pointer-events-none absolute top-3 left-3 z-30 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full border border-amber-300/85 bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-[#1D4ED8] shadow-[0_10px_26px_-8px_rgba(245,158,11,0.38)] backdrop-blur-md dark:border-amber-400/45 dark:bg-[#191C36]/92 dark:text-[#FEF3C7]"
                >
                  <span aria-hidden="true">✋</span>
                  <span className="truncate">{raisedHandSummaryChip}</span>
                </div>
              )}

              <div className="h-full w-full overflow-hidden rounded-2xl border border-slate-200/80 bg-[#141622] shadow-sm dark:border-[#9B91FF]/18">
                {zegoVideoStage}
              </div>
            </section>

            {/* Right 30% — ECO AI Assistant Panel */}
            <section
              aria-label="ECO AI Assistant Panel"
              className="min-h-0 w-full flex-1 lg:h-full lg:w-[30%] lg:flex-none"
            >
              <EcoAssistantPanel meeting={meeting} currentUser={user} />
            </section>
          </main>
        )}
      </SkeletonHandoff>
    </div>
  );
}
