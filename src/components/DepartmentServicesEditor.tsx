import {Plus, X} from 'lucide-react';
import React, {useId, useMemo, useRef, useState} from 'react';
import {
  findCharterService,
  matchCharterDepartment,
} from '../data/hudumaServiceCharter.ts';

export const MAX_DEPARTMENT_SERVICES = 30;
export const MAX_SERVICES_TOTAL_CHARS = 1200;
const MAX_SINGLE_SERVICE_CHARS = 100;

/**
 * Parses a stored `servicesOffered` string (comma, semicolon, or newline delimited)
 * into a clean, deduplicated array of individual Huduma Centre services.
 */
export function parseServicesList(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  const hasNewline = /[\r\n]/.test(raw);
  const parts = hasNewline ? raw.split(/[\r\n]+/) : raw.split(/[,;]+/);
  const seen = new Set<string>();
  const out: string[] = [];

  for (const part of parts) {
    const cleaned = part
      .trim()
      .replace(/^(?:\d+[.)]\s*|[-*•·]\s+)/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_SINGLE_SERVICE_CHARS);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= MAX_DEPARTMENT_SERVICES) break;
  }

  return out;
}

/**
 * Serializes a list of services back into a single string compatible with
 * `departments.services_offered`. Uses newlines if any item contains a comma.
 */
export function serializeServicesList(items: string[]): string {
  const clean = items
    .map((item) => item.trim().replace(/\s+/g, ' ').slice(0, MAX_SINGLE_SERVICE_CHARS))
    .filter(Boolean)
    .slice(0, MAX_DEPARTMENT_SERVICES);
  if (clean.length === 0) return '';
  const hasComma = clean.some((item) => item.includes(','));
  const joined = hasComma ? clean.join('\n') : clean.join(', ');
  return joined.slice(0, MAX_SERVICES_TOTAL_CHARS);
}

export interface DepartmentServicesEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  label?: string;
  description?: string;
  placeholder?: string;
  accentColor?: string;
  autoFilled?: boolean;
  disabled?: boolean;
  className?: string;
  onUserInteract?: () => void;
  departmentHint?: {
    name?: string | null;
    shortCode?: string | null;
    slug?: string | null;
    description?: string | null;
  };
}

export const DepartmentServicesEditor: React.FC<DepartmentServicesEditorProps> = ({
  value,
  onChange,
  label = 'Services available at this Huduma Centre',
  description = 'List each service citizens can access at your desk. Press Enter after each item, or paste a comma-separated list.',
  placeholder = 'e.g. National ID replacement',
  accentColor = '#DC2626',
  autoFilled = false,
  disabled = false,
  className = '',
  onUserInteract,
  departmentHint,
}) => {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const items = useMemo(() => parseServicesList(value), [value]);
  const atLimit = items.length >= MAX_DEPARTMENT_SERVICES;
  const matchedCharterDept = useMemo(
    () => (departmentHint ? matchCharterDepartment(departmentHint) : null),
    [departmentHint],
  );

  const handleLoadCharterServices = () => {
    if (!matchedCharterDept || disabled) return;
    const names = matchedCharterDept.services.map((s) => s.name);
    commitText(names.join('\n'));
  };

  const commitText = (rawText: string) => {
    const incoming = parseServicesList(rawText);
    if (incoming.length === 0) return;

    const existingKeys = new Set(items.map((item) => item.toLowerCase()));
    const merged = [...items];
    let addedCount = 0;

    for (const entry of incoming) {
      if (merged.length >= MAX_DEPARTMENT_SERVICES) {
        setFeedback(`Maximum of ${MAX_DEPARTMENT_SERVICES} services reached.`);
        break;
      }
      const key = entry.toLowerCase();
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      merged.push(entry);
      addedCount += 1;
    }

    if (addedCount > 0) {
      const serialized = serializeServicesList(merged);
      if (serialized.length >= MAX_SERVICES_TOTAL_CHARS && merged.length > items.length) {
        setFeedback(`List reached the ${MAX_SERVICES_TOTAL_CHARS}-character limit.`);
      } else {
        setFeedback(null);
      }
      onUserInteract?.();
      onChange(serialized);
    } else if (incoming.length === 1 && existingKeys.has(incoming[0].toLowerCase())) {
      setFeedback(`"${incoming[0]}" is already listed.`);
    }

    setDraft('');
  };

  const handleRemove = (index: number) => {
    const next = items.filter((_, i) => i !== index);
    setFeedback(null);
    onUserInteract?.();
    onChange(serializeServicesList(next));
  };

  const handleClearAll = () => {
    setFeedback(null);
    setDraft('');
    onUserInteract?.();
    onChange('');
    inputRef.current?.focus();
  };

  return (
    <div className={`min-w-0 space-y-2.5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor={inputId}
            className="text-xs font-medium text-neutral-700 dark:text-neutral-300"
          >
            {label}
          </label>
          {autoFilled && items.length > 0 && (
            <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
              Auto-filled
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-[11px] text-neutral-500 dark:text-neutral-400">
          {matchedCharterDept && !disabled && !atLimit && (
            <button
              type="button"
              onClick={handleLoadCharterServices}
              className="font-semibold text-neutral-700 hover:text-black hover:underline dark:text-neutral-300 dark:hover:text-white whitespace-nowrap"
            >
              Load {matchedCharterDept.code} charter services
            </button>
          )}
          <span className="font-mono tabular-nums">
            {items.length} / {MAX_DEPARTMENT_SERVICES}
          </span>
          {items.length >= 2 && !disabled && (
            <button
              type="button"
              onClick={handleClearAll}
              className="font-medium text-neutral-500 hover:text-red-600 hover:underline dark:text-neutral-400 dark:hover:text-red-400"
            >
              Clear all
            </button>
          )}
        </div>
      </div>

      {description && (
        <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
          {description}
        </p>
      )}

      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          value={draft}
          disabled={disabled || atLimit}
          onChange={(e) => {
            setDraft(e.target.value);
            if (feedback) setFeedback(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              commitText(draft);
            }
          }}
          onBlur={() => {
            if (draft.trim()) {
              commitText(draft);
            }
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text');
            if (pasted && /[\r\n,;]/.test(pasted)) {
              e.preventDefault();
              commitText(draft ? `${draft}, ${pasted}` : pasted);
            }
          }}
          placeholder={atLimit ? 'Service limit reached' : placeholder}
          className="h-10 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3.5 text-sm text-black placeholder-neutral-400 focus:border-red-600 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder-neutral-500 dark:focus:border-red-500"
        />
        <button
          type="button"
          disabled={disabled || atLimit || !draft.trim()}
          onClick={() => commitText(draft)}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 text-xs font-semibold text-neutral-800 transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          <span>Add</span>
        </button>
      </div>

      {feedback && (
        <p className="text-xs font-medium text-amber-700 dark:text-amber-400">{feedback}</p>
      )}

      {items.length > 0 ? (
        <ul
          aria-label="Listed services"
          className="grid grid-cols-1 gap-1.5 sm:grid-cols-2"
        >
          {items.map((service, index) => {
            const match = findCharterService(service, matchedCharterDept);
            return (
              <li
                key={`${service.toLowerCase()}-${index}`}
                className="group flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-50/80 px-3 py-2 text-xs text-neutral-900 dark:border-neutral-800 dark:bg-neutral-900/70 dark:text-neutral-100"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{backgroundColor: accentColor}}
                    />
                    <span className="truncate font-medium">{service}</span>
                  </div>
                  <div className="mt-0.5 pl-3.5 text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                    {match
                      ? `${match.service.requirements.length} reqs · ${match.service.fee} · ${match.service.timeline}`
                      : 'Uses baseline Huduma requirements checklist'}
                  </div>
                </div>
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => handleRemove(index)}
                    aria-label={`Remove service ${service}`}
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-neutral-400 transition hover:bg-neutral-200/80 hover:text-red-600 dark:hover:bg-neutral-800 dark:hover:text-red-400"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="rounded-lg border border-dashed border-neutral-200 px-3.5 py-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
          No services listed yet. Add the services citizens can visit your Huduma Centre desk for.
        </div>
      )}
    </div>
  );
};
