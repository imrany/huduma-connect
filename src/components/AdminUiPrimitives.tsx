import {ChevronDown} from 'lucide-react';
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import type {EventCategory} from '../lib/api.ts';
import {MediaImage} from './MediaPlaceholder.tsx';

export const ADMIN_FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';
export const ADMIN_ROW_BTN = `inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:min-h-[36px] ${ADMIN_FOCUS_RING}`;
export const ADMIN_ROW_NEUTRAL = `${ADMIN_ROW_BTN} border-neutral-200 bg-white text-neutral-800 hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black`;
export const ADMIN_ROW_DANGER = `${ADMIN_ROW_BTN} border-red-200 bg-white text-red-700 hover:bg-red-50 dark:border-red-900 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/50`;
export const ADMIN_ROW_SOLID_DANGER = `${ADMIN_ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`;
export const ADMIN_ROW_WARN = `${ADMIN_ROW_BTN} border-amber-300 bg-white text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:bg-neutral-900 dark:text-amber-300 dark:hover:bg-amber-950/50`;
export const ADMIN_ROW_OK = `${ADMIN_ROW_BTN} border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950`;
export const ADMIN_FIELD = 'w-full px-3 py-2 text-sm';
const ADMIN_GLASS_SURFACE_BASE =
  'bg-white/45 backdrop-blur-[6px] backdrop-saturate-150 shadow-[inset_0_1px_0_rgb(255_255_255/0.7),0_1px_2px_rgb(0_0_0/0.02)] supports-[not(backdrop-filter)]:bg-white/90 dark:bg-neutral-900/40 dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06),0_1px_2px_rgb(0_0_0/0.2)] dark:supports-[not(backdrop-filter)]:bg-neutral-950/90';
export const ADMIN_TABLE_SURFACE = `border-y border-neutral-200/70 dark:border-neutral-800/70 ${ADMIN_GLASS_SURFACE_BASE}`;
export const ADMIN_TABLE_SURFACE_BOTTOM = `border-b border-neutral-200/70 dark:border-neutral-800/70 ${ADMIN_GLASS_SURFACE_BASE}`;
export const ADMIN_TABLE_HEAD =
  'border-b border-neutral-200/70 bg-white/35 dark:border-neutral-800/70 dark:bg-neutral-900/50';

export const ADMIN_ROLE_LABELS: Record<string, string> = {
  admin: 'Primary admin',
  manager: 'Manager (read-only)',
  department: 'Department officer',
  citizen: 'Citizen',
};

export const ADMIN_EVENT_CATEGORIES: ReadonlyArray<EventCategory> = [
  'Service Clinic',
  'Outreach',
  'Town Hall',
  'Mobile Desk',
  'Announcement',
];

export const ADMIN_ACCENT_SWATCHES = [
  '#DC2626',
  '#059669',
  '#0284C7',
  '#D97706',
  '#7C3AED',
  '#0F172A',
] as const;

export const adminErrorText = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;

/** A flat section: a heading row with a hairline under it, then content. No box around it. */
export const AdminSection: React.FC<{
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({title, description, actions, className = '', children}) => (
  <section className={`min-w-0 ${className}`}>
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-neutral-200 pb-3 dark:border-neutral-800">
      <div className="min-w-0">
        <h2 className="font-display text-base font-semibold text-black dark:text-white">{title}</h2>
        {description && (
          <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
    {children}
  </section>
);

/** Settings-style two-column flat section with icon, title/description on left and open content on right. */
export const AdminSettingsSection: React.FC<{
  id?: string;
  icon?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({id, icon, title, description, actions, className = '', children}) => (
  <section
    id={id}
    aria-labelledby={id ? `${id}-title` : undefined}
    className={`grid gap-6 py-8 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-10 ${className}`}
  >
    <header className="min-w-0">
      <div className="flex items-center gap-2 text-neutral-900 dark:text-white">
        {icon && (
          <span className="text-neutral-500 dark:text-neutral-400" aria-hidden>
            {icon}
          </span>
        )}
        <h2 id={id ? `${id}-title` : undefined} className="font-display text-base font-semibold">
          {title}
        </h2>
      </div>
      {description && (
        <p className="mt-1.5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
          {description}
        </p>
      )}
      {actions && <div className="mt-3 flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
    <div className="min-w-0 space-y-6">{children}</div>
  </section>
);

export const AdminField: React.FC<{
  label: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}> = ({label, hint, className = '', children}) => (
  <label className={`block min-w-0 ${className}`}>
    <span className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
      {label}
    </span>
    {children}
    {hint && (
      <span className="mt-1 block text-xs text-neutral-500 dark:text-neutral-400">{hint}</span>
    )}
  </label>
);

export const AdminEmptyState: React.FC<{children: React.ReactNode}> = ({children}) => (
  <div className="py-10 text-center text-sm text-neutral-500 dark:text-neutral-400">{children}</div>
);

export const AdminStatusText: React.FC<{blocked?: boolean | null; locked?: boolean | null}> = ({
  blocked,
  locked,
}) => (
  <span
    className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${
      blocked
        ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-400'
        : locked
          ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
          : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
    }`}
  >
    {blocked ? 'Blocked' : locked ? 'Locked' : 'Active'}
  </span>
);

export const AdminEntityBadge: React.FC<{
  entity: {logoUrl?: string | null; accentColor?: string | null; shortCode: string};
}> = ({entity}) => {
  const badgeFallback = (
    <span
      aria-hidden
      style={{backgroundColor: entity.accentColor || '#DC2626'}}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold text-white"
    >
      {entity.shortCode}
    </span>
  );
  return entity.logoUrl ? (
    <MediaImage
      src={entity.logoUrl}
      alt=""
      wrapperClassName="h-10 w-10 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-800"
      placeholderContent={<span className="text-[10px] font-bold">{entity.shortCode}</span>}
      fallback={badgeFallback}
      className="h-full w-full bg-white object-contain p-1 dark:bg-neutral-950"
    />
  ) : (
    badgeFallback
  );
};

/** A destructive action that needs a second, explicit click. */
export const AdminConfirmButton: React.FC<{
  label: string;
  confirmLabel: string;
  icon?: React.ReactNode;
  iconOnly?: boolean;
  disabled?: boolean;
  onConfirm: () => Promise<unknown>;
}> = ({label, confirmLabel, icon, iconOnly, disabled, onConfirm}) => {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!armed) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setArmed(true)}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        className={ADMIN_ROW_DANGER}
      >
        {icon}
        {!iconOnly && <span>{label}</span>}
      </button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        disabled={disabled || busy}
        onClick={async () => {
          setBusy(true);
          await onConfirm();
          setBusy(false);
          setArmed(false);
        }}
        className={ADMIN_ROW_SOLID_DANGER}
      >
        {busy ? 'Working…' : confirmLabel}
      </button>
      <button
        type="button"
        autoFocus
        disabled={busy}
        onClick={() => setArmed(false)}
        className={ADMIN_ROW_NEUTRAL}
      >
        Cancel
      </button>
    </span>
  );
};

export type AdminMenuEntry =
  | {
      id: string;
      label: string;
      icon?: React.ReactNode;
      danger?: boolean;
      disabled?: boolean;
      onSelect: () => void;
    }
  | {id: string; heading: string}
  | {id: string; separator: true};

export const AdminContextMenu: React.FC<{
  x: number;
  y: number;
  ariaLabel: string;
  items: AdminMenuEntry[];
  onClose: () => void;
  widthClassName?: string;
  triggerSelector?: string;
}> = ({
  x,
  y,
  ariaLabel,
  items,
  onClose,
  widthClassName = 'w-60',
  triggerSelector = '[data-admin-menu-trigger]',
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const triggerSelectorRef = useRef(triggerSelector);
  triggerSelectorRef.current = triggerSelector;
  const [pos, setPos] = useState({left: x, top: y});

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
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus({
      preventScroll: true,
    });
  }, []);

  useEffect(() => {
    const close = () => onCloseRef.current();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const els = Array.from(
        ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [],
      );
      if (els.length === 0) return;
      const i = els.indexOf(document.activeElement as HTMLElement);
      const next = e.key === 'ArrowDown' ? (i + 1) % els.length : (i - 1 + els.length) % els.length;
      els[next].focus();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (target?.closest(triggerSelectorRef.current)) return;
      if (!ref.current?.contains(target)) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, []);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={ariaLabel}
      style={{left: pos.left, top: pos.top}}
      onContextMenu={(e) => e.preventDefault()}
      className={`fixed z-[70] ${widthClassName} overflow-hidden rounded-lg border border-neutral-200 bg-white py-1.5 shadow-2xl dark:border-neutral-700 dark:bg-neutral-900`}
    >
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
            onClick={() => {
              onClose();
              item.onSelect();
            }}
            className={`mx-1.5 flex w-[calc(100%-12px)] items-center justify-between gap-3 rounded px-2 py-1.5 text-left text-[13px] font-medium focus:outline-none disabled:cursor-not-allowed disabled:opacity-45 ${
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
    </div>
  );
};

export const AdminMenuChevronTrigger: React.FC<{
  open: boolean;
  disabled?: boolean;
  ariaLabel: string;
  onTriggerClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}> = ({open, disabled, ariaLabel, onTriggerClick}) => (
  <button
    type="button"
    data-admin-menu-trigger="true"
    disabled={disabled}
    onClick={onTriggerClick}
    aria-haspopup="menu"
    aria-expanded={open}
    aria-label={ariaLabel}
    title="Actions (or right-click row)"
    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10 ${ADMIN_FOCUS_RING} ${
      open
        ? 'border-neutral-400 bg-neutral-200 text-black dark:border-neutral-600 dark:bg-neutral-800 dark:text-white'
        : 'border-neutral-200 bg-white text-neutral-600 hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black'
    }`}
  >
    <ChevronDown
      className={`h-4 w-4 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
    />
  </button>
);
