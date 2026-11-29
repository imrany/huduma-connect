import {AnimatePresence, motion} from 'motion/react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {cn} from '../../lib/utils.ts';

interface DropdownMenuProps {
  trigger: (props: {open: boolean; toggle: () => void}) => React.ReactNode;
  children: (props: {close: () => void}) => React.ReactNode;
  align?: 'left' | 'right';
  menuClassName?: string;
  label?: string;
}

export const DropdownMenu: React.FC<DropdownMenuProps> = ({
  trigger,
  children,
  align = 'right',
  menuClassName,
  label = 'Menu',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((prev) => !prev), []);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      {trigger({open, toggle})}

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label={label}
            initial={{opacity: 0, y: -4, scale: 0.98}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={{opacity: 0, y: -4, scale: 0.98}}
            transition={{duration: 0.14, ease: [0.16, 1, 0.3, 1]}}
            className={cn(
              'absolute z-50 mt-2 min-w-[230px] overflow-hidden rounded-xl border border-neutral-200 bg-white py-1.5 shadow-lg dark:border-neutral-800 dark:bg-neutral-900',
              align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left',
              menuClassName,
            )}
          >
            {children({close})}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

interface DropdownMenuItemProps {
  onClick: () => void;
  icon?: React.ReactNode;
  children: React.ReactNode;
  description?: string;
  active?: boolean;
  danger?: boolean;
  trailing?: React.ReactNode;
}

export const DropdownMenuItem: React.FC<DropdownMenuItemProps> = ({
  onClick,
  icon,
  children,
  description,
  active = false,
  danger = false,
  trailing,
}) => (
  <button
    type="button"
    role="menuitem"
    onClick={onClick}
    className={cn(
      'flex w-full items-start justify-between gap-3 px-3.5 py-2 text-left transition-colors focus:outline-none focus-visible:bg-neutral-100 dark:focus-visible:bg-neutral-800',
      danger
        ? 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50'
        : active
          ? 'bg-neutral-100 font-semibold text-black dark:bg-neutral-800 dark:text-white'
          : 'text-neutral-700 hover:bg-neutral-50 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-800/70 dark:hover:text-white',
    )}
  >
    <span className="flex min-w-0 items-start gap-2.5">
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <span className="min-w-0">
        <span className="block truncate text-xs font-medium">{children}</span>
        {description && (
          <span className="mt-0.5 block text-[11px] font-normal leading-snug text-neutral-500 dark:text-neutral-400">
            {description}
          </span>
        )}
      </span>
    </span>
    {trailing && <span className="shrink-0">{trailing}</span>}
  </button>
);

export const DropdownMenuLabel: React.FC<{children: React.ReactNode}> = ({children}) => (
  <div className="px-3.5 py-1.5 text-[11px] font-semibold text-neutral-400 dark:text-neutral-500">{children}</div>
);

export const DropdownMenuSeparator: React.FC = () => (
  <div className="my-1 border-t border-neutral-100 dark:border-neutral-800" role="separator" />
);
