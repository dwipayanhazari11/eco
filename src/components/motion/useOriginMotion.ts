import { useEffect, useState, type CSSProperties } from 'react';

export type OriginCorner =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'top-center'
  | 'bottom-center';

const ORIGIN_MAP: Record<OriginCorner, string> = {
  'top-left': 'top left',
  'top-right': 'top right',
  'bottom-left': 'bottom left',
  'bottom-right': 'bottom right',
  'top-center': 'top center',
  'bottom-center': 'bottom center',
};

interface UseOriginMotionOptions {
  open: boolean;
  corner?: OriginCorner;
  exitDurationMs?: number;
}

interface UseOriginMotionResult {
  /** Whether the popover DOM should remain mounted (stays true during exit animation). */
  shouldRender: boolean;
  /** CSS class pair to drive origin-aware scale/fade transitions. */
  motionClassName: string;
  /** Inline style anchoring transform-origin to the trigger corner. */
  motionStyle: CSSProperties;
}

/**
 * Anchors popover scale/fade enter & exit transitions to the corner nearest its
 * trigger button so menus appear to unfold directly from the button they belong to.
 */
export function useOriginMotion({
  open,
  corner = 'top-right',
  exitDurationMs = 150,
}: UseOriginMotionOptions): UseOriginMotionResult {
  const [shouldRender, setShouldRender] = useState(open);

  useEffect(() => {
    if (open) {
      setShouldRender(true);
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || exitDurationMs <= 0) {
      setShouldRender(false);
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setShouldRender(false);
    }, exitDurationMs);

    return () => window.clearTimeout(timeoutId);
  }, [open, exitDurationMs]);

  return {
    shouldRender,
    motionClassName: open ? 'eco-origin-enter' : 'eco-origin-exit',
    motionStyle: {
      transformOrigin: ORIGIN_MAP[corner],
    },
  };
}
