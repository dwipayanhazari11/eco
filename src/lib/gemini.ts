import type { MeetingNote, MeetingParticipant, MeetingTask } from '../types/meeting';

export interface GeminiFinalCallResult {
  summary: string;
  tasks: MeetingTask[];
  modelUsed: string;
}

const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-flash-latest',
] as const;

const RETRYABLE_HTTP_STATUSES = new Set([503, 429, 404]);
const RETRY_DELAY_MS = 1500;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

interface CompileMeetingInput {
  title: string;
  liveNotes: Array<MeetingNote | string>;
  participants: Array<MeetingParticipant | string>;
  now?: Date;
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

function normalizeParticipants(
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

function formatNotesForPrompt(liveNotes: Array<MeetingNote | string>): string {
  if (!liveNotes.length) {
    return '(No live notes were recorded during this meeting.)';
  }
  return liveNotes
    .map((entry) => {
      if (typeof entry === 'string') {
        return `• ${entry}`;
      }
      const speaker = entry.author ? `${entry.author}: ` : '';
      return `• ${speaker}${entry.text}`;
    })
    .join('\n');
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

export async function compileMeetingWithGemini({
  title,
  liveNotes,
  participants,
  now = new Date(),
}: CompileMeetingInput): Promise<GeminiFinalCallResult> {
  const apiKey = (import.meta.env.VITE_GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new Error('VITE_GEMINI_API_KEY is missing in .env.local.');
  }

  const normalizedParticipants = normalizeParticipants(participants);
  const currentIso = formatLocalIsoWithOffset(now);
  const currentWeekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(now);

  const prompt = [
    'You are ECO, an executive meeting assistant.',
    `Meeting Title: ${title || 'Untitled Meeting'}`,
    `Current Date & Time: ${currentIso} (${currentWeekday})`,
    '',
    'Participants (use exact email addresses when matching assignees):',
    JSON.stringify(normalizedParticipants, null, 2),
    '',
    'Live Meeting Notes:',
    formatNotesForPrompt(liveNotes),
    '',
    'Instructions:',
    '1. Produce a concise 3 to 5 bullet executive summary of the meeting in the `summary` field (each bullet starting with "• ").',
    '2. Extract all actionable tasks into `tasks`. If the notes only contain general discussion with no assigned work or deadlines, return an empty array `tasks: []`. Each extracted task MUST have:',
    '   - `id`: short unique string ID',
    '   - `memberName`: assignee name (matched from participants if possible)',
    '   - `memberEmail`: exact matching email from `participants` (or "" if no participant matches)',
    '   - `dueWork`: clear, concise description of the deliverable',
    '   - `deadline`: convert any relative deadline (e.g., "tomorrow 5 PM", "Friday", "next Monday") into strict ISO `YYYY-MM-DDTHH:mm` format using Current Date & Time. If only a day is mentioned, default time to `17:00`. If an extracted task has no explicit deadline, default to tomorrow at `17:00` in `YYYY-MM-DDTHH:mm` format.',
    '   - `status`: always `"pending"`',
    '   - `knock48hSent`: always `false`',
    '   - `knock24hSent`: always `false`',
    '3. Return ONLY valid JSON matching the schema.',
  ].join('\n');

  const requestBody = JSON.stringify({
    contents: [
      {
        role: 'user',
        parts: [{ text: prompt }],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          summary: {
            type: 'STRING',
            description: 'Concise 3-5 bullet executive summary of the meeting.',
          },
          tasks: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                id: { type: 'STRING' },
                memberName: { type: 'STRING' },
                memberEmail: { type: 'STRING' },
                dueWork: { type: 'STRING' },
                deadline: {
                  type: 'STRING',
                  description: 'Deadline formatted as YYYY-MM-DDTHH:mm',
                },
                status: { type: 'STRING' },
                knock48hSent: { type: 'BOOLEAN' },
                knock24hSent: { type: 'BOOLEAN' },
              },
              required: [
                'id',
                'memberName',
                'memberEmail',
                'dueWork',
                'deadline',
                'status',
                'knock48hSent',
                'knock24hSent',
              ],
            },
          },
        },
        required: ['summary', 'tasks'],
      },
    },
  });

  let payload: {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  } | null = null;
  let modelUsed: string = GEMINI_FALLBACK_MODELS[0];
  let lastErrorMessage = 'Gemini API request failed.';

  for (let index = 0; index < GEMINI_FALLBACK_MODELS.length; index++) {
    const model = GEMINI_FALLBACK_MODELS[index];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 45000);

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: requestBody,
        signal: controller.signal,
      });
    } catch (fetchErr) {
      window.clearTimeout(timeoutId);
      const isAbort =
        fetchErr instanceof DOMException && fetchErr.name === 'AbortError';
      lastErrorMessage = isAbort
        ? `Gemini request timed out on ${model}.`
        : fetchErr instanceof Error
          ? fetchErr.message
          : `Network error calling ${model}.`;
      const hasNextFallback = index < GEMINI_FALLBACK_MODELS.length - 1;
      if (hasNextFallback) {
        await delay(RETRY_DELAY_MS);
        continue;
      }
      throw new Error(lastErrorMessage);
    } finally {
      window.clearTimeout(timeoutId);
    }

    if (response.ok) {
      payload = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      modelUsed = model;
      break;
    }

    let errorDetail = `Gemini API request failed (${response.status}) on ${model}`;
    try {
      const errJson = (await response.json()) as { error?: { message?: string } };
      if (errJson.error?.message) {
        errorDetail = `${errJson.error.message} (${model}, HTTP ${response.status})`;
      }
    } catch {
      // Fallback to HTTP status message
    }
    lastErrorMessage = errorDetail;

    const hasNextFallback = index < GEMINI_FALLBACK_MODELS.length - 1;
    if (RETRYABLE_HTTP_STATUSES.has(response.status) && hasNextFallback) {
      await delay(RETRY_DELAY_MS);
      continue;
    }

    throw new Error(lastErrorMessage);
  }

  if (!payload) {
    throw new Error(lastErrorMessage);
  }

  const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  let parsed: { summary?: unknown; tasks?: unknown };
  try {
    parsed = JSON.parse(stripMarkdownFences(rawText)) as {
      summary?: unknown;
      tasks?: unknown;
    };
  } catch {
    throw new Error('Gemini returned malformed JSON that could not be parsed.');
  }

  const summary = Array.isArray(parsed.summary)
    ? parsed.summary.map((line) => `• ${String(line).replace(/^[•\-*]\s*/, '')}`).join('\n')
    : typeof parsed.summary === 'string'
      ? parsed.summary.trim()
      : '';

  const rawTasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
  const tasks: MeetingTask[] = rawTasks.map((item) => {
    const rec = (typeof item === 'object' && item !== null ? item : {}) as Record<
      string,
      unknown
    >;

    const rawName = String(rec.memberName ?? '').trim() || 'Unassigned';
    let matchedEmail = String(rec.memberEmail ?? '').trim();

    if (!matchedEmail && rawName !== 'Unassigned') {
      const lower = rawName.toLowerCase();
      const found = normalizedParticipants.find(
        (p) =>
          p.name.toLowerCase() === lower ||
          p.name.toLowerCase().includes(lower) ||
          lower.includes(p.name.toLowerCase())
      );
      if (found?.email) {
        matchedEmail = found.email;
      }
    }

    return {
      id: String(rec.id ?? '').trim() || crypto.randomUUID(),
      memberName: rawName,
      memberEmail: matchedEmail,
      dueWork: String(rec.dueWork ?? '').trim() || 'Follow up on meeting item',
      deadline: String(rec.deadline ?? '').trim(),
      status: 'pending',
      knock48hSent: false,
      knock24hSent: false,
    };
  });

  return { summary, tasks, modelUsed };
}
