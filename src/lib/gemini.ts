import { auth } from './firebase';
import type { MeetingNote, MeetingParticipant, MeetingTask } from '../types/meeting';

export interface GeminiFinalCallResult {
  summary: string;
  tasks: MeetingTask[];
  modelUsed: string;
}

interface CompileMeetingInput {
  roomId?: string;
  title: string;
  liveNotes: Array<MeetingNote | string>;
  participants: Array<MeetingParticipant | string>;
  now?: Date;
  idToken?: string;
}

function formatLocalIsoWithOffset(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const tzOffsetMin = -date.getTimezoneOffset();
  const sign = tzOffsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(tzOffsetMin);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:00${sign}${pad(Math.floor(absMin / 60))}:${pad(absMin % 60)}`;
}

function toCompactNotes(
  liveNotes: Array<MeetingNote | string>
): Array<{ author?: string; text: string }> {
  return liveNotes
    .map((entry) => {
      if (typeof entry === 'string') {
        const text = entry.trim();
        return text ? { text } : null;
      }
      const text = (entry.text ?? '').trim();
      if (!text) return null;
      const author = (entry.author ?? '').trim();
      return author ? { author, text } : { text };
    })
    .filter((item): item is { author?: string; text: string } => item !== null);
}

function toCompactParticipants(
  participants: Array<MeetingParticipant | string>
): Array<{ uid: string; name: string; email: string }> {
  return participants
    .map((p) => {
      if (typeof p === 'string') {
        return { uid: p, name: p, email: '' };
      }
      return {
        uid: p.uid || '',
        name: p.name || p.email || 'Participant',
        email: p.email || '',
      };
    })
    .filter((p) => p.uid || p.name || p.email);
}

export async function compileMeetingWithGemini({
  roomId,
  title,
  liveNotes,
  participants,
  now = new Date(),
  idToken,
}: CompileMeetingInput): Promise<GeminiFinalCallResult> {
  const resolvedToken = (idToken ?? (await auth.currentUser?.getIdToken().catch(() => '')) ?? '').trim();
  if (!resolvedToken) {
    throw new Error('Authentication required: Sign in before running Final Call.');
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 50000);

  let response: Response;
  try {
    response = await fetch('/api/ai-assistant', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resolvedToken}`,
      },
      body: JSON.stringify({
        roomId,
        title: title || 'Untitled Meeting',
        liveNotes: toCompactNotes(liveNotes),
        participants: toCompactParticipants(participants),
        currentIso: formatLocalIsoWithOffset(now),
        currentWeekday: new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(now),
      }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('AI assistant request timed out after 50 seconds.');
    }
    throw err instanceof Error ? err : new Error('Network error calling /api/ai-assistant.');
  } finally {
    window.clearTimeout(timeoutId);
  }

  const data = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    summary?: string;
    tasks?: MeetingTask[];
    modelUsed?: string;
  };

  if (!response.ok || !data.ok) {
    throw new Error(data.error || `AI assistant failed (HTTP ${response.status}).`);
  }

  return {
    summary: typeof data.summary === 'string' ? data.summary : '',
    tasks: Array.isArray(data.tasks) ? data.tasks : [],
    modelUsed: typeof data.modelUsed === 'string' ? data.modelUsed : 'gemini',
  };
}
