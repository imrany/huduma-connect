import React from 'react';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

/** A server-rail button: circle that morphs to a squircle, with Discord's left pill. */
export const RailButton: React.FC<{
  label: string;
  active?: boolean;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  accentColor?: string;
  badge?: number;
  dashed?: boolean;
  children: React.ReactNode;
}> = ({label, active, onClick, onContextMenu, accentColor, badge, dashed, children}) => (
  <div className="group relative flex w-full items-center justify-center">
    <span
      aria-hidden
      style={accentColor ? {backgroundColor: accentColor} : undefined}
      className={`absolute -left-3 w-1 rounded-r-full transition-all duration-150 ${
        accentColor ? '' : 'bg-red-600'
      } ${active ? 'h-10' : 'h-0 group-hover:h-5'}`}
    />
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      onContextMenu={onContextMenu}
      style={active && accentColor && !dashed ? {borderColor: accentColor} : undefined}
      className={`relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden border text-xs font-bold transition-all duration-150 ${FOCUS_RING} ${
        active ? 'rounded-2xl' : 'rounded-[24px] hover:rounded-2xl'
      } ${
        dashed
          ? 'border-dashed border-neutral-300 bg-white text-red-600 hover:border-red-600 hover:bg-red-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-red-400 dark:hover:border-red-500 dark:hover:bg-red-950/30'
          : active
            ? 'border-red-600 bg-white text-black dark:bg-neutral-900 dark:text-white'
            : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-neutral-600'
      }`}
    >
      {children}
    </button>
    {badge ? (
      <span
        style={accentColor ? {backgroundColor: accentColor} : undefined}
        className={`absolute -bottom-1 right-0 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-neutral-100 px-1 font-mono text-[10px] font-bold text-white tabular-nums dark:border-neutral-900 ${
          accentColor ? '' : 'bg-red-600'
        }`}
      >
        {badge > 99 ? '99+' : badge}
      </span>
    ) : null}
  </div>
);
