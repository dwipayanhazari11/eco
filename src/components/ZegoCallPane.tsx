import { useEffect, useRef, useState } from 'react';
import { ZegoUIKitPrebuilt } from '@zegocloud/zego-uikit-prebuilt';
import { AlertCircle, VideoOff } from 'lucide-react';
import { auth } from '../lib/firebase';

interface ZegoCallPaneProps {
  roomId: string;
  userId: string;
  userName: string;
  onLeaveRoom?: () => void;
}

export function ZegoCallPane({
  roomId,
  userId,
  userName,
  onLeaveRoom,
}: ZegoCallPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onLeaveRoomRef = useRef(onLeaveRoom);
  onLeaveRoomRef.current = onLeaveRoom;

  const [callError, setCallError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !roomId || !userId) return;

    let cancelled = false;
    let zp: ZegoUIKitPrebuilt | null = null;
    const abortController = new AbortController();

    setCallError(null);

    const initializeCall = async () => {
      try {
        const currentUser = auth.currentUser;
        if (!currentUser) {
          throw new Error('Authentication required to join video call.');
        }

        const idToken = await currentUser.getIdToken();
        const response = await fetch('/api/zego-token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            roomId,
            userId,
            userName: userName || 'Participant',
          }),
          signal: abortController.signal,
        });

        const payload = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          token?: string;
          appId?: number;
          userId?: string;
          userName?: string;
        };

        if (cancelled) return;

        if (!response.ok || !payload.ok || !payload.token || !payload.appId) {
          throw new Error(
            payload.error || `Failed to obtain video call token (HTTP ${response.status}).`
          );
        }

        const kitToken = ZegoUIKitPrebuilt.generateKitTokenForProduction(
          Number(payload.appId),
          payload.token,
          roomId,
          payload.userId || userId,
          payload.userName || userName || 'Participant'
        );

        if (cancelled) return;

        zp = ZegoUIKitPrebuilt.create(kitToken);
        zp.joinRoom({
          container,
          scenario: {
            mode: ZegoUIKitPrebuilt.GroupCall,
          },
          showPreJoinView: false,
          showLeavingView: false,
          showLeaveRoomConfirmDialog: false,
          turnOnMicrophoneWhenJoining: true,
          turnOnCameraWhenJoining: true,
          showMyMicrophoneToggleButton: true,
          showMyCameraToggleButton: true,
          showScreenSharingButton: true,
          showTextChat: true,
          showUserList: true,
          showLayoutButton: true,
          showAudioVideoSettingsButton: true,
          sharedLinks: [
            {
              name: 'ECO Invite Link',
              url: `${window.location.origin}/room/${roomId}`,
            },
          ],
          onLeaveRoom: () => {
            onLeaveRoomRef.current?.();
          },
        });
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setCallError(
          err instanceof Error ? err.message : 'Unable to initialize ZegoCloud video room.'
        );
      }
    };

    void initializeCall();

    return () => {
      cancelled = true;
      abortController.abort();
      try {
        zp?.destroy();
      } catch {
        // Ignore teardown errors if room failed before connecting
      }
      container.replaceChildren();
    };
  }, [roomId, userId, userName]);

  if (callError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#141622] p-6">
        <div
          role="alert"
          className="max-w-md space-y-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-center text-sm text-rose-200"
        >
          <VideoOff className="mx-auto h-8 w-8 text-rose-400" aria-hidden="true" />
          <p className="font-semibold text-zinc-100">Video Call Unavailable</p>
          <p className="flex items-start justify-center gap-2 text-xs leading-relaxed text-rose-200/90">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{callError}</span>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      aria-label="Live video call"
      className="h-full w-full overflow-hidden bg-[#141622]"
    />
  );
}
