import {motion} from 'motion/react';
import React from 'react';
import {SPRING_SNAPPY} from '../../lib/motion.ts';

export interface SegmentedTabOption {
  value: string;
  label: string;
  icon?: React.ReactNode;
}

export const SegmentedTabs: React.FC<{
  layoutId: string;
  pillClass: string;
  value: string;
  onChange: (v: string) => void;
  options: SegmentedTabOption[];
  disabled?: boolean;
}> = ({layoutId, pillClass, value, onChange, options, disabled}) => (
  <div
    role="tablist"
    className="flex w-full rounded-lg border border-neutral-200 bg-white p-1 dark:border-neutral-800 dark:bg-neutral-900"
  >
    {options.map((o) => (
      <button
        key={o.value}
        type="button"
        role="tab"
        aria-selected={value === o.value}
        disabled={disabled}
        onClick={() => onChange(o.value)}
        className={`relative inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition ${
          value === o.value
            ? 'text-white'
            : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
        }`}
      >
        {value === o.value && (
          <motion.span
            layoutId={layoutId}
            transition={SPRING_SNAPPY}
            className={`absolute inset-0 rounded-md ${pillClass}`}
          />
        )}
        {o.icon && <span className="relative z-10">{o.icon}</span>}
        <span className="relative z-10">{o.label}</span>
      </button>
    ))}
  </div>
);
