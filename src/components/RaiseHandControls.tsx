import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { Hand, Loader2, X } from 'lucide-react';
import { db } from '../lib/firebase';
import { playRaiseHandChime } from '../lib/sound';
import { timestampToMillis } from '../lib/roomUtils';
import type { RaisedHandRecord } from '../types/meeting';
import { useOriginMotion } from './motion';

interface RaiseHandControlsProps {
  roomId: string;
  hostUid: string;
  currentUser: User;
  onRaisedHandsChange?: (hands: RaisedHandRecord[]) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

function formatRelativeRaisedTime(value: unknown, nowMs: number): string {
  const millis = timestampToMillis(value);
  if (!millis) return 'Just now';

  const diffSec = Math.max(0, Math.floor((nowMs - millis) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;

  const diffHours = Math.floor(diffMin / 60);
  return `${diffHours}h ago`;
}

function isEditableElement(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return Boolean(el.closest('[contenteditable="true"]'));
}

export function RaiseHandControls({
  roomId,
  hostUid,
  currentUser,
  onRaisedHandsChange,
}: RaiseHandControlsProps) {
  const [raisedHands, setRaisedHands] = useState<RaisedHandRecord[]>([]);
  const [toggling, setToggling] = useState(false);
  const [loweringId, setLoweringId] = useState<string | null>(null);
  const [loweringAll, setLoweringAll] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [popoverCoords, setPopoverCoords] = useState<{
    top: number;
    right: number;
    originX: number;
  }>({
    top: 56,
    right: 16,
    originX: 280,
  });

  const popoverContainerRef = useRef<HTMLDivElement>(null);
  const queueButtonRef = useRef<HTMLButtonElement>(null);
  const popoverPortalRef = useRef<HTMLDivElement>(null);
  const initialSnapshotDoneRef = useRef(false);
  const knownRaisedUidsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);
  const isRaisedRef = useRef(false);
  const onRaisedHandsChangeRef = useRef(onRaisedHandsChange);
  onRaisedHandsChangeRef.current = onRaisedHandsChange;

  const isHost = currentUser.uid === hostUid;
  const queueMotion = useOriginMotion({ open: queueOpen, corner: 'top-right' });
  const currentDisplayName =
    currentUser.displayName?.trim() ||
    (currentUser.email ? currentUser.email.split('@')[0] : 'Participant');

  const myIndex = raisedHands.findIndex((item) => item.userId === currentUser.uid);
  const isHandRaised = myIndex !== -1;
  const myPosition = myIndex + 1;
  isRaisedRef.current = isHandRaised;

  // Subscribe to meetings/{roomId}/raisedHands ordered FIFO by raisedAt ascending
  useEffect(() => {
    if (!roomId) return;

    initialSnapshotDoneRef.current = false;
    knownRaisedUidsRef.current = new Set();

    const handsQuery = query(
      collection(db, 'meetings', roomId, 'raisedHands'),
      orderBy('raisedAt', 'asc')
    );

    const unsubscribe = onSnapshot(
      handsQuery,
      (snapshot) => {
        const items: RaisedHandRecord[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data() as Partial<RaisedHandRecord>;
          return {
            userId: data.userId || docSnap.id,
            displayName: data.displayName || 'Participant',
            raisedAt: data.raisedAt ?? null,
          };
        });

        const nextSet = new Set(items.map((item) => item.userId));

        if (initialSnapshotDoneRef.current) {
          const newlyRaisedOthers = items.filter(
            (item) =>
              !knownRaisedUidsRef.current.has(item.userId) &&
              item.userId !== currentUser.uid
          );

          if (newlyRaisedOthers.length > 0) {
            playRaiseHandChime();
            const first = newlyRaisedOthers[0];
            const message =
              newlyRaisedOthers.length === 1
                ? `${first.displayName} raised their hand`
                : `${first.displayName} and ${newlyRaisedOthers.length - 1} other${
                    newlyRaisedOthers.length - 1 === 1 ? '' : 's'
                  } raised their hand`;

            setToastMessage(message);
            if (toastTimerRef.current !== null) {
              window.clearTimeout(toastTimerRef.current);
            }
            toastTimerRef.current = window.setTimeout(() => {
              setToastMessage(null);
              toastTimerRef.current = null;
            }, 4000);
          }
        }

        knownRaisedUidsRef.current = nextSet;
        initialSnapshotDoneRef.current = true;
        setRaisedHands(items);
        onRaisedHandsChangeRef.current?.(items);
      },
      (err) => {
        console.error('[RaiseHand] onSnapshot error:', err);
      }
    );

    return () => {
      unsubscribe();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, [roomId, currentUser.uid]);

  // Refresh relative times while queue popover is open
  useEffect(() => {
    if (!queueOpen) return;
    setNowMs(Date.now());
    const intervalId = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(intervalId);
  }, [queueOpen]);

  // Position portaled popover cleanly below the queue badge button
  useLayoutEffect(() => {
    if (!queueOpen) return;

    const updatePosition = () => {
      const btn = queueButtonRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const popoverWidth = 320;
      const right = Math.max(12, Math.round(window.innerWidth - rect.right));
      const popoverLeft = window.innerWidth - right - popoverWidth;
      const triggerCenterX = rect.left + rect.width / 2;
      const originX = Math.max(16, Math.min(popoverWidth - 16, Math.round(triggerCenterX - popoverLeft)));
      setPopoverCoords({
        top: Math.round(rect.bottom + 8),
        right,
        originX,
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [queueOpen, raisedHands.length]);

  // Close popover on outside click or Escape
  useEffect(() => {
    if (!queueOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      const insideTrigger = popoverContainerRef.current?.contains(target) ?? false;
      const insidePortal = popoverPortalRef.current?.contains(target) ?? false;
      if (!insideTrigger && !insidePortal) {
        setQueueOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQueueOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [queueOpen]);

  const handleToggleHand = useCallback(async () => {
    if (!roomId || !currentUser.uid || toggling) return;

    setToggling(true);
    const handDocRef = doc(db, 'meetings', roomId, 'raisedHands', currentUser.uid);

    try {
      if (isRaisedRef.current) {
        await deleteDoc(handDocRef);
      } else {
        await setDoc(handDocRef, {
          userId: currentUser.uid,
          displayName: currentDisplayName,
          raisedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.error('[RaiseHand] Toggle hand failed:', err);
    } finally {
      setToggling(false);
    }
  }, [roomId, currentUser.uid, currentDisplayName, toggling]);

  // Keyboard shortcut: Ctrl+Alt+H (and Cmd+Alt+H on Mac)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const hasModifier = (e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey;
      const isH = e.code === 'KeyH' || e.key.toLowerCase() === 'h';
      if (!hasModifier || !isH) return;

      if (isEditableElement(e.target) || isEditableElement(document.activeElement)) {
        return;
      }

      e.preventDefault();
      void handleToggleHand();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleToggleHand]);

  // Best-effort cleanup on unmount and beforeunload
  useEffect(() => {
    if (!roomId || !currentUser.uid) return;

    const cleanupOwnHand = () => {
      if (!isRaisedRef.current) return;
      const handDocRef = doc(db, 'meetings', roomId, 'raisedHands', currentUser.uid);
      void deleteDoc(handDocRef).catch(() => {});
    };

    window.addEventListener('beforeunload', cleanupOwnHand);
    return () => {
      window.removeEventListener('beforeunload', cleanupOwnHand);
      cleanupOwnHand();
    };
  }, [roomId, currentUser.uid]);

  const handleLowerParticipant = async (targetUserId: string) => {
    if (!roomId || loweringId) return;
    if (!isHost && targetUserId !== currentUser.uid) return;

    setLoweringId(targetUserId);
    try {
      await deleteDoc(doc(db, 'meetings', roomId, 'raisedHands', targetUserId));
    } catch (err) {
      console.error('[RaiseHand] Failed to lower hand:', err);
    } finally {
      setLoweringId(null);
    }
  };

  const handleLowerAll = async () => {
    if (!isHost || !roomId || loweringAll || raisedHands.length === 0) return;

    setLoweringAll(true);
    try {
      const batch = writeBatch(db);
      for (const item of raisedHands) {
        batch.delete(doc(db, 'meetings', roomId, 'raisedHands', item.userId));
      }
      await batch.commit();
    } catch (err) {
      console.error('[RaiseHand] Failed to lower all hands:', err);
    } finally {
      setLoweringAll(false);
    }
  };

  return (
    <div ref={popoverContainerRef} className="relative flex items-center gap-2">
      {/* Subtle auto-dismissing toast when another participant raises their hand */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-amber-300/80 bg-white/95 px-4 py-2 text-xs font-semibold text-[#1C1B33] shadow-[0_12px_32px_-8px_rgba(245,158,11,0.3)] backdrop-blur-xl dark:border-amber-400/40 dark:bg-[#191C36]/95 dark:text-[#FEF3C7]"
        >
          <span
            aria-hidden="true"
            className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/25 dark:text-amber-300"
          >
            <Hand className="h-3.5 w-3.5" />
          </span>
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Dismiss raised hand notification"
            className="rounded-full p-0.5 text-[#8B8FA8] transition hover:bg-amber-50 hover:text-[#1C1B33] dark:text-[#A7AAC8] dark:hover:bg-amber-500/20 dark:hover:text-[#FEF3C7]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Raise / Lower Hand Toggle Button */}
      <button
        type="button"
        onClick={() => void handleToggleHand()}
        disabled={toggling}
        aria-pressed={isHandRaised}
        aria-label={
          isHandRaised
            ? `Lower hand (Hand raised, position #${myPosition})`
            : 'Raise hand'
        }
        title={
          isHandRaised
            ? 'Lower hand (Ctrl+Alt+H)'
            : 'Raise hand (Ctrl+Alt+H)'
        }
        className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
          isHandRaised
            ? 'border-amber-300 bg-amber-100/95 text-amber-950 shadow-[0_4px_14px_-4px_rgba(245,158,11,0.4)] hover:bg-amber-200/85 dark:border-amber-400/50 dark:bg-amber-500/22 dark:text-amber-100 dark:hover:bg-amber-500/30'
            : 'border-indigo-100 bg-white/90 text-[#1C1B33] shadow-xs hover:border-[#6D5EF5]/35 hover:bg-[#FAF9FF] dark:border-[#9B91FF]/22 dark:bg-[#181B33]/90 dark:text-[#F1F0FB] dark:hover:border-[#9B91FF]/45 dark:hover:bg-[#222645]'
        }`}
      >
        {toggling ? (
          <Loader2
            className={`h-3.5 w-3.5 animate-spin ${
              isHandRaised ? 'text-amber-700 dark:text-amber-300' : 'text-[#6D5EF5] dark:text-[#A9A0FF]'
            }`}
            aria-hidden="true"
          />
        ) : (
          <Hand
            className={`h-3.5 w-3.5 ${
              isHandRaised ? 'text-amber-700 dark:text-amber-300' : 'text-[#6D5EF5] dark:text-[#A9A0FF]'
            }`}
            aria-hidden="true"
          />
        )}
        <span>{isHandRaised ? `Hand raised · #${myPosition}` : 'Raise hand'}</span>
      </button>

      {/* Queue Count Badge + Popover Trigger */}
      <button
        ref={queueButtonRef}
        type="button"
        onClick={() => setQueueOpen((prev) => !prev)}
        aria-expanded={queueOpen}
        aria-controls="raised-hands-queue-popover"
        aria-label={`Raised hands queue (${raisedHands.length})`}
        title="View raised hands queue"
        className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums transition ${
          raisedHands.length > 0
            ? 'border-amber-300/90 bg-amber-50/95 text-amber-900 hover:bg-amber-100/80 dark:border-amber-400/45 dark:bg-amber-500/20 dark:text-amber-100 dark:hover:bg-amber-500/30'
            : 'border-indigo-100 bg-white/90 text-[#5C5E78] hover:border-[#6D5EF5]/35 hover:text-[#1C1B33] dark:border-[#9B91FF]/22 dark:bg-[#181B33]/90 dark:text-[#A7AAC8] dark:hover:border-[#9B91FF]/45 dark:hover:text-[#F1F0FB]'
        }`}
      >
        <span aria-hidden="true">✋</span>
        <span>{raisedHands.length}</span>
      </button>

      {/* Raised Hands Queue Popover (portaled to body with z-[100] so nothing clips or overlaps it) */}
      {queueMotion.shouldRender &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverPortalRef}
            id="raised-hands-queue-popover"
            role="region"
            aria-label="Raised hands queue"
            style={{
              top: `${popoverCoords.top}px`,
              right: `${popoverCoords.right}px`,
              ...queueMotion.motionStyle,
              transformOrigin: `${popoverCoords.originX}px top`,
            }}
            className={`${queueMotion.motionClassName} eco-glass fixed z-[100] w-80 overflow-hidden rounded-2xl border border-indigo-100 bg-white/95 p-0 text-[#1C1B33] shadow-[0_20px_56px_-12px_rgba(28,27,51,0.28)] backdrop-blur-xl dark:border-[#9B91FF]/22 dark:bg-[#14162A]/96 dark:text-[#F1F0FB] dark:shadow-[0_24px_60px_-14px_rgba(0,0,0,0.7)]`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-indigo-100/80 bg-[#F8F9FE] px-4 py-3 dark:border-[#9B91FF]/14 dark:bg-[#0F1121]">
              <div className="flex items-center gap-2">
                <Hand className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <h2 className="font-display text-xs font-bold text-[#1C1B33] dark:text-[#F1F0FB]">
                  Raised Hands ({raisedHands.length})
                </h2>
              </div>

              {isHost && raisedHands.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleLowerAll()}
                  disabled={loweringAll}
                  className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-amber-300/80 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-400/35 dark:bg-amber-500/20 dark:text-amber-100 dark:hover:bg-amber-500/30"
                >
                  {loweringAll ? 'Lowering…' : 'Lower all'}
                </button>
              )}
            </div>

            <div className="max-h-72 overflow-y-auto p-2.5">
              {raisedHands.length === 0 ? (
                <div className="rounded-xl border border-dashed border-indigo-200/80 bg-[#F8F9FE] px-4 py-6 text-center dark:border-[#9B91FF]/22 dark:bg-[#0F1121]/80">
                  <p className="text-xs font-medium text-[#1C1B33] dark:text-[#F1F0FB]">
                    No hands raised
                  </p>
                  <p className="mt-1 text-[11px] text-[#5C5E78] dark:text-[#A7AAC8]">
                    Press{' '}
                    <kbd className="rounded border border-indigo-200 bg-white px-1.5 py-0.5 font-mono text-[10px] dark:border-[#9B91FF]/28 dark:bg-[#1E2240] dark:text-[#F1F0FB]">
                      Ctrl+Alt+H
                    </kbd>{' '}
                    to raise your hand.
                  </p>
                </div>
              ) : (
                <ol className="space-y-1.5">
                  {raisedHands.map((entry, idx) => {
                    const isSelf = entry.userId === currentUser.uid;
                    const canLower = isHost || isSelf;
                    const position = idx + 1;

                    return (
                      <li
                        key={entry.userId}
                        className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 ${
                          isSelf
                            ? 'border-amber-200/90 bg-amber-50/70 dark:border-amber-400/35 dark:bg-amber-500/14'
                            : 'border-indigo-100/70 bg-white dark:border-[#9B91FF]/14 dark:bg-[#191C34]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="w-5 shrink-0 font-mono text-[11px] font-bold text-[#6D5EF5] tabular-nums dark:text-[#A9A0FF]">
                            #{position}
                          </span>

                          <div
                            aria-hidden="true"
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#6D5EF5]/12 text-[11px] font-bold text-[#5344DE] dark:bg-[#6D5EF5]/28 dark:text-[#DCD7FF]"
                          >
                            {getInitials(entry.displayName)}
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-xs font-semibold text-[#1C1B33] dark:text-[#F1F0FB]">
                                {entry.displayName}
                              </p>
                              {isSelf && (
                                <span className="shrink-0 rounded-full bg-[#6D5EF5]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#5344DE] dark:bg-[#6D5EF5]/28 dark:text-[#D5D0FF]">
                                  (You)
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-[#5C5E78] dark:text-[#A7AAC8]">
                              {formatRelativeRaisedTime(entry.raisedAt, nowMs)}
                            </p>
                          </div>
                        </div>

                        {canLower && (
                          <button
                            type="button"
                            onClick={() => void handleLowerParticipant(entry.userId)}
                            disabled={loweringId === entry.userId}
                            aria-label={`Lower ${entry.displayName}'s hand`}
                            className="inline-flex min-h-7 shrink-0 cursor-pointer items-center rounded-full border border-indigo-200/80 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#5C5E78] transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:border-[#9B91FF]/22 dark:bg-[#232645] dark:text-[#A7AAC8] dark:hover:border-rose-400/35 dark:hover:bg-rose-500/18 dark:hover:text-rose-200"
                          >
                            {loweringId === entry.userId ? '…' : 'Lower'}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
