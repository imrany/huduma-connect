import {Check, ChevronRight, CornerDownLeft, ListChecks, X} from 'lucide-react';
import React, {useCallback, useEffect, useId, useMemo, useRef, useState} from 'react';
import {cn} from '../lib/utils.ts';

export const COMMON_KENYA_REQUIREMENTS: readonly string[] = [
  'Original National ID',
  'National ID copy',
  'Original Birth Certificate',
  'Birth Certificate copy',
  'KRA PIN Certificate',
  '2 Passport size photos',
  'Current Kenyan Passport',
  'Police Abstract',
  'Marriage Certificate',
  'Good Conduct Certificate (Police Clearance)',
  'Academic Certificates',
  'Proof of Residence / Utility Bill',
  'Letter from Area Chief',
  'NSSF Card / Statement',
  'NHIF / SHA Card or Number',
  'Parents National ID copies',
  'Death Certificate copy',
  'Vehicle Logbook / Inspection Report',
  'Driving License (Smart DL)',
  'Business Registration Certificate',
  'Bank Statement (Last 3 months)',
  'Affidavit of Identity / Age',
  'eCitizen Payment Receipt / Invoice',
  'Appointment Booking Slip',
  'Document Collection Waiting Slip',
  'Title Deed copy',
] as const;

export const CATEGORY_QUICK_PICKS: Record<string, readonly string[]> = {
  'Service Clinic': [
    'Original National ID',
    'KRA PIN Certificate',
    'Birth Certificate copy',
    '2 Passport size photos',
    'eCitizen Payment Receipt / Invoice',
  ],
  'Mobile Desk': [
    'Original National ID',
    'National ID copy',
    'Birth Certificate copy',
    'Document Collection Waiting Slip',
  ],
  'Outreach': [
    'Original National ID',
    'Proof of Residence / Utility Bill',
    'Letter from Area Chief',
  ],
  'Town Hall': [
    'Original National ID',
  ],
  'Announcement': [
    'Original National ID',
  ],
};

interface RequirementsAutocompleteInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  category?: string;
  disabled?: boolean;
}

interface ParsedToken {
  prefix: string; // text before the current token
  token: string; // text of current token
  suffix: string; // text after the current token
  tokenIndex: number;
}

function parseTokenAtCaret(text: string, caretPos: number): ParsedToken {
  const safePos = Math.max(0, Math.min(caretPos, text.length));
  const beforeCaret = text.slice(0, safePos);
  const afterCaret = text.slice(safePos);

  const lastCommaBefore = beforeCaret.lastIndexOf(',');
  const nextCommaAfter = afterCaret.indexOf(',');

  const start = lastCommaBefore === -1 ? 0 : lastCommaBefore + 1;
  const end = nextCommaAfter === -1 ? text.length : safePos + nextCommaAfter;

  const prefix = text.slice(0, start);
  const token = text.slice(start, end);
  const suffix = text.slice(end);

  return {prefix, token, suffix, tokenIndex: start};
}

export const RequirementsAutocompleteInput: React.FC<RequirementsAutocompleteInputProps> = ({
  value,
  onChange,
  placeholder = 'e.g. Original National ID, KRA PIN certificate, birth certificate copy',
  className,
  category,
  disabled = false,
}) => {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [caretPosition, setCaretPosition] = useState<number>(value.length);

  // Parse existing requirements as a set to avoid re-suggesting already picked items
  const pickedList = useMemo(() => {
    return value
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
  }, [value]);

  const {prefix, token} = useMemo(() => {
    return parseTokenAtCaret(value, caretPosition);
  }, [value, caretPosition]);

  const cleanQuery = token.trimStart();

  // Find candidate suggestions matching current token
  const matches = useMemo(() => {
    if (!cleanQuery) return [];
    const queryLower = cleanQuery.toLowerCase();

    const candidates = COMMON_KENYA_REQUIREMENTS.filter((item) => {
      // Don't suggest item if it's already in the list
      return !pickedList.includes(item.toLowerCase());
    });

    // Score candidates: startsWith gets top priority, then word-boundary match, then includes
    const startsWith: string[] = [];
    const wordStarts: string[] = [];
    const contains: string[] = [];

    for (const item of candidates) {
      const itemLower = item.toLowerCase();
      if (itemLower.startsWith(queryLower)) {
        startsWith.push(item);
      } else if (itemLower.split(/\s+/).some((w) => w.startsWith(queryLower))) {
        wordStarts.push(item);
      } else if (itemLower.includes(queryLower)) {
        contains.push(item);
      }
    }

    return [...startsWith, ...wordStarts, ...contains].slice(0, 6);
  }, [cleanQuery, pickedList]);

  // Keep selectedIndex within bounds
  useEffect(() => {
    setSelectedIndex(0);
  }, [cleanQuery, matches.length]);

  const topMatch = matches[0] || null;

  // Calculate inline ghost text for when the caret is at the end of the current token and matches a prefix
  const ghostText = useMemo(() => {
    if (!topMatch || !cleanQuery || cleanQuery.length < 1) return null;
    const topLower = topMatch.toLowerCase();
    const queryLower = cleanQuery.toLowerCase();
    if (!topLower.startsWith(queryLower)) return null;

    // Remaining text to complete
    return topMatch.slice(cleanQuery.length);
  }, [topMatch, cleanQuery]);

  const applySuggestion = useCallback(
    (suggestion: string) => {
      const currentTokenInfo = parseTokenAtCaret(value, inputRef.current?.selectionStart ?? value.length);

      // Preserve any leading whitespace the user typed in the token (e.g. after a comma)
      const leadingSpacesMatch = /^\s*/.exec(currentTokenInfo.token);
      const leadingSpaces = leadingSpacesMatch ? leadingSpacesMatch[0] : ' ';

      // Format with a trailing comma and space for smooth chained autocomplete
      const replacement = `${leadingSpaces}${suggestion}, `;
      const nextValue = `${currentTokenInfo.prefix}${replacement}${currentTokenInfo.suffix.replace(/^,\s*/, '')}`;

      onChange(nextValue);

      const nextCaretPos = currentTokenInfo.prefix.length + replacement.length;
      setCaretPosition(nextCaretPos);

      // Restore focus and position caret immediately
      requestAnimationFrame(() => {
        if (inputRef.current) {
          inputRef.current.focus();
          inputRef.current.setSelectionRange(nextCaretPos, nextCaretPos);
        }
      });

      setIsOpen(false);
    },
    [value, onChange],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    // Tab autocomplete
    if (e.key === 'Tab' && matches.length > 0 && cleanQuery.length > 0) {
      const targetMatch = matches[selectedIndex] || matches[0];
      if (targetMatch) {
        e.preventDefault();
        applySuggestion(targetMatch);
        return;
      }
    }

    // Right arrow autocomplete when at end of token with a ghost preview
    if (e.key === 'ArrowRight' && ghostText && inputRef.current) {
      const caret = inputRef.current.selectionStart ?? 0;
      if (caret === value.length) {
        const targetMatch = matches[selectedIndex] || matches[0];
        if (targetMatch) {
          e.preventDefault();
          applySuggestion(targetMatch);
          return;
        }
      }
    }

    // Enter autocomplete if popup is active with matches
    if (e.key === 'Enter' && isOpen && matches.length > 0) {
      const targetMatch = matches[selectedIndex] || matches[0];
      if (targetMatch) {
        e.preventDefault();
        applySuggestion(targetMatch);
        return;
      }
    }

    // Navigate suggestions
    if (e.key === 'ArrowDown' && matches.length > 0) {
      e.preventDefault();
      setIsOpen(true);
      setSelectedIndex((prev) => (prev + 1) % matches.length);
      return;
    }

    if (e.key === 'ArrowUp' && matches.length > 0) {
      e.preventDefault();
      setIsOpen(true);
      setSelectedIndex((prev) => (prev - 1 + matches.length) % matches.length);
      return;
    }

    // Close on escape
    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        setIsOpen(false);
      }
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.value);
    setCaretPosition(e.target.selectionStart ?? e.target.value.length);
    setIsOpen(true);
  };

  const handleSelectOrClick = () => {
    if (inputRef.current) {
      setCaretPosition(inputRef.current.selectionStart ?? value.length);
    }
  };

  // Close dropdown on clicks outside
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Quick chips for the event category
  const quickPicks = useMemo(() => {
    const list = (category && CATEGORY_QUICK_PICKS[category]) || CATEGORY_QUICK_PICKS['Service Clinic'];
    return list.filter((item) => !pickedList.includes(item.toLowerCase()));
  }, [category, pickedList]);

  const addQuickPick = (item: string) => {
    const trimmed = value.trim();
    const nextVal = trimmed
      ? trimmed.endsWith(',')
        ? `${trimmed} ${item}, `
        : `${trimmed}, ${item}, `
      : `${item}, `;
    onChange(nextVal);
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        const endPos = nextVal.length;
        inputRef.current.setSelectionRange(endPos, endPos);
        setCaretPosition(endPos);
      }
    });
  };

  return (
    <div ref={containerRef} className="relative w-full space-y-2">
      <div className="relative">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          value={value}
          disabled={disabled}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onClick={handleSelectOrClick}
          onKeyUp={handleSelectOrClick}
          onFocus={() => {
            handleSelectOrClick();
            if (cleanQuery.length > 0) setIsOpen(true);
          }}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          className={cn(
            'w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-black placeholder-neutral-400 transition focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/15 disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder-neutral-500',
            matches.length > 0 && isOpen && 'pr-20',
            className,
          )}
        />

        {/* Tab badge indicator when an autocomplete prediction is ready */}
        {cleanQuery.length > 0 && topMatch && (
          <div className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
            <span>Tab</span>
            <CornerDownLeft className="h-2.5 w-2.5" aria-hidden />
          </div>
        )}

        {/* Autocomplete suggestions dropdown */}
        {isOpen && matches.length > 0 && cleanQuery.length > 0 && (
          <div
            role="listbox"
            aria-label="Requirement predictions"
            className="absolute left-0 top-full z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-neutral-200 bg-white p-1.5 shadow-xl dark:border-neutral-800 dark:bg-neutral-900"
          >
            <div className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-neutral-400 dark:text-neutral-500">
              <span className="flex items-center gap-1">
                <ListChecks className="h-3 w-3 text-red-600 dark:text-red-400" />
                <span>Predictions for &ldquo;{cleanQuery}&rdquo;</span>
              </span>
              <span className="font-mono text-[10px] text-neutral-400">Press Tab ⇥</span>
            </div>

            <div className="divide-y divide-neutral-100 dark:divide-neutral-800/60">
              {matches.map((item, index) => {
                const isSelected = index === selectedIndex;
                const matchLower = item.toLowerCase();
                const qLower = cleanQuery.toLowerCase();
                const startIdx = matchLower.indexOf(qLower);

                return (
                  <button
                    key={item}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => {
                      // prevent input blur
                      e.preventDefault();
                      applySuggestion(item);
                    }}
                    onMouseEnter={() => setSelectedIndex(index)}
                    className={cn(
                      'flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs transition',
                      isSelected
                        ? 'bg-red-50 text-red-900 font-medium dark:bg-red-950/40 dark:text-red-200'
                        : 'text-neutral-800 hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-neutral-800/60',
                    )}
                  >
                    <span className="truncate">
                      {startIdx >= 0 ? (
                        <>
                          {item.slice(0, startIdx)}
                          <span className="font-bold underline decoration-red-500 underline-offset-2">
                            {item.slice(startIdx, startIdx + cleanQuery.length)}
                          </span>
                          {item.slice(startIdx + cleanQuery.length)}
                        </>
                      ) : (
                        item
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-1 font-mono text-[10px] text-neutral-400">
                      {isSelected ? (
                        <span className="inline-flex items-center gap-0.5 text-red-600 dark:text-red-400">
                          <span>Tab</span>
                          <CornerDownLeft className="h-2.5 w-2.5" />
                        </span>
                      ) : (
                        <ChevronRight className="h-3 w-3 opacity-60" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Quick clickable requirement pills */}
      {quickPicks.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            Quick add:
          </span>
          {quickPicks.slice(0, 5).map((qp) => (
            <button
              key={qp}
              type="button"
              onClick={() => addQuickPick(qp)}
              className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-700 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-300 dark:hover:border-red-900 dark:hover:bg-red-950/50 dark:hover:text-red-300"
            >
              <span>+</span>
              <span>{qp}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
