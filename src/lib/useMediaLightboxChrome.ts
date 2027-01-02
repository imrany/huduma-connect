import {useCallback, useEffect, useRef, useState} from 'react';

const TOP_REVEAL_THRESHOLD_PX = 72;
const TOP_HIDE_THRESHOLD_PX = 96;
const HIDE_DELAY_MS = 180;

function supportsDesktopHover(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

/**
 * Controls hide/show state for expanded media viewer navbars.
 * - On desktop/laptop (hover + fine pointer): shows when cursor moves near the top edge
 *   and hides when cursor moves away from the top/bottom chrome bars.
 * - On touch devices: starts hidden and relies on explicit toggle button or tapping the media.
 */
export function useMediaLightboxChrome(active: boolean) {
  const [visible, setVisible] = useState(false);
  const hideTimerRef = useRef<number | null>(null);
  const pinnedOpenRef = useRef(false);
  const wasInsideTopZoneRef = useRef(false);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      if (!pinnedOpenRef.current) {
        setVisible(false);
      }
      hideTimerRef.current = null;
    }, HIDE_DELAY_MS);
  }, [clearHideTimer]);

  const show = useCallback(() => {
    clearHideTimer();
    setVisible(true);
  }, [clearHideTimer]);

  const hide = useCallback(() => {
    clearHideTimer();
    pinnedOpenRef.current = false;
    setVisible(false);
  }, [clearHideTimer]);

  const toggle = useCallback(() => {
    clearHideTimer();
    setVisible((prev) => !prev);
  }, [clearHideTimer]);

  const onChromePointerEnter = useCallback(() => {
    if (!supportsDesktopHover()) return;
    pinnedOpenRef.current = true;
    clearHideTimer();
    setVisible(true);
  }, [clearHideTimer]);

  const onChromePointerLeave = useCallback(() => {
    if (!supportsDesktopHover()) return;
    pinnedOpenRef.current = false;
  }, []);

  useEffect(() => {
    if (!active) {
      clearHideTimer();
      pinnedOpenRef.current = false;
      wasInsideTopZoneRef.current = false;
      setVisible(false);
      return;
    }

    // Start hidden on all devices (desktop/laptop and touch) so media fills the screen immediately.
    // On desktop/laptop, moving the cursor to the top reveals the navbar smoothly.
    // On touch devices, tapping the media or using the small corner button toggles it.
    const desktopHover = supportsDesktopHover();
    setVisible(false);
    pinnedOpenRef.current = false;
    wasInsideTopZoneRef.current = false;

    if (!desktopHover) return;

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      if (e.clientY <= TOP_REVEAL_THRESHOLD_PX) {
        wasInsideTopZoneRef.current = true;
        clearHideTimer();
        setVisible(true);
      } else if (e.clientY > TOP_HIDE_THRESHOLD_PX && !pinnedOpenRef.current) {
        wasInsideTopZoneRef.current = false;
        scheduleHide();
      }
    };

    const handleDocumentMouseLeave = () => {
      if (!pinnedOpenRef.current) {
        wasInsideTopZoneRef.current = false;
        scheduleHide();
      }
    };

    window.addEventListener('pointermove', handlePointerMove, {passive: true});
    document.documentElement.addEventListener('mouseleave', handleDocumentMouseLeave);

    return () => {
      clearHideTimer();
      window.removeEventListener('pointermove', handlePointerMove);
      document.documentElement.removeEventListener('mouseleave', handleDocumentMouseLeave);
    };
  }, [active, clearHideTimer, scheduleHide]);

  return {
    visible,
    show,
    hide,
    toggle,
    onChromePointerEnter,
    onChromePointerLeave,
  };
}
