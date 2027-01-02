import type React from 'react';
import {useCallback, useRef, useState} from 'react';

function isInteractiveSwipeExcluded(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target.closest(
      'input, textarea, select, [contenteditable="true"], [data-no-swipe="true"]',
    )
  ) {
    return true;
  }

  let cur: Element | null = target;
  while (cur && cur !== document.body) {
    if (cur instanceof HTMLElement) {
      const style = window.getComputedStyle(cur);
      const overflowX = style.overflowX;
      if (
        (overflowX === 'auto' || overflowX === 'scroll') &&
        cur.scrollWidth > cur.clientWidth + 4
      ) {
        return true;
      }
    }
    cur = cur.parentElement;
  }
  return false;
}

export interface HorizontalSwipeOptions {
  enabled?: boolean;
  thresholdPx?: number;
  velocityThreshold?: number;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  allowLeft?: boolean;
  allowRight?: boolean;
}

/**
 * Tracks a horizontal touch swipe without interfering with vertical scrolling
 * or horizontally scrollable code/attachment/tab strips.
 */
export function useHorizontalSwipe({
  enabled = true,
  thresholdPx = 56,
  velocityThreshold = 0.35,
  onSwipeLeft,
  onSwipeRight,
  allowLeft = true,
  allowRight = true,
}: HorizontalSwipeOptions) {
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const trackingRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    locked: 'horizontal' | 'vertical' | null;
    lastDx: number;
  } | null>(null);

  const reset = useCallback(() => {
    trackingRef.current = null;
    setDragOffsetX(0);
  }, []);

  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (!enabled || e.touches.length !== 1) return;
      if (isInteractiveSwipeExcluded(e.target)) return;
      const t = e.touches[0];
      trackingRef.current = {
        startX: t.clientX,
        startY: t.clientY,
        startTime: performance.now(),
        locked: null,
        lastDx: 0,
      };
    },
    [enabled],
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent) => {
      const state = trackingRef.current;
      if (!state || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - state.startX;
      const dy = t.clientY - state.startY;

      if (!state.locked) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dy) >= Math.abs(dx) * 0.9) {
          state.locked = 'vertical';
          trackingRef.current = null;
          setDragOffsetX(0);
          return;
        }
        if ((dx > 0 && !allowRight) || (dx < 0 && !allowLeft)) {
          trackingRef.current = null;
          setDragOffsetX(0);
          return;
        }
        state.locked = 'horizontal';
      }

      if (state.locked === 'horizontal') {
        const clampedDx =
          dx > 0 ? (allowRight ? dx : 0) : allowLeft ? dx : 0;
        state.lastDx = clampedDx;
        setDragOffsetX(clampedDx);
      }
    },
    [allowLeft, allowRight],
  );

  const onTouchEnd = useCallback(() => {
    const state = trackingRef.current;
    if (!state) return;
    const dx = state.lastDx;
    const elapsed = Math.max(1, performance.now() - state.startTime);
    const velocity = Math.abs(dx) / elapsed;
    const lockedHorizontal = state.locked === 'horizontal';
    reset();

    if (!lockedHorizontal) return;
    if (dx >= thresholdPx || (dx >= 28 && velocity >= velocityThreshold)) {
      if (allowRight) onSwipeRight?.();
    } else if (dx <= -thresholdPx || (dx <= -28 && velocity >= velocityThreshold)) {
      if (allowLeft) onSwipeLeft?.();
    }
  }, [allowLeft, allowRight, onSwipeLeft, onSwipeRight, reset, thresholdPx, velocityThreshold]);

  return {
    dragOffsetX,
    handlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel: reset,
    },
  };
}

export interface LongPressPosition<T> {
  x: number;
  y: number;
  target: HTMLElement;
  item: T;
}

/**
 * Provides conflict-free 440ms mobile press-and-hold handlers for context menus,
 * cancelling cleanly on scroll and suppressing the trailing click when triggered.
 */
export function useTouchLongPress<T>(
  onTrigger: (payload: LongPressPosition<T>) => void,
  delayMs = 440,
) {
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<{x: number; y: number} | null>(null);
  const firedAtRef = useRef(0);

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startRef.current = null;
  }, []);

  const getHandlers = useCallback(
    (item: T) => ({
      onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
        if (e.touches.length !== 1) return;
        const touch = e.touches[0];
        const target = e.currentTarget;
        const x = touch.clientX;
        const y = touch.clientY;
        clear();
        startRef.current = {x, y};
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          firedAtRef.current = Date.now();
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            try {
              navigator.vibrate(10);
            } catch {
              // Ignore unsupported vibration permission
            }
          }
          onTrigger({x, y, target, item});
        }, delayMs);
      },
      onTouchMove: (e: React.TouchEvent<HTMLElement>) => {
        if (!startRef.current || e.touches.length !== 1) return;
        const touch = e.touches[0];
        const dx = Math.abs(touch.clientX - startRef.current.x);
        const dy = Math.abs(touch.clientY - startRef.current.y);
        if (dx > 10 || dy > 10) {
          clear();
        }
      },
      onTouchEnd: clear,
      onTouchCancel: clear,
    }),
    [clear, delayMs, onTrigger],
  );

  const consumeRecentLongPress = useCallback(() => {
    if (Date.now() - firedAtRef.current < 450) {
      firedAtRef.current = 0;
      return true;
    }
    return false;
  }, []);

  return {
    getHandlers,
    consumeRecentLongPress,
    cancel: clear,
  };
}
