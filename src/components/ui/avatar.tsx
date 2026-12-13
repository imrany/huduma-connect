import React, {useLayoutEffect, useRef, useState} from 'react';
import {cn} from '../../lib/utils.ts';

interface UserAvatarProps {
  name: string;
  color?: string;
  src?: string | null;
  size?: '3xs' | '2xs' | 'xs' | 'sm' | 'md' | 'lg';
  online?: boolean;
  className?: string;
}

const SIZE_MAP = {
  '3xs': 'h-4 w-4 text-[8px] leading-none',
  '2xs': 'h-5 w-5 text-[9px] leading-none',
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-9 w-9 text-xs',
  lg: 'h-12 w-12 text-sm',
};

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  color = '#DC2626',
  src,
  size = 'md',
  online,
  className,
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgState, setImgState] = useState<'loading' | 'loaded' | 'error'>(
    src ? 'loading' : 'error',
  );

  useLayoutEffect(() => {
    if (!src) {
      setImgState('error');
      return;
    }
    const el = imgRef.current;
    if (el && el.complete) {
      setImgState(el.naturalWidth > 0 ? 'loaded' : 'error');
    } else {
      setImgState('loading');
    }
  }, [src]);

  const initials = (name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const showImage = Boolean(src && imgState !== 'error');
  const isImgLoaded = showImage && imgState === 'loaded';
  const normalizedColor = (color || '').trim().toLowerCase();
  const isAdaptiveMono =
    normalizedColor === '#0a0a0a' ||
    normalizedColor === '#000000' ||
    normalizedColor === '#ffffff';

  return (
    <div className={cn('relative inline-flex shrink-0 items-center justify-center', className)}>
      <div
        style={{backgroundColor: isImgLoaded || isAdaptiveMono ? undefined : color}}
        className={cn(
          'relative aspect-square shrink-0 flex items-center justify-center overflow-hidden rounded-full font-bold',
          !isImgLoaded && isAdaptiveMono
            ? 'bg-[#0A0A0A] text-white dark:bg-white dark:text-neutral-950'
            : 'text-white',
          showImage && 'border border-neutral-200 dark:border-neutral-700',
          isImgLoaded && 'bg-neutral-100 dark:bg-neutral-800',
          SIZE_MAP[size],
        )}
      >
        {!isImgLoaded && (
          <span
            aria-hidden={showImage}
            className={cn(
              'flex h-full w-full items-center justify-center select-none',
              showImage && 'animate-pulse',
            )}
          >
            {initials || 'U'}
          </span>
        )}
        {showImage && (
          <img
            ref={imgRef}
            src={src!}
            alt={name}
            onLoad={() => setImgState('loaded')}
            onError={() => setImgState('error')}
            className={cn(
              'absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-200',
              isImgLoaded ? 'opacity-100' : 'opacity-0',
            )}
          />
        )}
      </div>
      {typeof online === 'boolean' && (
        <span
          className={cn(
            'absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-neutral-950',
            online ? 'bg-emerald-500' : 'bg-neutral-300 dark:bg-neutral-600',
          )}
        />
      )}
    </div>
  );
};
