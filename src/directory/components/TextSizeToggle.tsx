import React, {useEffect, useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';

export type TextSizeMode = 'normal' | 'large' | 'xlarge';

const STORAGE_KEY = 'huduma-guide-text-size:v1';
const SYNC_EVENT = 'huduma-text-size-change';
const SCALE_MAP: Record<TextSizeMode, string> = {
  normal: '100%',
  large: '112.5%',
  xlarge: '125%',
};

function readStoredTextSize(): TextSizeMode {
  if (typeof window === 'undefined') return 'normal';
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (val === 'large' || val === 'xlarge') return val;
  } catch {
    // ignore storage errors
  }
  return 'normal';
}

export const TextSizeToggle: React.FC<{className?: string}> = ({className = ''}) => {
  const {t} = useLanguage();
  const [size, setSize] = useState<TextSizeMode>(() => readStoredTextSize());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onSync = () => {
      const next = readStoredTextSize();
      setSize(next);
    };
    window.addEventListener(SYNC_EVENT, onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener(SYNC_EVENT, onSync);
      window.removeEventListener('storage', onSync);
    };
  }, []);

  const applySize = (next: TextSizeMode) => {
    setSize(next);
    if (typeof document !== 'undefined') {
      document.documentElement.style.fontSize = SCALE_MAP[next];
    }
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      try {
        window.dispatchEvent(new Event(SYNC_EVENT));
      } catch {
        // ignore legacy event error
      }
    }
  };

  const options: {id: TextSizeMode; label: string; aria: string}[] = [
    {id: 'normal', label: 'A', aria: t('Standard text size', 'Ukubwa wa kawaida wa maandishi')},
    {id: 'large', label: 'A+', aria: t('Larger text size', 'Maandishi makubwa')},
    {id: 'xlarge', label: 'A++', aria: t('Extra large text size', 'Maandishi makubwa zaidi')},
  ];

  return (
    <div
      role="group"
      aria-label={t('Text size', 'Ukubwa wa maandishi')}
      className={`inline-flex h-9 items-center rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 font-mono text-xs font-semibold dark:border-neutral-800 dark:bg-neutral-900 ${className}`}
    >
      {options.map((opt) => {
        const active = size === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            aria-label={opt.aria}
            onClick={() => applySize(opt.id)}
            className={`rounded-md px-2 py-1 transition-colors ${
              active
                ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-700 dark:text-white'
                : 'text-neutral-500 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
};
