import {motion} from 'motion/react';
import {Image as ImageIcon, Loader2} from 'lucide-react';
import React, {useLayoutEffect, useRef, useState} from 'react';
import {EASE_OUT_EXPO} from '../../lib/motion.ts';

export const LightboxStageImage: React.FC<{
  url: string;
  name: string;
  index: number;
  direction: number;
  prefersReducedMotion: boolean | null;
}> = ({url, name, index, direction, prefersReducedMotion}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');

  useLayoutEffect(() => {
    const el = imgRef.current;
    if (el && el.complete) {
      setStatus(el.naturalWidth > 0 ? 'loaded' : 'error');
    } else {
      setStatus('loading');
    }
  }, [url]);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="relative flex h-full w-full items-center justify-center"
    >
      {status === 'loading' && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-neutral-300"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 backdrop-blur-sm">
            <Loader2 className="h-6 w-6 animate-spin text-white" />
          </div>
          <span className="text-xs font-medium text-neutral-300">Loading image…</span>
        </div>
      )}
      {status === 'error' ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-6 py-8 text-center text-neutral-300">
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
          src={url}
          alt={name}
          referrerPolicy="no-referrer"
          onLoad={() => setStatus('loaded')}
          onError={() => setStatus('error')}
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
          className="max-h-full max-w-full select-none rounded-lg object-contain shadow-2xl"
        />
      )}
    </div>
  );
};
