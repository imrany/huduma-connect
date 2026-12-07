import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';

export type MenuEntry =
  | {id: string; label: string; icon?: React.ReactNode; danger?: boolean; onSelect: () => void}
  | {id: string; heading: string}
  | {id: string; separator: true};

/** Discord-style context menu: quick reactions on top, actions below, icons on the right. */
export const MessageContextMenu: React.FC<{
  x: number;
  y: number;
  quickReactions?: string[];
  onReact?: (emoji: string) => void;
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
  items,
  footer,
  ignoreOutsideSelector,
  onClose,
  ariaLabel = 'Message actions',
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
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
  }, [x, y]);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({preventScroll: true});
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const els = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
      if (els.length === 0) return;
      const i = els.indexOf(document.activeElement as HTMLElement);
      const next = e.key === 'ArrowDown' ? (i + 1) % els.length : (i - 1 + els.length) % els.length;
      els[next].focus();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (ignoreOutsideSelector && target?.closest(ignoreOutsideSelector)) return;
      if (!ref.current?.contains(target)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('scroll', onClose, true);
    window.addEventListener('resize', onClose);
    window.addEventListener('blur', onClose);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('scroll', onClose, true);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose, ignoreOutsideSelector]);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={ariaLabel}
      style={{left: pos.left, top: pos.top}}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[70] w-60 overflow-hidden rounded-lg border border-neutral-200 bg-white py-1.5 shadow-2xl dark:border-neutral-700 dark:bg-neutral-900"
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
                className="flex h-9 w-9 items-center justify-center rounded-md text-lg transition hover:bg-neutral-100 focus:bg-neutral-100 focus:outline-none dark:hover:bg-neutral-800 dark:focus:bg-neutral-800"
              >
                {em}
              </button>
            ))}
          </div>
          <div className="mx-2 mb-1 h-px bg-neutral-200 dark:bg-neutral-800" />
        </>
      )}
      {items.map((item) =>
        'separator' in item ? (
          <div key={item.id} role="separator" className="mx-2 my-1 h-px bg-neutral-200 dark:bg-neutral-800" />
        ) : 'heading' in item ? (
          <div
            key={item.id}
            className="px-3 py-1 text-[11px] font-semibold tracking-wide text-neutral-400 dark:text-neutral-500"
          >
            {item.heading}
          </div>
        ) : (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              item.onSelect();
            }}
            className={`mx-1.5 flex w-[calc(100%-12px)] items-center justify-between gap-3 rounded px-2 py-1.5 text-left text-[13px] font-medium focus:outline-none ${
              item.danger
                ? 'text-red-600 hover:bg-red-600 hover:text-white focus:bg-red-600 focus:text-white dark:text-red-400 dark:hover:bg-red-600 dark:hover:text-white'
                : 'text-neutral-800 hover:bg-neutral-900 hover:text-white focus:bg-neutral-900 focus:text-white dark:text-neutral-200 dark:hover:bg-neutral-800 dark:focus:bg-neutral-800'
            }`}
          >
            <span className="truncate">{item.label}</span>
            {item.icon && <span className="shrink-0 [&>svg]:h-4 [&>svg]:w-4">{item.icon}</span>}
          </button>
        ),
      )}
      {footer}
    </div>
  );
};
