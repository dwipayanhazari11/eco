import { useEffect, useRef, useState } from 'react';
import { ZegoUIKitPrebuilt } from '@zegocloud/zego-uikit-prebuilt';
import { AlertCircle, VideoOff } from 'lucide-react';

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

    const rawAppId = (import.meta.env.VITE_ZEGO_APP_ID ?? '').trim();
    const appID = Number(rawAppId);
    const serverSecret = (import.meta.env.VITE_ZEGO_SERVER_SECRET ?? '').trim();

    if (!rawAppId || Number.isNaN(appID) || appID <= 0 || !serverSecret) {
      setCallError(
        'ZegoCloud credentials (VITE_ZEGO_APP_ID and VITE_ZEGO_SERVER_SECRET) are missing or invalid in .env.local.'
      );
      return;
    }

    setCallError(null);
    let zp: ZegoUIKitPrebuilt | null = null;

    try {
      const kitToken = ZegoUIKitPrebuilt.generateKitTokenForTest(
        appID,
        serverSecret,
        roomId,
        userId,
        userName || 'Participant'
      );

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
      setCallError(
        err instanceof Error ? err.message : 'Unable to initialize ZegoCloud video room.'
      );
    }

    return () => {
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
