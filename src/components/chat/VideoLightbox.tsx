import {
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Maximize2,
  Minimize2,
  RotateCw,
  X,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {claimMediaPlayback, releaseMediaPlayback} from '../../lib/mediaPlaybackManager.ts';
import {useMediaLightboxChrome} from '../../lib/useMediaLightboxChrome.ts';
import {useMediaViewerGestures} from '../../lib/useMediaViewerGestures.ts';
import {cn} from '../../lib/utils.ts';

export interface VideoLightboxItem {
  url: string;
  name?: string | null;
  size?: number | null;
  streamMb?: number | null;
  startTime?: number;
}

interface VideoLightboxProps {
  video: VideoLightboxItem | null;
  onClose: () => void;
  formatBytes?: (bytes: number) => string;
}

function defaultFormatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildStreamUrl(url: string, streamMb?: number | null): string {
  if (!url) return '';
  if (!streamMb || !url.includes('/api/uploads/')) return url;
  try {
    const u = new URL(url, window.location.origin);
    if (!u.searchParams.has('chunkMb')) {
      u.searchParams.set('chunkMb', String(streamMb));
    }
    return u.origin === window.location.origin ? `${u.pathname}${u.search}${u.hash}` : u.toString();
  } catch {
    return url;
  }
}

export const VideoLightbox: React.FC<VideoLightboxProps> = ({
  video,
  onClose,
  formatBytes = defaultFormatBytes,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [landscapeRotated, setLandscapeRotated] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [orientationLocked, setOrientationLocked] = useState(false);
  const chrome = useMediaLightboxChrome(Boolean(video));
  const controlsVisible = chrome.visible;

  const unlockOrientation = useCallback(() => {
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        unlock?: () => void;
      };
      orientation?.unlock?.();
    } catch {
      // Orientation API may be unsupported or blocked
    }
    setOrientationLocked(false);
  }, []);

  const exitFullscreenIfNeeded = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen exit failures
    }
  }, []);

  const handleClose = useCallback(() => {
    unlockOrientation();
    void exitFullscreenIfNeeded();
    setLandscapeRotated(false);
    if (videoRef.current) {
      releaseMediaPlayback(videoRef.current);
    }
    onClose();
  }, [exitFullscreenIfNeeded, onClose, unlockOrientation]);

  const gestures = useMediaViewerGestures({
    enabled: Boolean(video) && !landscapeRotated,
    resetKey: video?.url ?? null,
    allowZoom: false,
    allowHorizontalNav: false,
    allowDismiss: true,
    ignoreBottomPx: 64,
    onDismiss: handleClose,
    onSwipeUp: chrome.show,
  });

  const toggleLandscapeMode = useCallback(async () => {
    const next = !landscapeRotated;
    if (next) {
      // Try native fullscreen + landscape orientation lock first on capable mobile browsers.
      let locked = false;
      try {
        const el = containerRef.current;
        if (el && !document.fullscreenElement && el.requestFullscreen) {
          await el.requestFullscreen();
        }
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (mode: string) => Promise<void>;
        };
        if (orientation?.lock) {
          await orientation.lock('landscape');
          locked = true;
          setOrientationLocked(true);
        }
      } catch {
        locked = false;
      }
      // Always fall back to CSS landscape rotation when viewport is still portrait.
      const isPortrait =
        typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
      if (!locked && isPortrait) {
        setLandscapeRotated(true);
      } else if (locked) {
        setLandscapeRotated(false);
      } else {
        // Desktop / already landscape: toggle rotated view only on narrow portrait viewports.
        setLandscapeRotated(isPortrait ? true : false);
      }
    } else {
      unlockOrientation();
      setLandscapeRotated(false);
    }
  }, [landscapeRotated, unlockOrientation]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        unlockOrientation();
        await document.exitFullscreen();
      } else if (containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen permission errors
    }
  }, [unlockOrientation]);

  useEffect(() => {
    if (!video) return;
    setLandscapeRotated(false);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      } else if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        void toggleLandscapeMode();
      } else if (e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        void toggleFullscreen();
      }
    };

    const onFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active) {
        unlockOrientation();
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreenChange);

    // When a portrait phone opens the video fullscreen, auto-detect landscape CSS option availability.
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      unlockOrientation();
      if (videoRef.current) {
        releaseMediaPlayback(videoRef.current);
      }
    };
  }, [video, handleClose, toggleFullscreen, toggleLandscapeMode, unlockOrientation]);

  if (!video) return null;

  const streamSrc = buildStreamUrl(video.url, video.streamMb);
  const displayName = video.name || 'Video clip';
  const sizeLabel = video.size ? formatBytes(video.size) : '';

  const content = (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Video player: ${displayName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !gestures.shouldSuppressBackdropClick()) {
          handleClose();
        }
      }}
      style={
        gestures.dismissProgress > 0
          ? {backgroundColor: `rgba(0, 0, 0, ${Math.max(0.25, 0.95 - gestures.dismissProgress * 0.65)})`}
          : undefined
      }
      className="fixed inset-0 z-[120] flex flex-col bg-black/95 text-white backdrop-blur-xs select-none"
    >
      {/* Slim overlay top toolbar (hide / show) */}
      <div
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={chrome.onChromePointerEnter}
        onMouseLeave={chrome.onChromePointerLeave}
        className={cn(
          'absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 border-b border-white/10 bg-black/70 px-3 py-1.5 backdrop-blur-md transition-all duration-200',
          controlsVisible
            ? 'translate-y-0 opacity-100'
            : '-translate-y-full pointer-events-none opacity-0',
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold text-white">{displayName}</div>
          <div className="flex items-center gap-1.5 text-[10px] text-neutral-400">
            {sizeLabel && <span>{sizeLabel}</span>}
            {video.streamMb ? <span>{video.streamMb} MB stream</span> : null}
            {(landscapeRotated || orientationLocked) && (
              <span className="font-medium text-emerald-400">Landscape</span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => void toggleLandscapeMode()}
            title={landscapeRotated || orientationLocked ? 'Exit landscape view (R)' : 'Rotate to landscape view (R)'}
            aria-label={landscapeRotated || orientationLocked ? 'Exit landscape view' : 'Landscape view'}
            className={cn(
              'inline-flex h-7 w-7 items-center justify-center rounded-md border transition',
              landscapeRotated || orientationLocked
                ? 'border-emerald-500/60 bg-emerald-600/20 text-emerald-200 hover:bg-emerald-600/30'
                : 'border-white/15 bg-white/10 text-white hover:bg-white/20',
            )}
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            title={isFullscreen ? 'Exit fullscreen (F)' : 'Enter fullscreen (F)'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:bg-white/20"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>

          <a
            href={video.url}
            download={displayName}
            title="Download video"
            aria-label="Download video"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:bg-white/20"
          >
            <Download className="h-3.5 w-3.5" />
          </a>

          <a
            href={video.url}
            target="_blank"
            rel="noopener noreferrer"
            title="Open original video"
            aria-label="Open original video"
            className="hidden h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:bg-white/20 sm:inline-flex"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>

          <button
            type="button"
            onClick={chrome.hide}
            title="Hide controls bar"
            aria-label="Hide controls bar"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:bg-white/20"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close video player"
            title="Close (Esc)"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:border-red-500 hover:bg-red-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Compact show-navbar button when controls are hidden */}
      {!controlsVisible && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            chrome.show();
          }}
          title="Show controls bar"
          aria-label="Show controls bar"
          className="absolute right-2.5 top-2 z-30 inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/80"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      )}

      {/* Video stage */}
      <div
        className="relative flex flex-1 touch-pan-x items-center justify-center overflow-hidden p-1 sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget && !gestures.shouldSuppressBackdropClick()) {
            chrome.toggle();
          }
        }}
        {...gestures.handlers}
      >
        <div
          style={!landscapeRotated ? gestures.stageTransformStyle : undefined}
          className={cn(
            'relative flex items-center justify-center will-change-transform',
            landscapeRotated
              ? 'fixed left-1/2 top-1/2 h-[100dvw] w-[100dvh] -translate-x-1/2 -translate-y-1/2 rotate-90 bg-black p-2 transition-transform duration-300 ease-out'
              : 'max-h-full w-full max-w-6xl',
          )}
        >
          {landscapeRotated && controlsVisible && (
            <button
              type="button"
              onClick={() => void toggleLandscapeMode()}
              title="Exit rotated landscape view"
              aria-label="Exit rotated landscape view"
              className="absolute right-3 top-3 z-30 inline-flex h-7 items-center gap-1 rounded-md border border-white/20 bg-black/70 px-2 text-[11px] font-semibold text-white backdrop-blur-sm hover:bg-black"
            >
              <RotateCw className="h-3 w-3" />
              <span>Portrait</span>
            </button>
          )}
          <video
            ref={videoRef}
            src={streamSrc}
            controls
            autoPlay
            playsInline
            onLoadedMetadata={(e) => {
              if (video.startTime && Number.isFinite(video.startTime) && video.startTime > 0) {
                try {
                  e.currentTarget.currentTime = video.startTime;
                } catch {
                  // Ignore seek errors on unbuffered streams
                }
              }
            }}
            onPlay={(e) => claimMediaPlayback(e.currentTarget)}
            onPause={(e) => releaseMediaPlayback(e.currentTarget)}
            onEnded={(e) => releaseMediaPlayback(e.currentTarget)}
            className={cn(
              'rounded-md bg-black object-contain shadow-2xl',
              landscapeRotated
                ? 'h-full max-h-[calc(100dvw-1rem)] w-full max-w-[calc(100dvh-1rem)]'
                : 'max-h-[calc(100dvh-1rem)] w-full',
            )}
          />
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};
