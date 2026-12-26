import {motion} from 'motion/react';
import React from 'react';
import {staggerItem} from '../lib/motion.ts';

export const AVATAR_SWATCHES = [
  {value: '#DC2626', label: 'Red'},
  {value: '#0A0A0A', label: 'Black'},
  {value: '#0284C7', label: 'Blue'},
  {value: '#D97706', label: 'Amber'},
  {value: '#DB2777', label: 'Pink'},
  {value: '#7C3AED', label: 'Purple'},
  {value: '#0D9488', label: 'Teal'},
  {value: '#4F46E5', label: 'Indigo'},
];

export const SettingsSection: React.FC<{
  id: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}> = ({id, icon, title, description, children}) => (
  <motion.section
    id={id}
    variants={staggerItem}
    aria-labelledby={`${id}-title`}
    className="grid scroll-mt-20 gap-6 py-8 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-10"
  >
    <header>
      <div className="flex items-center gap-2 text-neutral-900 dark:text-white">
        <span className="text-neutral-500 dark:text-neutral-400" aria-hidden>
          {icon}
        </span>
        <h2 id={`${id}-title`} className="font-display text-base font-semibold">
          {title}
        </h2>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
        {description}
      </p>
    </header>
    <div className="min-w-0 space-y-6">{children}</div>
  </motion.section>
);

export const SettingRow: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  control: React.ReactNode;
  extra?: React.ReactNode;
}> = ({icon, title, description, control, extra}) => (
  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
    <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
      <span className="mt-0.5 text-neutral-500 dark:text-neutral-400" aria-hidden>
        {icon}
      </span>
      <div>
        <div className="text-sm font-medium text-neutral-900 dark:text-white">{title}</div>
        <p className="mt-0.5 text-sm text-neutral-600 dark:text-neutral-400">{description}</p>
        {extra && <div className="mt-2">{extra}</div>}
      </div>
    </div>
    {control}
  </div>
);
