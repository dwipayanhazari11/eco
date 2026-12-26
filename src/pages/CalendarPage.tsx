import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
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
import {
  AlertCircle,
  ArrowLeft,
  Calendar as CalendarIcon,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Plus,
  User as UserIcon,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import { generateRoomId } from '../lib/roomUtils';
import {
  buildGoogleCalendarUrl,
  buildMonthCells,
  downloadIcsFile,
  formatTimeShort,
  groupCalendarItemsByDay,
  toDayKey,
  type CalendarAgendaItem,
} from '../lib/calendar';
import type { MeetingDocument } from '../types/meeting';
import { EcoLogo } from '../components/EcoLogo';
import { ThemeToggle } from '../components/ThemeToggle';
import {
  PillGlideTabs,
  ProgressButton,
  SearchExpand,
  Skeleton,
  SkeletonCard,
  SkeletonHandoff,
  SkeletonLine,
  type ProgressButtonStatus,
} from '../components/motion';

type CalendarFilter = 'all' | 'meetings' | 'deadlines';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const DURATION_OPTIONS = [15, 30, 45, 60] as const;

function formatMonthTitle(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function formatFullDayLabel(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function CalendarPage() {
  const { user } = useAuth();

  const [meetingsMap, setMeetingsMap] = useState<Map<string, MeetingDocument>>(new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  });
  const [filter, setFilter] = useState<CalendarFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedRoomId, setCopiedRoomId] = useState<string | null>(null);
  const [downloadedIcsId, setDownloadedIcsId] = useState<string | null>(null);

  // Schedule Meeting Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalClosing, setModalClosing] = useState(false);
  const [modalOrigin, setModalOrigin] = useState<string>('center top');
  const [schedTitle, setSchedTitle] = useState('');
  const [schedDate, setSchedDate] = useState(() => toDayKey(new Date()));
  const [schedTime, setSchedTime] = useState('10:00');
  const [schedDuration, setSchedDuration] = useState<number>(30);
  const [schedDescription, setSchedDescription] = useState('');
  const [schedInvitees, setSchedInvitees] = useState('');
  const [savingMeeting, setSavingMeeting] = useState(false);
  const [scheduleStatus, setScheduleStatus] = useState<ProgressButtonStatus>('idle');
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const icsTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.title = 'Calendar | ECO';
  }, []);

  // Sync user's meetings (as host, invitee, or joined participant)
  useEffect(() => {
    if (!user) return;

    setLoading(true);
    setLoadError(null);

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

    const hostQ = query(collection(db, 'meetings'), where('hostUid', '==', user.uid));
    unsubscribers.push(
      onSnapshot(
        hostQ,
        (snapshot) => {
          sourceDocs.host = mapSnap(snapshot.docs);
          publishMerged();
        },
        (err) => {
          setLoadError(err.message || 'Failed to load meetings from Firestore.');
          setLoading(false);
        }
      )
    );

    if (user.email) {
      const invitedQ = query(
        collection(db, 'meetings'),
        where('invitedEmails', 'array-contains', user.email.toLowerCase())
      );
      unsubscribers.push(
        onSnapshot(
          invitedQ,
          (snapshot) => {
            sourceDocs.invited = mapSnap(snapshot.docs);
            publishMerged();
          },
          () => {
            // Ignore secondary query permission errors if rules restrict to hostUid
          }
        )
      );
    }

    const participantObj = {
      uid: user.uid,
      name: user.displayName || user.email || 'Participant',
      email: user.email || '',
      photoURL: user.photoURL || '',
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
        () => {
          // Ignore secondary query permission errors
        }
      )
    );

    return () => {
      for (const unsub of unsubscribers) {
        unsub();
      }
    };
  }, [user]);

  // Modal lifecycle
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (modalOpen) {
      setModalClosing(false);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [modalOpen]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (icsTimerRef.current !== null) window.clearTimeout(icsTimerRef.current);
    };
  }, []);

  const itemsByDay = useMemo(
    () => groupCalendarItemsByDay(meetingsMap.values()),
    [meetingsMap]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesSearch = (item: CalendarAgendaItem): boolean => {
    if (!normalizedQuery) return true;
    if (item.kind === 'meeting') {
      return (
        item.title.toLowerCase().includes(normalizedQuery) ||
        item.roomId.toLowerCase().includes(normalizedQuery) ||
        item.description.toLowerCase().includes(normalizedQuery) ||
        item.invitedEmails.some((email) => email.toLowerCase().includes(normalizedQuery))
      );
    }
    return (
      item.title.toLowerCase().includes(normalizedQuery) ||
      item.roomId.toLowerCase().includes(normalizedQuery) ||
      item.assignee.toLowerCase().includes(normalizedQuery) ||
      item.meetingTitle.toLowerCase().includes(normalizedQuery)
    );
  };

  const monthCells = useMemo(() => buildMonthCells(viewMonth), [viewMonth]);
  const todayKey = toDayKey(new Date());
  const selectedDayKey = toDayKey(selectedDate);

  const getFilteredItems = (dayKey: string): CalendarAgendaItem[] => {
    const raw = itemsByDay.get(dayKey) ?? [];
    return raw.filter((item) => {
      if (filter === 'meetings' && item.kind !== 'meeting') return false;
      if (filter === 'deadlines' && item.kind !== 'deadline') return false;
      return matchesSearch(item);
    });
  };

  const totalMatchingCount = useMemo(() => {
    if (!normalizedQuery && filter === 'all') return null;
    let count = 0;
    for (const dayItems of itemsByDay.values()) {
      for (const item of dayItems) {
        if (filter === 'meetings' && item.kind !== 'meeting') continue;
        if (filter === 'deadlines' && item.kind !== 'deadline') continue;
        if (normalizedQuery) {
          const hit =
            item.kind === 'meeting'
              ? item.title.toLowerCase().includes(normalizedQuery) ||
                item.roomId.toLowerCase().includes(normalizedQuery) ||
                item.description.toLowerCase().includes(normalizedQuery) ||
                item.invitedEmails.some((email) => email.toLowerCase().includes(normalizedQuery))
              : item.title.toLowerCase().includes(normalizedQuery) ||
                item.roomId.toLowerCase().includes(normalizedQuery) ||
                item.assignee.toLowerCase().includes(normalizedQuery) ||
                item.meetingTitle.toLowerCase().includes(normalizedQuery);
          if (!hit) continue;
        }
        count += 1;
      }
    }
    return count;
  }, [itemsByDay, filter, normalizedQuery]);

  const selectedDayItems = getFilteredItems(selectedDayKey);

  const computeDialogOrigin = (triggerEl?: HTMLElement | null): string => {
    if (!triggerEl || typeof window === 'undefined' || window.innerWidth < 640) {
      return 'center center';
    }
    const rect = triggerEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const horizontal = cx < window.innerWidth * 0.4 ? 'left' : cx > window.innerWidth * 0.6 ? 'right' : 'center';
    const vertical = cy < window.innerHeight * 0.4 ? 'top' : cy > window.innerHeight * 0.6 ? 'bottom' : 'center';
    return `${horizontal} ${vertical}`;
  };

  const openScheduleModal = (prefillDate?: Date, triggerEl?: HTMLElement | null) => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    const target = prefillDate ?? selectedDate;
    setModalOrigin(computeDialogOrigin(triggerEl));
    setSchedTitle('');
    setSchedDate(toDayKey(target));
    setSchedTime('10:00');
    setSchedDuration(30);
    setSchedDescription('');
    setSchedInvitees('');
    setScheduleError(null);
    setScheduleStatus('idle');
    setModalClosing(false);
    setModalOpen(true);
  };

  const closeScheduleModal = () => {
    const dialog = dialogRef.current;
    if (!dialog || !dialog.open || modalClosing) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      dialog.close();
      return;
    }

    setModalClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      if (dialogRef.current?.open) {
        dialogRef.current.close();
      }
      setModalClosing(false);
    }, 150);
  };

  const handleScheduleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || savingMeeting) return;

    const cleanTitle = schedTitle.trim();
    if (!cleanTitle) {
      setScheduleError('Please enter a meeting title.');
      setScheduleStatus('error');
      return;
    }

    const parsedStart = new Date(`${schedDate}T${schedTime}`);
    if (Number.isNaN(parsedStart.getTime())) {
      setScheduleError('Please pick a valid date and start time.');
      setScheduleStatus('error');
      return;
    }

    setScheduleError(null);
    setSavingMeeting(true);
    setScheduleStatus('loading');

    const roomId = generateRoomId();
    const invitedEmails = schedInvitees
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));

    try {
      await setDoc(doc(db, 'meetings', roomId), {
        roomId,
        title: cleanTitle,
        hostUid: user.uid,
        hostName: user.displayName || 'ECO Host',
        hostEmail: user.email || '',
        participants: [],
        createdAt: serverTimestamp(),
        scheduledAt: Timestamp.fromDate(parsedStart),
        durationMinutes: schedDuration,
        description: schedDescription.trim(),
        invitedEmails,
        status: 'scheduled',
        liveNotes: [],
        tasks: [],
        summary: '',
      });

      const targetDay = new Date(
        parsedStart.getFullYear(),
        parsedStart.getMonth(),
        parsedStart.getDate()
      );
      setSelectedDate(targetDay);
      setViewMonth(new Date(targetDay.getFullYear(), targetDay.getMonth(), 1));
      setScheduleStatus('success');
      window.setTimeout(() => {
        closeScheduleModal();
      }, 420);
    } catch (err) {
      setScheduleError(
        err instanceof Error ? err.message : 'Failed to schedule meeting in Firestore.'
      );
      setScheduleStatus('error');
    } finally {
      setSavingMeeting(false);
    }
  };

  const handleCopyInvite = async (roomId: string) => {
    const inviteUrl = `${window.location.origin}/room/${roomId}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedRoomId(roomId);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedRoomId((prev) => (prev === roomId ? null : prev));
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      // Ignore clipboard permission blocks
    }
  };

  const handleDownloadIcs = (
    itemId: string,
    payload: Parameters<typeof downloadIcsFile>[0]
  ) => {
    downloadIcsFile(payload);
    setDownloadedIcsId(itemId);
    if (icsTimerRef.current !== null) window.clearTimeout(icsTimerRef.current);
    icsTimerRef.current = window.setTimeout(() => {
      setDownloadedIcsId((prev) => (prev === itemId ? null : prev));
      icsTimerRef.current = null;
    }, 1800);
  };

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement) => {
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-gradient-to-b from-[#F6F7FB] via-[#F2F4FC] to-[#E9EFFD] text-[#1C1B33] dark:from-[#0B0C18] dark:via-[#101225] dark:to-[#131730] dark:text-[#F1F0FB]">
      <div aria-hidden="true" className="eco-grid-bg pointer-events-none absolute inset-0" />
      <div
        aria-hidden="true"
        className="eco-mesh-accent pointer-events-none absolute -top-32 right-[10%] h-[22rem] w-[24rem] rounded-full opacity-25 blur-[100px] dark:opacity-18"
      />
      <div aria-hidden="true" className="eco-grain pointer-events-none absolute inset-0" />

      {/* Top Bar */}
      <header className="relative z-10 border-b border-[#6D5EF5]/10 bg-white/70 backdrop-blur-xl dark:border-[#9B91FF]/14 dark:bg-[#101223]/80">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3.5 sm:px-8">
          <div className="flex items-center gap-4">
            <EcoLogo size="md" />
            <Link
              to="/dashboard"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#6D5EF5]/16 bg-white/85 px-3.5 py-1.5 text-xs font-semibold text-[#5C5E78] transition hover:border-[#6D5EF5]/35 hover:text-[#1C1B33] dark:border-[#9B91FF]/22 dark:bg-[#181B33]/85 dark:text-[#A7AAC8] dark:hover:border-[#9B91FF]/42 dark:hover:text-[#F1F0FB]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Dashboard</span>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <button
              type="button"
              onClick={(e) => openScheduleModal(undefined, e.currentTarget)}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#6D5EF5] px-4 py-2 text-xs font-semibold text-white shadow-[0_10px_24px_-8px_rgba(109,94,245,0.55)] transition hover:-translate-y-0.5 hover:bg-[#5E4EE6]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Schedule Meeting</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-6xl space-y-6 px-6 py-8 sm:px-8">
        {/* Page Heading + Filter Chips */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#1C1B33] sm:text-3xl dark:text-[#F1F0FB]">
              Calendar &amp; Deadlines
            </h1>
            <p className="text-sm text-[#5C5E78] dark:text-[#A7AAC8]">
              View scheduled rooms, past meetings, and action-item deadlines in one place.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <PillGlideTabs<CalendarFilter>
              ariaLabel="Filter calendar items"
              value={filter}
              onChange={setFilter}
              size="sm"
              items={[
                { id: 'all', label: 'All' },
                { id: 'meetings', label: 'Meetings' },
                { id: 'deadlines', label: 'Deadlines' },
              ]}
            />
            <SearchExpand
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search titles, rooms, assignees…"
              ariaLabel="Search calendar meetings and deadlines"
              size="md"
              expandedWidthClass="w-56 sm:w-64"
            />
          </div>
        </div>

        {!loading && normalizedQuery && totalMatchingCount === 0 && (
          <div
            role="status"
            className="eco-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs text-[#5C5E78] dark:text-[#A7AAC8]"
          >
            <span>
              No meetings or deadlines match{' '}
              <strong className="font-semibold text-[#1C1B33] dark:text-[#F1F0FB]">
                &ldquo;{searchQuery.trim()}&rdquo;
              </strong>
              {filter !== 'all' ? ` in ${filter}` : ''}.
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setFilter('all');
              }}
              className="cursor-pointer rounded-full border border-[#6D5EF5]/25 bg-white px-3 py-1 text-[11px] font-semibold text-[#4638CA] transition hover:bg-[#F4F3FF] dark:border-[#9B91FF]/30 dark:bg-[#1E2240] dark:text-[#D5D0FF] dark:hover:bg-[#262B4E]"
            >
              Reset search
            </button>
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-rose-500/25 bg-rose-50/90 p-4 text-sm text-rose-900 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1.35fr_0.85fr]">
          {/* Left: Month Grid View */}
          <section
            aria-label="Monthly calendar grid"
            className="eco-glass overflow-hidden rounded-[26px] p-5 sm:p-6"
          >
            {/* Month Controls */}
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-[#1C1B33] dark:text-[#F1F0FB]">
                {formatMonthTitle(viewMonth)}
              </h2>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setViewMonth(
                      new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1)
                    )
                  }
                  aria-label="Previous month"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#6D5EF5]/18 bg-white/90 text-[#5C5E78] transition hover:border-[#6D5EF5]/35 hover:text-[#1C1B33] dark:border-[#9B91FF]/22 dark:bg-[#191C34] dark:text-[#A7AAC8] dark:hover:border-[#9B91FF]/45 dark:hover:text-[#F1F0FB]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                    setViewMonth(new Date(today.getFullYear(), today.getMonth(), 1));
                    setSelectedDate(today);
                  }}
                  className="inline-flex min-h-8 cursor-pointer items-center rounded-full border border-[#6D5EF5]/18 bg-white/90 px-3 py-1 text-xs font-semibold text-[#1C1B33] transition hover:border-[#6D5EF5]/35 dark:border-[#9B91FF]/22 dark:bg-[#191C34] dark:text-[#F1F0FB] dark:hover:border-[#9B91FF]/45"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setViewMonth(
                      new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1)
                    )
                  }
                  aria-label="Next month"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#6D5EF5]/18 bg-white/90 text-[#5C5E78] transition hover:border-[#6D5EF5]/35 hover:text-[#1C1B33] dark:border-[#9B91FF]/22 dark:bg-[#191C34] dark:text-[#A7AAC8] dark:hover:border-[#9B91FF]/45 dark:hover:text-[#F1F0FB]"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Weekday Header */}
            <div className="mb-2 grid grid-cols-7 gap-1.5 text-center">
              {WEEKDAYS.map((day) => (
                <div
                  key={day}
                  className="py-1 text-[11px] font-semibold tracking-wide text-[#5C5E78] uppercase dark:text-[#A7AAC8]"
                >
                  {day}
                </div>
              ))}
            </div>

            {/* 7-column Grid with Geometry-Matched Skeleton Handoff */}
            <SkeletonHandoff
              loading={loading}
              skeleton={
                <div aria-label="Loading calendar grid" className="grid grid-cols-7 gap-1.5">
                  {Array.from({ length: 42 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="flex min-h-[76px] flex-col justify-between rounded-2xl border border-indigo-100/70 bg-white/55 p-2 sm:min-h-[92px] dark:border-[#9B91FF]/12 dark:bg-[#171A31]/55"
                    >
                      <Skeleton rounded="full" className="h-6 w-6" />
                      <div className="hidden space-y-1 sm:block">
                        {idx % 5 === 1 && <SkeletonLine widthClass="w-full" heightClass="h-3.5" />}
                        {idx % 7 === 3 && <SkeletonLine widthClass="w-4/5" heightClass="h-3.5" />}
                      </div>
                    </div>
                  ))}
                </div>
              }
            >
              <div className="grid grid-cols-7 gap-1.5">
                {monthCells.map((cellDate) => {
                  const key = toDayKey(cellDate);
                  const inCurrentMonth = cellDate.getMonth() === viewMonth.getMonth();
                  const isToday = key === todayKey;
                  const isSelected = key === selectedDayKey;
                  const items = getFilteredItems(key);
                  const meetingCount = items.filter((i) => i.kind === 'meeting').length;
                  const deadlineCount = items.filter((i) => i.kind === 'deadline').length;

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedDate(cellDate)}
                      aria-label={`${formatFullDayLabel(cellDate)}, ${meetingCount} meetings, ${deadlineCount} deadlines`}
                      aria-pressed={isSelected}
                      className={`flex min-h-[76px] cursor-pointer flex-col justify-between rounded-2xl border p-2 text-left transition sm:min-h-[92px] ${
                        isSelected
                          ? 'border-[#6D5EF5] bg-[#F4F3FF]/95 shadow-xs dark:border-[#9B91FF] dark:bg-[#24214A]/90'
                          : inCurrentMonth
                            ? 'border-indigo-100/80 bg-white/75 hover:border-[#6D5EF5]/35 hover:bg-white dark:border-[#9B91FF]/14 dark:bg-[#171A31]/75 dark:hover:border-[#9B91FF]/38 dark:hover:bg-[#1D213E]'
                            : 'border-transparent bg-white/35 text-[#8B8FA8] hover:bg-white/60 dark:bg-[#101223]/45 dark:text-[#666A8C] dark:hover:bg-[#171A31]/65'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                            isToday
                              ? 'bg-[#6D5EF5] text-white'
                              : inCurrentMonth
                                ? 'text-[#1C1B33] dark:text-[#F1F0FB]'
                                : 'text-[#8B8FA8] dark:text-[#666A8C]'
                          }`}
                        >
                          {cellDate.getDate()}
                        </span>

                        {items.length > 0 && (
                          <div className="flex items-center gap-1 sm:hidden">
                            {meetingCount > 0 && (
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 rounded-full bg-sky-500"
                              />
                            )}
                            {deadlineCount > 0 && (
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 rounded-full bg-amber-500"
                              />
                            )}
                          </div>
                        )}
                      </div>

                      {/* Desktop color-coded marker pills */}
                      <div className="hidden space-y-1 sm:block">
                        {items.slice(0, 2).map((item) => (
                          <div
                            key={item.id}
                            className={`flex items-center gap-1 truncate rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
                              item.kind === 'meeting'
                                ? 'border-sky-500/25 bg-sky-500/12 text-sky-900 dark:border-sky-400/30 dark:bg-sky-500/18 dark:text-sky-200'
                                : 'border-amber-500/25 bg-amber-500/12 text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/18 dark:text-amber-200'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                item.kind === 'meeting' ? 'bg-sky-500 dark:bg-sky-400' : 'bg-amber-500 dark:bg-amber-400'
                              }`}
                            />
                            <span className="truncate">{item.title}</span>
                          </div>
                        ))}
                        {items.length > 2 && (
                          <p className="px-1 text-[10px] font-semibold text-[#5C5E78] dark:text-[#A7AAC8]">
                            +{items.length - 2} more
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </SkeletonHandoff>

            {/* Legend */}
            <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-indigo-100/80 pt-3 text-[11px] text-[#5C5E78] dark:border-[#9B91FF]/14 dark:text-[#A7AAC8]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-sky-500 dark:bg-sky-400" aria-hidden="true" />
                <span>Meetings (Scheduled &amp; Past)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500 dark:bg-amber-400" aria-hidden="true" />
                <span>Action Item Deadlines</span>
              </span>
            </div>
          </section>

          {/* Right: Selected Day Agenda Side Panel */}
          <aside
            aria-label="Selected day agenda"
            className="eco-glass flex flex-col rounded-[26px] p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-3 border-b border-indigo-100/80 pb-4 dark:border-[#9B91FF]/14">
              <div>
                <p className="text-[11px] font-semibold tracking-wide text-[#6D5EF5] uppercase dark:text-[#9B91FF]">
                  Day Agenda
                </p>
                <h2 className="font-display mt-0.5 text-base font-bold text-[#1C1B33] dark:text-[#F1F0FB]">
                  {formatFullDayLabel(selectedDate)}
                </h2>
              </div>
              <button
                type="button"
                onClick={(e) => openScheduleModal(selectedDate, e.currentTarget)}
                aria-label="Schedule meeting on selected date"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#6D5EF5]/20 bg-white text-[#6D5EF5] transition hover:bg-[#6D5EF5] hover:text-white dark:border-[#9B91FF]/28 dark:bg-[#1A1D35] dark:text-[#C5BFFF] dark:hover:bg-[#6D5EF5] dark:hover:text-white"
              >
                <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 flex-1 overflow-y-auto">
              <SkeletonHandoff
                loading={loading}
                className="space-y-3"
                skeleton={
                  <>
                    <SkeletonCard />
                    <SkeletonCard />
                    <SkeletonCard />
                  </>
                }
              >
                {selectedDayItems.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-indigo-200/80 bg-[#F8F9FE] px-5 py-10 text-center dark:border-[#9B91FF]/22 dark:bg-[#0F1121]/80">
                    <CalendarIcon
                      className="mx-auto mb-2.5 h-7 w-7 text-[#8B8FA8] dark:text-[#7C80A2]"
                      aria-hidden="true"
                    />
                    <p className="font-display text-sm font-semibold text-[#1C1B33] dark:text-[#F1F0FB]">
                      {normalizedQuery
                        ? 'No matches on this day'
                        : 'Nothing scheduled for this day'}
                    </p>
                    <p className="mt-1 text-xs text-[#5C5E78] dark:text-[#A7AAC8]">
                      {normalizedQuery
                        ? 'Try another search query or reset filters.'
                        : 'Schedule a meeting or select another date with markers.'}
                    </p>
                    {normalizedQuery ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setFilter('all');
                        }}
                        className="mt-4 inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[#6D5EF5]/25 bg-white px-4 py-1.5 text-xs font-semibold text-[#4638CA] transition hover:bg-[#F4F3FF] dark:border-[#9B91FF]/30 dark:bg-[#1E2240] dark:text-[#D5D0FF]"
                      >
                        Reset search
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => openScheduleModal(selectedDate, e.currentTarget)}
                        className="mt-4 inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#6D5EF5] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#5E4EE6]"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Schedule Meeting</span>
                      </button>
                    )}
                  </div>
                ) : (
                selectedDayItems.map((item) => {
                  if (item.kind === 'meeting') {
                    const roomUrl = `${window.location.origin}/room/${item.roomId}`;
                    const gcalUrl = buildGoogleCalendarUrl({
                      title: item.title,
                      start: item.start,
                      end: item.end,
                      description: [
                        item.description,
                        `Join ECO Room: ${roomUrl}`,
                      ]
                        .filter(Boolean)
                        .join('\n\n'),
                      location: roomUrl,
                    });

                    return (
                      <article
                        key={item.id}
                        className="space-y-3 rounded-2xl border border-sky-500/20 bg-white/90 p-4 shadow-xs dark:border-sky-400/25 dark:bg-[#161932]/90"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="font-display truncate text-sm font-bold text-[#1C1B33] dark:text-[#F1F0FB]">
                              {item.title}
                            </h3>
                            <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-[#5C5E78] dark:text-[#A7AAC8]">
                              <Clock className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                              <span>
                                {formatTimeShort(item.start)} &middot; {item.durationMinutes} min
                              </span>
                            </p>
                          </div>

                          <span
                            className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                              item.isScheduled
                                ? 'border-sky-500/25 bg-sky-500/12 text-sky-800 dark:border-sky-400/30 dark:bg-sky-500/18 dark:text-sky-200'
                                : 'border-indigo-200 bg-[#F3F4FC] text-[#5C5E78] dark:border-[#9B91FF]/20 dark:bg-[#232645] dark:text-[#A7AAC8]'
                            }`}
                          >
                            {item.isScheduled ? 'Scheduled' : 'Past'}
                          </span>
                        </div>

                        {item.description && (
                          <p className="line-clamp-2 text-xs leading-relaxed text-[#5C5E78] dark:text-[#A7AAC8]">
                            {item.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <Link
                            to={`/room/${encodeURIComponent(item.roomId)}`}
                            className="inline-flex min-h-8 items-center gap-1 rounded-full bg-[#6D5EF5] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#5E4EE6]"
                          >
                            <Video className="h-3 w-3" aria-hidden="true" />
                            <span>Open / Join Room</span>
                          </Link>

                          <ProgressButton
                            variant="outline"
                            size="sm"
                            status={copiedRoomId === item.roomId ? 'success' : 'idle'}
                            idleLabel="Copy Invite Link"
                            successLabel="Copied!"
                            idleIcon={<Copy className="h-3 w-3 text-[#6D5EF5] dark:text-[#9B91FF]" aria-hidden="true" />}
                            successDurationMs={2000}
                            onClick={() => void handleCopyInvite(item.roomId)}
                          />

                          <a
                            href={gcalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-8 items-center gap-1 rounded-full border border-indigo-200/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#5C5E78] transition hover:border-[#6D5EF5]/40 hover:text-[#1C1B33] dark:border-[#9B91FF]/22 dark:bg-[#1E2240] dark:text-[#A7AAC8] dark:hover:border-[#9B91FF]/45 dark:hover:text-[#F1F0FB]"
                          >
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            <span>Add to Google Calendar</span>
                          </a>

                          <ProgressButton
                            variant="outline"
                            size="sm"
                            status={downloadedIcsId === item.id ? 'success' : 'idle'}
                            idleLabel=".ics"
                            successLabel="Saved!"
                            idleIcon={<Download className="h-3 w-3" aria-hidden="true" />}
                            successDurationMs={1800}
                            onClick={() =>
                              handleDownloadIcs(item.id, {
                                title: item.title,
                                start: item.start,
                                end: item.end,
                                description: [
                                  item.description,
                                  `Join ECO Room: ${roomUrl}`,
                                ]
                                  .filter(Boolean)
                                  .join('\n\n'),
                                location: roomUrl,
                                filename: `${item.title}-${item.roomId}`,
                              })
                            }
                          />
                        </div>
                      </article>
                    );
                  }

                  // Deadline Card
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
                    <article
                      key={item.id}
                      className="space-y-3 rounded-2xl border border-amber-500/25 bg-white/90 p-4 shadow-xs dark:border-amber-400/28 dark:bg-[#161932]/90"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-display truncate text-sm font-bold text-[#1C1B33] dark:text-[#F1F0FB]">
                            {item.title}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5C5E78] dark:text-[#A7AAC8]">
                            <span className="inline-flex items-center gap-1">
                              <UserIcon className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                              <span>{item.assignee}</span>
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                              <span>Due {formatTimeShort(item.dueAt)}</span>
                            </span>
                          </div>
                        </div>

                        <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/12 px-2.5 py-0.5 text-[10px] font-semibold capitalize text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/18 dark:text-amber-200">
                          Deadline
                        </span>
                      </div>

                      <div className="text-[11px] text-[#5C5E78] dark:text-[#A7AAC8]">
                        From:{' '}
                        <Link
                          to={`/room/${encodeURIComponent(item.roomId)}`}
                          className="font-semibold text-[#6D5EF5] hover:underline dark:text-[#A9A0FF]"
                        >
                          {item.meetingTitle}
                        </Link>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <a
                          href={gcalDeadlineUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-8 items-center gap-1 rounded-full border border-indigo-200/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#5C5E78] transition hover:border-[#6D5EF5]/40 hover:text-[#1C1B33] dark:border-[#9B91FF]/22 dark:bg-[#1E2240] dark:text-[#A7AAC8] dark:hover:border-[#9B91FF]/45 dark:hover:text-[#F1F0FB]"
                        >
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          <span>Add to Google Calendar</span>
                        </a>

                        <ProgressButton
                          variant="outline"
                          size="sm"
                          status={downloadedIcsId === item.id ? 'success' : 'idle'}
                          idleLabel=".ics"
                          successLabel="Saved!"
                          idleIcon={<Download className="h-3 w-3" aria-hidden="true" />}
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
                    </article>
                  );
                })
              )}
              </SkeletonHandoff>
            </div>
          </aside>
        </div>
      </main>

      {/* Schedule Meeting Modal */}
      <dialog
        ref={dialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        aria-labelledby="schedule-modal-title"
        style={{ transformOrigin: modalOrigin }}
        onCancel={(e) => {
          e.preventDefault();
          closeScheduleModal();
        }}
        onClose={() => {
          if (dialogRef.current) dialogRef.current.returnValue = '';
          setModalOpen(false);
          setModalClosing(false);
        }}
        onPointerDown={(e) => {
          if ('closedBy' in HTMLDialogElement.prototype) return;
          if (dialogRef.current) {
            pressedOutsideRef.current = isOutsideDialog(e, dialogRef.current);
          }
        }}
        onPointerUp={(e) => {
          if ('closedBy' in HTMLDialogElement.prototype) return;
          if (dialogRef.current && pressedOutsideRef.current && isOutsideDialog(e, dialogRef.current)) {
            closeScheduleModal();
          }
          pressedOutsideRef.current = false;
        }}
        className={`${modalClosing ? 'eco-origin-exit' : modalOpen ? 'eco-origin-enter' : ''} m-auto w-[min(94vw,32rem)] max-h-[90dvh] overflow-y-auto rounded-[28px] border border-[#6D5EF5]/18 bg-[#F9FAFF]/95 p-0 text-[#1C1B33] shadow-[0_28px_70px_-16px_rgba(28,27,51,0.28)] backdrop-blur-2xl dark:border-[#9B91FF]/22 dark:bg-[#121428]/96 dark:text-[#F1F0FB] dark:shadow-[0_28px_70px_-16px_rgba(0,0,0,0.72)]`}
      >
        <form onSubmit={handleScheduleSubmit} className="flex flex-col">
          <div className="flex items-center justify-between border-b border-[#6D5EF5]/12 bg-white/85 px-6 py-4 dark:border-[#9B91FF]/14 dark:bg-[#161932]/90">
            <h1 id="schedule-modal-title" className="font-display text-lg font-bold text-[#1C1B33] dark:text-[#F1F0FB]">
              Schedule Meeting
            </h1>
            <button
              type="button"
              onClick={closeScheduleModal}
              aria-label="Close schedule meeting dialog"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#6D5EF5]/18 bg-white text-[#5C5E78] hover:text-[#1C1B33] dark:border-[#9B91FF]/22 dark:bg-[#1F2240] dark:text-[#A7AAC8] dark:hover:text-[#F1F0FB]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-4 p-6">
            {scheduleError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300" aria-hidden="true" />
                <span>{scheduleError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="sched-title" className="block text-xs font-semibold text-[#5C5E78] dark:text-[#A7AAC8]">
                Title
              </label>
              <input
                id="sched-title"
                type="text"
                autoFocus
                required
                value={schedTitle}
                onChange={(e) => setSchedTitle(e.target.value)}
                placeholder="e.g., Q1 Roadmap Alignment"
                maxLength={120}
                className="w-full rounded-xl border border-[#6D5EF5]/20 bg-white px-3.5 py-2.5 text-sm text-[#1C1B33] placeholder:text-[#8B8FA8] dark:border-[#9B91FF]/22 dark:bg-[#0F1121] dark:text-[#F1F0FB] dark:placeholder:text-[#7C80A2]"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="sched-date" className="block text-xs font-semibold text-[#5C5E78] dark:text-[#A7AAC8]">
                  Date
                </label>
                <input
                  id="sched-date"
                  type="date"
                  required
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                  className="w-full rounded-xl border border-[#6D5EF5]/20 bg-white px-3.5 py-2 text-sm text-[#1C1B33] dark:border-[#9B91FF]/22 dark:bg-[#0F1121] dark:text-[#F1F0FB]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sched-time" className="block text-xs font-semibold text-[#5C5E78] dark:text-[#A7AAC8]">
                  Start Time
                </label>
                <input
                  id="sched-time"
                  type="time"
                  required
                  value={schedTime}
                  onChange={(e) => setSchedTime(e.target.value)}
                  className="w-full rounded-xl border border-[#6D5EF5]/20 bg-white px-3.5 py-2 text-sm text-[#1C1B33] dark:border-[#9B91FF]/22 dark:bg-[#0F1121] dark:text-[#F1F0FB]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#5C5E78] dark:text-[#A7AAC8]">
                Duration
              </span>
              <div className="grid grid-cols-4 gap-2">
                {DURATION_OPTIONS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    aria-pressed={schedDuration === mins}
                    onClick={() => setSchedDuration(mins)}
                    className={`min-h-9 cursor-pointer rounded-xl border text-xs font-semibold transition ${
                      schedDuration === mins
                        ? 'border-[#6D5EF5] bg-[#6D5EF5] text-white'
                        : 'border-[#6D5EF5]/18 bg-white text-[#5C5E78] hover:border-[#6D5EF5]/35 hover:text-[#1C1B33] dark:border-[#9B91FF]/22 dark:bg-[#191C34] dark:text-[#A7AAC8] dark:hover:border-[#9B91FF]/45 dark:hover:text-[#F1F0FB]'
                    }`}
                  >
                    {mins} min
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="sched-description"
                className="block text-xs font-semibold text-[#5C5E78] dark:text-[#A7AAC8]"
              >
                Agenda / Description <span className="text-[#8B8FA8] dark:text-[#7C80A2]">(optional)</span>
              </label>
              <textarea
                id="sched-description"
                rows={3}
                value={schedDescription}
                onChange={(e) => setSchedDescription(e.target.value)}
                placeholder="Topics, links, or preparation notes…"
                maxLength={500}
                className="w-full rounded-xl border border-[#6D5EF5]/20 bg-white px-3.5 py-2 text-sm text-[#1C1B33] placeholder:text-[#8B8FA8] dark:border-[#9B91FF]/22 dark:bg-[#0F1121] dark:text-[#F1F0FB] dark:placeholder:text-[#7C80A2]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="sched-invitees"
                className="block text-xs font-semibold text-[#5C5E78] dark:text-[#A7AAC8]"
              >
                Invitee Emails{' '}
                <span className="text-[#8B8FA8] dark:text-[#7C80A2]">(optional, comma-separated)</span>
              </label>
              <input
                id="sched-invitees"
                type="text"
                value={schedInvitees}
                onChange={(e) => setSchedInvitees(e.target.value)}
                placeholder="alice@example.com, bob@example.com"
                className="w-full rounded-xl border border-[#6D5EF5]/20 bg-white px-3.5 py-2 text-sm text-[#1C1B33] placeholder:text-[#8B8FA8] dark:border-[#9B91FF]/22 dark:bg-[#0F1121] dark:text-[#F1F0FB] dark:placeholder:text-[#7C80A2]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[#6D5EF5]/12 bg-white/80 px-6 py-4 dark:border-[#9B91FF]/14 dark:bg-[#161932]/85">
            <button
              type="button"
              onClick={closeScheduleModal}
              className="min-h-10 cursor-pointer rounded-full border border-[#6D5EF5]/18 bg-white px-4 py-2 text-xs font-semibold text-[#5C5E78] hover:text-[#1C1B33] dark:border-[#9B91FF]/22 dark:bg-[#1E2240] dark:text-[#A7AAC8] dark:hover:text-[#F1F0FB]"
            >
              Cancel
            </button>
            <ProgressButton
              type="submit"
              variant="primary"
              size="md"
              status={scheduleStatus}
              idleLabel="Schedule Meeting"
              loadingLabel="Scheduling…"
              successLabel="Scheduled!"
              errorLabel="Try again"
              idleIcon={<CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />}
              successDurationMs={1200}
            />
          </div>
        </form>
      </dialog>
    </div>
  );
}
