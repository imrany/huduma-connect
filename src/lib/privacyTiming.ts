import {useEffect, useState} from 'react';

/**
 * Shared clock hook that ticks periodically while enabled and refreshes
 * immediately when the browser tab regains focus/visibility.
 */
export function usePrivacyClock(enabled = true, intervalMs = 15_000): number {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    setNowMs(Date.now());

    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);

    const refresh = () => setNowMs(Date.now());
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [enabled, intervalMs]);

  return nowMs;
}

export interface CountdownSummary {
  targetMs: number;
  remainingMs: number;
  isExpired: boolean;
  compactLabel: string;
  clockLabel: string;
}

export function formatRemainingCountdown(
  targetIso: string | number | null | undefined,
  nowMs: number,
): CountdownSummary | null {
  if (targetIso === null || targetIso === undefined || targetIso === '') return null;
  const targetMs = typeof targetIso === 'number' ? targetIso : new Date(targetIso).getTime();
  if (!Number.isFinite(targetMs)) return null;

  const remainingMs = Math.max(0, targetMs - nowMs);
  const isExpired = targetMs <= nowMs;
  const clockLabel = new Date(targetMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (isExpired) {
    return {
      targetMs,
      remainingMs: 0,
      isExpired: true,
      compactLabel: 'Expired',
      clockLabel,
    };
  }

  const totalMinutes = Math.ceil(remainingMs / 60_000);
  let compactLabel: string;
  if (remainingMs < 60_000) {
    compactLabel = '<1m left';
  } else if (totalMinutes < 60) {
    compactLabel = `${totalMinutes}m left`;
  } else {
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    compactLabel = mins > 0 ? `${hours}h ${mins}m left` : `${hours}h left`;
  }

  return {
    targetMs,
    remainingMs,
    isExpired: false,
    compactLabel,
    clockLabel,
  };
}
