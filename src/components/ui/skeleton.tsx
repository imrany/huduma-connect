import React from 'react';
import {cn} from '../../lib/utils.ts';

/**
 * Low-contrast, theme-adaptive skeleton block used in place of "Loading…" text.
 * Automatically honors prefers-reduced-motion via global CSS rules.
 */
export const Skeleton: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => (
  <div
    aria-hidden="true"
    className={cn(
      'animate-pulse rounded-md bg-neutral-200/80 dark:bg-neutral-800/80',
      className,
    )}
    {...props}
  />
);

/** Stacked skeleton rows matching avatar + title/subtitle + action lists. */
export const SkeletonList: React.FC<{
  rows?: number;
  withAvatar?: boolean;
  withAction?: boolean;
  bordered?: boolean;
  label?: string;
  className?: string;
}> = ({
  rows = 3,
  withAvatar = true,
  withAction = true,
  bordered = true,
  label = 'Loading list',
  className,
}) => (
  <div
    role="status"
    aria-busy="true"
    aria-label={label}
    className={cn(
      'divide-y divide-neutral-200/80 dark:divide-neutral-800/80',
      bordered && 'overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800',
      className,
    )}
  >
    <span className="sr-only">{label}</span>
    {Array.from({length: rows}).map((_, idx) => (
      <div key={idx} className="flex items-center justify-between gap-3 px-3.5 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {withAvatar && <Skeleton className="h-9 w-9 shrink-0 rounded-full" />}
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className={cn('h-3.5', idx % 2 === 0 ? 'w-40 max-w-[60%]' : 'w-32 max-w-[50%]')} />
            <Skeleton className={cn('h-2.5', idx % 2 === 0 ? 'w-56 max-w-[80%]' : 'w-44 max-w-[70%]')} />
          </div>
        </div>
        {withAction && <Skeleton className="h-7 w-16 shrink-0 rounded-md" />}
      </div>
    ))}
  </div>
);

/** Skeleton matching admin data tables and hairline record lists. */
export const SkeletonTable: React.FC<{
  rows?: number;
  columns?: number;
  label?: string;
  className?: string;
}> = ({rows = 5, columns = 4, label = 'Loading records', className}) => (
  <div
    role="status"
    aria-busy="true"
    aria-label={label}
    className={cn('w-full divide-y divide-neutral-200/80 dark:divide-neutral-800/80', className)}
  >
    <span className="sr-only">{label}</span>
    {Array.from({length: rows}).map((_, rowIdx) => (
      <div key={rowIdx} className="flex items-center justify-between gap-4 px-3 py-3.5">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className={cn('h-3.5', rowIdx % 3 === 0 ? 'w-44 max-w-[55%]' : rowIdx % 3 === 1 ? 'w-36 max-w-[48%]' : 'w-52 max-w-[62%]')} />
            <Skeleton className={cn('h-2.5', rowIdx % 2 === 0 ? 'w-60 max-w-[75%]' : 'w-40 max-w-[60%]')} />
          </div>
        </div>
        {columns > 2 && (
          <div className="hidden items-center gap-6 sm:flex">
            {Array.from({length: Math.max(0, columns - 2)}).map((__, colIdx) => (
              <Skeleton key={colIdx} className="h-3 w-20" />
            ))}
          </div>
        )}
        <Skeleton className="h-7 w-16 shrink-0 rounded-md" />
      </div>
    ))}
  </div>
);

/** Skeleton matching stacked settings/configuration form pages. */
export const SkeletonFormSections: React.FC<{
  sections?: number;
  fieldsPerSection?: number;
  label?: string;
  className?: string;
}> = ({
  sections = 3,
  fieldsPerSection = 3,
  label = 'Loading form',
  className,
}) => (
  <div
    role="status"
    aria-busy="true"
    aria-label={label}
    className={cn('divide-y divide-neutral-200 dark:divide-neutral-800', className)}
  >
    <span className="sr-only">{label}</span>
    {Array.from({length: sections}).map((_, sIdx) => (
      <div
        key={sIdx}
        className="grid gap-6 py-7 first:pt-2 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-10"
      >
        <div className="space-y-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
        </div>
        <div className="space-y-4">
          {Array.from({length: fieldsPerSection}).map((__, fIdx) => (
            <div key={fIdx} className="space-y-2">
              <Skeleton className="h-3 w-28" />
              <Skeleton className={cn('w-full rounded-lg', fIdx === fieldsPerSection - 1 && sIdx === 0 ? 'h-20' : 'h-9')} />
            </div>
          ))}
        </div>
      </div>
    ))}
  </div>
);

/** Skeleton matching centered detail/confirmation cards (e.g., delete/edit partner or campaign). */
export const SkeletonDetailCard: React.FC<{
  label?: string;
  className?: string;
}> = ({label = 'Loading details', className}) => (
  <div
    role="status"
    aria-busy="true"
    aria-label={label}
    className={cn(
      'space-y-5 rounded-xl border border-neutral-200 bg-white p-5 sm:p-6 dark:border-neutral-800 dark:bg-neutral-950',
      className,
    )}
  >
    <span className="sr-only">{label}</span>
    <div className="flex items-center gap-3.5">
      <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-48 max-w-[65%]" />
        <Skeleton className="h-3 w-64 max-w-[85%]" />
      </div>
    </div>
    <div className="space-y-3 border-t border-neutral-100 pt-4 dark:border-neutral-800">
      <Skeleton className="h-3.5 w-full" />
      <Skeleton className="h-3.5 w-5/6" />
      <Skeleton className="h-3.5 w-2/3" />
    </div>
    <div className="flex justify-end gap-2 pt-2">
      <Skeleton className="h-9 w-20 rounded-lg" />
      <Skeleton className="h-9 w-28 rounded-lg" />
    </div>
  </div>
);
