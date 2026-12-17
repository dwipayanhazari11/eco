import { collection, doc, getDocs, query, updateDoc, where } from 'firebase/firestore/lite';
import { getServerFirestore } from './_lib/firebaseServer';
import {
  createGmailTransporter,
  escapeHtml,
  isValidEmail,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/mailer';
import type {
  KnockDeliveryRecord,
  MeetingDocument,
  MeetingTask,
} from '../src/types/meeting';

function extractSecretFromRequest(req: ApiRequest): {
  authHeader: string;
  querySecret: string;
} {
  const authHeader = String(req.headers.authorization ?? '').trim();

  let querySecret = '';
  const queryParam = req.query?.secret;
  if (typeof queryParam === 'string') {
    querySecret = queryParam.trim();
  } else if (Array.isArray(queryParam) && queryParam[0]) {
    querySecret = queryParam[0].trim();
  } else if (req.url) {
    try {
      const parsedUrl = new URL(req.url, 'http://localhost');
      querySecret = (parsedUrl.searchParams.get('secret') ?? '').trim();
    } catch {
      querySecret = '';
    }
  }

  return { authHeader, querySecret };
}

function parseDeadlineMillis(deadline?: string): number | null {
  if (!deadline || !deadline.trim()) return null;
  const parsed = Date.parse(deadline.trim());
  return Number.isNaN(parsed) ? null : parsed;
}

function buildKnockEmailHtml(params: {
  tier: '48h' | '24h';
  memberName: string;
  dueWork: string;
  deadline: string;
  meetingTitle: string;
  hoursRemaining: number;
}): string {
  const { tier, memberName, dueWork, deadline, meetingTitle, hoursRemaining } = params;
  const isUrgent = tier === '24h';
  const badgeColor = isUrgent ? '#fb7185' : '#fbbf24';
  const headline = isUrgent ? '24-Hour Final Knock' : '48-Hour Deadline Knock';
  const intro = isUrgent
    ? `This is an urgent reminder that your action item from "${meetingTitle}" is due in under ${Math.max(1, Math.ceil(hoursRemaining))} hour(s).`
    : `Just a polite check-in — your action item from "${meetingTitle}" is due in about ${Math.ceil(hoursRemaining)} hours.`;

  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#09090b;color:#f4f4f5;font-family:Inter,Arial,sans-serif;">
    <div style="max-width:560px;margin:0 auto;background:#111114;border:1px solid #27272a;border-radius:16px;padding:28px;">
      <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:${badgeColor};font-weight:700;">${escapeHtml(headline)}</p>
      <h1 style="margin:0 0 12px;font-size:20px;color:#fafafa;">Hi ${escapeHtml(memberName)},</h1>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#d4d4d8;">${escapeHtml(intro)}</p>
      <div style="background:#09090b;border:1px solid #27272a;border-radius:12px;padding:16px;">
        <p style="margin:0 0 6px;font-size:12px;color:#a1a1aa;">Assigned Work</p>
        <p style="margin:0 0 12px;font-size:15px;font-weight:600;color:#fafafa;">${escapeHtml(dueWork)}</p>
        <p style="margin:0 0 4px;font-size:12px;color:#a1a1aa;">Deadline</p>
        <p style="margin:0;font-size:13px;font-family:monospace;color:${badgeColor};">${escapeHtml(deadline)}</p>
      </div>
    </div>
  </body>
</html>`;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use GET or POST.' });
    return;
  }

  const cronSecret = (process.env.CRON_SECRET ?? '').trim();
  const { authHeader, querySecret } = extractSecretFromRequest(req);

  const authorized =
    Boolean(cronSecret) &&
    (authHeader === `Bearer ${cronSecret}` || querySecret === cronSecret);

  if (!authorized) {
    sendJson(res, 401, { error: 'Unauthorized cron invocation.' });
    return;
  }

  try {
    const db = getServerFirestore();
    const meetingsQuery = query(
      collection(db, 'meetings'),
      where('status', 'in', ['completed', 'live'])
    );
    const snapshot = await getDocs(meetingsQuery);

    const { transporter, fromAddress } = createGmailTransporter();
    const nowMs = Date.now();

    let knocks48hSent = 0;
    let knocks24hSent = 0;
    const errors: string[] = [];

    for (const meetingSnap of snapshot.docs) {
      const meeting = meetingSnap.data() as Partial<MeetingDocument>;
      const tasks = Array.isArray(meeting.tasks) ? meeting.tasks : [];
      if (tasks.length === 0) continue;

      let meetingChanged = false;
      const newKnockRecords: KnockDeliveryRecord[] = [];
      const updatedTasks: MeetingTask[] = [];

      for (const task of tasks) {
        const nextTask: MeetingTask = { ...task };
        const status = (task.status ?? 'pending').toLowerCase();
        const email = (task.memberEmail || task.email || '').trim();
        const deadlineStr = task.deadline || task.dueDate || '';
        const deadlineMs = parseDeadlineMillis(deadlineStr);

        if (status !== 'pending' || !isValidEmail(email) || deadlineMs === null) {
          updatedTasks.push(nextTask);
          continue;
        }

        const hoursRemaining = (deadlineMs - nowMs) / (1000 * 60 * 60);
        const memberName = task.memberName || task.assignee || email;
        const dueWork = task.dueWork || task.title || task.task || 'Pending meeting task';
        const meetingTitle = meeting.title || meeting.roomId || meetingSnap.id;

        if (hoursRemaining > 24 && hoursRemaining <= 48 && !task.knock48hSent) {
          try {
            await transporter.sendMail({
              from: fromAddress,
              to: email,
              subject: `48-Hour Deadline Knock: ${dueWork}`,
              text: `Hi ${memberName}, polite reminder from ECO: "${dueWork}" from "${meetingTitle}" is due at ${deadlineStr}.`,
              html: buildKnockEmailHtml({
                tier: '48h',
                memberName,
                dueWork,
                deadline: deadlineStr,
                meetingTitle,
                hoursRemaining,
              }),
            });
            nextTask.knock48hSent = true;
            meetingChanged = true;
            knocks48hSent += 1;
            newKnockRecords.push({
              id: `${task.id || dueWork}-48h`,
              name: memberName,
              email,
              status: 'sent',
              sentAt: new Date().toISOString(),
            } as KnockDeliveryRecord);
          } catch (err) {
            console.error(`[api/cron-knocks] 48h knock failed for ${email}:`, err);
            errors.push(
              `48h knock failed for ${email}: ${err instanceof Error ? err.message : 'SMTP error'}`
            );
          }
        } else if (hoursRemaining > 0 && hoursRemaining <= 24 && !task.knock24hSent) {
          try {
            await transporter.sendMail({
              from: fromAddress,
              to: email,
              subject: `URGENT 24-Hour Final Knock: ${dueWork}`,
              text: `Hi ${memberName}, urgent reminder from ECO: "${dueWork}" from "${meetingTitle}" is due at ${deadlineStr} (less than 24 hours left).`,
              html: buildKnockEmailHtml({
                tier: '24h',
                memberName,
                dueWork,
                deadline: deadlineStr,
                meetingTitle,
                hoursRemaining,
              }),
            });
            nextTask.knock24hSent = true;
            meetingChanged = true;
            knocks24hSent += 1;
            newKnockRecords.push({
              id: `${task.id || dueWork}-24h`,
              name: memberName,
              email,
              status: 'sent',
              sentAt: new Date().toISOString(),
            } as KnockDeliveryRecord);
          } catch (err) {
            console.error(`[api/cron-knocks] 24h knock failed for ${email}:`, err);
            errors.push(
              `24h knock failed for ${email}: ${err instanceof Error ? err.message : 'SMTP error'}`
            );
          }
        }

        updatedTasks.push(nextTask);
      }

      if (meetingChanged) {
        const existingKnocks = Array.isArray(meeting.knockRequests)
          ? meeting.knockRequests
          : [];
        await updateDoc(doc(db, 'meetings', meetingSnap.id), {
          tasks: updatedTasks,
          knockStatus: 'sent',
          knockRequests: [...existingKnocks, ...newKnockRecords],
        });
      }
    }

    sendJson(res, 200, {
      ok: true,
      checkedMeetings: snapshot.size,
      knocks48hSent,
      knocks24hSent,
      errors,
    });
  } catch (err) {
    console.error('[api/cron-knocks] Error:', err);
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Internal error in cron-knocks.',
    });
  }
}
