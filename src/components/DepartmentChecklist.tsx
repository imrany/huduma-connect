import {Check, CheckCircle2, RotateCcw} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';

function hashItemKey(text: string): string {
  const normalized = text.trim().toLowerCase().replace(/\s+/g, ' ');
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `k_${(hash >>> 0).toString(36)}`;
}

function storageKey(deptSlug: string): string {
  return `huduma-doc-checklist:${deptSlug}`;
}

function loadChecked(deptSlug: string): string[] {
  if (typeof window === 'undefined' || !deptSlug) return [];
  try {
    const raw = window.localStorage.getItem(storageKey(deptSlug));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === 'string');
  } catch {
    return [];
  }
}

export const DepartmentChecklist: React.FC<{
  deptSlug: string;
  items: string[];
  accentColor: string;
}> = ({deptSlug, items, accentColor}) => {
  const keyedItems = useMemo(
    () =>
      items.map((label, idx) => ({
        key: `${hashItemKey(label)}_${idx}`,
        label,
      })),
    [items],
  );

  const [checkedKeys, setCheckedKeys] = useState<string[]>(() => loadChecked(deptSlug));

  useEffect(() => {
    setCheckedKeys(loadChecked(deptSlug));
  }, [deptSlug]);

  const checkedSet = useMemo(() => new Set(checkedKeys), [checkedKeys]);
  const completedCount = useMemo(
    () => keyedItems.filter((item) => checkedSet.has(item.key)).length,
    [keyedItems, checkedSet],
  );
  const totalCount = keyedItems.length;
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const allReady = totalCount > 0 && completedCount === totalCount;

  const updateChecked = (next: string[]) => {
    setCheckedKeys(next);
    try {
      window.localStorage.setItem(storageKey(deptSlug), JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const toggleItem = (key: string) => {
    if (checkedSet.has(key)) {
      updateChecked(checkedKeys.filter((k) => k !== key));
    } else {
      updateChecked([...checkedKeys, key]);
    }
  };

  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CheckCircle2
            className="h-4 w-4 shrink-0"
            style={{color: accentColor}}
            aria-hidden
          />
          <h3 className="text-sm font-bold text-black dark:text-white">
            Requirements &amp; What to Prepare
          </h3>
        </div>
        <div className="flex items-center gap-2.5 text-xs">
          <span className="font-mono font-medium text-neutral-600 tabular-nums dark:text-neutral-400">
            {completedCount} of {totalCount} ready
          </span>
          {completedCount > 0 && (
            <button
              type="button"
              onClick={() => updateChecked([])}
              className="inline-flex items-center gap-1 font-medium text-neutral-500 transition hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-neutral-400 dark:hover:text-white"
            >
              <RotateCcw className="h-3 w-3" aria-hidden />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Subtle readiness progress bar */}
      <div
        role="progressbar"
        aria-label="Document readiness progress"
        aria-valuenow={completedCount}
        aria-valuemin={0}
        aria-valuemax={totalCount}
        className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800"
      >
        <div
          className="h-full rounded-full transition-[width] duration-200 ease-out"
          style={{
            width: `${percent}%`,
            backgroundColor: allReady ? '#15803D' : accentColor,
          }}
        />
      </div>

      <p className="mt-2 text-[11px] text-neutral-500 dark:text-neutral-400">
        {allReady
          ? 'All items checked off and ready for your visit.'
          : 'Tick items as you gather them — saved automatically on this device.'}
      </p>

      <ul className="mt-3 divide-y divide-neutral-100 dark:divide-neutral-800/80">
        {keyedItems.map((item) => {
          const checked = checkedSet.has(item.key);
          return (
            <li key={item.key}>
              <label className="group flex cursor-pointer items-start gap-2.5 py-2.5 text-xs leading-relaxed transition hover:text-black dark:hover:text-white [@media(pointer:coarse)]:min-h-[44px]">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleItem(item.key)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-red-600 ${
                    checked
                      ? 'border-transparent text-white'
                      : 'border-neutral-300 bg-white group-hover:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-950 dark:group-hover:border-neutral-400'
                  }`}
                  style={checked ? {backgroundColor: allReady ? '#15803D' : accentColor} : undefined}
                >
                  {checked && <Check className="h-3 w-3 stroke-[2.5]" />}
                </span>
                <span
                  className={`min-w-0 flex-1 ${
                    checked
                      ? 'text-neutral-500 line-through dark:text-neutral-500'
                      : 'text-neutral-800 dark:text-neutral-200'
                  }`}
                >
                  {item.label}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
