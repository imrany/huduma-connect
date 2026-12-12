import {LocateFixed, MapPin, RefreshCw} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {
  findKenyanCounty,
  formatKenyanLocation,
  KENYA_COUNTIES_ALPHABETICAL,
  parseKenyanLocation,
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
  required?: boolean;
  disabled?: boolean;
  showGpsButton?: boolean;
  compact?: boolean;
  idPrefix?: string;
  className?: string;
}

export const KenyaLocationPicker: React.FC<KenyaLocationPickerProps> = ({
  value,
  locationSource = 'self_declared',
  verificationToken = null,
  onChange,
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
  const [gpsStatusText, setGpsStatusText] = useState<string | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsVerifiedCounty, setGpsVerifiedCounty] = useState<string | null>(null);

  const effectiveSource: LocationSource =
    verificationToken && gpsVerifiedCounty && parsed.county === gpsVerifiedCounty
      ? 'gps_verified'
      : locationSource === 'gps_verified' &&
          (!gpsVerifiedCounty || parsed.county === gpsVerifiedCounty)
        ? 'gps_verified'
        : 'self_declared';

  const subCounties = matchedCounty?.subCounties ?? [];

  const selectCls = `w-full rounded-lg border border-neutral-300 bg-white text-neutral-900 focus:border-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600/20 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:disabled:bg-neutral-800/70 dark:disabled:text-neutral-400 ${
    compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2.5 text-sm'
  }`;

  const handleCountyChange = (nextCountyName: string) => {
    setGpsError(null);
    setGpsStatusText(null);
    const nextCounty = findKenyanCounty(nextCountyName);
    if (!nextCounty) {
      setGpsVerifiedCounty(null);
      onChange({
        location: '',
        county: '',
        subCounty: '',
        locationSource: 'self_declared',
        verificationToken: null,
      });
      return;
    }

    const keepsGps = Boolean(
      verificationToken && gpsVerifiedCounty && nextCounty.name === gpsVerifiedCounty,
    );
    if (!keepsGps) {
      setGpsVerifiedCounty(null);
    }

    onChange({
      location: formatKenyanLocation(nextCounty.name, ''),
      county: nextCounty.name,
      subCounty: '',
      locationSource: keepsGps ? 'gps_verified' : 'self_declared',
      verificationToken: keepsGps ? verificationToken : null,
    });
  };

  const handleSubCountyChange = (nextSubCounty: string) => {
    if (!matchedCounty) return;
    setGpsError(null);
    const keepsGps = Boolean(
      verificationToken && gpsVerifiedCounty && matchedCounty.name === gpsVerifiedCounty,
    );
    onChange({
      location: formatKenyanLocation(matchedCounty.name, nextSubCounty),
      county: matchedCounty.name,
      subCounty: nextSubCounty,
      locationSource: keepsGps ? 'gps_verified' : 'self_declared',
      verificationToken: keepsGps ? verificationToken : null,
    });
  };

  const handleDetectGps = () => {
    if (disabled || gpsLoading) return;
    setGpsError(null);
    setGpsStatusText(null);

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
          setGpsVerifiedCounty(res.county);
          setGpsStatusText(
            res.subCounty
              ? `Detected ${res.formatted} via GPS.`
              : `Detected ${res.county} County via GPS — choose your sub-county below.`,
          );
          onChange({
            location: res.formatted,
            county: res.county,
            subCounty: res.subCounty,
            locationSource: 'gps_verified',
            verificationToken: res.locationVerificationToken,
          });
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
    <div className={`space-y-2 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <LocationSourceBadge source={effectiveSource} compact={compact} />
        {showGpsButton && (
          <button
            type="button"
            disabled={disabled || gpsLoading}
            onClick={handleDetectGps}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white font-medium text-neutral-700 transition hover:bg-neutral-50 hover:text-black disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 ${
              compact ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs'
            }`}
          >
            {gpsLoading ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-red-600" />
            ) : (
              <LocateFixed className="h-3.5 w-3.5 text-red-600" />
            )}
            <span>{gpsLoading ? 'Detecting GPS…' : 'Use current GPS'}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div>
          <label
            htmlFor={`${idPrefix}-county`}
            className="mb-1 block text-[11px] font-medium text-neutral-600 dark:text-neutral-400"
          >
            County (47 Kenyan counties)
          </label>
          <select
            id={`${idPrefix}-county`}
            required={required}
            disabled={disabled || gpsLoading}
            value={matchedCounty?.name || ''}
            onChange={(e) => handleCountyChange(e.target.value)}
            className={selectCls}
          >
            <option value="">Select county…</option>
            {KENYA_COUNTIES_ALPHABETICAL.map((c) => (
              <option key={c.code} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-subcounty`}
            className="mb-1 block text-[11px] font-medium text-neutral-600 dark:text-neutral-400"
          >
            Sub-county / Constituency
          </label>
          <select
            id={`${idPrefix}-subcounty`}
            required={required && Boolean(matchedCounty)}
            disabled={disabled || gpsLoading || !matchedCounty}
            value={parsed.subCounty}
            onChange={(e) => handleSubCountyChange(e.target.value)}
            className={selectCls}
          >
            <option value="">
              {matchedCounty ? `Select sub-county in ${matchedCounty.name}…` : 'Select county first'}
            </option>
            {subCounties.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>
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
