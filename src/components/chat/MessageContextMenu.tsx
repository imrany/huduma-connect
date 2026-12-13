import {motion, useReducedMotion} from 'motion/react';
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';

export type MenuEntry =
  | {
      id: string;
      label: string;
      icon?: React.ReactNode;
      badge?: number;
      danger?: boolean;
      disabled?: boolean;
      active?: boolean;
      keepOpen?: boolean;
      onSelect: () => void;
    }
  | {id: string; heading: string}
  | {id: string; separator: true};

/** Discord-style context menu: quick reactions on top, keyboard-accessible actions below, icons on the right. */
export const MessageContextMenu: React.FC<{
  x: number;
  y: number;
  quickReactions?: string[];
  onReact?: (emoji: string) => void;
  header?: React.ReactNode;
  items: MenuEntry[];
  footer?: React.ReactNode;
  ignoreOutsideSelector?: string;
  onClose: () => void;
  ariaLabel?: string;
}> = ({
  x,
  y,
  quickReactions,
  onReact,
  header,
  items,
  footer,
  ignoreOutsideSelector,
  onClose,
  ariaLabel = 'Message actions',
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const prefersReducedMotion = useReducedMotion();
  const [pos, setPos] = useState({left: x, top: y});

  // Keep the menu inside the viewport.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const {width, height} = el.getBoundingClientRect();
    const pad = 8;
    setPos({
      left: Math.max(pad, Math.min(x, window.innerWidth - width - pad)),
      top: Math.max(pad, Math.min(y, window.innerHeight - height - pad)),
    });
  }, [x, y, items.length, Boolean(header)]);

  useEffect(() => {
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    ref.current
      ?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')
      ?.focus({preventScroll: true});
    return () => {
      // Restore focus if the opener button is still connected in the DOM.
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected && document.activeElement === document.body) {
        prev.focus({preventScroll: true});
      }
    };
  }, []);

  useEffect(() => {
    const closeAndRestore = () => {
      onCloseRef.current();
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected) {
        window.requestAnimationFrame(() => prev.focus({preventScroll: true}));
      }
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAndRestore();
        return;
      }
      if (e.key === 'Tab') {
        onCloseRef.current();
        return;
      }
      const els = Array.from(
        ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [],
      );
      if (els.length === 0) return;

      if (e.key === 'Home') {
        e.preventDefault();
        els[0].focus();
        return;
      }
      if (e.key === 'End') {
        e.preventDefault();
        els[els.length - 1].focus();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const i = els.indexOf(document.activeElement as HTMLElement);
      const next = e.key === 'ArrowDown' ? (i + 1) % els.length : (i - 1 + els.length) % els.length;
      els[next].focus();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (ignoreOutsideSelector && target?.closest(ignoreOutsideSelector)) return;
      if (!ref.current?.contains(target)) onCloseRef.current();
    };
    const onExternalScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && ref.current?.contains(target)) return;
      onCloseRef.current();
    };
    const onExternalClose = () => onCloseRef.current();

    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('scroll', onExternalScroll, true);
    window.addEventListener('resize', onExternalClose);
    window.addEventListener('blur', onExternalClose);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('scroll', onExternalScroll, true);
      window.removeEventListener('resize', onExternalClose);
      window.removeEventListener('blur', onExternalClose);
    };
  }, [ignoreOutsideSelector]);

  return (
    <motion.div
      ref={ref}
      role="menu"
      aria-orientation="vertical"
      aria-label={ariaLabel}
      initial={prefersReducedMotion ? false : {opacity: 0, scale: 0.96}}
      animate={{opacity: 1, scale: 1}}
      transition={{duration: 0.12, ease: [0.16, 1, 0.3, 1]}}
      style={{left: pos.left, top: pos.top}}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[70] max-h-[82dvh] w-64 max-w-[calc(100vw-16px)] overflow-y-auto rounded-xl border border-neutral-200 bg-white py-1.5 shadow-2xl dark:border-neutral-700 dark:bg-neutral-900"
    >
      {quickReactions && onReact && (
        <>
          <div className="flex items-center justify-between gap-1 px-2 pb-1.5">
            {quickReactions.map((em) => (
              <button
                key={em}
                type="button"
                role="menuitem"
                aria-label={`React with ${em}`}
                onClick={() => {
                  onClose();
                  onReact(em);
                }}
                className="flex h-10 w-10 items-center justify-center rounded-md text-lg transition hover:bg-neutral-100 focus:bg-neutral-100 focus:outline-none dark:hover:bg-neutral-800 dark:focus:bg-neutral-800"
              >
                {em}
              </button>
            ))}
          </div>
          <div className="mx-2 mb-1 h-px bg-neutral-200 dark:bg-neutral-800" />
        </>
      )}
      {header}
      {items.map((item) =>
        'separator' in item ? (
          <div
            key={item.id}
            role="separator"
            className="mx-2 my-1 h-px bg-neutral-200 dark:bg-neutral-800"
          />
        ) : 'heading' in item ? (
          <div
            key={item.id}
            className="truncate px-3 py-1 text-[11px] font-semibold tracking-wide text-neutral-400 dark:text-neutral-500"
          >
            {item.heading}
          </div>
        ) : (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            aria-current={item.active ? 'true' : undefined}
            onClick={() => {
              if (!item.keepOpen) onClose();
              item.onSelect();
            }}
            className={`mx-1.5 flex w-[calc(100%-12px)] items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-[13px] font-medium transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-45 [@media(pointer:coarse)]:min-h-[42px] ${
              item.danger
                ? 'text-red-600 hover:bg-red-600 hover:text-white focus:bg-red-600 focus:text-white dark:text-red-400 dark:hover:bg-red-600 dark:hover:text-white'
                : item.active
                  ? 'bg-neutral-100 font-semibold text-black hover:bg-neutral-900 hover:text-white focus:bg-neutral-900 focus:text-white dark:bg-neutral-800 dark:text-white dark:hover:bg-neutral-700'
                  : 'text-neutral-800 hover:bg-neutral-900 hover:text-white focus:bg-neutral-900 focus:text-white dark:text-neutral-200 dark:hover:bg-neutral-800 dark:focus:bg-neutral-800'
            }`}
          >
            <span className="truncate">{item.label}</span>
            {(typeof item.badge === 'number' && item.badge > 0) || item.icon ? (
              <span className="flex shrink-0 items-center gap-1.5">
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
                {item.icon && <span className="shrink-0 [&>svg]:h-4 [&>svg]:w-4">{item.icon}</span>}
              </span>
            ) : null}
          </button>
        ),
      )}
      {footer}
    </motion.div>
  );
};
