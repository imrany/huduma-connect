import type React from 'react';
import {useCallback, useEffect, useRef, useState} from 'react';

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_ZOOM_SCALE = 2.5;
const DOUBLE_TAP_WINDOW_MS = 260;
const DOUBLE_TAP_MAX_DIST_PX = 28;
const SWIPE_NAV_THRESHOLD_PX = 56;
const SWIPE_NAV_VELOCITY = 0.35;
const SWIPE_DISMISS_THRESHOLD_PX = 96;
const SWIPE_DISMISS_VELOCITY = 0.48;
const SWIPE_REVEAL_THRESHOLD_PX = 56;
const AXIS_LOCK_PX = 10;

function isGestureExcluded(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'button, a, input, textarea, select, [role="button"], [data-no-gesture="true"]',
    ),
  );
}

function touchDistance(a: React.Touch, b: React.Touch): number {
  return Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
}

function touchMidpoint(a: React.Touch, b: React.Touch): {x: number; y: number} {
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampPan(
  tx: number,
  ty: number,
  scale: number,
  bounds?: DOMRect | null,
): {x: number; y: number} {
  if (scale <= 1.01) return {x: 0, y: 0};
  const width = bounds?.width || (typeof window !== 'undefined' ? window.innerWidth : 360);
  const height = bounds?.height || (typeof window !== 'undefined' ? window.innerHeight : 640);
  const maxX = ((scale - 1) * width) / 2;
  const maxY = ((scale - 1) * height) / 2;
  return {
    x: clamp(tx, -maxX, maxX),
    y: clamp(ty, -maxY, maxY),
  };
}

export interface UseMediaViewerGesturesOptions {
  /** Whether gestures are active (typically when the viewer is open). */
  enabled: boolean;
  /** Reset key (e.g. current item URL or index) to reset zoom/pan on slide change. */
  resetKey?: string | number | null;
  /** Enable pinch-to-zoom, double-tap zoom, and zoomed panning. */
  allowZoom?: boolean;
  /** Enable horizontal swipe navigation. */
  allowHorizontalNav?: boolean;
  /** Enable vertical swipe-down to dismiss. */
  allowDismiss?: boolean;
  /** Ignore touches near the bottom edge (e.g., native video controls bar). */
  ignoreBottomPx?: number;
  /** Callback when swiping to the next item (swipe left). */
  onNext?: () => void;
  /** Callback when swiping to the previous item (swipe right). */
  onPrev?: () => void;
  /** Callback when swiping down past threshold to close. */
  onDismiss?: () => void;
  /** Callback when swiping up (e.g., to reveal hidden controls bar). */
  onSwipeUp?: () => void;
  /** Callback on a confirmed single tap on the media surface. */
  onSingleTap?: () => void;
}

interface GestureTracking {
  mode: 'none' | 'pinch' | 'pan' | 'swipe-x' | 'swipe-y';
  startX: number;
  startY: number;
  startTime: number;
  startTx: number;
  startTy: number;
  startScale: number;
  pinchStartDist: number;
  pinchStartMidX: number;
  pinchStartMidY: number;
  moved: boolean;
  multiTouch: boolean;
  lastDx: number;
  lastDy: number;
  bounds: DOMRect | null;
}

export function useMediaViewerGestures({
  enabled,
  resetKey,
  allowZoom = true,
  allowHorizontalNav = false,
  allowDismiss = true,
  ignoreBottomPx = 0,
  onNext,
  onPrev,
  onDismiss,
  onSwipeUp,
  onSingleTap,
}: UseMediaViewerGesturesOptions) {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({x: 0, y: 0});
  const [drag, setDrag] = useState({x: 0, y: 0});
  const [isInteracting, setIsInteracting] = useState(false);

  const scaleRef = useRef(1);
  const panRef = useRef({x: 0, y: 0});
  const trackingRef = useRef<GestureTracking | null>(null);
  const lastTapRef = useRef<{time: number; x: number; y: number} | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const lastTouchHandledAtRef = useRef(0);

  const clearSingleTapTimer = useCallback(() => {
    if (singleTapTimerRef.current !== null) {
      window.clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }
  }, []);

  const resetZoom = useCallback(() => {
    scaleRef.current = 1;
    panRef.current = {x: 0, y: 0};
    setScale(1);
    setPan({x: 0, y: 0});
  }, []);

  const applyZoomAt = useCallback(
    (nextScale: number, clientX: number, clientY: number, bounds?: DOMRect | null) => {
      const clampedScale = clamp(nextScale, MIN_SCALE, MAX_SCALE);
      if (clampedScale <= 1.01) {
        resetZoom();
        return;
      }
      const centerX = bounds ? bounds.left + bounds.width / 2 : window.innerWidth / 2;
      const centerY = bounds ? bounds.top + bounds.height / 2 : window.innerHeight / 2;
      const prevScale = scaleRef.current || 1;
      const ratio = clampedScale / prevScale;
      const rawTx = panRef.current.x * ratio + (clientX - centerX) * (1 - ratio);
      const rawTy = panRef.current.y * ratio + (clientY - centerY) * (1 - ratio);
      const nextPan = clampPan(rawTx, rawTy, clampedScale, bounds);
      scaleRef.current = clampedScale;
      panRef.current = nextPan;
      setScale(clampedScale);
      setPan(nextPan);
    },
    [resetZoom],
  );

  // Reset zoom/pan/drag when viewer closes or active item changes.
  useEffect(() => {
    clearSingleTapTimer();
    trackingRef.current = null;
    lastTapRef.current = null;
    scaleRef.current = 1;
    panRef.current = {x: 0, y: 0};
    setScale(1);
    setPan({x: 0, y: 0});
    setDrag({x: 0, y: 0});
    setIsInteracting(false);
  }, [enabled, resetKey, clearSingleTapTimer]);

  useEffect(() => {
    return () => {
      clearSingleTapTimer();
    };
  }, [clearSingleTapTimer]);

  const onTouchStart = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      if (!enabled) return;
      if (isGestureExcluded(e.target)) return;

      const bounds = e.currentTarget.getBoundingClientRect();

      if (e.touches.length === 2 && allowZoom) {
        clearSingleTapTimer();
        const [a, b] = [e.touches[0], e.touches[1]];
        const mid = touchMidpoint(a, b);
        trackingRef.current = {
          mode: 'pinch',
          startX: mid.x,
          startY: mid.y,
          startTime: performance.now(),
          startTx: panRef.current.x,
          startTy: panRef.current.y,
          startScale: scaleRef.current,
          pinchStartDist: Math.max(10, touchDistance(a, b)),
          pinchStartMidX: mid.x,
          pinchStartMidY: mid.y,
          moved: true,
          multiTouch: true,
          lastDx: 0,
          lastDy: 0,
          bounds,
        };
        setDrag({x: 0, y: 0});
        setIsInteracting(true);
        return;
      }

      if (e.touches.length !== 1) return;
      const t = e.touches[0];

      if (ignoreBottomPx > 0 && t.clientY > bounds.bottom - ignoreBottomPx) {
        return;
      }

      trackingRef.current = {
        mode: scaleRef.current > 1.01 && allowZoom ? 'pan' : 'none',
        startX: t.clientX,
        startY: t.clientY,
        startTime: performance.now(),
        startTx: panRef.current.x,
        startTy: panRef.current.y,
        startScale: scaleRef.current,
        pinchStartDist: 0,
        pinchStartMidX: 0,
        pinchStartMidY: 0,
        moved: false,
        multiTouch: false,
        lastDx: 0,
        lastDy: 0,
        bounds,
      };
      setIsInteracting(true);
    },
    [allowZoom, clearSingleTapTimer, enabled, ignoreBottomPx],
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const state = trackingRef.current;
      if (!state || !enabled) return;

      if (e.touches.length === 2 && allowZoom) {
        const [a, b] = [e.touches[0], e.touches[1]];
        const dist = Math.max(10, touchDistance(a, b));
        const mid = touchMidpoint(a, b);

        if (state.mode !== 'pinch') {
          state.mode = 'pinch';
          state.multiTouch = true;
          state.moved = true;
          state.pinchStartDist = dist;
          state.pinchStartMidX = mid.x;
          state.pinchStartMidY = mid.y;
          state.startScale = scaleRef.current;
          state.startTx = panRef.current.x;
          state.startTy = panRef.current.y;
          setDrag({x: 0, y: 0});
          return;
        }

        const rawScale = state.startScale * (dist / state.pinchStartDist);
        const nextScale = clamp(rawScale, MIN_SCALE, MAX_SCALE);
        const bounds = state.bounds;
        const centerX = bounds ? bounds.left + bounds.width / 2 : window.innerWidth / 2;
        const centerY = bounds ? bounds.top + bounds.height / 2 : window.innerHeight / 2;
        const ratio = nextScale / (state.startScale || 1);
        const rawTx =
          state.startTx * ratio +
          (state.pinchStartMidX - centerX) * (1 - ratio) +
          (mid.x - state.pinchStartMidX);
        const rawTy =
          state.startTy * ratio +
          (state.pinchStartMidY - centerY) * (1 - ratio) +
          (mid.y - state.pinchStartMidY);
        const nextPan = clampPan(rawTx, rawTy, nextScale, bounds);

        scaleRef.current = nextScale;
        panRef.current = nextPan;
        setScale(nextScale);
        setPan(nextPan);
        return;
      }

      if (e.touches.length !== 1 || state.multiTouch) return;
      const t = e.touches[0];
      const dx = t.clientX - state.startX;
      const dy = t.clientY - state.startY;
      state.lastDx = dx;
      state.lastDy = dy;

      if (Math.hypot(dx, dy) >= AXIS_LOCK_PX) {
        state.moved = true;
      }

      if (state.mode === 'pan') {
        const nextPan = clampPan(
          state.startTx + dx,
          state.startTy + dy,
          scaleRef.current,
          state.bounds,
        );
        panRef.current = nextPan;
        setPan(nextPan);
        return;
      }

      if (state.mode === 'none') {
        if (Math.abs(dx) < AXIS_LOCK_PX && Math.abs(dy) < AXIS_LOCK_PX) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.1 && allowHorizontalNav) {
          state.mode = 'swipe-x';
        } else if (Math.abs(dy) > Math.abs(dx) * 1.05 && (allowDismiss || onSwipeUp)) {
          state.mode = 'swipe-y';
        } else {
          return;
        }
      }

      if (state.mode === 'swipe-x') {
        setDrag({x: dx, y: 0});
      } else if (state.mode === 'swipe-y') {
        // Gentle resistance when swiping upward (used to reveal chrome instead of closing).
        const adjustedY = dy < 0 ? dy * 0.3 : dy;
        setDrag({x: 0, y: adjustedY});
      }
    },
    [allowDismiss, allowHorizontalNav, allowZoom, enabled, onSwipeUp],
  );

  const finishTracking = useCallback(
    (e?: React.TouchEvent<HTMLElement>) => {
      const state = trackingRef.current;
      trackingRef.current = null;
      setIsInteracting(false);
      setDrag({x: 0, y: 0});

      if (!state || !enabled) return;

      if (state.mode === 'pinch') {
        if (scaleRef.current < 1.06) {
          resetZoom();
        }
        lastTouchHandledAtRef.current = Date.now();
        return;
      }

      if (state.mode === 'pan') {
        if (!state.moved && !state.multiTouch) {
          // Treat tap while zoomed as double-tap-to-reset or single-tap-to-toggle.
          const now = Date.now();
          const lastTap = lastTapRef.current;
          if (
            allowZoom &&
            lastTap &&
            now - lastTap.time <= DOUBLE_TAP_WINDOW_MS &&
            Math.hypot(state.startX - lastTap.x, state.startY - lastTap.y) <= DOUBLE_TAP_MAX_DIST_PX
          ) {
            clearSingleTapTimer();
            lastTapRef.current = null;
            resetZoom();
          } else {
            lastTapRef.current = {time: now, x: state.startX, y: state.startY};
            if (onSingleTap) {
              clearSingleTapTimer();
              singleTapTimerRef.current = window.setTimeout(() => {
                singleTapTimerRef.current = null;
                onSingleTap();
              }, allowZoom ? DOUBLE_TAP_WINDOW_MS : 0);
            }
          }
          lastTouchHandledAtRef.current = now;
        }
        return;
      }

      const elapsed = Math.max(1, performance.now() - state.startTime);

      if (state.mode === 'swipe-x' && allowHorizontalNav) {
        const vx = Math.abs(state.lastDx) / elapsed;
        if (
          state.lastDx <= -SWIPE_NAV_THRESHOLD_PX ||
          (state.lastDx <= -28 && vx >= SWIPE_NAV_VELOCITY)
        ) {
          onNext?.();
        } else if (
          state.lastDx >= SWIPE_NAV_THRESHOLD_PX ||
          (state.lastDx >= 28 && vx >= SWIPE_NAV_VELOCITY)
        ) {
          onPrev?.();
        }
        lastTouchHandledAtRef.current = Date.now();
        return;
      }

      if (state.mode === 'swipe-y') {
        const vy = Math.abs(state.lastDy) / elapsed;
        if (
          allowDismiss &&
          (state.lastDy >= SWIPE_DISMISS_THRESHOLD_PX ||
            (state.lastDy >= 48 && vy >= SWIPE_DISMISS_VELOCITY))
        ) {
          onDismiss?.();
        } else if (onSwipeUp && state.lastDy <= -SWIPE_REVEAL_THRESHOLD_PX) {
          onSwipeUp();
        }
        lastTouchHandledAtRef.current = Date.now();
        return;
      }

      // Clean single or double tap (no significant drag)
      if (!state.moved && !state.multiTouch && e && e.type === 'touchend') {
        const now = Date.now();
        const lastTap = lastTapRef.current;
        if (
          allowZoom &&
          lastTap &&
          now - lastTap.time <= DOUBLE_TAP_WINDOW_MS &&
          Math.hypot(state.startX - lastTap.x, state.startY - lastTap.y) <= DOUBLE_TAP_MAX_DIST_PX
        ) {
          clearSingleTapTimer();
          lastTapRef.current = null;
          if (scaleRef.current > 1.01) {
            resetZoom();
          } else {
            applyZoomAt(DOUBLE_TAP_ZOOM_SCALE, state.startX, state.startY, state.bounds);
          }
        } else {
          lastTapRef.current = {time: now, x: state.startX, y: state.startY};
          if (onSingleTap) {
            clearSingleTapTimer();
            singleTapTimerRef.current = window.setTimeout(() => {
              singleTapTimerRef.current = null;
              onSingleTap();
            }, allowZoom ? DOUBLE_TAP_WINDOW_MS : 0);
          }
        }
        lastTouchHandledAtRef.current = now;
      }
    },
    [
      allowDismiss,
      allowHorizontalNav,
      allowZoom,
      applyZoomAt,
      clearSingleTapTimer,
      enabled,
      onDismiss,
      onNext,
      onPrev,
      onSingleTap,
      onSwipeUp,
      resetZoom,
    ],
  );

  const onTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      // If one finger lifts during a pinch while another remains, wait cleanly without misfiring a tap.
      if (e.touches.length > 0 && trackingRef.current?.mode === 'pinch') {
        return;
      }
      finishTracking(e);
    },
    [finishTracking],
  );

  const onTouchCancel = useCallback(() => {
    finishTracking();
  }, [finishTracking]);

  /**
   * Call from the media element's onClick so synthetic clicks right after touch gestures are ignored,
   * while desktop mouse clicks continue toggling the chrome immediately.
   */
  const handleMediaClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      e.stopPropagation();
      if (Date.now() - lastTouchHandledAtRef.current < 450) {
        return;
      }
      onSingleTap?.();
    },
    [onSingleTap],
  );

  /**
   * Desktop double-click zooms smoothly between 1x and 2.5x.
   */
  const handleMediaDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (!allowZoom) return;
      e.stopPropagation();
      if (Date.now() - lastTouchHandledAtRef.current < 450) {
        return;
      }
      if (scaleRef.current > 1.01) {
        resetZoom();
      } else {
        applyZoomAt(
          DOUBLE_TAP_ZOOM_SCALE,
          e.clientX,
          e.clientY,
          e.currentTarget.getBoundingClientRect(),
        );
      }
    },
    [allowZoom, applyZoomAt, resetZoom],
  );

  const shouldSuppressBackdropClick = useCallback(() => {
    return Date.now() - lastTouchHandledAtRef.current < 450;
  }, []);

  const dismissProgress =
    drag.y > 0 ? clamp(drag.y / (SWIPE_DISMISS_THRESHOLD_PX * 2.4), 0, 1) : 0;

  const isZoomed = scale > 1.01;
  const stageTransformStyle: React.CSSProperties = {
    transform: `translate3d(${pan.x + drag.x}px, ${pan.y + drag.y}px, 0) scale(${
      scale * (1 - dismissProgress * 0.14)
    })`,
    transition: isInteracting
      ? 'none'
      : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
  };

  return {
    scale,
    isZoomed,
    drag,
    isInteracting,
    dismissProgress,
    stageTransformStyle,
    resetZoom,
    handleMediaClick,
    handleMediaDoubleClick,
    shouldSuppressBackdropClick,
    handlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel,
    },
  };
}
