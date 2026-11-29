import React, {useEffect, useState} from 'react';
import {cn} from '../../lib/utils.ts';

interface UserAvatarProps {
  name: string;
  color?: string;
  src?: string | null;
  size?: '2xs' | 'xs' | 'sm' | 'md' | 'lg';
  online?: boolean;
  className?: string;
}

const SIZE_MAP = {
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
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const initials = (name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const showImage = Boolean(src && !imgError);

  return (
    <div className={cn('relative inline-flex shrink-0', className)}>
      <div
        style={{backgroundColor: showImage ? undefined : color}}
        className={cn(
          'flex items-center justify-center overflow-hidden rounded-full font-bold text-white',
          showImage && 'border border-neutral-200 bg-neutral-100',
          SIZE_MAP[size],
        )}
      >
        {showImage ? (
          <img
            src={src!}
            alt={name}
            onError={() => setImgError(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          initials || 'U'
        )}
      </div>
      {typeof online === 'boolean' && (
        <span
          className={cn(
            'absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white',
            online ? 'bg-emerald-500' : 'bg-neutral-300',
          )}
        />
      )}
    </div>
  );
};
