import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';

export interface UseMagneticOptions {
  disabled?: boolean;
  /** Horizontal proximity margin (px) beyond the CTA bounding box. */
  proximityX?: number;
  /** Vertical proximity margin (px) beyond the CTA bounding box. */
  proximityY?: number;
  /** Max horizontal pull on the button body (px). */
  maxX?: number;
  /** Max vertical pull on the button body (px). */
  maxY?: number;
  /** Max horizontal parallax shift on inner label/icon (px). */
  contentMaxX?: number;
  /** Max vertical parallax shift on inner label/icon (px). */
  contentMaxY?: number;
  /** Fraction of button pull applied to decorative halo rings. */
  ringFactor?: number;
  /** Cursor attraction multiplier before clamping. */
  strength?: number;
}

export interface UseMagneticResult {
  isActive: boolean;
  zoneProps: {
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
    onPointerLeave: () => void;
  };
  targetRef: RefObject<HTMLDivElement | null>;
  surfaceRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLSpanElement | null>;
  ringRef: RefObject<HTMLDivElement | null>;
  surfaceStyle: CSSProperties;
  contentStyle: CSSProperties;
  ringStyle: CSSProperties;
}

const SPRING_RELEASE_TRANSITION = 'transform 0.48s cubic-bezier(0.22, 1.35, 0.36, 1)';

function clamp(value: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, value));
}

function setTransform(el: HTMLElement | null, x: number, y: number, transition: string) {
  if (!el) return;
  el.style.transition = transition;
  el.style.transform =
    x === 0 && y === 0
      ? 'translate3d(0px, 0px, 0)'
      : `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
}

export function useMagnetic({
  disabled = false,
  proximityX = 36,
  proximityY = 32,
  maxX = 14,
  maxY = 10,
  contentMaxX = 5,
  contentMaxY = 3,
  ringFactor = 0.3,
  strength = 0.32,
}: UseMagneticOptions = {}): UseMagneticResult {
  const targetRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLSpanElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);

  const [capabilitiesOk, setCapabilitiesOk] = useState(false);

  const animRef = useRef({
    rafId: 0,
    lastTs: 0,
    active: false,
    curX: 0,
    curY: 0,
    targetX: 0,
    targetY: 0,
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointerQuery = window.matchMedia('(pointer: fine)');

    const sync = () => {
      setCapabilitiesOk(!motionQuery.matches && pointerQuery.matches);
    };

    sync();
    motionQuery.addEventListener('change', sync);
    pointerQuery.addEventListener('change', sync);

    return () => {
      motionQuery.removeEventListener('change', sync);
      pointerQuery.removeEventListener('change', sync);
    };
  }, []);

  const isActive = capabilitiesOk && !disabled;

  const applyOffsets = useCallback(
    (x: number, y: number, springBack: boolean) => {
      const transition = springBack ? SPRING_RELEASE_TRANSITION : 'none';
      const contentX = maxX > 0 ? (x / maxX) * contentMaxX : 0;
      const contentY = maxY > 0 ? (y / maxY) * contentMaxY : 0;
      const ringX = x * ringFactor;
      const ringY = y * ringFactor;

      setTransform(surfaceRef.current, x, y, transition);
      setTransform(contentRef.current, contentX, contentY, transition);
      setTransform(ringRef.current, ringX, ringY, transition);
    },
    [contentMaxX, contentMaxY, maxX, maxY, ringFactor],
  );

  const snapBack = useCallback(() => {
    const st = animRef.current;
    if (st.rafId) {
      window.cancelAnimationFrame(st.rafId);
      st.rafId = 0;
    }
    st.lastTs = 0;
    st.active = false;
    st.curX = 0;
    st.curY = 0;
    st.targetX = 0;
    st.targetY = 0;

    applyOffsets(0, 0, true);
  }, [applyOffsets]);

  useEffect(() => {
    if (!isActive) {
      snapBack();
    }
  }, [isActive, snapBack]);

  useEffect(() => {
    return () => {
      const rafId = animRef.current.rafId;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  const tick = useCallback(
    (ts: number) => {
      const st = animRef.current;
      const dt = st.lastTs ? Math.min((ts - st.lastTs) / 1000, 0.05) : 1 / 60;
      st.lastTs = ts;

      // Frame-rate-independent lerp for silky follow without CSS transition lag
      const alpha = 1 - Math.exp(-14 * dt);
      st.curX += (st.targetX - st.curX) * alpha;
      st.curY += (st.targetY - st.curY) * alpha;

      const remaining = Math.hypot(st.targetX - st.curX, st.targetY - st.curY);
      if (remaining < 0.04) {
        st.curX = st.targetX;
        st.curY = st.targetY;
        st.rafId = 0;
        st.lastTs = 0;
      } else {
        st.rafId = window.requestAnimationFrame(tick);
      }

      applyOffsets(st.curX, st.curY, false);
    },
    [applyOffsets],
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (!isActive || e.pointerType === 'touch') return;

      const targetEl = targetRef.current;
      if (!targetEl) return;

      const rect = targetEl.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const insideZone =
        e.clientX >= rect.left - proximityX &&
        e.clientX <= rect.right + proximityX &&
        e.clientY >= rect.top - proximityY &&
        e.clientY <= rect.bottom + proximityY;

      if (!insideZone) {
        if (animRef.current.active) {
          snapBack();
        }
        return;
      }

      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const nextX = clamp((e.clientX - centerX) * strength, maxX);
      const nextY = clamp((e.clientY - centerY) * strength, maxY);

      const st = animRef.current;
      st.active = true;
      st.targetX = nextX;
      st.targetY = nextY;

      if (!st.rafId) {
        st.lastTs = 0;
        st.rafId = window.requestAnimationFrame(tick);
      }
    },
    [isActive, maxX, maxY, proximityX, proximityY, snapBack, strength, tick],
  );

  const handlePointerLeave = useCallback(() => {
    if (animRef.current.active || animRef.current.curX !== 0 || animRef.current.curY !== 0) {
      snapBack();
    }
  }, [snapBack]);

  const zoneProps = useMemo(
    () => ({
      onPointerMove: handlePointerMove,
      onPointerLeave: handlePointerLeave,
    }),
    [handlePointerMove, handlePointerLeave],
  );

  const willChangeStyle = useMemo<CSSProperties>(
    () => ({
      willChange: isActive ? 'transform' : undefined,
    }),
    [isActive],
  );

  return {
    isActive,
    zoneProps,
    targetRef,
    surfaceRef,
    contentRef,
    ringRef,
    surfaceStyle: willChangeStyle,
    contentStyle: willChangeStyle,
    ringStyle: willChangeStyle,
  };
}
