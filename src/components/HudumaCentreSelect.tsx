import {Check, ChevronDown, MapPin, Search, X} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {KENYA_HUDUMA_CENTRES} from '../data/hudumaCentres.ts';

interface HudumaCentreSelectProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  compact?: boolean;
  required?: boolean;
  id?: string;
}

export const HudumaCentreSelect: React.FC<HudumaCentreSelectProps> = ({
  value,
  onChange,
  placeholder = 'Select one of 61 Huduma Centres in Kenya...',
  compact = false,
  required = false,
  id,
}) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 20);
    } else {
      setSearch('');
    }
  }, [open]);

  const filteredCentres = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return KENYA_HUDUMA_CENTRES;
    return KENYA_HUDUMA_CENTRES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.county.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.label.toLowerCase().includes(q),
    );
  }, [search]);

  return (
    <div ref={containerRef} className="relative">
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-0 opacity-0"
        />
      )}

      <button
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((prev) => !prev)}
        className={`flex w-full items-center justify-between gap-2 rounded-lg border bg-white text-left transition focus:outline-none dark:bg-neutral-900 ${
          open ? 'border-red-600' : 'border-slate-300 hover:border-slate-400 dark:border-neutral-700 dark:hover:border-neutral-500'
        } ${compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2.5 text-sm'}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <MapPin
            className={`shrink-0 ${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} ${
              value ? 'text-red-600 dark:text-red-400' : 'text-slate-400 dark:text-neutral-500'
            }`}
          />
          <span
            className={`truncate ${
              value ? 'font-medium text-slate-900 dark:text-neutral-100' : 'text-slate-400 dark:text-neutral-500'
            }`}
          >
            {value || placeholder}
          </span>
        </span>
        <ChevronDown
          className={`shrink-0 text-slate-400 transition-transform dark:text-neutral-500 ${
            compact ? 'h-3.5 w-3.5' : 'h-4 w-4'
          } ${open ? 'rotate-180 text-red-600 dark:text-red-400' : ''}`}
        />
      </button>

      {open && (
        <div className="absolute right-0 left-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-lg dark:border-neutral-800 dark:bg-neutral-900">
          <div className="border-b border-neutral-200 bg-neutral-50 p-2.5 dark:border-neutral-800 dark:bg-neutral-950">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
              <input
                ref={searchInputRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (filteredCentres.length > 0) {
                      onChange(filteredCentres[0].label);
                      setOpen(false);
                    }
                  }
                }}
                placeholder="Search Huduma Centre, county, or road..."
                className="w-full rounded-lg border border-neutral-300 bg-white py-2 pr-8 pl-8 text-xs text-black placeholder-neutral-400 focus:border-red-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder-neutral-500"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-neutral-400 hover:text-black dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
              <span>All Kenya Huduma Centres</span>
              <span className="font-mono tabular-nums">
                {filteredCentres.length} of {KENYA_HUDUMA_CENTRES.length}
              </span>
            </div>
          </div>

          <div
            role="listbox"
            aria-label="Kenya Huduma Centres"
            className="max-h-64 divide-y divide-neutral-100 overflow-y-auto dark:divide-neutral-800"
          >
            {filteredCentres.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                No Huduma Centre matches &ldquo;{search}&rdquo;.
              </div>
            ) : (
              filteredCentres.map((centre) => {
                const selected = value === centre.label;
                return (
                  <button
                    key={centre.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onChange(centre.label);
                      setOpen(false);
                    }}
                    className={`flex w-full items-start justify-between gap-2 px-3.5 py-2.5 text-left transition ${
                      selected
                        ? 'bg-red-50/70 text-black dark:bg-red-950/40 dark:text-white'
                        : 'bg-white text-neutral-800 hover:bg-neutral-50 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-black dark:text-white">{centre.name}</span>
                        <span className="font-mono text-[10px] font-semibold text-red-600 dark:text-red-400">
                          {centre.county}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">{centre.address}</div>
                    </div>
                    {selected && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
