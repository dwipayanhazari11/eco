import type { MeetingDocument, MeetingTask } from '../types/meeting';

export interface CalendarMeetingItem {
  kind: 'meeting';
  id: string;
  roomId: string;
  title: string;
  start: Date;
  end: Date;
  durationMinutes: number;
  status: string;
  isScheduled: boolean;
  description: string;
  invitedEmails: string[];
  dayKey: string;
}

export interface CalendarDeadlineItem {
  kind: 'deadline';
  id: string;
  roomId: string;
  taskId: string;
  taskIndex: number;
  taskField: 'tasks' | 'actionItems';
  meetingTitle: string;
  title: string;
  assignee: string;
  memberEmail: string;
  status: string;
  completed: boolean;
  completedAt: Date | null;
  completedBy: string | null;
  dueAt: Date;
  dayKey: string;
}

/** Checks whether a meeting task should be treated as completed. */
export function isTaskCompleted(
  task: Pick<MeetingTask, 'completed' | 'status'>
): boolean {
  if (task.completed === true) return true;
  const normalized = (task.status ?? '').trim().toLowerCase();
  return normalized === 'completed' || normalized === 'done';
}

export type CalendarAgendaItem = CalendarMeetingItem | CalendarDeadlineItem;

export interface CalendarEventInput {
  title: string;
  start: Date;
  end: Date;
  description?: string;
  location?: string;
}

export interface IcsDownloadInput extends CalendarEventInput {
  filename?: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Formats a Date into UTC compact ISO-8601 format (`YYYYMMDDTHHMMSSZ`). */
export function formatUtcCompact(date: Date): string {
  return (
    `${date.getUTCFullYear()}` +
    `${pad2(date.getUTCMonth() + 1)}` +
    `${pad2(date.getUTCDate())}T` +
    `${pad2(date.getUTCHours())}` +
    `${pad2(date.getUTCMinutes())}` +
    `${pad2(date.getUTCSeconds())}Z`
  );
}

/** Escapes special characters per RFC 5545 text value rules. */
function escapeIcsText(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('\r\n', '\\n')
    .replaceAll('\n', '\\n')
    .replaceAll('\r', '\\n')
    .replaceAll(';', '\\;')
    .replaceAll(',', '\\,');
}

/** Folds long RFC 5545 content lines at 75 octets/characters using CRLF + space. */
function foldIcsLine(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [];
  let remaining = line;
  parts.push(remaining.slice(0, 75));
  remaining = remaining.slice(75);
  while (remaining.length > 0) {
    parts.push(` ${remaining.slice(0, 74)}`);
    remaining = remaining.slice(74);
  }
  return parts.join('\r\n');
}

/** Builds a pre-filled Google Calendar event creation URL. */
export function buildGoogleCalendarUrl({
  title,
  start,
  end,
  description,
  location,
}: CalendarEventInput): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${formatUtcCompact(start)}/${formatUtcCompact(end)}`,
  });

  if (description?.trim()) {
    params.set('details', description.trim());
  }
  if (location?.trim()) {
    params.set('location', location.trim());
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Generates a valid RFC 5545 `.ics` file and triggers browser download. */
export function downloadIcsFile({
  title,
  start,
  end,
  description,
  location,
  filename,
}: IcsDownloadInput): void {
  const uid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `${crypto.randomUUID()}@eco-meet`
      : `${Date.now()}@eco-meet`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ECO//Meeting Workspace//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatUtcCompact(new Date())}`,
    `DTSTART:${formatUtcCompact(start)}`,
    `DTEND:${formatUtcCompact(end)}`,
    `SUMMARY:${escapeIcsText(title)}`,
  ];

  if (description?.trim()) {
    lines.push(`DESCRIPTION:${escapeIcsText(description.trim())}`);
  }
  if (location?.trim()) {
    lines.push(`LOCATION:${escapeIcsText(location.trim())}`);
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');

  const icsContent = `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const safeBase = (filename || title || 'eco-event')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const finalName = safeBase.endsWith('.ics') ? safeBase : `${safeBase || 'eco-event'}.ics`;

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = finalName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Converts Firestore Timestamp / Date / ISO string / number safely into a Date. */
export function toDateSafe(value: unknown): Date | null {
  if (!value) return null;
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    const d = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function toDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatTimeShort(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function buildMonthCells(viewMonth: Date): Date[] {
  const year = viewMonth.getFullYear();
  const month = viewMonth.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const startDayOfWeek = firstOfMonth.getDay();
  const gridStart = new Date(year, month, 1 - startDayOfWeek);

  const cells: Date[] = [];
  for (let i = 0; i < 42; i++) {
    cells.push(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));
  }
  return cells;
}

/** Groups meetings and task deadlines by local `YYYY-MM-DD` day key, sorted chronologically. */
export function groupCalendarItemsByDay(
  meetings: Iterable<MeetingDocument>
): Map<string, CalendarAgendaItem[]> {
  const byDay = new Map<string, CalendarAgendaItem[]>();

  const pushToDay = (key: string, item: CalendarAgendaItem) => {
    const list = byDay.get(key) ?? [];
    list.push(item);
    byDay.set(key, list);
  };

  for (const meeting of meetings) {
    const isScheduled = meeting.status === 'scheduled';
    const meetingStart = toDateSafe(meeting.scheduledAt) ?? toDateSafe(meeting.createdAt);

    if (meetingStart) {
      const durationMinutes =
        typeof meeting.durationMinutes === 'number' && meeting.durationMinutes > 0
          ? meeting.durationMinutes
          : 30;
      const meetingEnd = new Date(meetingStart.getTime() + durationMinutes * 60_000);
      const dayKey = toDayKey(meetingStart);

      pushToDay(dayKey, {
        kind: 'meeting',
        id: `meeting-${meeting.roomId}`,
        roomId: meeting.roomId,
        title: meeting.title || 'ECO Meeting',
        start: meetingStart,
        end: meetingEnd,
        durationMinutes,
        status: meeting.status || 'live',
        isScheduled,
        description: meeting.description || meeting.summary || '',
        invitedEmails: Array.isArray(meeting.invitedEmails) ? meeting.invitedEmails : [],
        dayKey,
      });
    }

    const hasTasksArray = Array.isArray(meeting.tasks);
    const taskField: 'tasks' | 'actionItems' = hasTasksArray ? 'tasks' : 'actionItems';
    const rawTasks: MeetingTask[] = hasTasksArray
      ? meeting.tasks
      : Array.isArray(meeting.actionItems)
        ? meeting.actionItems
        : [];

    rawTasks.forEach((task, idx) => {
      const dueAt = toDateSafe(task.deadline || task.dueDate);
      if (!dueAt) return;

      const dayKey = toDayKey(dueAt);
      const taskTitle =
        task.dueWork || task.title || task.task || task.description || `Task ${idx + 1}`;
      const memberEmail = (task.memberEmail || task.email || '').trim();
      const assignee =
        task.memberName || task.assignee || task.owner || memberEmail || 'Unassigned';
      const completed = isTaskCompleted(task);
      const completedAt = toDateSafe(task.completedAt);

      pushToDay(dayKey, {
        kind: 'deadline',
        id: `deadline-${meeting.roomId}-${task.id || idx}`,
        roomId: meeting.roomId,
        taskId: task.id || '',
        taskIndex: idx,
        taskField,
        meetingTitle: meeting.title || meeting.roomId,
        title: taskTitle,
        assignee,
        memberEmail,
        status: completed ? 'completed' : task.status || 'pending',
        completed,
        completedAt,
        completedBy: task.completedBy ?? null,
        dueAt,
        dayKey,
      });
    });
  }

  for (const [key, list] of byDay.entries()) {
    list.sort((a, b) => {
      const aTime = a.kind === 'meeting' ? a.start.getTime() : a.dueAt.getTime();
      const bTime = b.kind === 'meeting' ? b.start.getTime() : b.dueAt.getTime();
      return aTime - bTime;
    });
    byDay.set(key, list);
  }

  return byDay;
}
