import {Check, ChevronDown, LocateFixed, MapPin, RefreshCw, Search, X} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  findKenyanCounty,
  findNearestKenyanCounty,
  formatKenyanLocation,
  KENYA_COUNTIES_ALPHABETICAL,
  parseKenyanLocation,
  type KenyaCountyDefinition,
  type LocationSource,
} from '../data/kenyaLocations.ts';
import {api} from '../lib/api.ts';

export const LocationSourceBadge: React.FC<{
  source?: LocationSource | null;
  compact?: boolean;
}> = ({source, compact = false}) => {
  const isGps = source === 'gps_verified';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-semibold ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
      } ${
        isGps
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
          : 'border-neutral-200 bg-neutral-100 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800/80 dark:text-neutral-300'
      }`}
    >
      {isGps ? (
        <LocateFixed className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} aria-hidden />
      ) : (
        <MapPin className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} aria-hidden />
      )}
      <span>{isGps ? 'GPS-verified' : 'Self-declared'}</span>
    </span>
  );
};

export interface KenyaLocationChange {
  location: string;
  county: string;
  subCounty: string;
  locationSource: LocationSource;
  verificationToken: string | null;
}

interface KenyaLocationPickerProps {
  value: string;
  locationSource?: LocationSource | null;
  verificationToken?: string | null;
  onChange: (next: KenyaLocationChange) => void;
  onAutoSaveGps?: (next: KenyaLocationChange) => Promise<void> | void;
  requireSubCountyForAutoSave?: boolean;
  required?: boolean;
  disabled?: boolean;
  showGpsButton?: boolean;
  compact?: boolean;
  idPrefix?: string;
  className?: string;
}

interface FilteredCountyEntry {
  county: KenyaCountyDefinition;
  directMatch: boolean;
  matchingSubCounties: string[];
}

function formatCountyCode(code: number): string {
  return String(code).padStart(3, '0');
}

export const KenyaLocationPicker: React.FC<KenyaLocationPickerProps> = ({
  value,
  locationSource = 'self_declared',
  verificationToken = null,
  onChange,
  onAutoSaveGps,
  requireSubCountyForAutoSave = true,
  required = false,
  disabled = false,
  showGpsButton = true,
  compact = false,
  idPrefix = 'kenya-location',
  className = '',
}) => {
  const parsed = useMemo(() => parseKenyanLocation(value), [value]);
  const matchedCounty = useMemo(() => findKenyanCounty(parsed.county), [parsed.county]);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [autoSavingGps, setAutoSavingGps] = useState(false);
  const [gpsStatusText, setGpsStatusText] = useState<string | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsVerifiedCounty, setGpsVerifiedCounty] = useState<string | null>(null);

  const [openMenu, setOpenMenu] = useState<'county' | 'subcounty' | null>(null);
  const [countySearch, setCountySearch] = useState('');
  const [subCountySearch, setSubCountySearch] = useState('');

  const containerRef = useRef<HTMLDivElement | null>(null);
  const countySearchInputRef = useRef<HTMLInputElement | null>(null);
  const subCountySearchInputRef = useRef<HTMLInputElement | null>(null);
  const pendingGpsSaveCountyRef = useRef<string | null>(null);

  const effectiveSource: LocationSource =
    verificationToken && gpsVerifiedCounty && parsed.county === gpsVerifiedCounty
      ? 'gps_verified'
      : locationSource === 'gps_verified' &&
          (!gpsVerifiedCounty || parsed.county === gpsVerifiedCounty)
        ? 'gps_verified'
        : 'self_declared';

  const subCounties = matchedCounty?.subCounties ?? [];
  const isBusy = disabled || gpsLoading || autoSavingGps;

  useEffect(() => {
    if (!openMenu) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  useEffect(() => {
    if (openMenu === 'county') {
      window.setTimeout(() => {
        countySearchInputRef.current?.focus();
      }, 20);
    } else {
      setCountySearch('');
    }
    if (openMenu === 'subcounty') {
      window.setTimeout(() => {
        subCountySearchInputRef.current?.focus();
      }, 20);
    } else {
      setSubCountySearch('');
    }
  }, [openMenu]);

  const filteredCounties = useMemo<FilteredCountyEntry[]>(() => {
    const q = countySearch.trim().toLowerCase();
    if (!q) {
      return KENYA_COUNTIES_ALPHABETICAL.map((county) => ({
        county,
        directMatch: true,
        matchingSubCounties: [],
      }));
    }

    const entries: FilteredCountyEntry[] = [];
    for (const county of KENYA_COUNTIES_ALPHABETICAL) {
      const codePadded = formatCountyCode(county.code);
      const directMatch =
        county.name.toLowerCase().includes(q) ||
        codePadded.includes(q) ||
        String(county.code) === q ||
        Boolean(county.aliases?.some((a) => a.toLowerCase().includes(q)));
      const matchingSubCounties = county.subCounties.filter((sub) =>
        sub.toLowerCase().includes(q),
      );
      if (directMatch || matchingSubCounties.length > 0) {
        entries.push({county, directMatch, matchingSubCounties});
      }
    }
    return entries;
  }, [countySearch]);

  const filteredSubCounties = useMemo(() => {
    const q = subCountySearch.trim().toLowerCase();
    if (!q) return [...subCounties];
    return subCounties.filter((sub) => sub.toLowerCase().includes(q));
  }, [subCounties, subCountySearch]);

  const triggerCls = (isOpen: boolean, isDisabled: boolean) =>
    `flex w-full items-center justify-between gap-2 rounded-lg border bg-white text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600/20 dark:bg-neutral-900 ${
      isDisabled
        ? 'cursor-not-allowed border-neutral-200 bg-neutral-100 text-neutral-500 dark:border-neutral-800 dark:bg-neutral-800/70 dark:text-neutral-400'
        : isOpen
          ? 'border-red-600'
          : 'border-neutral-300 hover:border-neutral-400 dark:border-neutral-700 dark:hover:border-neutral-500'
    } ${compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2.5 text-sm'}`;

  const handleSelectCountyEntry = (entry: FilteredCountyEntry) => {
    setGpsError(null);
    setGpsStatusText(null);
    pendingGpsSaveCountyRef.current = null;

    const nextCounty = entry.county;
    const keepsGps = Boolean(
      verificationToken && gpsVerifiedCounty && nextCounty.name === gpsVerifiedCounty,
    );
    if (!keepsGps) {
      setGpsVerifiedCounty(null);
    }

    const autoPickedSubCounty =
      !entry.directMatch && entry.matchingSubCounties.length === 1
        ? entry.matchingSubCounties[0]
        : '';

    onChange({
      location: formatKenyanLocation(nextCounty.name, autoPickedSubCounty),
      county: nextCounty.name,
      subCounty: autoPickedSubCounty,
      locationSource: keepsGps ? 'gps_verified' : 'self_declared',
      verificationToken: keepsGps ? verificationToken : null,
    });

    if (autoPickedSubCounty) {
      setOpenMenu(null);
    } else if (nextCounty.subCounties.length > 0) {
      setOpenMenu('subcounty');
    } else {
      setOpenMenu(null);
    }
  };

  const handleSubCountyChange = async (nextSubCounty: string) => {
    if (!matchedCounty) return;
    setGpsError(null);
    setOpenMenu(null);

    const keepsGps = Boolean(
      verificationToken && gpsVerifiedCounty && matchedCounty.name === gpsVerifiedCounty,
    );
    const next: KenyaLocationChange = {
      location: formatKenyanLocation(matchedCounty.name, nextSubCounty),
      county: matchedCounty.name,
      subCounty: nextSubCounty,
      locationSource: keepsGps ? 'gps_verified' : 'self_declared',
      verificationToken: keepsGps ? verificationToken : null,
    };

    onChange(next);

    if (
      onAutoSaveGps &&
      pendingGpsSaveCountyRef.current === matchedCounty.name &&
      keepsGps &&
      next.verificationToken
    ) {
      pendingGpsSaveCountyRef.current = null;
      setAutoSavingGps(true);
      setGpsStatusText(`Saving ${next.location} (GPS-verified)…`);
      try {
        await onAutoSaveGps(next);
        setGpsStatusText(`Saved ${next.location} via GPS.`);
      } catch (err) {
        setGpsStatusText(null);
        setGpsError(
          err instanceof Error
            ? err.message
            : 'Detected location, but automatic save failed. Click Save to apply.',
        );
      } finally {
        setAutoSavingGps(false);
      }
    }
  };

  const handleDetectGps = () => {
    if (isBusy) return;
    setGpsError(null);
    setGpsStatusText(null);
    setOpenMenu(null);

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsError('GPS is unavailable in this browser. Select your county and sub-county manually.');
      return;
    }

    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await api.reverseGeocodeLocation(
            pos.coords.latitude,
            pos.coords.longitude,
          );
          const parsedRes = parseKenyanLocation(res.location);
          const resolvedCounty =
            parsedRes.county ||
            findNearestKenyanCounty(pos.coords.latitude, pos.coords.longitude).name;
          const resolvedSubCounty = parsedRes.subCounty;
          const formattedLocation =
            formatKenyanLocation(resolvedCounty, resolvedSubCounty) || res.location;

          const next: KenyaLocationChange = {
            location: formattedLocation,
            county: resolvedCounty,
            subCounty: resolvedSubCounty,
            locationSource: 'gps_verified',
            verificationToken: null,
          };
          setGpsVerifiedCounty(resolvedCounty);
          onChange(next);

          if (onAutoSaveGps) {
            const needsSubCounty = requireSubCountyForAutoSave && !resolvedSubCounty;
            if (!needsSubCounty) {
              pendingGpsSaveCountyRef.current = null;
              setGpsLoading(false);
              setAutoSavingGps(true);
              setGpsStatusText(`Detected ${formattedLocation} via GPS — saving…`);
              try {
                await onAutoSaveGps(next);
                setGpsStatusText(`Saved ${formattedLocation} (GPS-verified).`);
              } catch (saveErr) {
                setGpsStatusText(
                  `Detected ${formattedLocation} via GPS — click Save profile to confirm.`,
                );
                setGpsError(
                  saveErr instanceof Error
                    ? saveErr.message
                    : 'Could not auto-save GPS residency.',
                );
              } finally {
                setAutoSavingGps(false);
              }
              return;
            }

            pendingGpsSaveCountyRef.current = resolvedCounty;
            setGpsStatusText(
              `Detected ${resolvedCounty} County via GPS — pick your sub-county below to save automatically.`,
            );
            setOpenMenu('subcounty');
          } else {
            setGpsStatusText(
              resolvedSubCounty
                ? `Detected ${formattedLocation} via GPS.`
                : `Detected ${resolvedCounty} County via GPS — choose your sub-county below.`,
            );
            if (!resolvedSubCounty) {
              setOpenMenu('subcounty');
            }
          }
        } catch (err) {
          setGpsError(
            err instanceof Error
              ? err.message
              : 'Could not resolve your GPS coordinates to a Kenyan county.',
          );
        } finally {
          setGpsLoading(false);
        }
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError(
            'Location access was denied. Enable GPS permission or select your county manually.',
          );
        } else if (err.code === err.TIMEOUT) {
          setGpsError('GPS timed out. Try again or select your county and sub-county manually.');
        } else {
          setGpsError('Unable to read GPS coordinates. Select your county and sub-county manually.');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10_000,
        maximumAge: 60_000,
      },
    );
  };

  const hasLegacyUnparsedValue = Boolean(value.trim() && !matchedCounty);

  return (
    <div ref={containerRef} className={`space-y-2 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <LocationSourceBadge source={effectiveSource} compact={compact} />
        {showGpsButton && (
          <button
            type="button"
            disabled={isBusy}
            onClick={handleDetectGps}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white font-medium text-neutral-700 transition hover:bg-neutral-50 hover:text-black disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 ${
              compact ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs'
            }`}
          >
            {gpsLoading || autoSavingGps ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-red-600" />
            ) : (
              <LocateFixed className="h-3.5 w-3.5 text-red-600" />
            )}
            <span>
              {gpsLoading
                ? 'Detecting GPS…'
                : autoSavingGps
                  ? 'Saving residency…'
                  : 'Use current GPS'}
            </span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {/* Searchable County combobox */}
        <div className="relative">
          <label
            htmlFor={`${idPrefix}-county`}
            className="mb-1 block text-[11px] font-medium text-neutral-600 dark:text-neutral-400"
          >
            County (47 Kenyan counties)
          </label>
          {required && (
            <input
              tabIndex={-1}
              aria-hidden="true"
              required
              value={matchedCounty?.name || ''}
              onChange={() => {}}
              className="pointer-events-none absolute inset-x-0 bottom-0 h-0 opacity-0"
            />
          )}
          <button
            id={`${idPrefix}-county`}
            type="button"
            role="combobox"
            aria-expanded={openMenu === 'county'}
            aria-haspopup="listbox"
            disabled={isBusy}
            onClick={() =>
              setOpenMenu((prev) => (prev === 'county' ? null : 'county'))
            }
            className={triggerCls(openMenu === 'county', isBusy)}
          >
            <span className="flex min-w-0 items-center gap-2">
              <MapPin
                className={`shrink-0 ${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} ${
                  matchedCounty
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-neutral-400 dark:text-neutral-500'
                }`}
              />
              {matchedCounty ? (
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  <span className="truncate font-medium text-neutral-900 dark:text-neutral-100">
                    {matchedCounty.name}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-neutral-500 dark:text-neutral-400">
                    {formatCountyCode(matchedCounty.code)}
                  </span>
                </span>
              ) : (
                <span className="truncate text-neutral-400 dark:text-neutral-500">
                  Select county…
                </span>
              )}
            </span>
            <ChevronDown
              className={`shrink-0 text-neutral-400 transition-transform dark:text-neutral-500 ${
                compact ? 'h-3.5 w-3.5' : 'h-4 w-4'
              } ${openMenu === 'county' ? 'rotate-180 text-red-600 dark:text-red-400' : ''}`}
            />
          </button>

          {openMenu === 'county' && (
            <div className="absolute right-0 left-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-lg dark:border-neutral-800 dark:bg-neutral-900">
              <div className="border-b border-neutral-200 bg-neutral-50 p-2.5 dark:border-neutral-800 dark:bg-neutral-950">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
                  <input
                    ref={countySearchInputRef}
                    type="search"
                    value={countySearch}
                    onChange={(e) => setCountySearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (filteredCounties.length > 0) {
                          handleSelectCountyEntry(filteredCounties[0]);
                        }
                      }
                    }}
                    placeholder="Search county, code, or sub-county…"
                    className="w-full rounded-lg border border-neutral-300 bg-white py-2 pr-8 pl-8 text-xs text-black placeholder-neutral-400 focus:border-red-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder-neutral-500"
                  />
                  {countySearch && (
                    <button
                      type="button"
                      onClick={() => setCountySearch('')}
                      aria-label="Clear county search"
                      className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-neutral-400 hover:text-black dark:hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  <span>All 47 Kenyan counties</span>
                  <span className="font-mono tabular-nums">
                    {filteredCounties.length} of {KENYA_COUNTIES_ALPHABETICAL.length}
                  </span>
                </div>
              </div>

              <div
                role="listbox"
                aria-label="Kenyan counties"
                className="max-h-60 divide-y divide-neutral-100 overflow-y-auto dark:divide-neutral-800"
              >
                {filteredCounties.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    No Kenyan county or sub-county matches &ldquo;{countySearch}&rdquo;.
                  </div>
                ) : (
                  filteredCounties.map((entry) => {
                    const {county, directMatch, matchingSubCounties} = entry;
                    const selected = matchedCounty?.code === county.code;
                    return (
                      <button
                        key={county.code}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => handleSelectCountyEntry(entry)}
                        className={`flex w-full items-start justify-between gap-2 px-3.5 py-2 text-left transition ${
                          selected
                            ? 'bg-red-50/70 text-black dark:bg-red-950/40 dark:text-white'
                            : 'bg-white text-neutral-800 hover:bg-neutral-50 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] font-semibold text-neutral-400 dark:text-neutral-500">
                              {formatCountyCode(county.code)}
                            </span>
                            <span className="text-xs font-semibold text-black dark:text-white">
                              {county.name}
                            </span>
                          </div>
                          {!directMatch && matchingSubCounties.length > 0 ? (
                            <div className="mt-0.5 pl-6 text-[11px] text-red-700 dark:text-red-400">
                              Sub-county: {matchingSubCounties.slice(0, 3).join(', ')}
                              {matchingSubCounties.length > 3 ? '…' : ''}
                            </div>
                          ) : (
                            <div className="mt-0.5 pl-6 text-[10px] text-neutral-500 dark:text-neutral-400">
                              {county.subCounties.length} sub-counties
                            </div>
                          )}
                        </div>
                        {selected && (
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Searchable Sub-county / Constituency combobox */}
        <div className="relative">
          <label
            htmlFor={`${idPrefix}-subcounty`}
            className="mb-1 block text-[11px] font-medium text-neutral-600 dark:text-neutral-400"
          >
            Sub-county / Constituency
          </label>
          {required && Boolean(matchedCounty) && (
            <input
              tabIndex={-1}
              aria-hidden="true"
              required
              value={parsed.subCounty}
              onChange={() => {}}
              className="pointer-events-none absolute inset-x-0 bottom-0 h-0 opacity-0"
            />
          )}
          <button
            id={`${idPrefix}-subcounty`}
            type="button"
            role="combobox"
            aria-expanded={openMenu === 'subcounty'}
            aria-haspopup="listbox"
            disabled={isBusy || !matchedCounty}
            onClick={() =>
              setOpenMenu((prev) => (prev === 'subcounty' ? null : 'subcounty'))
            }
            className={triggerCls(openMenu === 'subcounty', isBusy || !matchedCounty)}
          >
            <span className="truncate">
              {parsed.subCounty ? (
                <span className="font-medium text-neutral-900 dark:text-neutral-100">
                  {parsed.subCounty}
                </span>
              ) : (
                <span className="text-neutral-400 dark:text-neutral-500">
                  {matchedCounty
                    ? `Select sub-county in ${matchedCounty.name}…`
                    : 'Select county first'}
                </span>
              )}
            </span>
            <ChevronDown
              className={`shrink-0 text-neutral-400 transition-transform dark:text-neutral-500 ${
                compact ? 'h-3.5 w-3.5' : 'h-4 w-4'
              } ${openMenu === 'subcounty' ? 'rotate-180 text-red-600 dark:text-red-400' : ''}`}
            />
          </button>

          {openMenu === 'subcounty' && matchedCounty && (
            <div className="absolute right-0 left-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-lg dark:border-neutral-800 dark:bg-neutral-900">
              <div className="border-b border-neutral-200 bg-neutral-50 p-2.5 dark:border-neutral-800 dark:bg-neutral-950">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
                  <input
                    ref={subCountySearchInputRef}
                    type="search"
                    value={subCountySearch}
                    onChange={(e) => setSubCountySearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (filteredSubCounties.length > 0) {
                          void handleSubCountyChange(filteredSubCounties[0]);
                        }
                      }
                    }}
                    placeholder={`Search sub-county in ${matchedCounty.name}…`}
                    className="w-full rounded-lg border border-neutral-300 bg-white py-2 pr-8 pl-8 text-xs text-black placeholder-neutral-400 focus:border-red-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder-neutral-500"
                  />
                  {subCountySearch && (
                    <button
                      type="button"
                      onClick={() => setSubCountySearch('')}
                      aria-label="Clear sub-county search"
                      className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-neutral-400 hover:text-black dark:hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  <span>{matchedCounty.name} sub-counties</span>
                  <span className="font-mono tabular-nums">
                    {filteredSubCounties.length} of {subCounties.length}
                  </span>
                </div>
              </div>

              <div
                role="listbox"
                aria-label={`${matchedCounty.name} sub-counties`}
                className="max-h-56 divide-y divide-neutral-100 overflow-y-auto dark:divide-neutral-800"
              >
                {filteredSubCounties.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    No sub-county in {matchedCounty.name} matches &ldquo;{subCountySearch}&rdquo;.
                  </div>
                ) : (
                  filteredSubCounties.map((sub) => {
                    const selected = parsed.subCounty === sub;
                    return (
                      <button
                        key={sub}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => void handleSubCountyChange(sub)}
                        className={`flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs transition ${
                          selected
                            ? 'bg-red-50/70 font-semibold text-black dark:bg-red-950/40 dark:text-white'
                            : 'bg-white font-medium text-neutral-800 hover:bg-neutral-50 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
                        }`}
                      >
                        <span className="truncate">{sub}</span>
                        {selected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {hasLegacyUnparsedValue && (
        <p className="text-[11px] text-amber-700 dark:text-amber-400">
          Saved value &ldquo;{value}&rdquo; is not a standardized county/sub-county — select your Kenyan county and sub-county above to update.
        </p>
      )}
      {gpsStatusText && (
        <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
          {gpsStatusText}
        </p>
      )}
      {gpsError && (
        <p className="text-[11px] text-amber-700 dark:text-amber-400">
          {gpsError}
        </p>
      )}
    </div>
  );
};
