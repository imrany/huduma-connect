import React from 'react';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

export const IconButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {label: string; active?: boolean}
> = ({label, active, className = '', children, ...rest}) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    aria-pressed={active}
    {...rest}
    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition ${FOCUS_RING} ${
      active
        ? 'bg-neutral-200 text-black dark:bg-neutral-800 dark:text-white'
        : 'text-neutral-500 hover:bg-neutral-200/70 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white'
    } ${className}`}
  >
    {children}
  </button>
);
