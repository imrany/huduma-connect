import {Link} from '@tanstack/react-router';
import {Check, Handshake, Search, X} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import type {EventSponsorItem, EventSponsorOption} from '../../lib/api.ts';
import {MediaImage} from '../MediaPlaceholder.tsx';
import {Skeleton} from '../ui/skeleton.tsx';

function formatTier(tier: EventSponsorItem['tier']): string {
  if (tier === 'platinum') return 'Platinum';
  if (tier === 'gold') return 'Gold';
  if (tier === 'silver') return 'Silver';
  return 'Partner';
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export const SponsorMiniAvatar: React.FC<{
  name: string;
  logoUrl: string | null;
  accentColor: string;
  sizeClassName?: string;
}> = ({name, logoUrl, accentColor, sizeClassName = 'h-8 w-8'}) => {
  const [broken, setBroken] = useState(false);
  if (logoUrl && !broken) {
    return (
      <div
        className={`${sizeClassName} shrink-0 overflow-hidden rounded-md border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900`}
      >
        <MediaImage
          src={logoUrl}
          alt=""
          referrerPolicy="no-referrer"
          wrapperClassName="h-full w-full"
          className="h-full w-full object-contain p-0.5"
          onError={() => setBroken(true)}
        />
      </div>
    );
  }
  return (
    <div
      className={`${sizeClassName} flex shrink-0 items-center justify-center rounded-md text-[10px] font-bold text-white`}
      style={{backgroundColor: accentColor || '#059669'}}
      aria-hidden="true"
    >
      {initialsOf(name)}
    </div>
  );
};

interface EventSponsorsPickerProps {
  options: EventSponsorOption[];
  selectedIds: number[];
  onChange: (nextIds: number[]) => void;
  loading?: boolean;
  disabled?: boolean;
  canManageSponsors?: boolean;
  className?: string;
}

export const EventSponsorsPicker: React.FC<EventSponsorsPickerProps> = ({
  options,
  selectedIds,
  onChange,
  loading = false,
  disabled = false,
  canManageSponsors = false,
  className = '',
}) => {
  const [search, setSearch] = useState('');
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const orderedSelected = useMemo(() => {
    const byId = new Map(options.map((sp) => [sp.id, sp]));
    return selectedIds
      .map((id) => byId.get(id))
      .filter((sp): sp is EventSponsorOption => Boolean(sp));
  }, [options, selectedIds]);

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((sp) =>
      [sp.name, sp.category, sp.tier].some((val) => val.toLowerCase().includes(q)),
    );
  }, [options, search]);

  const toggleSponsor = (id: number) => {
    if (disabled) return;
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  return (
    <div className={`min-w-0 space-y-2.5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Event partners &amp; sponsors (optional)
          </span>
          <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
            Select organizations supporting this event to feature their logos on the event page.
          </span>
        </div>
        {selectedIds.length > 0 && !disabled && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-[11px] font-medium text-neutral-500 transition hover:text-black dark:text-neutral-400 dark:hover:text-white"
          >
            Clear selection ({selectedIds.length})
          </button>
        )}
      </div>

      {orderedSelected.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {orderedSelected.map((sp) => (
            <span
              key={sp.id}
              className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 bg-neutral-50 py-1 pl-1.5 pr-2 text-xs font-medium text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800/80 dark:text-neutral-100"
            >
              <SponsorMiniAvatar
                name={sp.name}
                logoUrl={sp.logoUrl}
                accentColor={sp.accentColor}
                sizeClassName="h-5 w-5"
              />
              <span className="max-w-[160px] truncate">{sp.name}</span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => toggleSponsor(sp.id)}
                  aria-label={`Remove ${sp.name}`}
                  className="ml-0.5 rounded text-neutral-400 transition hover:text-black dark:hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="status" aria-busy="true" aria-label="Loading sponsors">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-14 rounded-lg border border-neutral-200 dark:border-neutral-800" />
          ))}
        </div>
      ) : options.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-neutral-300 bg-neutral-50/70 px-3.5 py-3 text-xs text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900/50 dark:text-neutral-400">
          <div className="flex items-center gap-2.5">
            <Handshake className="h-4 w-4 shrink-0 text-neutral-400" aria-hidden="true" />
            <span>No partners or sponsors have been added yet.</span>
          </div>
          {canManageSponsors && (
            <Link
              to="/admin/sponsors"
              className="font-semibold text-black underline decoration-neutral-300 underline-offset-2 transition hover:decoration-black dark:text-white dark:decoration-neutral-600 dark:hover:decoration-white"
            >
              Manage sponsors
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {options.length > 4 && (
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter partners by name, category, or tier..."
                aria-label="Filter event partners"
                className="h-8 w-full rounded-lg border border-neutral-200 bg-white pl-8 pr-3 text-xs text-black placeholder-neutral-400 focus:border-red-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder-neutral-500"
              />
            </div>
          )}

          {filteredOptions.length === 0 ? (
            <p className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-xs text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-400">
              No partners match &ldquo;{search.trim()}&rdquo;.
            </p>
          ) : (
            <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
              {filteredOptions.map((sp) => {
                const selected = selectedSet.has(sp.id);
                return (
                  <button
                    key={sp.id}
                    type="button"
                    disabled={disabled}
                    aria-pressed={selected}
                    onClick={() => toggleSponsor(sp.id)}
                    className={`flex min-w-0 items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                      selected
                        ? 'border-black bg-neutral-50 ring-1 ring-black dark:border-white dark:bg-neutral-800/80 dark:ring-white'
                        : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900/70 dark:hover:border-neutral-600'
                    }`}
                  >
                    <SponsorMiniAvatar
                      name={sp.name}
                      logoUrl={sp.logoUrl}
                      accentColor={sp.accentColor}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-black dark:text-white">
                        {sp.name}
                      </div>
                      <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                        {[formatTier(sp.tier), sp.category, !sp.isActive ? 'Paused' : '']
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition ${
                        selected
                          ? 'border-black bg-black text-white dark:border-white dark:bg-white dark:text-black'
                          : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-950'
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
