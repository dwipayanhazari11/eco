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
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/20 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
        <span className="capitalize">{status ?? normalized}</span>
      </span>
    );
  }

  if (normalized === 'failed' || normalized === 'denied') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-800">
        <XCircle className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
        <span className="capitalize">{status ?? normalized}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6D5EF5]/20 bg-[#6D5EF5]/10 px-2.5 py-0.5 text-xs font-medium text-[#4638CA]">
      <Clock className="h-3.5 w-3.5 text-[#6D5EF5]" aria-hidden="true" />
      <span className="capitalize">{status ?? 'pending'}</span>
    </span>
  );
}

export function PastMeetingDialog({
  meeting,
  onClose,
  onOpenRoom,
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
      onClose={handleDialogClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className="m-auto w-[min(94vw,56rem)] max-h-[88dvh] overflow-y-auto rounded-[28px] border border-[#6D5EF5]/18 bg-[#F9FAFF]/95 p-0 text-[#1C1B33] shadow-[0_28px_70px_-16px_rgba(28,27,51,0.28)] backdrop-blur-2xl"
    >
      {meeting && (
        <div className="flex flex-col">
          {/* Header */}
          <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#6D5EF5]/12 bg-white/85 px-6 py-5 backdrop-blur-xl">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1
                  id="past-meeting-dialog-title"
                  className="font-display truncate text-xl font-bold text-[#1C1B33]"
                >
                  {meeting.title || 'Untitled Meeting'}
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    meeting.status === 'live'
                      ? 'border-[#6D5EF5]/25 bg-[#6D5EF5]/10 text-[#5344DE]'
                      : 'border-emerald-600/20 bg-emerald-500/10 text-emerald-800'
                  }`}
                >
                  <Radio
                    className={`h-3 w-3 ${
                      meeting.status === 'live' ? 'text-[#6D5EF5]' : 'text-emerald-600'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="capitalize">{meeting.status || 'completed'}</span>
                </span>
              </div>
              <p className="text-xs text-[#5C5E78]">
                Room <code className="font-mono font-medium text-[#1C1B33]">{meeting.roomId}</code>{' '}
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
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#6D5EF5] px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#5E4EE6]"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open Room</span>
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => dialogRef.current?.close()}
                aria-label="Close meeting details"
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#6D5EF5]/18 bg-white text-[#5C5E78] transition hover:border-[#6D5EF5]/35 hover:text-[#1C1B33]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="space-y-6 p-6">
            {/* Summary */}
            <section aria-labelledby="summary-section-heading" className="space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1B33]">
                <FileText className="h-4 w-4 text-[#6D5EF5]" aria-hidden="true" />
                <h2 id="summary-section-heading" className="font-display">
                  Saved Summary
                </h2>
              </div>
              <div className="rounded-2xl border border-[#6D5EF5]/14 bg-white/85 p-4 text-sm leading-relaxed text-[#1C1B33] shadow-xs">
                {meeting.summary?.trim() ? (
                  <p className="whitespace-pre-wrap">{meeting.summary}</p>
                ) : (
                  <p className="text-[#5C5E78]">No summary has been saved for this meeting yet.</p>
                )}
              </div>
            </section>

            {/* Task Spreadsheet */}
            <section aria-labelledby="tasks-section-heading" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1B33]">
                  <FileSpreadsheet className="h-4 w-4 text-[#6D5EF5]" aria-hidden="true" />
                  <h2 id="tasks-section-heading" className="font-display">
                    Task Spreadsheet
                  </h2>
                </div>
                <span className="text-xs font-medium text-[#5C5E78]">
                  {Array.isArray(meeting.tasks) ? meeting.tasks.length : 0} task(s)
                </span>
              </div>

              {Array.isArray(meeting.tasks) && meeting.tasks.length > 0 ? (
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="tasks-table-caption"
                  className="max-h-72 overflow-auto rounded-2xl border border-[#6D5EF5]/14 bg-white/90 shadow-xs"
                >
                  <table className="w-full border-collapse text-left text-xs">
                    <caption id="tasks-table-caption" className="visually-hidden">
                      Action items and task spreadsheet for {meeting.title || meeting.roomId}
                    </caption>
                    <thead className="sticky top-0 z-10 bg-[#F3F4FC] text-[#5C5E78]">
                      <tr className="border-b border-[#6D5EF5]/12">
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
                    <tbody className="divide-y divide-[#6D5EF5]/10 text-[#1C1B33]">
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
                          <tr key={task.id ?? idx} className="hover:bg-[#F6F7FB]">
                            <th scope="row" className="px-4 py-3 font-semibold text-[#1C1B33]">
                              {label}
                            </th>
                            <td className="px-4 py-3 text-[#5C5E78]">
                              <div className="font-medium text-[#1C1B33]">{assignee}</div>
                              {memberEmail && memberEmail !== assignee && (
                                <div className="text-[11px] text-[#5C5E78]">{memberEmail}</div>
                              )}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap font-mono text-[#5C5E78]">
                              {due}
                            </td>
                            <td className="px-4 py-3 capitalize text-[#5C5E78]">{priority}</td>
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
                <div className="rounded-2xl border border-[#6D5EF5]/14 bg-white/85 p-4 text-sm text-[#5C5E78]">
                  No tasks captured for this meeting yet.
                </div>
              )}
            </section>

            {/* Email & Knock Delivery Statuses */}
            <div className="grid gap-4 md:grid-cols-2">
              <section aria-labelledby="email-delivery-heading" className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1B33]">
                    <Mail className="h-4 w-4 text-[#6D5EF5]" aria-hidden="true" />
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
                <div className="rounded-2xl border border-[#6D5EF5]/14 bg-white/85 p-4 shadow-xs">
                  {emailRecords.length > 0 ? (
                    <ul className="space-y-2.5">
                      {emailRecords.map((rec, index) => (
                        <li
                          key={`${rec.email ?? rec.recipient ?? index}`}
                          className="flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#1C1B33]">
                              {rec.name || rec.email || rec.recipient || 'Participant'}
                            </p>
                            {(rec.email || rec.recipient) && rec.name && (
                              <p className="truncate text-[#5C5E78]">
                                {rec.email || rec.recipient}
                              </p>
                            )}
                          </div>
                          <DeliveryStatusBadge status={rec.status} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#5C5E78]">
                      {meeting.emailDeliveryStatus
                        ? `Overall status: ${meeting.emailDeliveryStatus}`
                        : 'No summary emails dispatched yet.'}
                    </p>
                  )}
                </div>
              </section>

              <section aria-labelledby="knock-delivery-heading" className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1B33]">
                    <BellRing className="h-4 w-4 text-[#6D5EF5]" aria-hidden="true" />
                    <h2 id="knock-delivery-heading" className="font-display">
                      Knock &amp; Admission Status
                    </h2>
                  </div>
                  {meeting.knockStatus && <DeliveryStatusBadge status={meeting.knockStatus} />}
                </div>
                <div className="rounded-2xl border border-[#6D5EF5]/14 bg-white/85 p-4 shadow-xs">
                  {knockRecords.length > 0 ? (
                    <ul className="space-y-2.5">
                      {knockRecords.map((knock, index) => (
                        <li
                          key={knock.id ?? `${knock.email ?? knock.name ?? index}`}
                          className="flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#1C1B33]">
                              {knock.name || knock.email || 'Guest'}
                            </p>
                            {knock.email && knock.name && (
                              <p className="truncate text-[#5C5E78]">{knock.email}</p>
                            )}
                          </div>
                          <DeliveryStatusBadge status={knock.status} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#5C5E78]">No knock requests recorded yet.</p>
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
