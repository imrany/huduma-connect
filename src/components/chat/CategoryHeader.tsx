import React from 'react';

export const CategoryHeader: React.FC<{
  label: string;
  action?: React.ReactNode;
}> = ({label, action}) => (
  <div className="flex items-center justify-between px-2 pb-1 pt-4 text-[11px] font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
    <span>{label}</span>
    {action}
  </div>
);
