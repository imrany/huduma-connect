import {Film, Image as ImageIcon, ImageOff, Loader2, VideoOff} from 'lucide-react';
import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  claimMediaPlayback,
  readPreferredMediaStreamMb,
  registerMediaElement,
  releaseMediaPlayback,
  streamAssetInChunks,
  withStreamChunkParam,
} from '../lib/mediaPlaybackManager.ts';
import {cn} from '../lib/utils.ts';

export interface MediaImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
  wrapperClassName?: string;
  placeholderClassName?: string;
  placeholderContent?: React.ReactNode;
  fallback?: React.ReactNode;
  /** Applied to wrapper while image is still loading (e.g. min dimensions for unsized single photos) */
  loadingWrapperClassName?: string;
  /** Preset streaming chunk size in MB when loading large images via Range bursts. */
  streamMb?: number;
  /** Known byte length of the image; when larger than `streamMb`, streams in sequential Range chunks. */
  sizeBytes?: number | null;
  /** Defers network fetch until near the viewport. */
  lazy?: boolean;
}

/**
 * Optimized image wrapper featuring:
 * - Viewport-aware lazy activation (`lazy` + native `loading="lazy"` + `decoding="async"`)
 * - Bounded MB Range chunk streaming for oversized images (`sizeBytes > streamMb`)
 * - Graceful error fallback without layout thrash
 */
export const MediaImage: React.FC<MediaImageProps> = ({
  src,
  alt = '',
  className,
  wrapperClassName,
  placeholderClassName,
  placeholderContent,
  fallback,
  loadingWrapperClassName,
  loading = 'lazy',
  decoding = 'async',
  streamMb,
  sizeBytes,
  lazy,
  onLoad,
  onError,
  ...rest
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const shouldLazyLoad = lazy ?? loading !== 'eager';
  const [isActivated, setIsActivated] = useState<boolean>(() => !shouldLazyLoad);

  const effectiveStreamMb = readPreferredMediaStreamMb(streamMb);
  const streamChunkBytes = Math.round(effectiveStreamMb * 1024 * 1024);
  const shouldChunkLargeImage = Boolean(
    src &&
      /\/api\/uploads\//.test(src) &&
      typeof sizeBytes === 'number' &&
      sizeBytes > streamChunkBytes,
  );

  const [chunkObjectUrl, setChunkObjectUrl] = useState<string | null>(null);
  const [chunkProgress, setChunkProgress] = useState<number | null>(null);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(src ? 'loading' : 'error');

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
      {rootMargin: '420px 0px', threshold: 0.01},
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [shouldLazyLoad, isActivated, src]);

  useEffect(() => {
    if (!src || !isActivated || !shouldChunkLargeImage) {
      setChunkObjectUrl(null);
      setChunkProgress(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    const controller = new AbortController();
    setStatus('loading');
    setChunkProgress(0);

    void streamAssetInChunks(src, {
      streamMb: effectiveStreamMb,
      signal: controller.signal,
      onProgress: (loaded, total) => {
        if (cancelled) return;
        const denom = total || sizeBytes || 0;
        if (denom > 0) {
          setChunkProgress(Math.min(100, Math.round((loaded / denom) * 100)));
        }
      },
    })
      .then(({blob}) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setChunkObjectUrl(createdUrl);
        setChunkProgress(100);
      })
      .catch((err) => {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) return;
        setStatus('error');
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [src, isActivated, shouldChunkLargeImage, effectiveStreamMb, sizeBytes]);

  const effectiveImgSrc = useMemo(() => {
    if (!src || !isActivated) return undefined;
    if (shouldChunkLargeImage) {
      return chunkObjectUrl ?? undefined;
    }
    return src;
  }, [src, isActivated, shouldChunkLargeImage, chunkObjectUrl]);

  useLayoutEffect(() => {
    if (!src) {
      setStatus('error');
      return;
    }
    if (!effectiveImgSrc) {
      setStatus('loading');
      return;
    }
    const el = imgRef.current;
    if (el && el.complete) {
      setStatus(el.naturalWidth > 0 ? 'loaded' : 'error');
    } else {
      setStatus('loading');
    }
  }, [src, effectiveImgSrc]);

  useEffect(() => {
    if (!effectiveImgSrc) return;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setStatus('loaded');
    }
  }, [effectiveImgSrc]);

  if (!src || status === 'error') {
    if (fallback !== undefined) {
      return <>{fallback}</>;
    }
    return (
      <div
        role="img"
        aria-label={alt || 'Image unavailable'}
        className={cn(
          'flex items-center justify-center bg-neutral-100 text-neutral-400 dark:bg-neutral-900 dark:text-neutral-500',
          wrapperClassName,
        )}
      >
        <ImageOff className="h-5 w-5" aria-hidden />
      </div>
    );
  }

  const isLoading = status === 'loading';

  return (
    <div
      ref={containerRef}
      aria-busy={isLoading || undefined}
      className={cn(
        'relative isolate overflow-hidden',
        wrapperClassName,
        isLoading && loadingWrapperClassName,
      )}
    >
      {isLoading && (
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-center gap-1 bg-neutral-200/75 text-neutral-400 dark:bg-neutral-800/80 dark:text-neutral-500',
            placeholderClassName,
          )}
        >
          {placeholderContent ?? <ImageIcon className="h-5 w-5 opacity-75" />}
          {chunkProgress !== null && (
            <span className="font-mono text-[10px] font-medium tabular-nums text-neutral-500 dark:text-neutral-300">
              {chunkProgress}%
            </span>
          )}
        </div>
      )}
      <img
        ref={imgRef}
        src={effectiveImgSrc}
        alt={alt}
        loading={loading}
        decoding={decoding}
        onLoad={(e) => {
          if (!effectiveImgSrc) return;
          setStatus('loaded');
          onLoad?.(e);
        }}
        onError={(e) => {
          if (!effectiveImgSrc) return;
          setStatus('error');
          onError?.(e);
        }}
        className={cn(
          'relative z-[1] transition-opacity duration-200',
          isLoading ? 'opacity-0' : 'opacity-100',
          className,
        )}
        {...rest}
      />
    </div>
  );
};

export interface MediaVideoProps
  extends Omit<React.VideoHTMLAttributes<HTMLVideoElement>, 'src'> {
  src?: string | null;
  wrapperClassName?: string;
  compact?: boolean;
  /** Preset streaming buffer burst size in MB for signed `/api/uploads/` streams. */
  streamMb?: number;
  /** Defers attaching `src` and reading metadata until near the viewport. Defaults to true when non-compact. */
  lazy?: boolean;
}

/**
 * Optimized video player wrapper featuring:
 * - Viewport-aware lazy metadata loading (avoids connection stampedes on long chat threads)
 * - Bounded MB byte-range streaming (`streamMb` preset)
 * - Single-active playback coordination (starting one pauses any other playing video/music/voice note)
 * - Instant interactive readiness on metadata arrival plus non-blocking buffering indicator
 */
export const MediaVideo: React.FC<MediaVideoProps> = ({
  src,
  className,
  wrapperClassName,
  compact = false,
  streamMb,
  lazy,
  preload = 'metadata',
  autoPlay,
  onLoadedData,
  onCanPlay,
  onLoadedMetadata,
  onPlay,
  onPause,
  onEnded,
  onWaiting,
  onPlaying,
  onSeeked,
  onError,
  ...rest
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const shouldLazyLoad = lazy ?? (!compact && !autoPlay);
  const [isActivated, setIsActivated] = useState<boolean>(() => !shouldLazyLoad);

  const effectiveStreamMb = readPreferredMediaStreamMb(streamMb);
  const resolvedSrc = useMemo(
    () => (src ? withStreamChunkParam(src, effectiveStreamMb) : ''),
    [src, effectiveStreamMb],
  );

  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(() =>
    !src ? 'error' : !shouldLazyLoad ? 'loading' : 'idle',
  );
  const [isBuffering, setIsBuffering] = useState(false);

  // Defer attaching video stream until near viewport so scrollback videos never flood connections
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

  // Register video element in global single-active coordinator
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    return registerMediaElement(el);
  }, []);

  useLayoutEffect(() => {
    setIsBuffering(false);
    if (!resolvedSrc) {
      setStatus('error');
      return;
    }
    if (!isActivated) {
      setStatus('idle');
      return;
    }
    const el = videoRef.current;
    if (el && el.readyState >= 1) {
      setStatus('ready');
    } else {
      setStatus('loading');
    }
  }, [resolvedSrc, isActivated]);

  if (!resolvedSrc || status === 'error') {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-1.5 bg-neutral-900 text-neutral-400',
          compact ? 'h-14 w-full' : 'min-h-[160px] w-full px-4 py-8',
          wrapperClassName,
        )}
      >
        <VideoOff className={compact ? 'h-4 w-4' : 'h-6 w-6'} aria-hidden />
        {!compact && <span className="text-xs font-medium">Video unavailable</span>}
      </div>
    );
  }

  const isWaitingMetadata = status === 'idle' || status === 'loading';

  return (
    <div
      ref={containerRef}
      aria-busy={status === 'loading' || isBuffering || undefined}
      onPointerDown={() => {
        if (!isActivated) setIsActivated(true);
      }}
      className={cn(
        'relative overflow-hidden bg-neutral-950',
        isWaitingMetadata && !compact && 'min-h-[180px]',
        wrapperClassName,
      )}
    >
      {isWaitingMetadata && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-1.5 bg-neutral-900/95 text-neutral-300"
        >
          {compact ? (
            <Film className="h-4 w-4 text-neutral-400" />
          ) : (
            <>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10">
                {status === 'loading' ? (
                  <Loader2 className="h-5 w-5 animate-spin text-white" />
                ) : (
                  <Film className="h-5 w-5 text-neutral-300" />
                )}
              </div>
              <span className="text-[11px] font-medium text-neutral-300">
                {status === 'loading' ? 'Preparing stream…' : 'Scroll to load video'}
              </span>
            </>
          )}
        </div>
      )}

      {!isWaitingMetadata && isBuffering && !compact && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 top-2.5 z-10 inline-flex items-center gap-1.5 rounded-md bg-black/70 px-2 py-1 text-[10px] font-medium text-white backdrop-blur-xs"
        >
          <Loader2 className="h-3 w-3 animate-spin" />
          <span>Buffering…</span>
        </div>
      )}

      <video
        ref={videoRef}
        src={isActivated ? resolvedSrc : undefined}
        preload={isActivated ? preload : 'none'}
        autoPlay={autoPlay}
        onLoadedMetadata={(e) => {
          setStatus('ready');
          onLoadedMetadata?.(e);
        }}
        onLoadedData={(e) => {
          setStatus('ready');
          setIsBuffering(false);
          onLoadedData?.(e);
        }}
        onCanPlay={(e) => {
          setStatus('ready');
          setIsBuffering(false);
          onCanPlay?.(e);
        }}
        onPlay={(e) => {
          claimMediaPlayback(e.currentTarget);
          onPlay?.(e);
        }}
        onPlaying={(e) => {
          setIsBuffering(false);
          onPlaying?.(e);
        }}
        onPause={(e) => {
          setIsBuffering(false);
          releaseMediaPlayback(e.currentTarget);
          onPause?.(e);
        }}
        onEnded={(e) => {
          setIsBuffering(false);
          releaseMediaPlayback(e.currentTarget);
          onEnded?.(e);
        }}
        onWaiting={(e) => {
          if (!e.currentTarget.paused) {
            setIsBuffering(true);
          }
          onWaiting?.(e);
        }}
        onSeeked={(e) => {
          setIsBuffering(false);
          onSeeked?.(e);
        }}
        onError={(e) => {
          if (!isActivated) return;
          setIsBuffering(false);
          releaseMediaPlayback(e.currentTarget);
          setStatus('error');
          onError?.(e);
        }}
        className={cn(
          'transition-opacity duration-150',
          isWaitingMetadata ? 'opacity-0' : 'opacity-100',
          className,
        )}
        {...rest}
      />
    </div>
  );
};
