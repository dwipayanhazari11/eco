import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Timestamp, arrayUnion, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileText,
  Loader2,
  Mail,
  Mic,
  MicOff,
  NotebookPen,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { auth, db } from '../lib/firebase';
import { compileMeetingWithGemini } from '../lib/gemini';
import { ProgressButton, type ProgressButtonStatus } from './motion';
import type {
  MeetingDocument,
  MeetingNote,
  MeetingParticipant,
  MeetingTask,
} from '../types/meeting';

type AssistantTab = 'notes' | 'tasks';

interface EcoAssistantPanelProps {
  meeting: MeetingDocument;
  currentUser: User;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface TaskDraft {
  memberName: string;
  memberEmail: string;
  dueWork: string;
  deadline: string;
  status: string;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function formatConciseBullet(rawPhrase: string): string {
  const cleaned = rawPhrase
    .replace(/^[•\-*\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function TaskStatusBadge({
  status,
  completed,
}: {
  status?: string;
  completed?: boolean;
}) {
  const normalized = (status ?? 'pending').trim().toLowerCase();
  if (completed === true || normalized === 'completed' || normalized === 'done') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-600/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-400/28 dark:bg-emerald-500/15 dark:text-emerald-200">
        <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        <span className="capitalize">{normalized === 'done' ? 'done' : 'completed'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#2563EB]/20 bg-[#2563EB]/10 px-2 py-0.5 text-[10px] font-semibold text-[#1D4ED8] dark:border-[#9B91FF]/28 dark:bg-[#6D5EF5]/20 dark:text-[#C5BFFF]">
      <Clock className="h-3 w-3 text-[#2563EB] dark:text-[#A9A0FF]" aria-hidden="true" />
      <span className="capitalize">{status || 'pending'}</span>
    </span>
  );
}

function formatFirebaseError(err: unknown, fallback: string): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code).trim()
      : '';
  const message =
    err instanceof Error && err.message
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message: unknown }).message)
        : fallback;

  if (code && !message.includes(code)) {
    return `[${code}] ${message}`;
  }
  return message || fallback;
}

export function EcoAssistantPanel({ meeting, currentUser }: EcoAssistantPanelProps) {
  const prefersReducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<AssistantTab>('notes');

  // Live Notes & Speech Capture
  const [manualNote, setManualNote] = useState('');
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  const [listening, setListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [speechError, setSpeechError] = useState<string | null>(null);

  // Final Call (Gemini)
  const [isCompilingFinalCall, setIsCompilingFinalCall] = useState(false);
  const [finalCallBtnStatus, setFinalCallBtnStatus] = useState<ProgressButtonStatus>('idle');
  const [finalCallError, setFinalCallError] = useState<string | null>(null);
  const [finalCallSuccess, setFinalCallSuccess] = useState<string | null>(null);

  // Action Items Editing & Manual Creation
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskDraft, setTaskDraft] = useState<TaskDraft | null>(null);
  const [isSavingTask, setIsSavingTask] = useState(false);
  const [tasksError, setTasksError] = useState<string | null>(null);

  const [showAddTaskForm, setShowAddTaskForm] = useState(false);
  const [selectedParticipantKey, setSelectedParticipantKey] = useState('');
  const [newTaskName, setNewTaskName] = useState('');
  const [newTaskEmail, setNewTaskEmail] = useState('');
  const [newTaskWork, setNewTaskWork] = useState('');
  const [newTaskDeadline, setNewTaskDeadline] = useState('');

  // Email Dispatch (/api/send-summary)
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [emailStatusMsg, setEmailStatusMsg] = useState<string | null>(null);
  const [emailErrorMsg, setEmailErrorMsg] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const shouldListenRef = useRef(false);
  const notesEndRef = useRef<HTMLDivElement>(null);

  const speechSupported = typeof window !== 'undefined' && Boolean(getSpeechRecognitionCtor());
  const isHost = currentUser.uid === meeting.hostUid;
  const speakerName = currentUser.displayName || currentUser.email || 'Participant';

  const notes: Array<MeetingNote | string> = Array.isArray(meeting.liveNotes)
    ? meeting.liveNotes
    : [];
  const tasks: MeetingTask[] = Array.isArray(meeting.tasks) ? meeting.tasks : [];

  const selectableParticipants: Array<{ key: string; name: string; email: string }> = (() => {
    const map = new Map<string, { key: string; name: string; email: string }>();
    const rawList = Array.isArray(meeting.participants) ? meeting.participants : [];
    for (const entry of rawList) {
      if (typeof entry === 'string') {
        if (entry.trim()) {
          map.set(entry.trim(), { key: entry.trim(), name: entry.trim(), email: '' });
        }
      } else if (entry && typeof entry === 'object') {
        const p = entry as Partial<MeetingParticipant>;
        const key = p.uid || p.email || p.name || '';
        if (key) {
          map.set(key, {
            key,
            name: p.name || p.email || 'Participant',
            email: p.email || '',
          });
        }
      }
    }
    if (currentUser.uid && !map.has(currentUser.uid)) {
      map.set(currentUser.uid, {
        key: currentUser.uid,
        name: currentUser.displayName || currentUser.email || 'Host',
        email: currentUser.email || '',
      });
    }
    return Array.from(map.values());
  })();

  const appendNoteToFirestore = async (
    rawText: string,
    source: 'manual' | 'speech'
  ): Promise<void> => {
    const formatted = formatConciseBullet(rawText);
    if (!formatted) return;

    const noteEntry: MeetingNote = {
      id: crypto.randomUUID(),
      author: speakerName,
      authorUid: currentUser.uid,
      text: formatted,
      source,
      createdAt: new Date().toISOString(),
    };

    await updateDoc(doc(db, 'meetings', meeting.roomId), {
      liveNotes: arrayUnion(noteEntry),
    });
  };

  useEffect(() => {
    notesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [notes.length]);

  useEffect(() => {
    return () => {
      shouldListenRef.current = false;
      recognitionRef.current?.abort();
      recognitionRef.current = null;
    };
  }, []);

  const toggleSpeechCapture = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSpeechError('Live speech capture is not supported in this browser. Use manual notes below.');
      return;
    }

    if (listening) {
      shouldListenRef.current = false;
      recognitionRef.current?.stop();
      setListening(false);
      setInterimTranscript('');
      return;
    }

    setSpeechError(null);
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) {
          setInterimTranscript('');
          void appendNoteToFirestore(transcript, 'speech').catch((err) => {
            console.error('[EcoAssistantPanel] Speech Note failed:', err);
            setNoteError(
              `Note: ${formatFirebaseError(err, 'Failed to save spoken note to Firestore.')}`
            );
          });
        } else {
          interim += transcript;
        }
      }
      setInterimTranscript(interim.trim());
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        shouldListenRef.current = false;
        setListening(false);
        setSpeechError('Microphone permission denied for AI speech capture.');
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setSpeechError(`Speech capture error: ${event.error}`);
      }
    };

    recognition.onend = () => {
      if (shouldListenRef.current) {
        try {
          recognition.start();
        } catch {
          shouldListenRef.current = false;
          setListening(false);
        }
      } else {
        setListening(false);
        setInterimTranscript('');
      }
    };

    try {
      shouldListenRef.current = true;
      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch (err) {
      shouldListenRef.current = false;
      setListening(false);
      setSpeechError(
        err instanceof Error ? err.message : 'Could not start speech recognition.'
      );
    }
  };

  const handleAddManualNote = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = manualNote.trim();
    if (!trimmed || isAddingNote) return;

    setNoteError(null);
    setIsAddingNote(true);
    try {
      await appendNoteToFirestore(trimmed, 'manual');
      setManualNote('');
    } catch (err) {
      console.error('[EcoAssistantPanel] Add Note failed:', err);
      setNoteError(
        `Note: ${formatFirebaseError(err, 'Failed to save note to Firestore.')}`
      );
    } finally {
      setIsAddingNote(false);
    }
  };

  const formatEmailConfirmation = (sentTo: string[], sentCount: number): string => {
    const count = sentTo.length || sentCount;
    const noun = count === 1 ? 'recipient' : 'recipients';
    if (sentTo.length > 0) {
      return `Task sheet emailed to ${count} ${noun}: ${sentTo.join(', ')}`;
    }
    return `Task sheet emailed to ${count} ${noun}.`;
  };

  const dispatchSummaryEmails = async (snapshotOverride?: {
    title: string;
    summary: string;
    participants: MeetingDocument['participants'];
    tasks: MeetingTask[];
  }): Promise<{
    sentCount: number;
    sentTo: string[];
  }> => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 30000);

    try {
      const tokenUser = auth.currentUser ?? currentUser;
      const idToken = await tokenUser.getIdToken().catch(() => '');

      const meetingSnapshot = snapshotOverride ?? {
        title: meeting.title,
        summary: meeting.summary,
        participants: Array.isArray(meeting.participants) ? meeting.participants : [],
        tasks: Array.isArray(meeting.tasks) ? meeting.tasks : [],
      };

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }

      const response = await fetch('/api/send-summary', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          roomId: meeting.roomId,
          meetingSnapshot,
        }),
        signal: controller.signal,
      });

      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        sentCount?: number;
        sentTo?: unknown;
        deliveries?: unknown;
      };

      if (!response.ok || !data.ok) {
        throw new Error(data.error || `Failed to send task sheet emails (${response.status}).`);
      }

      const sentTo = Array.isArray(data.sentTo)
        ? data.sentTo.map((item) => String(item).trim()).filter(Boolean)
        : [];
      const sentCount = typeof data.sentCount === 'number' ? data.sentCount : sentTo.length;

      return { sentCount, sentTo };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('Email dispatch timed out after 30 seconds.');
      }
      throw err;
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const handleSendTaskSheetEmails = async () => {
    if (!isHost || isSendingEmail) return;

    setEmailErrorMsg(null);
    setEmailStatusMsg(null);
    setIsSendingEmail(true);
    try {
      const { sentCount, sentTo } = await dispatchSummaryEmails();
      setEmailStatusMsg(formatEmailConfirmation(sentTo, sentCount));
    } catch (err) {
      console.error('[EcoAssistantPanel] Send Task Sheet Emails failed:', err);
      setEmailErrorMsg(
        `Email: ${formatFirebaseError(err, 'Failed to send task sheet emails.')}`
      );
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handleFinalCall = async () => {
    if (!isHost || isCompilingFinalCall) return;

    setFinalCallError(null);
    setFinalCallSuccess(null);
    setEmailErrorMsg(null);
    setEmailStatusMsg(null);
    setIsCompilingFinalCall(true);
    setFinalCallBtnStatus('loading');

    let compiledResult: Awaited<ReturnType<typeof compileMeetingWithGemini>> | null = null;

    try {
      const tokenUser = auth.currentUser ?? currentUser;
      const idToken = await tokenUser.getIdToken();
      compiledResult = await compileMeetingWithGemini({
        roomId: meeting.roomId,
        title: meeting.title,
        liveNotes: notes,
        participants: Array.isArray(meeting.participants) ? meeting.participants : [],
        idToken,
      });

      await updateDoc(doc(db, 'meetings', meeting.roomId), {
        summary: compiledResult.summary,
        tasks: compiledResult.tasks,
        status: 'completed',
        endedAt: serverTimestamp(),
      });

      setActiveTab('tasks');
    } catch (err) {
      console.error('[EcoAssistantPanel] Final Call failed:', err);
      setFinalCallBtnStatus('error');
      setFinalCallError(
        `Final Call: ${formatFirebaseError(
          err,
          'Failed to compile notes and tasks with Gemini AI.'
        )}`
      );
      return;
    } finally {
      setIsCompilingFinalCall(false);
    }

    if (!compiledResult) return;

    const taskLabel =
      compiledResult.tasks.length === 0
        ? 'No specific deadlines detected in notes.'
        : `Extracted ${compiledResult.tasks.length} action item${
            compiledResult.tasks.length === 1 ? '' : 's'
          }.`;

    setIsSendingEmail(true);
    setFinalCallBtnStatus('loading');
    try {
      const { sentCount, sentTo } = await dispatchSummaryEmails({
        title: meeting.title,
        summary: compiledResult.summary,
        participants: Array.isArray(meeting.participants) ? meeting.participants : [],
        tasks: compiledResult.tasks,
      });
      setEmailStatusMsg(formatEmailConfirmation(sentTo, sentCount));
      setFinalCallSuccess(
        `Compiled summary. ${taskLabel} Emailed ${sentCount} recipient${
          sentCount === 1 ? '' : 's'
        }.`
      );
      setFinalCallBtnStatus('success');
    } catch (emailErr) {
      console.error('[EcoAssistantPanel] Final Call email dispatch failed:', emailErr);
      setFinalCallSuccess(`Compiled summary. ${taskLabel}`);
      setEmailErrorMsg(
        `Email: ${formatFirebaseError(
          emailErr,
          'Notes saved, but email dispatch failed.'
        )}`
      );
      setFinalCallBtnStatus('error');
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handleParticipantSelect = (key: string) => {
    setSelectedParticipantKey(key);
    const match = selectableParticipants.find((p) => p.key === key);
    if (match) {
      setNewTaskName(match.name);
      setNewTaskEmail(match.email);
    }
  };

  const handleSaveTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!isHost || isSavingTask) return;

    const memberName = newTaskName.trim();
    const memberEmail = newTaskEmail.trim();
    const dueWork = newTaskWork.trim();
    const deadline = newTaskDeadline.trim();

    if (!memberName || !dueWork || !deadline) {
      setTasksError('Save Task: Please provide an assignee, due work, and deadline.');
      return;
    }

    setTasksError(null);
    setIsSavingTask(true);

    const newTask: MeetingTask = {
      id: crypto.randomUUID(),
      memberName,
      memberEmail,
      dueWork,
      deadline,
      status: 'pending',
      knock48hSent: false,
      knock24hSent: false,
    };

    try {
      await updateDoc(doc(db, 'meetings', meeting.roomId), {
        tasks: arrayUnion(newTask),
      });
      setSelectedParticipantKey('');
      setNewTaskName('');
      setNewTaskEmail('');
      setNewTaskWork('');
      setNewTaskDeadline('');
      setShowAddTaskForm(false);
    } catch (err) {
      console.error('[EcoAssistantPanel] Save Task failed:', err);
      setTasksError(
        `Save Task: ${formatFirebaseError(err, 'Failed to save task to Firestore.')}`
      );
    } finally {
      setIsSavingTask(false);
    }
  };

  const startEditingTask = (task: MeetingTask, fallbackIndex: number) => {
    const id = task.id || String(fallbackIndex);
    setTasksError(null);
    setEditingTaskId(id);
    setTaskDraft({
      memberName: task.memberName || task.assignee || task.owner || '',
      memberEmail: task.memberEmail || task.email || '',
      dueWork: task.dueWork || task.title || task.task || task.description || '',
      deadline: task.deadline || task.dueDate || '',
      status: task.status || 'pending',
    });
  };

  const cancelEditingTask = () => {
    setEditingTaskId(null);
    setTaskDraft(null);
  };

  const saveTaskEdit = async (targetId: string) => {
    if (!taskDraft || isSavingTask) return;

    setTasksError(null);
    setIsSavingTask(true);
    try {
      const updatedTasks = tasks.map((task, idx) => {
        const currentId = task.id || String(idx);
        if (currentId !== targetId) return task;
        const nextStatus = taskDraft.status || 'pending';
        const isDone =
          nextStatus.toLowerCase() === 'completed' || nextStatus.toLowerCase() === 'done';
        return {
          ...task,
          id: task.id || targetId,
          memberName: taskDraft.memberName.trim() || 'Unassigned',
          memberEmail: taskDraft.memberEmail.trim(),
          dueWork: taskDraft.dueWork.trim() || 'Untitled task',
          deadline: taskDraft.deadline.trim(),
          status: nextStatus,
          completed: isDone,
          completedAt: isDone ? (task.completedAt ?? Timestamp.now()) : null,
          completedBy: isDone
            ? (task.completedBy ?? (currentUser.email || currentUser.displayName || currentUser.uid))
            : null,
          knock48hSent: Boolean(task.knock48hSent),
          knock24hSent: Boolean(task.knock24hSent),
        };
      });

      await updateDoc(doc(db, 'meetings', meeting.roomId), {
        tasks: updatedTasks,
      });

      setEditingTaskId(null);
      setTaskDraft(null);
    } catch (err) {
      console.error('[EcoAssistantPanel] Save Task Edit failed:', err);
      setTasksError(
        `Save Task: ${formatFirebaseError(err, 'Failed to update task in Firestore.')}`
      );
    } finally {
      setIsSavingTask(false);
    }
  };

  const deleteTaskRow = async (targetId: string) => {
    if (isSavingTask) return;

    setTasksError(null);
    setIsSavingTask(true);
    try {
      const updatedTasks = tasks.filter((task, idx) => (task.id || String(idx)) !== targetId);
      await updateDoc(doc(db, 'meetings', meeting.roomId), {
        tasks: updatedTasks,
      });
      if (editingTaskId === targetId) {
        setEditingTaskId(null);
        setTaskDraft(null);
      }
    } catch (err) {
      console.error('[EcoAssistantPanel] Delete Task failed:', err);
      setTasksError(
        `Save Task: ${formatFirebaseError(err, 'Failed to delete task from Firestore.')}`
      );
    } finally {
      setIsSavingTask(false);
    }
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, current: AssistantTab) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTab(current === 'notes' ? 'tasks' : 'notes');
    }
  };

  return (
    <aside
      aria-label="ECO AI Assistant"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-blue-100/80 bg-white/85 text-[#1D4ED8] shadow-[0_8px_32px_rgba(37,99,235,0.08)] backdrop-blur-xl dark:border-[#9B91FF]/18 dark:bg-[#13162A]/88 dark:text-[#F1F0FB] dark:shadow-[0_14px_40px_rgba(0,0,0,0.45)]"
    >
      {/* Assistant Header */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-blue-100/80 bg-white/60 px-4 py-3 dark:border-[#9B91FF]/14 dark:bg-[#171A32]/75">
        <div className="flex items-center gap-2.5">
          <div className="relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-xl border border-[#2563EB]/20 bg-[#EFF6FF] text-[#1D4ED8] dark:border-[#9B91FF]/28 dark:bg-[#6D5EF5]/20 dark:text-[#C5BFFF]">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-[#1D4ED8] dark:text-[#F1F0FB]">
              ECO AI Assistant
            </h2>
            <p className="text-[11px] text-[#2563EB] dark:text-[#A7AAC8]">
              Synced live with room memory
            </p>
          </div>
        </div>

        <span
          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold capitalize ${
            meeting.status === 'completed'
              ? 'border-emerald-600/20 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/28 dark:bg-emerald-500/15 dark:text-emerald-200'
              : 'border-[#2563EB]/25 bg-[#2563EB]/10 text-[#2563EB] dark:border-[#9B91FF]/28 dark:bg-[#6D5EF5]/20 dark:text-[#C5BFFF]'
          }`}
        >
          {meeting.status || 'live'}
        </span>
      </div>

      {/* Segmented Pill Tab Switcher */}
      <div className="shrink-0 border-b border-blue-100/80 bg-[#F8FBFF] px-3 py-2 dark:border-[#9B91FF]/14 dark:bg-[#0F1121]">
        <div
          role="tablist"
          aria-label="ECO Assistant sections"
          className="grid grid-cols-2 gap-1 rounded-xl border border-blue-100/80 bg-[#EFF6FF] p-1 dark:border-[#9B91FF]/16 dark:bg-[#191C34]"
        >
          <button
            id="tab-live-notes"
            role="tab"
            type="button"
            aria-selected={activeTab === 'notes'}
            aria-controls="panel-live-notes"
            tabIndex={activeTab === 'notes' ? 0 : -1}
            onClick={() => setActiveTab('notes')}
            onKeyDown={(e) => handleTabKeyDown(e, 'notes')}
            className={`relative flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
              activeTab === 'notes'
                ? 'text-[#1D4ED8] dark:text-[#F1F0FB]'
                : 'text-[#2563EB]/75 hover:text-[#1D4ED8] dark:text-[#A7AAC8] dark:hover:text-[#F1F0FB]'
            }`}
          >
            {activeTab === 'notes' && (
              <motion.span
                layoutId="ecoAssistantTabIndicator"
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 460, damping: 34 }
                }
                className="absolute inset-0 rounded-lg border border-blue-100/80 bg-white shadow-xs dark:border-[#9B91FF]/24 dark:bg-[#252949]"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              <NotebookPen className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#A9A0FF]" aria-hidden="true" />
              <span>Live Notes</span>
              <span className="rounded-full bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#2563EB] tabular-nums dark:bg-[#14162A] dark:text-[#C5BFFF]">
                {notes.length}
              </span>
            </span>
          </button>

          <button
            id="tab-action-items"
            role="tab"
            type="button"
            aria-selected={activeTab === 'tasks'}
            aria-controls="panel-action-items"
            tabIndex={activeTab === 'tasks' ? 0 : -1}
            onClick={() => setActiveTab('tasks')}
            onKeyDown={(e) => handleTabKeyDown(e, 'tasks')}
            className={`relative flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
              activeTab === 'tasks'
                ? 'text-[#1D4ED8] dark:text-[#F1F0FB]'
                : 'text-[#2563EB]/75 hover:text-[#1D4ED8] dark:text-[#A7AAC8] dark:hover:text-[#F1F0FB]'
            }`}
          >
            {activeTab === 'tasks' && (
              <motion.span
                layoutId="ecoAssistantTabIndicator"
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 460, damping: 34 }
                }
                className="absolute inset-0 rounded-lg border border-blue-100/80 bg-white shadow-xs dark:border-[#9B91FF]/24 dark:bg-[#252949]"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#A9A0FF]" aria-hidden="true" />
              <span>Action Items</span>
              <span className="rounded-full bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#2563EB] tabular-nums dark:bg-[#14162A] dark:text-[#C5BFFF]">
                {tasks.length}
              </span>
            </span>
          </button>
        </div>
      </div>

      {/* Tab Panels */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {activeTab === 'notes' ? (
          <div
            id="panel-live-notes"
            role="tabpanel"
            aria-labelledby="tab-live-notes"
            className="flex h-full min-h-0 flex-col"
          >
            {/* Start AI Listening Pill */}
            <div className="shrink-0 border-b border-blue-100/80 bg-white/60 px-4 py-3 dark:border-[#9B91FF]/14 dark:bg-[#171A32]/65">
              <button
                type="button"
                onClick={toggleSpeechCapture}
                disabled={!speechSupported}
                className={`relative flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-full border px-4 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  listening
                    ? 'border-[#2563EB]/35 bg-[#EFF6FF] text-[#1D4ED8] shadow-[0_6px_20px_-6px_rgba(37,99,235,0.28)] dark:border-[#9B91FF]/45 dark:bg-[#262152] dark:text-[#E2DDFF]'
                    : 'border-blue-200/80 bg-white text-[#1D4ED8] shadow-xs hover:border-[#2563EB]/40 hover:bg-[#F8FBFF] dark:border-[#9B91FF]/24 dark:bg-[#1B1F3A] dark:text-[#F1F0FB] dark:hover:border-[#9B91FF]/45 dark:hover:bg-[#232748]'
                }`}
              >
                {listening && (
                  <span
                    aria-hidden="true"
                    className="eco-mesh-accent pointer-events-none absolute inset-0 opacity-25"
                  />
                )}
                {listening ? (
                  <span className="relative z-10 inline-flex items-center gap-2">
                    <span className="relative flex h-3.5 w-3.5 items-center justify-center">
                      {!prefersReducedMotion && (
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2563EB]/50" />
                      )}
                      <Mic className="relative h-3.5 w-3.5 text-[#2563EB] dark:text-[#C5BFFF]" aria-hidden="true" />
                    </span>
                    <span>Listening...</span>
                  </span>
                ) : (
                  <span className="relative z-10 inline-flex items-center gap-2">
                    <MicOff className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#A9A0FF]" aria-hidden="true" />
                    <span>Start AI Listening</span>
                  </span>
                )}
              </button>
              {!speechSupported && (
                <p className="mt-1.5 text-center text-[11px] text-[#2563EB] dark:text-[#A7AAC8]">
                  Speech recognition is unavailable in this browser. Use manual notes below.
                </p>
              )}
            </div>

            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-4">
              {speechError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-amber-300/80 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-200"
                >
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                    aria-hidden="true"
                  />
                  <span>{speechError}</span>
                </div>
              )}

              {interimTranscript && (
                <div className="rounded-xl border border-[#2563EB]/25 bg-[#EFF6FF] px-3.5 py-2.5 text-xs text-[#2563EB] dark:border-[#9B91FF]/30 dark:bg-[#232049] dark:text-[#F1F0FB]">
                  <span className="font-semibold text-[#1D4ED8] dark:text-[#B5ACFF]">
                    {speakerName} (live):{' '}
                  </span>
                  {interimTranscript}
                </div>
              )}

              {notes.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-blue-200/80 bg-[#F8FBFF] p-6 text-center dark:border-[#9B91FF]/22 dark:bg-[#0F1121]/80">
                  <NotebookPen
                    className="mx-auto mb-2 h-6 w-6 text-[#6482AD] dark:text-[#7C80A2]"
                    aria-hidden="true"
                  />
                  <p className="font-display text-xs font-semibold text-[#1D4ED8] dark:text-[#F1F0FB]">
                    No live notes yet
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#2563EB] dark:text-[#A7AAC8]">
                    Click <strong className="text-[#1D4ED8] dark:text-[#F1F0FB]">Start AI Listening</strong> or add a
                    note manually below.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {notes.map((entry, idx) => {
                    const noteObj: MeetingNote =
                      typeof entry === 'string' ? { text: entry } : entry;
                    return (
                      <li
                        key={noteObj.id ?? idx}
                        className="flex items-start gap-2.5 rounded-xl border border-blue-100/80 bg-white px-3.5 py-2.5 shadow-[0_2px_10px_rgba(30,58,138,0.04)] dark:border-[#9B91FF]/16 dark:bg-[#191C34]"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#2563EB] dark:bg-[#9B91FF]"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-xs leading-relaxed text-[#1D4ED8] dark:text-[#F1F0FB]">
                            {noteObj.author && (
                              <span className="font-semibold text-[#1D4ED8] dark:text-[#B5ACFF]">
                                {noteObj.author}:{' '}
                              </span>
                            )}
                            {noteObj.text}
                          </p>
                          {noteObj.source && (
                            <p className="text-[10px] capitalize text-[#6482AD] dark:text-[#7C80A2]">
                              {noteObj.source === 'speech' ? 'AI speech capture' : noteObj.source}
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div ref={notesEndRef} />
            </div>

            {/* Compact Manual Note Fallback Input */}
            <form
              onSubmit={handleAddManualNote}
              className="shrink-0 space-y-1.5 border-t border-blue-100/80 bg-[#F8FBFF] p-3.5 dark:border-[#9B91FF]/14 dark:bg-[#0F1121]"
            >
              <label
                htmlFor="manual-note-input"
                className="block text-[11px] font-semibold text-[#2563EB] dark:text-[#A7AAC8]"
              >
                Add Manual Note
              </label>

              {noteError && (
                <p role="alert" className="text-[11px] text-rose-700 dark:text-rose-300">
                  {noteError}
                </p>
              )}

              <div className="flex items-center gap-2">
                <input
                  id="manual-note-input"
                  type="text"
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="Type a key point or decision…"
                  maxLength={500}
                  className="min-w-0 flex-1 rounded-full border border-blue-200/80 bg-white px-3.5 py-2 text-xs text-[#1D4ED8] placeholder:text-[#6482AD] focus:border-[#2563EB] dark:border-[#9B91FF]/22 dark:bg-[#191C34] dark:text-[#F1F0FB] dark:placeholder:text-[#7C80A2] dark:focus:border-[#9B91FF]"
                />
                <button
                  type="submit"
                  disabled={isAddingNote || !manualNote.trim()}
                  className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white eco-text-on-solid shadow-xs transition hover:bg-[#1D4ED8] dark:bg-[#6D5EF5] dark:hover:bg-[#5E4EE6] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isAddingNote ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Add</span>
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div
            id="panel-action-items"
            role="tabpanel"
            aria-labelledby="tab-action-items"
            className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-4"
          >
            {tasksError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200"
              >
                <AlertCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-300"
                  aria-hidden="true"
                />
                <span>{tasksError}</span>
              </div>
            )}

            {emailErrorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200"
              >
                <AlertCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-300"
                  aria-hidden="true"
                />
                <span>{emailErrorMsg}</span>
              </div>
            )}

            {emailStatusMsg && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-emerald-600/20 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:border-emerald-400/28 dark:bg-emerald-500/15 dark:text-emerald-200"
              >
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>{emailStatusMsg}</span>
              </div>
            )}

            {isHost && (
              <div className="shrink-0 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddTaskForm((prev) => !prev)}
                    aria-expanded={showAddTaskForm}
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-blue-200/80 bg-white px-3 py-1 text-xs font-semibold text-[#1D4ED8] shadow-xs transition hover:border-[#2563EB]/40 hover:bg-[#F8FBFF] dark:border-[#9B91FF]/24 dark:bg-[#1B1F3A] dark:text-[#F1F0FB] dark:hover:border-[#9B91FF]/45 dark:hover:bg-[#232748]"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#A9A0FF]" aria-hidden="true" />
                    <span>+ Add Task</span>
                  </button>

                  <div className="flex items-center gap-2">
                    {meeting.summaryEmailSent && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-600/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-400/28 dark:bg-emerald-500/15 dark:text-emerald-200">
                        <Mail className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span>Sent</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleSendTaskSheetEmails()}
                      disabled={isSendingEmail}
                      className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[#2563EB]/25 bg-[#2563EB]/10 px-3 py-1 text-xs font-semibold text-[#1D4ED8] transition hover:bg-[#2563EB]/18 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#9B91FF]/30 dark:bg-[#6D5EF5]/20 dark:text-[#D5D0FF] dark:hover:bg-[#6D5EF5]/30"
                    >
                      {isSendingEmail ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          <span>Sending...</span>
                        </>
                      ) : (
                        <>
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Send Task Sheet Emails</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {showAddTaskForm && (
                  <form
                    onSubmit={handleSaveTask}
                    className="space-y-2.5 rounded-2xl border border-blue-100 bg-[#F8FBFF] p-3.5 shadow-xs dark:border-[#9B91FF]/18 dark:bg-[#0F1121]"
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-display text-xs font-bold text-[#1D4ED8] dark:text-[#F1F0FB]">
                        New Action Item
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowAddTaskForm(false)}
                        aria-label="Close add task form"
                        className="rounded-full p-1 text-[#2563EB] hover:bg-white hover:text-[#1D4ED8] dark:text-[#A7AAC8] dark:hover:bg-[#1E2240] dark:hover:text-[#F1F0FB]"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="add-task-participant"
                        className="block text-[11px] font-semibold text-[#2563EB] dark:text-[#A7AAC8]"
                      >
                        Participant
                      </label>
                      <select
                        id="add-task-participant"
                        value={selectedParticipantKey}
                        onChange={(e) => handleParticipantSelect(e.target.value)}
                        className="w-full rounded-xl border border-blue-200/80 bg-white px-2.5 py-1.5 text-xs text-[#2563EB] dark:border-[#9B91FF]/22 dark:bg-[#191C34] dark:text-[#F1F0FB]"
                      >
                        <option value="">Select participant (or type below)…</option>
                        {selectableParticipants.map((p) => (
                          <option key={p.key} value={p.key}>
                            {p.name}
                            {p.email ? ` (${p.email})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label
                          htmlFor="add-task-name"
                          className="block text-[11px] font-semibold text-[#2563EB] dark:text-[#A7AAC8]"
                        >
                          Member Name
                        </label>
                        <input
                          id="add-task-name"
                          type="text"
                          required
                          value={newTaskName}
                          onChange={(e) => setNewTaskName(e.target.value)}
                          placeholder="Assignee name"
                          className="w-full rounded-xl border border-blue-200/80 bg-white px-2.5 py-1.5 text-xs text-[#1D4ED8] placeholder:text-[#6482AD] dark:border-[#9B91FF]/22 dark:bg-[#191C34] dark:text-[#F1F0FB] dark:placeholder:text-[#7C80A2]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="add-task-email"
                          className="block text-[11px] font-semibold text-[#2563EB] dark:text-[#A7AAC8]"
                        >
                          Member Email
                        </label>
                        <input
                          id="add-task-email"
                          type="email"
                          value={newTaskEmail}
                          onChange={(e) => setNewTaskEmail(e.target.value)}
                          placeholder="name@example.com"
                          className="w-full rounded-xl border border-blue-200/80 bg-white px-2.5 py-1.5 text-xs text-[#1D4ED8] placeholder:text-[#6482AD] dark:border-[#9B91FF]/22 dark:bg-[#191C34] dark:text-[#F1F0FB] dark:placeholder:text-[#7C80A2]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="add-task-work"
                        className="block text-[11px] font-semibold text-[#2563EB] dark:text-[#A7AAC8]"
                      >
                        Due Work
                      </label>
                      <input
                        id="add-task-work"
                        type="text"
                        required
                        value={newTaskWork}
                        onChange={(e) => setNewTaskWork(e.target.value)}
                        placeholder="Describe deliverable…"
                        className="w-full rounded-xl border border-blue-200/80 bg-white px-2.5 py-1.5 text-xs text-[#1D4ED8] placeholder:text-[#6482AD] dark:border-[#9B91FF]/22 dark:bg-[#191C34] dark:text-[#F1F0FB] dark:placeholder:text-[#7C80A2]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="add-task-deadline"
                        className="block text-[11px] font-semibold text-[#2563EB] dark:text-[#A7AAC8]"
                      >
                        Deadline
                      </label>
                      <input
                        id="add-task-deadline"
                        type="datetime-local"
                        required
                        value={newTaskDeadline}
                        onChange={(e) => setNewTaskDeadline(e.target.value)}
                        className="w-full rounded-xl border border-blue-200/80 bg-white px-2.5 py-1.5 font-mono text-xs text-[#1D4ED8] dark:border-[#9B91FF]/22 dark:bg-[#191C34] dark:text-[#F1F0FB]"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isSavingTask}
                      className="flex min-h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white eco-text-on-solid transition hover:bg-[#1D4ED8] dark:bg-[#6D5EF5] dark:hover:bg-[#5E4EE6] disabled:opacity-50"
                    >
                      {isSavingTask ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Save Task</span>
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Refined Executive Summary Callout */}
            {meeting.summary?.trim() && (
              <section
                aria-labelledby="compiled-summary-heading"
                className="shrink-0 space-y-1.5 rounded-2xl border border-[#2563EB]/18 bg-[#EFF6FF] p-3.5 dark:border-[#9B91FF]/24 dark:bg-[#1F1D42]"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-[#C5BFFF]">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <h3 id="compiled-summary-heading" className="font-display">
                    Executive Summary
                  </h3>
                </div>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-[#1D4ED8] dark:text-[#E8E6FA]">
                  {meeting.summary}
                </p>
              </section>
            )}

            {tasks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-blue-200/80 bg-[#F8FBFF] p-6 text-center dark:border-[#9B91FF]/22 dark:bg-[#0F1121]/80">
                <FileSpreadsheet
                  className="mx-auto mb-2 h-6 w-6 text-[#6482AD] dark:text-[#7C80A2]"
                  aria-hidden="true"
                />
                {meeting.status === 'completed' || Boolean(meeting.summary?.trim()) ? (
                  <>
                    <p className="font-display text-xs font-semibold text-[#1D4ED8] dark:text-[#F1F0FB]">
                      No specific deadlines detected in notes
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#2563EB] dark:text-[#A7AAC8]">
                      The meeting summary has been saved above.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-display text-xs font-semibold text-[#1D4ED8] dark:text-[#F1F0FB]">
                      No action items yet
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#2563EB] dark:text-[#A7AAC8]">
                      {isHost
                        ? 'Click Final Call below to extract summary bullets and assignable tasks with Gemini AI.'
                        : 'Action items extracted by the host will appear here.'}
                    </p>
                  </>
                )}
              </div>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="room-tasks-caption"
                className="overflow-auto rounded-2xl border border-blue-100/80 bg-white shadow-xs dark:border-[#9B91FF]/18 dark:bg-[#161932]"
              >
                <table className="w-full border-collapse text-left text-xs">
                  <caption id="room-tasks-caption" className="visually-hidden">
                    Action items for {meeting.title}
                  </caption>
                  <thead className="sticky top-0 z-10 bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#1D203C] dark:text-[#B5B8D4]">
                    <tr className="border-b border-blue-100/80 dark:border-[#9B91FF]/16">
                      <th scope="col" className="px-3 py-2.5 font-semibold">
                        Member Name
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">
                        Due Work
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">
                        Deadline
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-semibold">
                        Status
                      </th>
                      {isHost && (
                        <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                          Actions
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-blue-100/60 text-[#2563EB] dark:divide-[#9B91FF]/12 dark:text-[#F1F0FB]">
                    {tasks.map((task, idx) => {
                      const rowId = task.id || String(idx);
                      const isEditing = isHost && editingTaskId === rowId && taskDraft !== null;
                      const member =
                        task.memberName ||
                        task.assignee ||
                        task.owner ||
                        task.email ||
                        'Unassigned';
                      const email = task.memberEmail || task.email || '';
                      const work =
                        task.dueWork ||
                        task.title ||
                        task.task ||
                        task.description ||
                        '—';
                      const deadline = task.deadline || task.dueDate || 'TBD';

                      if (isEditing && taskDraft) {
                        return (
                          <tr key={rowId} className="bg-[#F8FBFF] dark:bg-[#1B1F3A]">
                            <td className="px-2.5 py-2 align-top">
                              <div className="space-y-1">
                                <input
                                  type="text"
                                  aria-label="Member Name"
                                  value={taskDraft.memberName}
                                  onChange={(e) =>
                                    setTaskDraft({ ...taskDraft, memberName: e.target.value })
                                  }
                                  className="w-full min-w-24 rounded-lg border border-blue-200 bg-white px-2 py-1 text-xs text-[#1D4ED8] dark:border-[#9B91FF]/26 dark:bg-[#0F1121] dark:text-[#F1F0FB]"
                                />
                                <input
                                  type="email"
                                  aria-label="Member Email"
                                  placeholder="member@email.com"
                                  value={taskDraft.memberEmail}
                                  onChange={(e) =>
                                    setTaskDraft({ ...taskDraft, memberEmail: e.target.value })
                                  }
                                  className="w-full min-w-24 rounded-lg border border-blue-100 bg-white px-2 py-1 text-[10px] text-[#2563EB] dark:border-[#9B91FF]/20 dark:bg-[#0F1121] dark:text-[#A7AAC8]"
                                />
                              </div>
                            </td>
                            <td className="px-2.5 py-2 align-top">
                              <input
                                type="text"
                                aria-label="Due Work"
                                value={taskDraft.dueWork}
                                onChange={(e) =>
                                  setTaskDraft({ ...taskDraft, dueWork: e.target.value })
                                }
                                className="w-full min-w-32 rounded-lg border border-blue-200 bg-white px-2 py-1 text-xs text-[#1D4ED8] dark:border-[#9B91FF]/26 dark:bg-[#0F1121] dark:text-[#F1F0FB]"
                              />
                            </td>
                            <td className="px-2.5 py-2 align-top">
                              <input
                                type="text"
                                aria-label="Deadline"
                                placeholder="YYYY-MM-DDTHH:mm"
                                value={taskDraft.deadline}
                                onChange={(e) =>
                                  setTaskDraft({ ...taskDraft, deadline: e.target.value })
                                }
                                className="w-full min-w-28 rounded-lg border border-blue-200 bg-white px-2 py-1 font-mono text-[11px] text-[#2563EB] dark:border-[#9B91FF]/26 dark:bg-[#0F1121] dark:text-[#F1F0FB]"
                              />
                            </td>
                            <td className="px-2.5 py-2 align-top">
                              <select
                                aria-label="Status"
                                value={taskDraft.status}
                                onChange={(e) =>
                                  setTaskDraft({ ...taskDraft, status: e.target.value })
                                }
                                className="rounded-lg border border-blue-200 bg-white px-2 py-1 text-xs text-[#1D4ED8] dark:border-[#9B91FF]/26 dark:bg-[#0F1121] dark:text-[#F1F0FB]"
                              >
                                <option value="pending">pending</option>
                                <option value="in_progress">in_progress</option>
                                <option value="completed">completed</option>
                              </select>
                            </td>
                            <td className="px-2.5 py-2 text-right align-top whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isSavingTask}
                                  onClick={() => void saveTaskEdit(rowId)}
                                  aria-label={`Save task ${work}`}
                                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-[#2563EB] text-white eco-text-on-solid transition hover:bg-[#1D4ED8] dark:bg-[#6D5EF5] dark:hover:bg-[#5E4EE6] disabled:opacity-50"
                                >
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingTask}
                                  onClick={cancelEditingTask}
                                  aria-label="Cancel editing task"
                                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-blue-200 bg-white text-[#2563EB] transition hover:bg-[#EFF6FF] dark:border-[#9B91FF]/22 dark:bg-[#232645] dark:text-[#A7AAC8] dark:hover:bg-[#2B2F54]"
                                >
                                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr key={rowId} className="hover:bg-[#F6F7FB] dark:hover:bg-white/[0.04]">
                          <th
                            scope="row"
                            className="px-3 py-2.5 align-top font-semibold text-[#1D4ED8] dark:text-[#F1F0FB]"
                          >
                            <div>{member}</div>
                            {email && (
                              <div className="mt-0.5 truncate text-[10px] font-normal text-[#2563EB] dark:text-[#A7AAC8]">
                                {email}
                              </div>
                            )}
                          </th>
                          <td className="px-3 py-2.5 align-top text-[#2563EB] dark:text-[#C5C7E0]">
                            {work}
                          </td>
                          <td className="px-3 py-2.5 align-top whitespace-nowrap font-mono text-[11px] text-[#2563EB] dark:text-[#A7AAC8]">
                            {deadline}
                          </td>
                          <td className="px-3 py-2.5 align-top">
                            <TaskStatusBadge status={task.status} completed={task.completed} />
                          </td>
                          {isHost && (
                            <td className="px-3 py-2.5 text-right align-top whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isSavingTask}
                                  onClick={() => startEditingTask(task, idx)}
                                  aria-label={`Edit task ${work}`}
                                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-blue-100 bg-white text-[#2563EB] transition hover:border-[#2563EB]/40 hover:text-[#1D4ED8] disabled:opacity-50 dark:border-[#9B91FF]/20 dark:bg-[#1E2240] dark:text-[#A7AAC8] dark:hover:border-[#9B91FF]/45 dark:hover:text-[#C5BFFF]"
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingTask}
                                  onClick={() => void deleteTaskRow(rowId)}
                                  aria-label={`Delete task ${work}`}
                                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-blue-100 bg-white text-[#6482AD] transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:border-[#9B91FF]/20 dark:bg-[#1E2240] dark:text-[#888CB0] dark:hover:border-rose-400/35 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Host-Only Final Call Trigger */}
      {isHost && (
        <div className="shrink-0 space-y-2 border-t border-blue-100/80 bg-white/75 p-4 dark:border-[#9B91FF]/14 dark:bg-[#101223]/80">
          {finalCallError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-900 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200"
            >
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-300"
                aria-hidden="true"
              />
              <span>{finalCallError}</span>
            </div>
          )}

          {finalCallSuccess && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-emerald-600/20 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-900 dark:border-emerald-400/28 dark:bg-emerald-500/15 dark:text-emerald-200"
            >
              <CheckCircle2
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>{finalCallSuccess}</span>
            </div>
          )}

          <ProgressButton
            type="button"
            variant="mesh"
            size="lg"
            fullWidth
            status={isCompilingFinalCall ? 'loading' : finalCallBtnStatus}
            idleLabel="Final Call"
            loadingLabel={
              isSendingEmail
                ? 'Emailing task sheet…'
                : 'ECO is compiling notes & tasks...'
            }
            successLabel="Compiled & Sent!"
            errorLabel="Retry Final Call"
            idleIcon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
            successDurationMs={2200}
            onSuccessComplete={() => setFinalCallBtnStatus('idle')}
            onClick={() => void handleFinalCall()}
            className="min-h-11 py-2.5"
          />
          <p className="text-center text-[11px] text-[#2563EB] dark:text-[#A7AAC8]">
            Host control: compile Gemini summary &amp; email task sheet
          </p>
        </div>
      )}
    </aside>
  );
}
