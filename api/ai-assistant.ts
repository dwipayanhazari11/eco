import {
  getAdminFirestore,
  handleApiError,
  HttpError,
  isMeetingAuthorized,
  verifyFirebaseIdToken,
} from './_lib/firebaseServer.js';
import {
  readJsonBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/mailer.js';
import type {
  MeetingDocument,
  MeetingNote,
  MeetingParticipant,
  MeetingTask,
} from '../src/types/meeting.js';

const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-flash-latest',
] as const;

const RETRYABLE_HTTP_STATUSES = new Set([503, 429, 404]);
const RETRY_DELAY_MS = 1500;
const REQUEST_TIMEOUT_MS = 45000;
const MAX_NOTES = 400;
const MAX_PARTICIPANTS = 120;

interface CompactNote {
  author?: string;
  text: string;
}

interface NormalizedParticipant {
  uid: string;
  name: string;
  email: string;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function normalizeParticipants(rawList: unknown): NormalizedParticipant[] {
  if (!Array.isArray(rawList)) return [];
  if (rawList.length > MAX_PARTICIPANTS) {
    throw new HttpError(400, `Too many participants (max ${MAX_PARTICIPANTS}).`);
  }

  const out: NormalizedParticipant[] = [];
  for (const p of rawList) {
    if (typeof p === 'string') {
      const cleaned = p.trim().slice(0, 160);
      if (cleaned) out.push({ uid: cleaned, name: cleaned, email: '' });
      continue;
    }
    if (p && typeof p === 'object') {
      const rec = p as Partial<MeetingParticipant>;
      const uid = String(rec.uid ?? '').trim().slice(0, 128);
      const email = String(rec.email ?? '').trim().slice(0, 254);
      const name = (String(rec.name ?? '').trim() || email || 'Participant').slice(0, 120);
      if (uid || name || email) {
        out.push({ uid, name, email });
      }
    }
  }
  return out;
}

function normalizeNotes(rawList: unknown): CompactNote[] {
  if (!Array.isArray(rawList)) return [];
  if (rawList.length > MAX_NOTES) {
    throw new HttpError(400, `Too many live notes (max ${MAX_NOTES}).`);
  }

  const out: CompactNote[] = [];
  for (const entry of rawList) {
    if (typeof entry === 'string') {
      const text = entry.trim().slice(0, 800);
      if (text) out.push({ text });
      continue;
    }
    if (entry && typeof entry === 'object') {
      const note = entry as Partial<MeetingNote>;
      const text = String(note.text ?? '').trim().slice(0, 800);
      const author = String(note.author ?? '').trim().slice(0, 120);
      if (text) {
        out.push(author ? { author, text } : { text });
      }
    }
  }
  return out;
}

function formatNotesForPrompt(notes: CompactNote[]): string {
  if (notes.length === 0) {
    return '(No live notes were recorded during this meeting.)';
  }
  return notes
    .map((entry) => (entry.author ? `• ${entry.author}: ${entry.text}` : `• ${entry.text}`))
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

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const decoded = await verifyFirebaseIdToken(req);

    const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
    if (!apiKey) {
      throw new HttpError(500, 'Server misconfigured: GEMINI_API_KEY is missing.');
    }

    const body = await readJsonBody<{
      roomId?: string;
      title?: string;
      liveNotes?: unknown;
      participants?: unknown;
      currentIso?: string;
      currentWeekday?: string;
    }>(req);

    const roomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
    if (roomId) {
      const meetingSnap = await getAdminFirestore().collection('meetings').doc(roomId).get();
      if (!meetingSnap.exists) {
        throw new HttpError(404, `Meeting room "${roomId}" not found.`);
      }
      const meetingData = meetingSnap.data() as Partial<MeetingDocument>;
      if (!isMeetingAuthorized(meetingData, decoded)) {
        throw new HttpError(403, 'Forbidden: Only meeting hosts or participants can invoke AI compilation.');
      }
    }

    const title = String(body.title ?? '').trim().slice(0, 160) || 'Untitled Meeting';
    const compactNotes = normalizeNotes(body.liveNotes);
    const normalizedParticipants = normalizeParticipants(body.participants);

    const now = new Date();
    const currentIso =
      typeof body.currentIso === 'string' && body.currentIso.trim()
        ? body.currentIso.trim().slice(0, 48)
        : now.toISOString();
    const currentWeekday =
      typeof body.currentWeekday === 'string' && body.currentWeekday.trim()
        ? body.currentWeekday.trim().slice(0, 24)
        : new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(now);

    const prompt = [
      'You are ECO, an executive meeting assistant.',
      `Meeting Title: ${title}`,
      `Current Date & Time: ${currentIso} (${currentWeekday})`,
      '',
      'Participants (use exact email addresses when matching assignees):',
      JSON.stringify(normalizedParticipants, null, 2),
      '',
      'Live Meeting Notes:',
      formatNotesForPrompt(compactNotes),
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
    let lastStatusCode = 502;
    let lastErrorMessage = 'Gemini API request failed.';

    for (let index = 0; index < GEMINI_FALLBACK_MODELS.length; index++) {
      const model = GEMINI_FALLBACK_MODELS[index];
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: requestBody,
          signal: controller.signal,
        });
      } catch (fetchErr) {
        clearTimeout(timeoutId);
        const isAbort = fetchErr instanceof DOMException && fetchErr.name === 'AbortError';
        lastStatusCode = isAbort ? 504 : 502;
        lastErrorMessage = isAbort
          ? `Gemini request timed out on ${model}.`
          : fetchErr instanceof Error
            ? fetchErr.message
            : `Network error calling ${model}.`;
        if (index < GEMINI_FALLBACK_MODELS.length - 1) {
          await delay(RETRY_DELAY_MS);
          continue;
        }
        throw new HttpError(lastStatusCode, lastErrorMessage);
      } finally {
        clearTimeout(timeoutId);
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

      lastStatusCode = response.status === 400 ? 400 : 502;
      let errorDetail = `Gemini API request failed (${response.status}) on ${model}`;
      try {
        const errJson = (await response.json()) as { error?: { message?: string } };
        if (errJson.error?.message) {
          errorDetail = `${errJson.error.message} (${model}, HTTP ${response.status})`;
        }
      } catch {
        // Keep HTTP status message
      }
      lastErrorMessage = errorDetail;

      if (RETRYABLE_HTTP_STATUSES.has(response.status) && index < GEMINI_FALLBACK_MODELS.length - 1) {
        await delay(RETRY_DELAY_MS);
        continue;
      }

      throw new HttpError(lastStatusCode, lastErrorMessage);
    }

    if (!payload) {
      throw new HttpError(lastStatusCode, lastErrorMessage);
    }

    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new HttpError(502, 'Gemini returned an empty response.');
    }

    let parsed: { summary?: unknown; tasks?: unknown };
    try {
      parsed = JSON.parse(stripMarkdownFences(rawText)) as {
        summary?: unknown;
        tasks?: unknown;
      };
    } catch {
      throw new HttpError(502, 'Gemini returned malformed JSON that could not be parsed.');
    }

    const summary = Array.isArray(parsed.summary)
      ? parsed.summary
          .map((line) => `• ${String(line).replace(/^[•\-*]\s*/, '')}`)
          .join('\n')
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

    sendJson(res, 200, {
      ok: true,
      summary,
      tasks,
      modelUsed,
    });
  } catch (err) {
    handleApiError(res, err, 'api/ai-assistant');
  }
}
