import { useEffect, useRef } from 'react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Mail,
  Radio,
  X,
  XCircle,
} from 'lucide-react';
import type {
  EmailDeliveryRecord,
  KnockDeliveryRecord,
  MeetingDocument,
  MeetingParticipant,
} from '../types/meeting';
import { formatTimestamp } from '../lib/roomUtils';

interface PastMeetingDialogProps {
  meeting: MeetingDocument | null;
  onClose: () => void;
  onOpenRoom: (roomId: string) => void;
  /** Optional CSS transform-origin anchored to the trigger button. */
  origin?: string;
}

function DeliveryStatusBadge({ status }: { status?: string }) {
  const normalized = (status ?? 'pending').toLowerCase();

  if (
    normalized === 'sent' ||
    normalized === 'delivered' ||
    normalized === 'approved' ||
    normalized === 'done' ||
    normalized === 'completed'
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/20 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:border-emerald-400/28 dark:bg-emerald-500/15 dark:text-emerald-200">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        <span className="capitalize">{status ?? normalized}</span>
      </span>
    );
  }

  if (normalized === 'failed' || normalized === 'denied') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-800 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200">
        <XCircle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-300" aria-hidden="true" />
        <span className="capitalize">{status ?? normalized}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200/80 bg-[#EFF6FF] px-2.5 py-0.5 text-xs font-medium text-[#1D4ED8] dark:border-[#9B91FF]/28 dark:bg-[#6D5EF5]/20 dark:text-[#C5BFFF]">
      <Clock className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#A9A0FF]" aria-hidden="true" />
      <span className="capitalize">{status ?? 'pending'}</span>
    </span>
  );
}

export function PastMeetingDialog({
  meeting,
  onClose,
  onOpenRoom,
  origin = 'center center',
}: PastMeetingDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (meeting) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [meeting]);

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement) => {
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    pressedOutsideRef.current = isOutsideDialog(e, dialog);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (pressedOutsideRef.current && isOutsideDialog(e, dialog)) {
      dialog.close();
    }
    pressedOutsideRef.current = false;
  };

  const handleDialogClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = '';
    }
    onClose();
  };

  const emailRecords: EmailDeliveryRecord[] = (() => {
    if (!meeting) return [];
    if (Array.isArray(meeting.emailDeliveries) && meeting.emailDeliveries.length > 0) {
      return meeting.emailDeliveries;
    }
    if (Array.isArray(meeting.participants)) {
      return meeting.participants
        .filter(
          (p): p is MeetingParticipant =>
            typeof p === 'object' && p !== null && Boolean(p.emailStatus || p.email)
        )
        .filter((p) => Boolean(p.emailStatus))
        .map((p) => ({
          name: p.name,
          email: p.email,
          status: p.emailStatus,
        }));
    }
    return [];
  })();

  const knockRecords: KnockDeliveryRecord[] = (() => {
    if (!meeting) return [];
    if (Array.isArray(meeting.knockRequests) && meeting.knockRequests.length > 0) {
      return meeting.knockRequests;
    }
    if (Array.isArray(meeting.participants)) {
      return meeting.participants
        .filter(
          (p): p is MeetingParticipant =>
            typeof p === 'object' && p !== null && Boolean(p.knockStatus)
        )
        .map((p) => ({
          name: p.name,
          email: p.email,
          status: p.knockStatus,
        }));
    }
    return [];
  })();

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="past-meeting-dialog-title"
      style={{ transformOrigin: origin }}
      onClose={handleDialogClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className={`${meeting ? 'eco-origin-enter' : ''} m-auto w-[min(94vw,56rem)] max-h-[88dvh] overflow-y-auto rounded-[28px] border border-[#2563EB]/20 bg-[#F8FBFF]/96 p-0 text-[#1D4ED8] shadow-[0_28px_70px_-16px_rgba(30,58,138,0.22)] backdrop-blur-2xl dark:border-[#9B91FF]/22 dark:bg-[#121428]/96 dark:text-[#F1F0FB] dark:shadow-[0_28px_70px_-16px_rgba(0,0,0,0.72)]`}
    >
      {meeting && (
        <div className="flex flex-col">
          {/* Header */}
          <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#2563EB]/14 bg-white/90 px-6 py-5 backdrop-blur-xl dark:border-[#9B91FF]/14 dark:bg-[#161932]/90">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1
                  id="past-meeting-dialog-title"
                  className="font-display truncate text-xl font-bold text-[#1D4ED8] dark:text-[#F1F0FB]"
                >
                  {meeting.title || 'Untitled Meeting'}
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    meeting.status === 'live'
                      ? 'border-[#2563EB]/25 bg-[#EFF6FF] text-[#1D4ED8] dark:border-[#9B91FF]/28 dark:bg-[#6D5EF5]/20 dark:text-[#C5BFFF]'
                      : 'border-emerald-600/20 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/28 dark:bg-emerald-500/15 dark:text-emerald-200'
                  }`}
                >
                  <Radio
                    className={`h-3 w-3 ${
                      meeting.status === 'live'
                        ? 'text-[#2563EB] dark:text-[#A9A0FF]'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="capitalize">{meeting.status || 'completed'}</span>
                </span>
              </div>
              <p className="text-xs text-[#2563EB] dark:text-[#A7AAC8]">
                Room{' '}
                <code className="font-mono font-medium text-[#1D4ED8] dark:text-[#F1F0FB]">
                  {meeting.roomId}
                </code>{' '}
                &middot; Created {formatTimestamp(meeting.createdAt)}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const targetRoom = meeting.roomId;
                  dialogRef.current?.close();
                  onOpenRoom(targetRoom);
                }}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#2563EB] px-4 py-1.5 text-xs font-semibold text-white eco-text-on-solid shadow-sm transition hover:bg-[#1D4ED8] dark:bg-[#6D5EF5] dark:hover:bg-[#5E4EE6]"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open Room</span>
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => dialogRef.current?.close()}
                aria-label="Close meeting details"
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#2563EB]/20 bg-white text-[#2563EB] transition hover:border-[#2563EB]/40 hover:text-[#1D4ED8] dark:border-[#9B91FF]/22 dark:bg-[#1E2240] dark:text-[#A7AAC8] dark:hover:border-[#9B91FF]/45 dark:hover:text-[#F1F0FB]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="space-y-6 p-6">
            {/* Summary */}
            <section aria-labelledby="summary-section-heading" className="space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1D4ED8] dark:text-[#F1F0FB]">
                <FileText className="h-4 w-4 text-[#2563EB] dark:text-[#9B91FF]" aria-hidden="true" />
                <h2 id="summary-section-heading" className="font-display">
                  Saved Summary
                </h2>
              </div>
              <div className="rounded-2xl border border-blue-100 bg-white/90 p-4 text-sm leading-relaxed text-[#1D4ED8] shadow-xs dark:border-[#9B91FF]/18 dark:bg-[#181B33]/90 dark:text-[#E8E6FA]">
                {meeting.summary?.trim() ? (
                  <p className="whitespace-pre-wrap">{meeting.summary}</p>
                ) : (
                  <p className="text-[#2563EB] dark:text-[#A7AAC8]">
                    No summary has been saved for this meeting yet.
                  </p>
                )}
              </div>
            </section>

            {/* Task Spreadsheet */}
            <section aria-labelledby="tasks-section-heading" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#1D4ED8] dark:text-[#F1F0FB]">
                  <FileSpreadsheet className="h-4 w-4 text-[#2563EB] dark:text-[#9B91FF]" aria-hidden="true" />
                  <h2 id="tasks-section-heading" className="font-display">
                    Task Spreadsheet
                  </h2>
                </div>
                <span className="text-xs font-medium text-[#2563EB] dark:text-[#A7AAC8]">
                  {Array.isArray(meeting.tasks) ? meeting.tasks.length : 0} task(s)
                </span>
              </div>

              {Array.isArray(meeting.tasks) && meeting.tasks.length > 0 ? (
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="tasks-table-caption"
                  className="max-h-72 overflow-auto rounded-2xl border border-blue-100 bg-white/95 shadow-xs dark:border-[#9B91FF]/18 dark:bg-[#161932]"
                >
                  <table className="w-full border-collapse text-left text-xs">
                    <caption id="tasks-table-caption" className="visually-hidden">
                      Action items and task spreadsheet for {meeting.title || meeting.roomId}
                    </caption>
                    <thead className="sticky top-0 z-10 bg-[#EFF6FF] text-[#2563EB] dark:bg-[#1D203C] dark:text-[#B5B8D4]">
                      <tr className="border-b border-blue-100 dark:border-[#9B91FF]/16">
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Task
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Assignee
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Due Date
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Priority
                        </th>
                        <th scope="col" className="px-4 py-3 font-semibold">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-blue-100 text-[#1D4ED8] dark:divide-[#9B91FF]/12 dark:text-[#F1F0FB]">
                      {meeting.tasks.map((task, idx) => {
                        const label =
                          task.dueWork ||
                          task.title ||
                          task.task ||
                          task.description ||
                          `Task ${idx + 1}`;
                        const assignee =
                          task.memberName ||
                          task.assignee ||
                          task.owner ||
                          task.memberEmail ||
                          task.email ||
                          'Unassigned';
                        const memberEmail = task.memberEmail || task.email || '';
                        const due = task.deadline || task.dueDate || '—';
                        const priority = task.priority || 'medium';
                        return (
                          <tr key={task.id ?? idx} className="hover:bg-[#F6F7FB] dark:hover:bg-white/[0.04]">
                            <th scope="row" className="px-4 py-3 font-semibold text-[#1D4ED8] dark:text-[#F1F0FB]">
                              {label}
                            </th>
                            <td className="px-4 py-3 text-[#2563EB] dark:text-[#A7AAC8]">
                              <div className="font-medium text-[#1D4ED8] dark:text-[#F1F0FB]">
                                {assignee}
                              </div>
                              {memberEmail && memberEmail !== assignee && (
                                <div className="text-[11px] text-[#2563EB] dark:text-[#A7AAC8]">
                                  {memberEmail}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap font-mono text-[#2563EB] dark:text-[#A7AAC8]">
                              {due}
                            </td>
                            <td className="px-4 py-3 capitalize text-[#2563EB] dark:text-[#A7AAC8]">
                              {priority}
                            </td>
                            <td className="px-4 py-3">
                              <DeliveryStatusBadge status={task.status ?? 'pending'} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="rounded-2xl border border-blue-100 bg-white/90 p-4 text-sm text-[#2563EB] dark:border-[#9B91FF]/18 dark:bg-[#181B33]/90 dark:text-[#A7AAC8]">
                  No tasks captured for this meeting yet.
                </div>
              )}
            </section>

            {/* Email & Knock Delivery Statuses */}
            <div className="grid gap-4 md:grid-cols-2">
              <section aria-labelledby="email-delivery-heading" className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#1D4ED8] dark:text-[#F1F0FB]">
                    <Mail className="h-4 w-4 text-[#2563EB] dark:text-[#9B91FF]" aria-hidden="true" />
                    <h2 id="email-delivery-heading" className="font-display">
                      Email Delivery Status
                    </h2>
                  </div>
                  {(meeting.emailDeliveryStatus || meeting.summaryEmailSent !== undefined) && (
                    <DeliveryStatusBadge
                      status={
                        meeting.emailDeliveryStatus ||
                        (meeting.summaryEmailSent ? 'sent' : 'pending')
                      }
                    />
                  )}
                </div>
                <div className="rounded-2xl border border-blue-100 bg-white/90 p-4 shadow-xs dark:border-[#9B91FF]/18 dark:bg-[#181B33]/90">
                  {emailRecords.length > 0 ? (
                    <ul className="space-y-2.5">
                      {emailRecords.map((rec, index) => (
                        <li
                          key={`${rec.email ?? rec.recipient ?? index}`}
                          className="flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#1D4ED8] dark:text-[#F1F0FB]">
                              {rec.name || rec.email || rec.recipient || 'Participant'}
                            </p>
                            {(rec.email || rec.recipient) && rec.name && (
                              <p className="truncate text-[#2563EB] dark:text-[#A7AAC8]">
                                {rec.email || rec.recipient}
                              </p>
                            )}
                          </div>
                          <DeliveryStatusBadge status={rec.status} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#2563EB] dark:text-[#A7AAC8]">
                      {meeting.emailDeliveryStatus
                        ? `Overall status: ${meeting.emailDeliveryStatus}`
                        : 'No summary emails dispatched yet.'}
                    </p>
                  )}
                </div>
              </section>

              <section aria-labelledby="knock-delivery-heading" className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#1D4ED8] dark:text-[#F1F0FB]">
                    <BellRing className="h-4 w-4 text-[#2563EB] dark:text-[#9B91FF]" aria-hidden="true" />
                    <h2 id="knock-delivery-heading" className="font-display">
                      Knock &amp; Admission Status
                    </h2>
                  </div>
                  {meeting.knockStatus && <DeliveryStatusBadge status={meeting.knockStatus} />}
                </div>
                <div className="rounded-2xl border border-blue-100 bg-white/90 p-4 shadow-xs dark:border-[#9B91FF]/18 dark:bg-[#181B33]/90">
                  {knockRecords.length > 0 ? (
                    <ul className="space-y-2.5">
                      {knockRecords.map((knock, index) => (
                        <li
                          key={knock.id ?? `${knock.email ?? knock.name ?? index}`}
                          className="flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#1D4ED8] dark:text-[#F1F0FB]">
                              {knock.name || knock.email || 'Guest'}
                            </p>
                            {knock.email && knock.name && (
                              <p className="truncate text-[#2563EB] dark:text-[#A7AAC8]">
                                {knock.email}
                              </p>
                            )}
                          </div>
                          <DeliveryStatusBadge status={knock.status} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#2563EB] dark:text-[#A7AAC8]">
                      No knock requests recorded yet.
                    </p>
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
