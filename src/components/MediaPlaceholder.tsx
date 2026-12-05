import {Film, Image as ImageIcon, ImageOff, Loader2, VideoOff} from 'lucide-react';
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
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
}

/**
 * Image wrapper that displays an animated placeholder while loading (checking cache synchronously
 * to avoid flicker on cached assets) and a graceful fallback if the image fails to load.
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
  onLoad,
  onError,
  ...rest
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(src ? 'loading' : 'error');

  useLayoutEffect(() => {
    if (!src) {
      setStatus('error');
      return;
    }
    const el = imgRef.current;
    if (el && el.complete) {
      setStatus(el.naturalWidth > 0 ? 'loaded' : 'error');
    } else {
      setStatus('loading');
    }
  }, [src]);

  useEffect(() => {
    if (!src) return;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setStatus('loaded');
    }
  }, [src]);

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
            'pointer-events-none absolute inset-0 z-0 flex items-center justify-center bg-neutral-200/80 text-neutral-400 animate-pulse dark:bg-neutral-800/85 dark:text-neutral-500',
            placeholderClassName,
          )}
        >
          {placeholderContent ?? <ImageIcon className="h-5 w-5 opacity-75" />}
        </div>
      )}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        onLoad={(e) => {
          setStatus('loaded');
          onLoad?.(e);
        }}
        onError={(e) => {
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
}

/**
 * Video player wrapper that displays an atmospheric buffering/metadata placeholder until the
 * first frame or playable state is ready, plus an error state if playback fails.
 */
export const MediaVideo: React.FC<MediaVideoProps> = ({
  src,
  className,
  wrapperClassName,
  compact = false,
  onLoadedData,
  onCanPlay,
  onLoadedMetadata,
  onError,
  ...rest
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(src ? 'loading' : 'error');

  useLayoutEffect(() => {
    if (!src) {
      setStatus('error');
      return;
    }
    const el = videoRef.current;
    if (el && el.readyState >= 2) {
      setStatus('ready');
    } else {
      setStatus('loading');
    }
  }, [src]);

  if (!src || status === 'error') {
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

  const isLoading = status === 'loading';

  return (
    <div
      aria-busy={isLoading || undefined}
      className={cn(
        'relative overflow-hidden bg-neutral-950',
        isLoading && !compact && 'min-h-[180px]',
        wrapperClassName,
      )}
    >
      {isLoading && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-1.5 bg-neutral-900/95 text-neutral-300 animate-pulse"
        >
          {compact ? (
            <Film className="h-4 w-4 text-neutral-400" />
          ) : (
            <>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10">
                <Loader2 className="h-5 w-5 animate-spin text-white" />
              </div>
              <span className="text-[11px] font-medium text-neutral-300">Loading video…</span>
            </>
          )}
        </div>
      )}
      <video
        ref={videoRef}
        src={src}
        onLoadedMetadata={(e) => {
          if (compact && e.currentTarget.readyState >= 1) {
            setStatus('ready');
          }
          onLoadedMetadata?.(e);
        }}
        onLoadedData={(e) => {
          setStatus('ready');
          onLoadedData?.(e);
        }}
        onCanPlay={(e) => {
          setStatus('ready');
          onCanPlay?.(e);
        }}
        onError={(e) => {
          setStatus('error');
          onError?.(e);
        }}
        className={cn(
          'transition-opacity duration-200',
          isLoading ? 'opacity-0' : 'opacity-100',
          className,
        )}
        {...rest}
      />
    </div>
  );
};
