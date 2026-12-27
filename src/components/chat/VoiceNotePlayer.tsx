import {Loader2, Pause, Play, Trash2} from 'lucide-react';
import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  claimMediaPlayback,
  readPreferredMediaStreamMb,
  registerMediaElement,
  releaseMediaPlayback,
  withStreamChunkParam,
} from '../../lib/mediaPlaybackManager.ts';
import {Skeleton} from '../ui/skeleton.tsx';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

/**
 * Custom audio / music / voice-note player with WebM Infinity-duration resolution,
 * viewport-aware lazy metadata loading, preset MB Range streaming, seek, speed,
 * and single-active coordination across all chat audio, music, and video players.
 */
export const VoiceNotePlayer: React.FC<{
  src: string;
  name: string;
  accentColor?: string;
  durationHint?: number;
  compact?: boolean;
  streamMb?: number;
  lazy?: boolean;
  onDelete?: () => void;
}> = ({
  src,
  name,
  accentColor = '#DC2626',
  durationHint = 0,
  compact = false,
  streamMb,
  lazy,
  onDelete,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const probingDurationRef = useRef(false);

  const shouldLazyLoad = lazy ?? !compact;
  const [isActivated, setIsActivated] = useState<boolean>(() => !shouldLazyLoad);

  const effectiveStreamMb = readPreferredMediaStreamMb(streamMb);
  const resolvedSrc = useMemo(
    () => (src ? withStreamChunkParam(src, effectiveStreamMb) : ''),
    [src, effectiveStreamMb],
  );

  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(durationHint);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  useEffect(() => {
    if (!shouldLazyLoad) {
      setIsActivated(true);
      return;
    }
    if (isActivated) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setIsActivated(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.intersectionRatio > 0) {
            setIsActivated(true);
            observer.disconnect();
            break;
          }
        }
      },
      {rootMargin: '320px 0px', threshold: 0.01},
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [shouldLazyLoad, isActivated, resolvedSrc]);

  useLayoutEffect(() => {
    probingDurationRef.current = false;
    setPlaying(false);
    setProgress(0);
    setCurrentTime(0);
    setDuration(durationHint > 0 && Number.isFinite(durationHint) ? durationHint : 0);
    setPlaybackRate(1);
    setAudioError(null);
    const el = audioRef.current;
    setAudioLoading(isActivated && !(el && el.readyState >= 1));
  }, [resolvedSrc, durationHint, isActivated]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    return registerMediaElement(el);
  }, []);

  const fmt = (s: number) => {
    if (!Number.isFinite(s) || s <= 0) return '0:00';
    const total = Math.floor(s);
    const m = Math.floor(total / 60);
    const sec = total % 60;
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const resolvedDuration =
    Number.isFinite(duration) && duration > 0
      ? duration
      : durationHint > 0 && Number.isFinite(durationHint)
        ? durationHint
        : 0;

  const toggle = async () => {
    const el = audioRef.current;
    if (!el) return;
    setAudioError(null);
    if (!isActivated) {
      setIsActivated(true);
      setAudioLoading(true);
    }
    if (playing) {
      el.pause();
      return;
    }
    if (probingDurationRef.current) {
      probingDurationRef.current = false;
      try {
        el.currentTime = 0;
      } catch {
        // ignore seek reset error
      }
    }
    claimMediaPlayback(el);
    try {
      if (!el.getAttribute('src') && resolvedSrc) {
        el.src = resolvedSrc;
      }
      el.playbackRate = playbackRate;
      await el.play();
    } catch {
      setPlaying(false);
      setAudioLoading(false);
      setAudioError('Unable to play audio in this browser.');
    }
  };

  const cycleRate = () => {
    const next: 1 | 1.5 | 2 = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  const seekToRatio = (ratio: number) => {
    const el = audioRef.current;
    if (!el) return;
    const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : resolvedDuration;
    if (!Number.isFinite(d) || d <= 0) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    el.currentTime = clamped * d;
    setCurrentTime(el.currentTime);
    setProgress(clamped);
  };

  return (
    <div
      ref={containerRef}
      className={`${
        compact ? 'w-full max-w-xs' : 'mt-1.5 w-full max-w-xs'
      } flex items-center gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50 py-2 pl-2.5 pr-2.5 dark:border-neutral-800 dark:bg-neutral-900`}
    >
      <audio
        ref={audioRef}
        src={isActivated ? resolvedSrc : undefined}
        preload={isActivated ? 'metadata' : 'none'}
        onLoadedMetadata={(e) => {
          setAudioLoading(false);
          const el = e.currentTarget;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setDuration(el.duration);
          } else if (el.duration === Infinity) {
            // Recorded WebM/Opus streams omit duration headers until sought once to the end
            probingDurationRef.current = true;
            try {
              el.currentTime = 1e101;
            } catch {
              probingDurationRef.current = false;
            }
          }
        }}
        onCanPlay={() => setAudioLoading(false)}
        onDurationChange={(e) => {
          setAudioLoading(false);
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
          }
        }}
        onWaiting={(e) => {
          if (!e.currentTarget.paused) {
            setAudioLoading(true);
          }
        }}
        onPlaying={() => setAudioLoading(false)}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (probingDurationRef.current) {
            if (Number.isFinite(el.duration) && el.duration > 0) {
              probingDurationRef.current = false;
              setDuration(el.duration);
              try {
                el.currentTime = 0;
              } catch {
                // ignore
              }
              setCurrentTime(0);
              setProgress(0);
            }
            return;
          }
          const cur = el.currentTime;
          const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : resolvedDuration;
          if (Number.isFinite(el.duration) && el.duration > 0 && el.duration !== duration) {
            setDuration(el.duration);
          }
          setCurrentTime(cur);
          setProgress(d > 0 ? Math.min(1, cur / d) : 0);
        }}
        onEnded={(e) => {
          if (probingDurationRef.current) return;
          releaseMediaPlayback(e.currentTarget);
          setAudioLoading(false);
          setPlaying(false);
          setProgress(0);
          setCurrentTime(0);
        }}
        onPlay={(e) => {
          claimMediaPlayback(e.currentTarget);
          setAudioLoading(false);
          setPlaying(true);
        }}
        onPause={(e) => {
          releaseMediaPlayback(e.currentTarget);
          setAudioLoading(false);
          setPlaying(false);
        }}
        onError={(e) => {
          if (!isActivated) return;
          probingDurationRef.current = false;
          releaseMediaPlayback(e.currentTarget);
          setAudioLoading(false);
          setPlaying(false);
          setAudioError('Audio file could not be loaded.');
        }}
      />
      <button
        type="button"
        onClick={() => void toggle()}
        aria-label={playing ? `Pause ${name}` : audioLoading ? `Loading ${name}` : `Play ${name}`}
        style={{backgroundColor: accentColor}}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white transition hover:opacity-90 ${FOCUS_RING}`}
      >
        {audioLoading && !playing ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : playing ? (
          <Pause className="h-4 w-4 fill-current" />
        ) : (
          <Play className="h-4 w-4 translate-x-px fill-current" />
        )}
      </button>
      <div className="min-w-0 flex-1">
        {audioError ? (
          <div className="text-[11px] font-medium text-red-600 dark:text-red-400">
            {audioError}
          </div>
        ) : audioLoading && resolvedDuration <= 0 ? (
          <div className="flex h-4 items-center" aria-label="Loading audio track">
            <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-700" />
          </div>
        ) : (
          <div
            role="slider"
            tabIndex={0}
            aria-label={`Seek ${name}`}
            aria-valuemin={0}
            aria-valuemax={Math.round(resolvedDuration)}
            aria-valuenow={Math.round(currentTime)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                seekToRatio(progress + 0.1);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                seekToRatio(progress - 0.1);
              }
            }}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width > 0) {
                seekToRatio((e.clientX - rect.left) / rect.width);
              }
            }}
            className={`relative flex h-4 cursor-pointer items-center ${FOCUS_RING}`}
          >
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700">
              <div
                className="absolute left-0 top-0 h-full rounded-full transition-[width] duration-75"
                style={{width: `${progress * 100}%`, backgroundColor: accentColor}}
              />
            </div>
          </div>
        )}
        <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-neutral-500 tabular-nums dark:text-neutral-400">
          <span>
            {audioLoading && resolvedDuration <= 0 ? (
              <Skeleton className="inline-block h-2.5 w-12 align-middle" aria-label="Loading duration" />
            ) : (
              <>
                {fmt(currentTime)}
                {resolvedDuration > 0 ? ` / ${fmt(resolvedDuration)}` : ''}
              </>
            )}
          </span>
          <span className="truncate px-1 text-neutral-400 dark:text-neutral-500">{name}</span>
          <button
            type="button"
            onClick={cycleRate}
            title="Playback speed"
            className="shrink-0 rounded px-1 py-px font-mono text-[10px] font-semibold text-neutral-600 hover:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-800"
          >
            {playbackRate}×
          </button>
        </div>
      </div>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Remove ${name}`}
          className="shrink-0 rounded p-1 text-neutral-500 hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};
