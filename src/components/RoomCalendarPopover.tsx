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
  Loader2,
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

  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  });
  const [copiedRoomId, setCopiedRoomId] = useState<string | null>(null);

  // Quick follow-up inline form
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [schedTitle, setSchedTitle] = useState('');
  const [schedDate, setSchedDate] = useState(() => toDayKey(new Date()));
  const [schedTime, setSchedTime] = useState('10:00');
  const [schedDuration, setSchedDuration] = useState<number>(30);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [scheduleSuccess, setScheduleSuccess] = useState<string | null>(null);

  const [popoverCoords, setPopoverCoords] = useState<{ top: number; right: number }>({
    top: 56,
    right: 16,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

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
        () => setLoading(false)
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
      setPopoverCoords({
        top: Math.round(rect.bottom + 8),
        right: Math.min(Math.max(12, rawRight), maxRight),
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

  const monthCells = useMemo(() => buildMonthCells(viewMonth), [viewMonth]);
  const todayKey = toDayKey(new Date());
  const selectedDayKey = toDayKey(selectedDate);
  const selectedDayItems = itemsByDay.get(selectedDayKey) ?? [];

  const handleToggleScheduleForm = () => {
    setScheduleError(null);
    setScheduleSuccess(null);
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
      return;
    }

    const startDate = new Date(`${schedDate}T${schedTime}`);
    if (Number.isNaN(startDate.getTime())) {
      setScheduleError('Please pick a valid date and time.');
      return;
    }

    setScheduleError(null);
    setScheduleSuccess(null);
    setSavingSchedule(true);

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
      setShowScheduleForm(false);
      setScheduleSuccess(`Scheduled "${cleanTitle}" (${newRoomId})`);
    } catch (err) {
      setScheduleError(
        err instanceof Error ? err.message : 'Could not save scheduled meeting.'
      );
    } finally {
      setSavingSchedule(false);
    }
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
            ? 'border-[#6D5EF5]/40 bg-[#F4F3FF] text-[#4638CA] shadow-xs'
            : 'border-indigo-100 bg-white/90 text-[#1C1B33] shadow-xs hover:border-[#6D5EF5]/35 hover:bg-[#FAF9FF]'
        }`}
      >
        <Calendar className="h-3.5 w-3.5 text-[#6D5EF5]" aria-hidden="true" />
        <span className="hidden sm:inline">Calendar</span>
      </button>

      {open &&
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
            }}
            className="eco-glass fixed z-[100] flex max-h-[min(82dvh,640px)] w-[min(92vw,368px)] flex-col overflow-hidden rounded-2xl border border-indigo-100 bg-white/95 text-[#1C1B33] shadow-[0_22px_60px_-14px_rgba(28,27,51,0.28)] backdrop-blur-xl"
          >
            {/* Popover Header */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-indigo-100/80 bg-[#F8F9FE] px-4 py-3">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#6D5EF5]" aria-hidden="true" />
                <h2 className="font-display text-xs font-bold text-[#1C1B33]">Calendar</h2>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleScheduleForm}
                  aria-expanded={showScheduleForm}
                  className={`inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    showScheduleForm
                      ? 'border-[#6D5EF5] bg-[#6D5EF5] text-white'
                      : 'border-[#6D5EF5]/25 bg-white text-[#4638CA] hover:bg-[#F4F3FF]'
                  }`}
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>Schedule</span>
                </button>

                <a
                  href="/calendar"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-7 items-center gap-1 rounded-full border border-indigo-200/80 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#5C5E78] transition hover:border-[#6D5EF5]/40 hover:text-[#1C1B33]"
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
                  className="space-y-2.5 rounded-2xl border border-[#6D5EF5]/20 bg-[#F8F9FE] p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-[11px] font-bold text-[#1C1B33]">
                      Schedule Follow-Up
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowScheduleForm(false)}
                      aria-label="Close schedule form"
                      className="rounded-full p-0.5 text-[#5C5E78] hover:bg-white hover:text-[#1C1B33]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {scheduleError && (
                    <div
                      role="alert"
                      className="flex items-start gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-900"
                    >
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden="true" />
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
                    className="w-full rounded-xl border border-indigo-200/80 bg-white px-2.5 py-1.5 text-xs text-[#1C1B33] placeholder:text-[#8B8FA8]"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      required
                      aria-label="Meeting date"
                      value={schedDate}
                      onChange={(e) => setSchedDate(e.target.value)}
                      className="w-full rounded-xl border border-indigo-200/80 bg-white px-2 py-1.5 text-[11px] text-[#1C1B33]"
                    />
                    <input
                      type="time"
                      required
                      aria-label="Start time"
                      value={schedTime}
                      onChange={(e) => setSchedTime(e.target.value)}
                      className="w-full rounded-xl border border-indigo-200/80 bg-white px-2 py-1.5 text-[11px] text-[#1C1B33]"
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
                              ? 'border-[#6D5EF5] bg-[#6D5EF5] text-white'
                              : 'border-indigo-200/80 bg-white text-[#5C5E78]'
                          }`}
                        >
                          {mins}m
                        </button>
                      ))}
                    </div>

                    <button
                      type="submit"
                      disabled={savingSchedule}
                      className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full bg-[#6D5EF5] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#5E4EE6] disabled:opacity-50"
                    >
                      {savingSchedule ? (
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <CalendarPlus className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>Save</span>
                    </button>
                  </div>
                </form>
              )}

              {scheduleSuccess && (
                <div
                  role="status"
                  className="flex items-center gap-1.5 rounded-xl border border-emerald-600/20 bg-emerald-500/10 px-3 py-2 text-[11px] font-medium text-emerald-900"
                >
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span className="truncate">{scheduleSuccess}</span>
                </div>
              )}

              {/* Mini Month Grid */}
              <div className="rounded-2xl border border-indigo-100/80 bg-white/85 p-3">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="font-display text-xs font-bold text-[#1C1B33]">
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
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-indigo-100 bg-white text-[#5C5E78] hover:text-[#1C1B33]"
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
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-indigo-100 bg-white text-[#5C5E78] hover:text-[#1C1B33]"
                    >
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="mb-1 grid grid-cols-7 gap-1 text-center">
                  {SHORT_WEEKDAYS.map((wd, idx) => (
                    <span
                      key={`${wd}-${idx}`}
                      className="text-[10px] font-semibold text-[#8B8FA8]"
                    >
                      {wd}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {monthCells.map((cellDate) => {
                    const key = toDayKey(cellDate);
                    const inMonth = cellDate.getMonth() === viewMonth.getMonth();
                    const isToday = key === todayKey;
                    const isSelected = key === selectedDayKey;
                    const dayItems = itemsByDay.get(key) ?? [];
                    const hasMeeting = dayItems.some((i) => i.kind === 'meeting');
                    const hasDeadline = dayItems.some((i) => i.kind === 'deadline');

                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSelectedDate(cellDate)}
                        aria-pressed={isSelected}
                        className={`flex h-8 cursor-pointer flex-col items-center justify-center rounded-lg border text-[11px] font-semibold tabular-nums transition ${
                          isSelected
                            ? 'border-[#6D5EF5] bg-[#F4F3FF] text-[#4638CA]'
                            : isToday
                              ? 'border-[#6D5EF5]/35 bg-[#6D5EF5] text-white'
                              : inMonth
                                ? 'border-transparent text-[#1C1B33] hover:bg-[#F3F4FC]'
                                : 'border-transparent text-[#8B8FA8] hover:bg-[#F3F4FC]/60'
                        }`}
                      >
                        <span className="leading-none">{cellDate.getDate()}</span>
                        <span className="mt-0.5 flex h-1.5 items-center gap-0.5">
                          {hasMeeting && (
                            <span
                              aria-hidden="true"
                              className={`h-1 w-1 rounded-full ${
                                isToday && !isSelected ? 'bg-white' : 'bg-sky-500'
                              }`}
                            />
                          )}
                          {hasDeadline && (
                            <span
                              aria-hidden="true"
                              className={`h-1 w-1 rounded-full ${
                                isToday && !isSelected ? 'bg-amber-200' : 'bg-amber-500'
                              }`}
                            />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Day Quick List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <span className="font-display text-xs font-bold text-[#1C1B33]">
                    {selectedDayLabel}
                  </span>
                  {loading && (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin text-[#6D5EF5]"
                      aria-hidden="true"
                    />
                  )}
                </div>

                {selectedDayItems.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-indigo-200/80 bg-[#F8F9FE] px-3 py-4 text-center text-[11px] text-[#5C5E78]">
                    No meetings or deadlines on this date.
                  </p>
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
                            className="space-y-2 rounded-xl border border-sky-500/20 bg-white p-3 shadow-2xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-[#1C1B33]">
                                  {item.title}
                                </p>
                                <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#5C5E78]">
                                  <Clock className="h-3 w-3 text-sky-600" aria-hidden="true" />
                                  <span>
                                    {formatTimeShort(item.start)} &middot; {item.durationMinutes}m
                                  </span>
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                  item.isScheduled
                                    ? 'border-sky-500/25 bg-sky-500/12 text-sky-800'
                                    : 'border-indigo-200 bg-[#F3F4FC] text-[#5C5E78]'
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
                                className="inline-flex min-h-7 items-center gap-1 rounded-full border border-indigo-200/80 bg-[#F8F9FE] px-2.5 py-0.5 text-[10px] font-semibold text-[#1C1B33] hover:border-[#6D5EF5]/40"
                              >
                                <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                                <span>Add to Google Calendar</span>
                              </a>

                              <button
                                type="button"
                                onClick={() =>
                                  downloadIcsFile({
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
                                className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-indigo-200/80 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#5C5E78] hover:border-[#6D5EF5]/40 hover:text-[#1C1B33]"
                              >
                                <Download className="h-2.5 w-2.5" aria-hidden="true" />
                                <span>.ics</span>
                              </button>

                              {item.isScheduled && (
                                <button
                                  type="button"
                                  onClick={() => void handleCopyInvite(item.roomId)}
                                  className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-indigo-200/80 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#6D5EF5] hover:border-[#6D5EF5]/40"
                                >
                                  {copiedRoomId === item.roomId ? (
                                    <>
                                      <Check className="h-2.5 w-2.5 text-emerald-600" aria-hidden="true" />
                                      <span className="text-emerald-700">Copied!</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-2.5 w-2.5" aria-hidden="true" />
                                      <span>Copy Invite Link</span>
                                    </>
                                  )}
                                </button>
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
                          className="space-y-2 rounded-xl border border-amber-500/25 bg-white p-3 shadow-2xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-[#1C1B33]">
                                {item.title}
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#5C5E78]">
                                {item.assignee} &middot; Due {formatTimeShort(item.dueAt)}
                              </p>
                            </div>
                            <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/12 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                              Deadline
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <a
                              href={gcalDeadlineUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-7 items-center gap-1 rounded-full border border-indigo-200/80 bg-[#F8F9FE] px-2.5 py-0.5 text-[10px] font-semibold text-[#1C1B33] hover:border-[#6D5EF5]/40"
                            >
                              <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>Add to Google Calendar</span>
                            </a>

                            <button
                              type="button"
                              onClick={() =>
                                downloadIcsFile({
                                  title: `[Deadline] ${item.title}`,
                                  start: item.dueAt,
                                  end: deadlineEnd,
                                  description: `Assignee: ${item.assignee}\nMeeting: ${item.meetingTitle}\nRoom: ${roomUrl}`,
                                  location: roomUrl,
                                  filename: `deadline-${item.title}`,
                                })
                              }
                              className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-indigo-200/80 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#5C5E78] hover:border-[#6D5EF5]/40 hover:text-[#1C1B33]"
                            >
                              <Download className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>.ics</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
