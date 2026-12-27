import {Image as ImageIcon, Loader2} from 'lucide-react';
import {motion} from 'motion/react';
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {
  readPreferredMediaStreamMb,
  streamAssetInChunks,
} from '../../lib/mediaPlaybackManager.ts';
import {EASE_OUT_EXPO} from '../../lib/motion.ts';

export const LightboxStageImage: React.FC<{
  url: string;
  name: string;
  index: number;
  direction: number;
  prefersReducedMotion: boolean | null;
  streamMb?: number;
  sizeBytes?: number | null;
  onToggleChrome?: () => void;
  onMediaClick?: (e: React.MouseEvent<HTMLElement>) => void;
  onMediaDoubleClick?: (e: React.MouseEvent<HTMLElement>) => void;
}> = ({
  url,
  name,
  index,
  direction,
  prefersReducedMotion,
  streamMb,
  sizeBytes,
  onToggleChrome,
  onMediaClick,
  onMediaDoubleClick,
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const effectiveStreamMb = readPreferredMediaStreamMb(streamMb);
  const streamChunkBytes = Math.round(effectiveStreamMb * 1024 * 1024);
  const shouldChunk = Boolean(
    url &&
      /\/api\/uploads\//.test(url) &&
      typeof sizeBytes === 'number' &&
      sizeBytes > streamChunkBytes,
  );

  const [chunkUrl, setChunkUrl] = useState<string | null>(null);
  const [chunkProgress, setChunkProgress] = useState<number | null>(null);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');

  useEffect(() => {
    if (!shouldChunk) {
      setChunkUrl(null);
      setChunkProgress(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    const controller = new AbortController();
    setStatus('loading');
    setChunkProgress(0);

    void streamAssetInChunks(url, {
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
        setChunkUrl(createdUrl);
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
  }, [url, shouldChunk, effectiveStreamMb, sizeBytes]);

  const effectiveSrc = shouldChunk ? chunkUrl ?? undefined : url;

  useLayoutEffect(() => {
    if (!effectiveSrc) {
      setStatus('loading');
      return;
    }
    const el = imgRef.current;
    if (el && el.complete) {
      setStatus(el.naturalWidth > 0 ? 'loaded' : 'error');
    } else {
      setStatus('loading');
    }
  }, [effectiveSrc]);

  return (
    <div className="relative flex h-full w-full items-center justify-center">
      {status === 'loading' && (
        <div
          role="status"
          aria-busy="true"
          aria-live="polite"
          aria-label="Loading image"
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 p-8 text-neutral-300"
        >
          <span className="sr-only">Loading image</span>
          <div className="flex h-[52vh] w-[min(76vw,680px)] items-center justify-center rounded-xl bg-white/10 animate-pulse">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 backdrop-blur-sm">
              <Loader2 className="h-5 w-5 animate-spin text-white" aria-hidden />
            </div>
          </div>
          {chunkProgress !== null && (
            <span className="font-mono text-xs font-medium tabular-nums text-neutral-300">
              {chunkProgress}%
            </span>
          )}
        </div>
      )}
      {status === 'error' ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex flex-col items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-6 py-8 text-center text-neutral-300"
        >
          <ImageIcon className="h-7 w-7 text-neutral-400" />
          <p className="text-sm font-medium text-white">Unable to preview image</p>
          <p className="text-xs text-neutral-400">
            You can still download or open the original file above.
          </p>
        </div>
      ) : (
        <motion.img
          ref={imgRef}
          key={`${index}-${url}`}
          custom={direction}
          src={effectiveSrc}
          alt={name}
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          onClick={(e) => {
            if (onMediaClick) {
              onMediaClick(e);
              return;
            }
            e.stopPropagation();
            onToggleChrome?.();
          }}
          onDoubleClick={(e) => {
            if (onMediaDoubleClick) {
              onMediaDoubleClick(e);
            }
          }}
          onLoad={() => {
            if (effectiveSrc) setStatus('loaded');
          }}
          onError={() => {
            if (effectiveSrc) setStatus('error');
          }}
          initial={
            prefersReducedMotion
              ? {opacity: 0}
              : direction === 0
                ? {opacity: 0, scale: 0.92}
                : {opacity: 0, x: direction * 48, scale: 0.97}
          }
          animate={{opacity: status === 'loaded' ? 1 : 0, x: 0, scale: 1}}
          exit={
            prefersReducedMotion
              ? {opacity: 0}
              : {opacity: 0, x: (direction || 1) * -48, scale: 0.97}
          }
          transition={{duration: 0.2, ease: EASE_OUT_EXPO}}
          className={`max-h-full max-w-full select-none rounded-lg object-contain shadow-2xl ${
            onToggleChrome || onMediaClick ? 'cursor-pointer' : ''
          }`}
        />
      )}
    </div>
  );
};
