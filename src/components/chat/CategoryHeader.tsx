import {ChevronDown} from 'lucide-react';
import React from 'react';

export const CategoryHeader: React.FC<{
  label: string;
  count?: number;
  collapsible?: boolean;
  collapsed?: boolean;
  onToggle?: () => void;
  controlsId?: string;
  action?: React.ReactNode;
}> = ({label, count, collapsible = false, collapsed = false, onToggle, controlsId, action}) => (
  <div className="flex items-center justify-between gap-1 px-1.5 pb-1 pt-4 text-[11px] font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
    {collapsible && onToggle ? (
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        aria-controls={controlsId}
        className="flex min-w-0 flex-1 items-center gap-1 rounded px-1 py-0.5 text-left transition hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:hover:text-white"
      >
        <ChevronDown
          aria-hidden="true"
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
            collapsed ? '-rotate-90' : ''
          }`}
        />
        <span className="truncate">{label}</span>
        {typeof count === 'number' && (
          <span className="ml-0.5 font-mono text-[10px] font-semibold text-neutral-400 tabular-nums dark:text-neutral-500">
            {count}
          </span>
        )}
      </button>
    ) : (
      <span className="flex min-w-0 items-center gap-1.5 px-1">
        <span className="truncate">{label}</span>
        {typeof count === 'number' && (
          <span className="font-mono text-[10px] font-semibold text-neutral-400 tabular-nums dark:text-neutral-500">
            {count}
          </span>
        )}
      </span>
    )}
    {action && <div className="shrink-0">{action}</div>}
  </div>
);
