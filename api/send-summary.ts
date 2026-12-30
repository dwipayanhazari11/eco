import {
  getAdminFirestore,
  handleApiError,
  HttpError,
  isMeetingAuthorized,
  verifyFirebaseIdToken,
} from './_lib/firebaseServer.js';
import {
  createGmailTransporter,
  escapeHtml,
  isValidEmail,
  readJsonBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/mailer.js';
import type {
  EmailDeliveryRecord,
  MeetingDocument,
  MeetingParticipant,
  MeetingTask,
} from '../src/types/meeting.js';

interface RecipientTarget {
  email: string;
  name: string;
}

function collectUniqueRecipients(meeting: Partial<MeetingDocument>): RecipientTarget[] {
  const map = new Map<string, RecipientTarget>();

  const addCandidate = (rawEmail?: string, rawName?: string) => {
    const email = (rawEmail ?? '').trim();
    if (!isValidEmail(email)) return;
    const key = email.toLowerCase();
    const existing = map.get(key);
    const name = (rawName ?? '').trim() || existing?.name || email;
    map.set(key, { email: existing?.email ?? email, name });
  };

  if (Array.isArray(meeting.participants)) {
    for (const p of meeting.participants) {
      if (typeof p === 'string') {
        addCandidate(p, p);
      } else if (p && typeof p === 'object') {
        const participant = p as Partial<MeetingParticipant>;
        addCandidate(participant.email, participant.name);
      }
    }
  }

  if (Array.isArray(meeting.tasks)) {
    for (const t of meeting.tasks) {
      if (t && typeof t === 'object') {
        const task = t as Partial<MeetingTask>;
        addCandidate(
          task.memberEmail || task.email,
          task.memberName || task.assignee || task.owner
        );
      }
    }
  }

  addCandidate(meeting.hostEmail, meeting.hostName);

  return Array.from(map.values());
}

function buildSummaryEmailHtml(
  meeting: Partial<MeetingDocument>,
  roomId: string,
  recipientName: string
): string {
  const title = escapeHtml(meeting.title || `ECO Meeting (${roomId})`);
  const summaryLines = (meeting.summary || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^[•\-*\s]+/, '').trim())
    .filter(Boolean);

  const summaryHtml =
    summaryLines.length > 0
      ? `<ul style="margin:0;padding-left:20px;color:#e4e4e7;line-height:1.6;">${summaryLines
          .map((line) => `<li style="margin-bottom:6px;">${escapeHtml(line)}</li>`)
          .join('')}</ul>`
      : '<p style="margin:0;color:#a1a1aa;">No executive summary was recorded for this meeting.</p>';

  const tasks = Array.isArray(meeting.tasks) ? meeting.tasks : [];
  const tasksHtml =
    tasks.length > 0
      ? `<table style="width:100%;border-collapse:collapse;margin-top:8px;font-size:13px;">
          <thead>
            <tr style="background:#18181b;color:#a1a1aa;text-align:left;">
              <th style="padding:10px 12px;border:1px solid #27272a;">Member Name</th>
              <th style="padding:10px 12px;border:1px solid #27272a;">Due Work</th>
              <th style="padding:10px 12px;border:1px solid #27272a;">Deadline</th>
            </tr>
          </thead>
          <tbody>
            ${tasks
              .map((t) => {
                const member = escapeHtml(
                  t.memberName || t.assignee || t.owner || t.memberEmail || 'Unassigned'
                );
                const work = escapeHtml(
                  t.dueWork || t.title || t.task || t.description || '—'
                );
                const deadline = escapeHtml(t.deadline || t.dueDate || 'TBD');
                return `<tr>
                  <td style="padding:10px 12px;border:1px solid #27272a;color:#f4f4f5;font-weight:600;">${member}</td>
                  <td style="padding:10px 12px;border:1px solid #27272a;color:#d4d4d8;">${work}</td>
                  <td style="padding:10px 12px;border:1px solid #27272a;color:#34d399;font-family:monospace;">${deadline}</td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>`
      : '<p style="margin:0;color:#a1a1aa;">No specific deadlines or tasks were assigned in this meeting.</p>';

  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#09090b;color:#f4f4f5;font-family:Inter,Arial,sans-serif;">
    <div style="max-width:640px;margin:0 auto;background:#111114;border:1px solid #27272a;border-radius:16px;padding:28px;">
      <p style="margin:0 0 6px;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#34d399;font-weight:700;">ECO Meeting Recap</p>
      <h1 style="margin:0 0 8px;font-size:22px;color:#fafafa;">${title}</h1>
      <p style="margin:0 0 20px;font-size:13px;color:#a1a1aa;">Hi ${escapeHtml(recipientName)}, here is the summary and action sheet for room <code style="color:#e4e4e7;">${escapeHtml(roomId)}</code>.</p>

      <div style="margin-bottom:24px;padding:16px;background:#09090b;border:1px solid #27272a;border-radius:12px;">
        <h2 style="margin:0 0 10px;font-size:15px;color:#fafafa;">Executive Summary</h2>
        ${summaryHtml}
      </div>

      <div style="padding:16px;background:#09090b;border:1px solid #27272a;border-radius:12px;">
        <h2 style="margin:0 0 10px;font-size:15px;color:#fafafa;">Action Items</h2>
        ${tasksHtml}
      </div>
    </div>
  </body>
</html>`;
}

function buildSummaryEmailText(
  meeting: Partial<MeetingDocument>,
  roomId: string,
  recipientName: string
): string {
  const tasks = Array.isArray(meeting.tasks) ? meeting.tasks : [];
  const taskLines =
    tasks.length > 0
      ? tasks
          .map(
            (t) =>
              `- ${t.memberName || t.assignee || 'Unassigned'}: ${t.dueWork || t.title || 'Task'} (Deadline: ${t.deadline || t.dueDate || 'TBD'})`
          )
          .join('\n')
      : 'No specific tasks or deadlines assigned.';

  return [
    `ECO Meeting Recap: ${meeting.title || roomId}`,
    `Hi ${recipientName},`,
    '',
    'Executive Summary:',
    meeting.summary?.trim() || 'No summary recorded.',
    '',
    'Action Items:',
    taskLines,
  ].join('\n');
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const decoded = await verifyFirebaseIdToken(req);

    const body = await readJsonBody<{
      roomId?: string;
      meetingSnapshot?: Partial<MeetingDocument>;
    }>(req);

    const roomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
    if (!roomId) {
      throw new HttpError(400, 'Missing required field: roomId');
    }

    const db = getAdminFirestore();
    const meetingRef = db.collection('meetings').doc(roomId);
    const snap = await meetingRef.get();

    if (!snap.exists) {
      throw new HttpError(404, `Meeting room "${roomId}" not found.`);
    }

    const storedMeeting = (snap.data() ?? {}) as Partial<MeetingDocument>;
    if (!isMeetingAuthorized(storedMeeting, decoded)) {
      throw new HttpError(
        403,
        'Forbidden: Only the meeting host or a registered participant can dispatch task sheet emails.'
      );
    }

    const meetingSnapshot =
      body.meetingSnapshot && typeof body.meetingSnapshot === 'object'
        ? body.meetingSnapshot
        : undefined;

    const meeting: Partial<MeetingDocument> = meetingSnapshot
      ? {
          ...storedMeeting,
          title: meetingSnapshot.title ?? storedMeeting.title,
          summary: meetingSnapshot.summary ?? storedMeeting.summary,
          participants: Array.isArray(meetingSnapshot.participants)
            ? meetingSnapshot.participants
            : storedMeeting.participants,
          tasks: Array.isArray(meetingSnapshot.tasks)
            ? meetingSnapshot.tasks
            : storedMeeting.tasks,
        }
      : storedMeeting;

    const recipients = collectUniqueRecipients(meeting);
    if (recipients.length === 0) {
      throw new HttpError(
        400,
        'No valid recipient email addresses found in participants or tasks.'
      );
    }

    const { transporter, fromAddress } = createGmailTransporter();

    const deliveries: EmailDeliveryRecord[] = [];
    const subject = `ECO Task Sheet & Summary: ${meeting.title || roomId}`;

    for (const recipient of recipients) {
      try {
        await transporter.sendMail({
          from: fromAddress,
          to: recipient.email,
          subject,
          text: buildSummaryEmailText(meeting, roomId, recipient.name),
          html: buildSummaryEmailHtml(meeting, roomId, recipient.name),
        });
        deliveries.push({
          email: recipient.email,
          name: recipient.name,
          status: 'sent',
          sentAt: new Date().toISOString(),
        });
      } catch (smtpSendErr) {
        console.error(
          `[send-summary] SMTP send failed for ${recipient.email}:`,
          smtpSendErr
        );
        deliveries.push({
          email: recipient.email,
          name: recipient.name,
          status: 'failed',
          error: smtpSendErr instanceof Error ? smtpSendErr.message : 'SMTP send failed',
          sentAt: new Date().toISOString(),
        });
      }
    }

    const sentTo = deliveries
      .filter((d) => d.status === 'sent')
      .map((d) => d.email ?? '')
      .filter(Boolean);
    const sentCount = sentTo.length;
    const failedCount = deliveries.length - sentCount;
    const emailDeliveryStatus =
      sentCount === deliveries.length ? 'sent' : sentCount > 0 ? 'partial' : 'failed';

    await meetingRef.update({
      summaryEmailSent: sentCount > 0,
      emailDeliveryStatus,
      emailDeliveries: deliveries,
    });

    if (sentCount === 0) {
      const failureMsg = deliveries[0]?.error || 'Failed to send task sheet emails.';
      sendJson(res, 502, {
        error: failureMsg,
        sentTo: [],
        deliveries,
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      sentTo,
      roomId,
      sentCount,
      failedCount,
      summaryEmailSent: true,
      deliveries,
    });
  } catch (err) {
    handleApiError(res, err, 'api/send-summary');
  }
}
