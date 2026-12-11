import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {cn} from '../../lib/utils.ts';

interface DropdownMenuProps {
  trigger: (props: {open: boolean; toggle: () => void}) => React.ReactNode;
  children: (props: {close: () => void}) => React.ReactNode;
  align?: 'left' | 'right';
  side?: 'bottom' | 'top';
  menuClassName?: string;
  wrapperClassName?: string;
  label?: string;
}

export const DropdownMenu: React.FC<DropdownMenuProps> = ({
  trigger,
  children,
  align = 'right',
  side = 'bottom',
  menuClassName,
  wrapperClassName,
  label = 'Menu',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const restoreTriggerFocus = useCallback(() => {
    const triggerEl = containerRef.current?.querySelector<HTMLElement>(
      'button, [href], [tabindex]:not([tabindex="-1"])',
    );
    window.requestAnimationFrame(() => triggerEl?.focus({preventScroll: true}));
  }, []);

  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((prev) => !prev), []);

  useEffect(() => {
    if (!open) return;

    const rafId = window.requestAnimationFrame(() => {
      menuRef.current
        ?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')
        ?.focus({preventScroll: true});
    });

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        restoreTriggerFocus();
        return;
      }
      if (event.key === 'Tab') {
        setOpen(false);
        return;
      }
      const items = Array.from(
        menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [],
      );
      if (items.length === 0) return;

      if (event.key === 'Home') {
        event.preventDefault();
        items[0].focus();
        return;
      }
      if (event.key === 'End') {
        event.preventDefault();
        items[items.length - 1].focus();
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      const idx = items.indexOf(document.activeElement as HTMLElement);
      const next =
        event.key === 'ArrowDown' ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length;
      items[next].focus();
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, restoreTriggerFocus]);

  const originClass =
    side === 'top'
      ? align === 'right'
        ? 'bottom-full right-0 mb-2 origin-bottom-right'
        : 'bottom-full left-0 mb-2 origin-bottom-left'
      : align === 'right'
        ? 'top-full right-0 mt-2 origin-top-right'
        : 'top-full left-0 mt-2 origin-top-left';

  return (
    <div ref={containerRef} className={cn('relative inline-block text-left', wrapperClassName)}>
      {trigger({open, toggle})}

      <AnimatePresence>
        {open && (
          <motion.div
            ref={menuRef}
            role="menu"
            aria-orientation="vertical"
            aria-label={label}
            initial={
              prefersReducedMotion
                ? false
                : {opacity: 0, y: side === 'top' ? 4 : -4, scale: 0.98}
            }
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={
              prefersReducedMotion
                ? undefined
                : {opacity: 0, y: side === 'top' ? 4 : -4, scale: 0.98}
            }
            transition={{duration: 0.14, ease: [0.16, 1, 0.3, 1]}}
            className={cn(
              'absolute z-50 max-h-[75dvh] min-w-[230px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border border-neutral-200 bg-white py-1.5 shadow-xl dark:border-neutral-800 dark:bg-neutral-900',
              originClass,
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
  disabled?: boolean;
  trailing?: React.ReactNode;
}

export const DropdownMenuItem: React.FC<DropdownMenuItemProps> = ({
  onClick,
  icon,
  children,
  description,
  active = false,
  danger = false,
  disabled = false,
  trailing,
}) => (
  <button
    type="button"
    role="menuitem"
    disabled={disabled}
    aria-current={active ? 'true' : undefined}
    onClick={onClick}
    className={cn(
      'flex w-full items-start justify-between gap-3 px-3.5 py-2 text-left transition-colors focus:outline-none focus-visible:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-45 dark:focus-visible:bg-neutral-800 [@media(pointer:coarse)]:min-h-[42px]',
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
  <div className="px-3.5 py-1.5 text-[11px] font-semibold text-neutral-400 dark:text-neutral-500">
    {children}
  </div>
);

export const DropdownMenuSeparator: React.FC = () => (
  <div className="my-1 border-t border-neutral-100 dark:border-neutral-800" role="separator" />
);
