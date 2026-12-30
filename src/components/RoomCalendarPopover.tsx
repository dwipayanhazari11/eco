import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Timestamp,
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowUpRight,
  Calendar,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Plus,
  X,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { generateRoomId } from '../lib/roomUtils';
import {
  buildGoogleCalendarUrl,
  buildMonthCells,
  downloadIcsFile,
  formatTimeShort,
  groupCalendarItemsByDay,
  toDayKey,
} from '../lib/calendar';
import type { MeetingDocument } from '../types/meeting';
import {
  ProgressButton,
  SearchExpand,
  Skeleton,
  SkeletonHandoff,
  SkeletonLine,
  useOriginMotion,
  type ProgressButtonStatus,
} from './motion';

interface RoomCalendarPopoverProps {
  currentUser: User;
  currentMeeting: MeetingDocument;
}

const SHORT_WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const DURATION_OPTIONS = [15, 30, 45, 60] as const;

export function RoomCalendarPopover({
  currentUser,
  currentMeeting,
}: RoomCalendarPopoverProps) {
  const [open, setOpen] = useState(false);
  const [meetingsMap, setMeetingsMap] = useState<Map<string, MeetingDocument>>(new Map());
  const [loading, setLoading] = useState(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  });
  const [copiedRoomId, setCopiedRoomId] = useState<string | null>(null);
  const [downloadedIcsId, setDownloadedIcsId] = useState<string | null>(null);

  // Quick follow-up inline form
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [schedTitle, setSchedTitle] = useState('');
  const [schedDate, setSchedDate] = useState(() => toDayKey(new Date()));
  const [schedTime, setSchedTime] = useState('10:00');
  const [schedDuration, setSchedDuration] = useState<number>(30);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleStatus, setScheduleStatus] = useState<ProgressButtonStatus>('idle');
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [scheduleSuccess, setScheduleSuccess] = useState<string | null>(null);

  const [popoverCoords, setPopoverCoords] = useState<{
    top: number;
    right: number;
    originX: number;
  }>({
    top: 56,
    right: 16,
    originX: 320,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverMotion = useOriginMotion({ open, corner: 'top-right' });

  // Subscribe to user's meetings only while popover is open (or keep fresh)
  useEffect(() => {
    if (!open || !currentUser) return;

    setLoading(true);

    const sourceDocs: Record<string, Map<string, MeetingDocument>> = {
      host: new Map(),
      invited: new Map(),
      participant: new Map(),
    };

    const publishMerged = () => {
      const merged = new Map<string, MeetingDocument>();
      for (const bucket of Object.values(sourceDocs)) {
        for (const [id, docData] of bucket.entries()) {
          merged.set(id, docData);
        }
      }
      setMeetingsMap(merged);
      setLoading(false);
      setHasLoadedOnce(true);
    };

    const mapSnap = (docs: Array<{ id: string; data: () => unknown }>) => {
      const map = new Map<string, MeetingDocument>();
      for (const d of docs) {
        const data = d.data() as Omit<MeetingDocument, 'id'>;
        map.set(d.id, {
          id: d.id,
          ...data,
          roomId: data.roomId || d.id,
        });
      }
      return map;
    };

    const unsubscribers: Array<() => void> = [];

    const hostQ = query(collection(db, 'meetings'), where('hostUid', '==', currentUser.uid));
    unsubscribers.push(
      onSnapshot(
        hostQ,
        (snapshot) => {
          sourceDocs.host = mapSnap(snapshot.docs);
          publishMerged();
        },
        () => {
          setLoading(false);
          setHasLoadedOnce(true);
        }
      )
    );

    if (currentUser.email) {
      const invitedQ = query(
        collection(db, 'meetings'),
        where('invitedEmails', 'array-contains', currentUser.email.toLowerCase())
      );
      unsubscribers.push(
        onSnapshot(
          invitedQ,
          (snapshot) => {
            sourceDocs.invited = mapSnap(snapshot.docs);
            publishMerged();
          },
          () => {}
        )
      );
    }

    const participantObj = {
      uid: currentUser.uid,
      name: currentUser.displayName || currentUser.email || 'Participant',
      email: currentUser.email || '',
      photoURL: currentUser.photoURL || '',
    };
    const participantQ = query(
      collection(db, 'meetings'),
      where('participants', 'array-contains', participantObj)
    );
    unsubscribers.push(
      onSnapshot(
        participantQ,
        (snapshot) => {
          sourceDocs.participant = mapSnap(snapshot.docs);
          publishMerged();
        },
        () => {}
      )
    );

    return () => {
      for (const unsub of unsubscribers) {
        unsub();
      }
    };
  }, [open, currentUser]);

  // Position portaled popover cleanly below the Calendar trigger button
  useLayoutEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const btn = triggerRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const popoverWidth = Math.min(368, window.innerWidth - 24);
      const rawRight = Math.round(window.innerWidth - rect.right);
      const maxRight = Math.max(12, window.innerWidth - popoverWidth - 12);
      const finalRight = Math.min(Math.max(12, rawRight), maxRight);
      const popoverLeft = window.innerWidth - finalRight - popoverWidth;
      const triggerCenterX = rect.left + rect.width / 2;
      const originX = Math.max(16, Math.min(popoverWidth - 16, Math.round(triggerCenterX - popoverLeft)));
      setPopoverCoords({
        top: Math.round(rect.bottom + 8),
        right: finalRight,
        originX,
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);

  // Close cleanly on Escape or outside click
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      const insideTrigger = triggerRef.current?.contains(target) ?? false;
      const insidePopover = popoverRef.current?.contains(target) ?? false;
      if (!insideTrigger && !insidePopover) {
        setOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const itemsByDay = useMemo(() => {
    const merged = new Map<string, MeetingDocument>(meetingsMap);
    // Always include live currentMeeting so current room tasks/deadlines appear immediately
    if (currentMeeting.roomId) {
      merged.set(currentMeeting.roomId, currentMeeting);
    }
    return groupCalendarItemsByDay(merged.values());
  }, [meetingsMap, currentMeeting]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesPopoverSearch = (item: {
    kind: 'meeting' | 'deadline';
    title: string;
    roomId: string;
    description?: string;
    assignee?: string;
    meetingTitle?: string;
  }): boolean => {
    if (!normalizedQuery) return true;
    return (
      item.title.toLowerCase().includes(normalizedQuery) ||
      item.roomId.toLowerCase().includes(normalizedQuery) ||
      Boolean(item.description?.toLowerCase().includes(normalizedQuery)) ||
      Boolean(item.assignee?.toLowerCase().includes(normalizedQuery)) ||
      Boolean(item.meetingTitle?.toLowerCase().includes(normalizedQuery))
    );
  };

  const monthCells = useMemo(() => buildMonthCells(viewMonth), [viewMonth]);
  const todayKey = toDayKey(new Date());
  const selectedDayKey = toDayKey(selectedDate);
  const selectedDayItems = (itemsByDay.get(selectedDayKey) ?? []).filter(matchesPopoverSearch);
  const isInitialLoading = loading && !hasLoadedOnce;

  const handleToggleScheduleForm = () => {
    setScheduleError(null);
    setScheduleSuccess(null);
    setScheduleStatus('idle');
    if (!showScheduleForm) {
      setSchedTitle(currentMeeting.title ? `Follow-up: ${currentMeeting.title}` : '');
      setSchedDate(selectedDayKey);
      setSchedTime('10:00');
      setSchedDuration(30);
    }
    setShowScheduleForm((prev) => !prev);
  };

  const handleQuickSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (savingSchedule) return;

    const cleanTitle = schedTitle.trim();
    if (!cleanTitle) {
      setScheduleError('Please enter a title.');
      setScheduleStatus('error');
      return;
    }

    const startDate = new Date(`${schedDate}T${schedTime}`);
    if (Number.isNaN(startDate.getTime())) {
      setScheduleError('Please pick a valid date and time.');
      setScheduleStatus('error');
      return;
    }

    setScheduleError(null);
    setScheduleSuccess(null);
    setSavingSchedule(true);
    setScheduleStatus('loading');

    const newRoomId = generateRoomId();

    try {
      await setDoc(doc(db, 'meetings', newRoomId), {
        roomId: newRoomId,
        title: cleanTitle,
        hostUid: currentUser.uid,
        hostName: currentUser.displayName || 'ECO Host',
        hostEmail: currentUser.email || '',
        participants: [],
        createdAt: serverTimestamp(),
        scheduledAt: Timestamp.fromDate(startDate),
        durationMinutes: schedDuration,
        description: '',
        invitedEmails: [],
        status: 'scheduled',
        liveNotes: [],
        tasks: [],
        summary: '',
      });

      const targetDay = new Date(
        startDate.getFullYear(),
        startDate.getMonth(),
        startDate.getDate()
      );
      setSelectedDate(targetDay);
      setViewMonth(new Date(targetDay.getFullYear(), targetDay.getMonth(), 1));
      setScheduleStatus('success');
      setScheduleSuccess(`Scheduled "${cleanTitle}" (${newRoomId})`);
      window.setTimeout(() => {
        setShowScheduleForm(false);
        setScheduleStatus('idle');
      }, 650);
    } catch (err) {
      setScheduleError(
        err instanceof Error ? err.message : 'Could not save scheduled meeting.'
      );
      setScheduleStatus('error');
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleDownloadIcs = (
    itemId: string,
    payload: Parameters<typeof downloadIcsFile>[0]
  ) => {
    downloadIcsFile(payload);
    setDownloadedIcsId(itemId);
    window.setTimeout(() => {
      setDownloadedIcsId((prev) => (prev === itemId ? null : prev));
    }, 1800);
  };

  const handleCopyInvite = async (roomId: string) => {
    const inviteUrl = `${window.location.origin}/room/${roomId}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedRoomId(roomId);
      window.setTimeout(() => {
        setCopiedRoomId((prev) => (prev === roomId ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const monthLabel = new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
  }).format(viewMonth);

  const selectedDayLabel = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(selectedDate);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls="room-calendar-popover"
        aria-label="Calendar"
        title="Calendar"
        className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition sm:px-3 ${
          open
            ? 'border-[#2563EB]/40 bg-[#EFF6FF] text-[#1D4ED8] shadow-xs dark:border-[#9B91FF]/45 dark:bg-[#24214A] dark:text-[#DFDAFF]'
            : 'border-blue-100 bg-white/92 text-[#1D4ED8] shadow-xs hover:border-[#2563EB]/40 hover:bg-[#F8FBFF] dark:border-[#9B91FF]/22 dark:bg-[#181B33]/90 dark:text-[#F1F0FB] dark:hover:border-[#9B91FF]/45 dark:hover:bg-[#222645]'
        }`}
      >
        <Calendar className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#A9A0FF]" aria-hidden="true" />
        <span className="hidden sm:inline">Calendar</span>
      </button>

      {popoverMotion.shouldRender &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            id="room-calendar-popover"
            role="region"
            aria-label="Meeting Calendar"
            style={{
              top: `${popoverCoords.top}px`,
              right: `${popoverCoords.right}px`,
              ...popoverMotion.motionStyle,
              transformOrigin: `${popoverCoords.originX}px top`,
            }}
            className={`${popoverMotion.motionClassName} eco-glass fixed z-[100] flex max-h-[min(82dvh,640px)] w-[min(92vw,368px)] flex-col overflow-hidden rounded-2xl border border-blue-100 bg-white/96 text-[#1D4ED8] shadow-[0_22px_60px_-14px_rgba(30,58,138,0.22)] backdrop-blur-xl dark:border-[#9B91FF]/22 dark:bg-[#14162A]/96 dark:text-[#F1F0FB] dark:shadow-[0_24px_60px_-14px_rgba(0,0,0,0.72)]`}
          >
            {/* Popover Header */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-blue-100/80 bg-[#F8FBFF] px-4 py-3 dark:border-[#9B91FF]/14 dark:bg-[#0F1121]">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#2563EB] dark:text-[#A9A0FF]" aria-hidden="true" />
                <h2 className="font-display text-xs font-bold text-[#1D4ED8] dark:text-[#F1F0FB]">
                  Calendar
                </h2>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleScheduleForm}
                  aria-expanded={showScheduleForm}
                  className={`inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    showScheduleForm
                      ? 'border-[#2563EB] bg-[#2563EB] text-white eco-text-on-solid dark:border-[#6D5EF5] dark:bg-[#6D5EF5]'
                      : 'border-[#2563EB]/25 bg-white text-[#1D4ED8] hover:bg-[#EFF6FF] dark:border-[#9B91FF]/28 dark:bg-[#1E2240] dark:text-[#C5BFFF] dark:hover:bg-[#262B4E]'
                  }`}
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>Schedule</span>
                </button>

                <a
                  href="/calendar"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-7 items-center gap-1 rounded-full border border-blue-200/80 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#2563EB] transition hover:border-[#2563EB]/45 hover:text-[#1D4ED8] dark:border-[#9B91FF]/22 dark:bg-[#1E2240] dark:text-[#A7AAC8] dark:hover:border-[#9B91FF]/45 dark:hover:text-[#F1F0FB]"
                >
                  <span>Open Full</span>
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5">
              {/* Quick Follow-Up Schedule Form */}
              {showScheduleForm && (
                <form
                  onSubmit={handleQuickSchedule}
                  className="space-y-2.5 rounded-2xl border border-[#2563EB]/20 bg-[#F8FBFF] p-3 dark:border-[#9B91FF]/22 dark:bg-[#0F1121]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-[11px] font-bold text-[#1D4ED8] dark:text-[#F1F0FB]">
                      Schedule Follow-Up
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowScheduleForm(false)}
                      aria-label="Close schedule form"
                      className="rounded-full p-0.5 text-[#2563EB] hover:bg-white hover:text-[#1D4ED8] dark:text-[#A7AAC8] dark:hover:bg-[#1E2240] dark:hover:text-[#F1F0FB]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {scheduleError && (
                    <div
                      role="alert"
                      className="flex items-start gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-900 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200"
                    >
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-300" aria-hidden="true" />
                      <span>{scheduleError}</span>
                    </div>
                  )}

                  <input
                    type="text"
                    required
                    aria-label="Meeting title"
                    value={schedTitle}
                    onChange={(e) => setSchedTitle(e.target.value)}
                    placeholder="Follow-up title"
                    maxLength={120}
                    className="w-full rounded-xl border border-blue-200/80 bg-white px-2.5 py-1.5 text-xs text-[#1D4ED8] placeholder:text-[#6482AD] dark:border-[#9B91FF]/22 dark:bg-[#191C34] dark:text-[#F1F0FB] dark:placeholder:text-[#7C80A2]"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      required
                      aria-label="Meeting date"
                      value={schedDate}
                      onChange={(e) => setSchedDate(e.target.value)}
                      className="w-full rounded-xl border border-blue-200/80 bg-white px-2 py-1.5 text-[11px] text-[#1D4ED8] dark:border-[#9B91FF]/22 dark:bg-[#191C34] dark:text-[#F1F0FB]"
                    />
                    <input
                      type="time"
                      required
                      aria-label="Start time"
                      value={schedTime}
                      onChange={(e) => setSchedTime(e.target.value)}
                      className="w-full rounded-xl border border-blue-200/80 bg-white px-2 py-1.5 text-[11px] text-[#1D4ED8] dark:border-[#9B91FF]/22 dark:bg-[#191C34] dark:text-[#F1F0FB]"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {DURATION_OPTIONS.map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          aria-pressed={schedDuration === mins}
                          onClick={() => setSchedDuration(mins)}
                          className={`cursor-pointer rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                            schedDuration === mins
                              ? 'border-[#2563EB] bg-[#2563EB] text-white eco-text-on-solid dark:border-[#6D5EF5] dark:bg-[#6D5EF5]'
                              : 'border-blue-200/80 bg-white text-[#2563EB] dark:border-[#9B91FF]/22 dark:bg-[#191C34] dark:text-[#A7AAC8]'
                          }`}
                        >
                          {mins}m
                        </button>
                      ))}
                    </div>

                    <ProgressButton
                      type="submit"
                      variant="primary"
                      size="xs"
                      status={scheduleStatus}
                      idleLabel="Save"
                      loadingLabel="Saving…"
                      successLabel="Saved!"
                      errorLabel="Retry"
                      idleIcon={<CalendarPlus className="h-3 w-3" aria-hidden="true" />}
                      successDurationMs={900}
                    />
                  </div>
                </form>
              )}

              {scheduleSuccess && (
                <div
                  role="status"
                  className="flex items-center gap-1.5 rounded-xl border border-emerald-600/20 bg-emerald-500/10 px-3 py-2 text-[11px] font-medium text-emerald-900 dark:border-emerald-400/28 dark:bg-emerald-500/15 dark:text-emerald-200"
                >
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span className="truncate">{scheduleSuccess}</span>
                </div>
              )}

              {/* Compact Search Bar */}
              <div className="flex items-center justify-between gap-2">
                <SearchExpand
                  value={searchQuery}
                  onChange={setSearchQuery}
                  placeholder="Jump to meeting or deadline…"
                  ariaLabel="Search room calendar"
                  size="sm"
                  expandedWidthClass="w-full"
                />
                {!searchQuery && (
                  <span className="text-[10px] font-medium text-[#6482AD] dark:text-[#7C80A2]">
                    Meetings &amp; deadlines
                  </span>
                )}
              </div>

              {/* Mini Month Grid */}
              <div className="rounded-2xl border border-blue-100 bg-white/90 p-3 dark:border-[#9B91FF]/16 dark:bg-[#101224]/90">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="font-display text-xs font-bold text-[#1D4ED8] dark:text-[#F1F0FB]">
                    {monthLabel}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setViewMonth(
                          new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1)
                        )
                      }
                      aria-label="Previous month"
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-blue-100 bg-white text-[#2563EB] hover:text-[#1D4ED8] dark:border-[#9B91FF]/22 dark:bg-[#1B1F3A] dark:text-[#A7AAC8] dark:hover:text-[#F1F0FB]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setViewMonth(
                          new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1)
                        )
                      }
                      aria-label="Next month"
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-blue-100 bg-white text-[#2563EB] hover:text-[#1D4ED8] dark:border-[#9B91FF]/22 dark:bg-[#1B1F3A] dark:text-[#A7AAC8] dark:hover:text-[#F1F0FB]"
                    >
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="mb-1 grid grid-cols-7 gap-1 text-center">
                  {SHORT_WEEKDAYS.map((wd, idx) => (
                    <span
                      key={`${wd}-${idx}`}
                      className="text-[10px] font-semibold text-[#6482AD] dark:text-[#7C80A2]"
                    >
                      {wd}
                    </span>
                  ))}
                </div>

                <SkeletonHandoff
                  loading={isInitialLoading}
                  skeleton={
                    <div aria-label="Loading mini calendar" className="grid grid-cols-7 gap-1">
                      {Array.from({ length: 35 }).map((_, idx) => (
                        <Skeleton key={idx} rounded="lg" className="h-8 w-full" />
                      ))}
                    </div>
                  }
                >
                  <div className="grid grid-cols-7 gap-1">
                    {monthCells.map((cellDate) => {
                      const key = toDayKey(cellDate);
                      const inMonth = cellDate.getMonth() === viewMonth.getMonth();
                      const isToday = key === todayKey;
                      const isSelected = key === selectedDayKey;
                      const dayItems = (itemsByDay.get(key) ?? []).filter(matchesPopoverSearch);
                      const hasMeeting = dayItems.some((i) => i.kind === 'meeting');
                      const hasPendingDeadline = dayItems.some(
                        (i) => i.kind === 'deadline' && !i.completed
                      );
                      const hasCompletedDeadline = dayItems.some(
                        (i) => i.kind === 'deadline' && i.completed
                      );

                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setSelectedDate(cellDate)}
                          aria-pressed={isSelected}
                          className={`flex h-8 cursor-pointer flex-col items-center justify-center rounded-lg border text-[11px] font-semibold tabular-nums transition ${
                            isSelected
                              ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8] dark:border-[#9B91FF] dark:bg-[#24214A] dark:text-[#E2DDFF]'
                              : isToday
                                ? 'border-[#2563EB]/35 bg-[#2563EB] text-white eco-text-on-solid dark:border-[#6D5EF5]/35 dark:bg-[#6D5EF5]'
                                : inMonth
                                  ? 'border-transparent text-[#1D4ED8] hover:bg-[#EFF6FF] dark:text-[#F1F0FB] dark:hover:bg-white/[0.06]'
                                  : 'border-transparent text-[#6482AD] hover:bg-[#EFF6FF]/60 dark:text-[#666A8C] dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <span className="leading-none">{cellDate.getDate()}</span>
                          <span className="mt-0.5 flex h-1.5 items-center gap-0.5">
                            {hasMeeting && (
                              <span
                                aria-hidden="true"
                                className={`h-1 w-1 rounded-full ${
                                  isToday && !isSelected ? 'bg-white' : 'bg-sky-500 dark:bg-sky-400'
                                }`}
                              />
                            )}
                            {hasPendingDeadline && (
                              <span
                                aria-hidden="true"
                                className={`h-1 w-1 rounded-full ${
                                  isToday && !isSelected ? 'bg-amber-200' : 'bg-amber-500 dark:bg-amber-400'
                                }`}
                              />
                            )}
                            {hasCompletedDeadline && (
                              <span
                                aria-hidden="true"
                                className={`h-1 w-1 rounded-full ${
                                  isToday && !isSelected ? 'bg-emerald-200' : 'bg-emerald-500 dark:bg-emerald-400'
                                }`}
                              />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </SkeletonHandoff>
              </div>

              {/* Selected Day Quick List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <span className="font-display text-xs font-bold text-[#1D4ED8] dark:text-[#F1F0FB]">
                    {selectedDayLabel}
                  </span>
                </div>

                <SkeletonHandoff
                  loading={isInitialLoading}
                  className="space-y-2"
                  skeleton={
                    <>
                      <div className="space-y-2 rounded-xl border border-blue-100/80 bg-white/80 p-3 dark:border-[#9B91FF]/14 dark:bg-[#191C34]/70">
                        <SkeletonLine widthClass="w-3/5" heightClass="h-3" />
                        <SkeletonLine widthClass="w-2/5" heightClass="h-2.5" />
                      </div>
                      <div className="space-y-2 rounded-xl border border-blue-100/80 bg-white/80 p-3 dark:border-[#9B91FF]/14 dark:bg-[#191C34]/70">
                        <SkeletonLine widthClass="w-2/3" heightClass="h-3" />
                        <SkeletonLine widthClass="w-1/2" heightClass="h-2.5" />
                      </div>
                    </>
                  }
                >
                  {selectedDayItems.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-blue-200/80 bg-[#F8FBFF] px-3 py-4 text-center text-[11px] text-[#2563EB] dark:border-[#9B91FF]/22 dark:bg-[#0F1121]/80 dark:text-[#A7AAC8]">
                      <p>
                        {normalizedQuery
                          ? 'No matching items on this date.'
                          : 'No meetings or deadlines on this date.'}
                      </p>
                      {normalizedQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="mt-2 cursor-pointer rounded-full border border-[#2563EB]/25 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#1D4ED8] dark:border-[#9B91FF]/30 dark:bg-[#1E2240] dark:text-[#D5D0FF]"
                        >
                          Clear search
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {selectedDayItems.map((item) => {
                        if (item.kind === 'meeting') {
                          const roomUrl = `${window.location.origin}/room/${item.roomId}`;
                          const gcalUrl = buildGoogleCalendarUrl({
                            title: item.title,
                            start: item.start,
                            end: item.end,
                            description: [item.description, `Join ECO Room: ${roomUrl}`]
                              .filter(Boolean)
                              .join('\n\n'),
                            location: roomUrl,
                          });

                          return (
                            <div
                              key={item.id}
                              className="space-y-2 rounded-xl border border-sky-500/20 bg-white p-3 shadow-2xs dark:border-sky-400/25 dark:bg-[#191C34]"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-bold text-[#1D4ED8] dark:text-[#F1F0FB]">
                                    {item.title}
                                  </p>
                                  <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#2563EB] dark:text-[#A7AAC8]">
                                    <Clock className="h-3 w-3 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                                    <span>
                                      {formatTimeShort(item.start)} &middot; {item.durationMinutes}m
                                    </span>
                                  </p>
                                </div>
                                <span
                                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                    item.isScheduled
                                      ? 'border-[#BAE6FD] bg-[#F0F9FF] text-[#0369A1] dark:border-sky-400/30 dark:bg-sky-500/18 dark:text-sky-200'
                                      : 'border-blue-200 bg-[#EFF6FF] text-[#2563EB] dark:border-[#9B91FF]/20 dark:bg-[#232645] dark:text-[#A7AAC8]'
                                  }`}
                                >
                                  {item.isScheduled ? 'Scheduled' : 'Past'}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                <a
                                  href={gcalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex min-h-7 items-center gap-1 rounded-full border border-blue-200/80 bg-[#F8FBFF] px-2.5 py-0.5 text-[10px] font-semibold text-[#2563EB] hover:border-[#2563EB]/45 dark:border-[#9B91FF]/22 dark:bg-[#232645] dark:text-[#F1F0FB] dark:hover:border-[#9B91FF]/45"
                                >
                                  <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                                  <span>Add to Google Calendar</span>
                                </a>

                                <ProgressButton
                                  variant="outline"
                                  size="xs"
                                  status={downloadedIcsId === item.id ? 'success' : 'idle'}
                                  idleLabel=".ics"
                                  successLabel="Saved!"
                                  idleIcon={<Download className="h-2.5 w-2.5" aria-hidden="true" />}
                                  successDurationMs={1800}
                                  onClick={() =>
                                    handleDownloadIcs(item.id, {
                                      title: item.title,
                                      start: item.start,
                                      end: item.end,
                                      description: [item.description, `Join ECO Room: ${roomUrl}`]
                                        .filter(Boolean)
                                        .join('\n\n'),
                                      location: roomUrl,
                                      filename: `${item.title}-${item.roomId}`,
                                    })
                                  }
                                />

                                {item.isScheduled && (
                                  <ProgressButton
                                    variant="outline"
                                    size="xs"
                                    status={copiedRoomId === item.roomId ? 'success' : 'idle'}
                                    idleLabel="Copy Invite Link"
                                    successLabel="Copied!"
                                    idleIcon={<Copy className="h-2.5 w-2.5 text-[#2563EB] dark:text-[#C5BFFF]" aria-hidden="true" />}
                                    successDurationMs={2000}
                                    onClick={() => void handleCopyInvite(item.roomId)}
                                  />
                                )}
                              </div>
                            </div>
                          );
                        }

                        // Deadline item
                        const deadlineEnd = new Date(item.dueAt.getTime() + 30 * 60_000);
                        const roomUrl = `${window.location.origin}/room/${item.roomId}`;
                        const gcalDeadlineUrl = buildGoogleCalendarUrl({
                          title: `[Deadline] ${item.title}`,
                          start: item.dueAt,
                          end: deadlineEnd,
                          description: `Assignee: ${item.assignee}\nMeeting: ${item.meetingTitle}\nRoom: ${roomUrl}`,
                          location: roomUrl,
                        });

                        return (
                          <div
                            key={item.id}
                            className={`space-y-2 rounded-xl border p-3 shadow-2xs ${
                              item.completed
                                ? 'border-emerald-500/35 bg-emerald-50/70 dark:border-emerald-400/35 dark:bg-emerald-950/30'
                                : 'border-amber-500/25 bg-white dark:border-amber-400/28 dark:bg-[#191C34]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p
                                  className={`truncate text-xs font-bold ${
                                    item.completed
                                      ? 'line-through decoration-emerald-600/60 text-[#2563EB]/75 dark:text-emerald-100/80 dark:decoration-emerald-400/60'
                                      : 'text-[#1D4ED8] dark:text-[#F1F0FB]'
                                  }`}
                                >
                                  {item.title}
                                </p>
                                <p className="mt-0.5 text-[11px] text-[#2563EB] dark:text-[#A7AAC8]">
                                  {item.assignee} &middot; Due {formatTimeShort(item.dueAt)}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                  item.completed
                                    ? 'border-emerald-500/35 bg-emerald-500/14 text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-200'
                                    : 'border-amber-500/30 bg-amber-500/12 text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/18 dark:text-amber-200'
                                }`}
                              >
                                {item.completed ? 'Completed' : 'Deadline'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <a
                                href={gcalDeadlineUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-7 items-center gap-1 rounded-full border border-blue-200/80 bg-[#F8FBFF] px-2.5 py-0.5 text-[10px] font-semibold text-[#2563EB] hover:border-[#2563EB]/45 dark:border-[#9B91FF]/22 dark:bg-[#232645] dark:text-[#F1F0FB] dark:hover:border-[#9B91FF]/45"
                              >
                                <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                                <span>Add to Google Calendar</span>
                              </a>

                              <ProgressButton
                                variant="outline"
                                size="xs"
                                status={downloadedIcsId === item.id ? 'success' : 'idle'}
                                idleLabel=".ics"
                                successLabel="Saved!"
                                idleIcon={<Download className="h-2.5 w-2.5" aria-hidden="true" />}
                                successDurationMs={1800}
                                onClick={() =>
                                  handleDownloadIcs(item.id, {
                                    title: `[Deadline] ${item.title}`,
                                    start: item.dueAt,
                                    end: deadlineEnd,
                                    description: `Assignee: ${item.assignee}\nMeeting: ${item.meetingTitle}\nRoom: ${roomUrl}`,
                                    location: roomUrl,
                                    filename: `deadline-${item.title}`,
                                  })
                                }
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </SkeletonHandoff>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
