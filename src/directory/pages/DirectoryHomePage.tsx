import {useNavigate, useSearch} from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Check,
  ExternalLink,
  Info,
  LayoutGrid,
  List,
  Loader2,
  LocateFixed,
  MapPin,
  Moon,
  Plus,
  Search,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {useToast} from '../../context/ToastContext.tsx';
import {
  readCentreAdvisories,
  subscribeCentreAdvisories,
  type CentreAdvisory,
} from '../../lib/directoryLocalState.ts';
import {
  ALL_DOC_TAGS,
  DIRECTORY_AGENCIES,
  DIRECTORY_SERVICES,
  LIFE_EVENT_BUNDLES,
  getServiceById,
  type DocTag,
  type FeeKind,
  type SpeedBucket,
} from '../catalog.ts';
import {
  HUDUMA_CENTRE_PRESETS,
  findCentrePresetById,
  findNearestCentres,
  formatDistanceKm,
  type NearestCentreMatch,
} from '../centres.ts';
import {PWAInstallButton} from '../components/PWAInstallButton.tsx';
import {ServiceDetailDrawer} from '../components/ServiceDetailDrawer.tsx';
import {SituationFinder} from '../components/SituationFinder.tsx';
import {buildMapsDirectionsUrl} from '../guidance.ts';
import {localizeCategory, localizeDeskStatus, localizeService} from '../localize.ts';
import {useDirectoryState} from '../store.ts';

type SortMode = 'popular' | 'fastest' | 'lowest-fee' | 'fewest-docs' | 'agency';
type ViewMode = 'table' | 'cards';

const QUICK_LOOKUPS = [
  'National ID',
  'Good Conduct',
  'KRA PIN',
  'Passport',
  'Birth Certificate',
  'Driving Licence',
] as const;

export const DirectoryHomePage: React.FC = () => {
  const {lang, setLang, t} = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();
  const search = useSearch({strict: false}) as {
    q?: string;
    agency?: string;
    service?: string;
    fee?: string;
  };
  const {
    state,
    toggleBagService,
    addBagServices,
    recordSearch,
    updateCentreProfile,
    setThemeMode,
  } = useDirectoryState();

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState(search.q ?? '');
  const [selectedAgency, setSelectedAgency] = useState<string>(search.agency ?? 'all');
  const [selectedFee, setSelectedFee] = useState<'all' | FeeKind>(
    search.fee === 'free' || search.fee === 'cashless' || search.fee === 'statutory'
      ? search.fee
      : 'all',
  );
  const [selectedSpeed, setSelectedSpeed] = useState<'all' | SpeedBucket>('all');
  const [selectedDocs, setSelectedDocs] = useState<DocTag[]>([]);
  const [sortBy, setSortBy] = useState<SortMode>('popular');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [activeServiceId, setActiveServiceId] = useState<string | null>(search.service ?? null);
  const [advisories, setAdvisories] = useState<CentreAdvisory[]>(() => readCentreAdvisories());
  const [locating, setLocating] = useState(false);
  const [nearestMatches, setNearestMatches] = useState<NearestCentreMatch[] | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);

  const selectCentrePreset = (presetId: string) => {
    const preset = findCentrePresetById(presetId);
    if (!preset) return;
    updateCentreProfile({
      centreId: preset.id,
      centerName: preset.name,
      centerLocation: preset.location,
      serviceHours: preset.hours,
    });
    toast.success(t(`Switched to ${preset.name}.`, `Umehamia ${preset.name}.`));
  };

  const handleFindNearestCentre = () => {
    setLocationError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationError(
        t(
          'Location is not available on this device. Please choose a centre from the list.',
          'Eneo halipatikani kwenye kifaa hiki. Tafadhali chagua kituo kwenye orodha.',
        ),
      );
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const matches = findNearestCentres(pos.coords.latitude, pos.coords.longitude, 3);
        setNearestMatches(matches);
        if (matches.length > 0) {
          const top = matches[0];
          updateCentreProfile({
            centreId: top.centre.id,
            centerName: top.centre.name,
            centerLocation: top.centre.location,
            serviceHours: top.centre.hours,
          });
          toast.success(
            t(
              `Nearest centre: ${top.centre.name} (~${formatDistanceKm(top.distanceKm)} away).`,
              `Kituo cha karibu: ${top.centre.name} (~${formatDistanceKm(top.distanceKm)}).`,
            ),
          );
        }
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setLocationError(
            t(
              'Location permission was denied. You can allow it in your browser settings or pick your centre from the list.',
              'Ruhusa ya eneo ilikataliwa. Unaweza kuiruhusu kwenye mipangilio au kuchagua kituo kwenye orodha.',
            ),
          );
        } else if (err.code === err.TIMEOUT) {
          setLocationError(
            t(
              'Could not get your location in time. Please try again or pick a centre from the list.',
              'Haikuwezekana kupata eneo lako kwa muda. Jaribu tena au chagua kituo kwenye orodha.',
            ),
          );
        } else {
          setLocationError(
            t(
              'Could not determine your location right now. Please choose a centre from the list.',
              'Haikuwezekana kutambua eneo lako sasa. Chagua kituo kwenye orodha.',
            ),
          );
        }
      },
      {enableHighAccuracy: false, timeout: 10000, maximumAge: 300000},
    );
  };

  useEffect(() => {
    return subscribeCentreAdvisories(() => setAdvisories(readCentreAdvisories()));
  }, []);

  // Sync URL query params if navigated from Agencies / QR code
  useEffect(() => {
    if (search.agency !== undefined) setSelectedAgency(search.agency || 'all');
    if (search.q !== undefined) setQuery(search.q);
    if (search.service !== undefined) setActiveServiceId(search.service || null);
    if (search.fee === 'free' || search.fee === 'cashless' || search.fee === 'statutory') {
      setSelectedFee(search.fee);
    }
  }, [search.agency, search.q, search.service, search.fee]);

  // Global "/" and Cmd/Ctrl+K keyboard shortcut to focus search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === '/' && !inField && !activeServiceId) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeServiceId]);

  const activeService = useMemo(
    () => getServiceById(activeServiceId) ?? null,
    [activeServiceId],
  );

  const openService = (id: string) => {
    setActiveServiceId(id);
    if (query.trim().length >= 2) recordSearch(query);
    void navigate({
      to: '/',
      search: (prev) => ({...prev, service: id}),
      replace: true,
    });
  };

  const closeService = () => {
    setActiveServiceId(null);
    void navigate({
      to: '/',
      search: (prev) => {
        const next = {...(prev as Record<string, unknown>)};
        delete next.service;
        return next;
      },
      replace: true,
    });
  };

  const toggleDocFilter = (tag: DocTag) => {
    setSelectedDocs((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const clearAllFilters = () => {
    setQuery('');
    setSelectedAgency('all');
    setSelectedFee('all');
    setSelectedSpeed('all');
    setSelectedDocs([]);
  };

  const filtered = useMemo(() => {
    const tokens = query
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const list = DIRECTORY_SERVICES.filter((svc) => {
      if (selectedAgency !== 'all' && svc.agencyId !== selectedAgency && svc.agencyCode.toLowerCase() !== selectedAgency.toLowerCase()) {
        return false;
      }
      if (selectedFee !== 'all' && svc.feeKind !== selectedFee) return false;
      if (selectedSpeed !== 'all' && svc.speedBucket !== selectedSpeed) return false;
      if (selectedDocs.length > 0 && !selectedDocs.every((d) => svc.docTags.includes(d))) {
        return false;
      }
      if (tokens.length > 0 && !tokens.every((tok) => svc.searchText.includes(tok))) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'fastest') return a.minDays - b.minDays || a.popularityRank - b.popularityRank;
      if (sortBy === 'lowest-fee') {
        const fa = a.feeMinKsh ?? 999999;
        const fb = b.feeMinKsh ?? 999999;
        return fa - fb || a.name.localeCompare(b.name);
      }
      if (sortBy === 'fewest-docs') {
        return a.requirements.length - b.requirements.length || a.name.localeCompare(b.name);
      }
      if (sortBy === 'agency') {
        return a.agencyName.localeCompare(b.agencyName) || a.name.localeCompare(b.name);
      }
      return a.popularityRank - b.popularityRank || a.name.localeCompare(b.name);
    });
  }, [query, selectedAgency, selectedFee, selectedSpeed, selectedDocs, sortBy]);

  const activeFilterCount =
    (selectedAgency !== 'all' ? 1 : 0) +
    (selectedFee !== 'all' ? 1 : 0) +
    (selectedSpeed !== 'all' ? 1 : 0) +
    selectedDocs.length;

  const isDark =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

  const handleApplyBundle = (bundleId: string) => {
    const bundle = LIFE_EVENT_BUNDLES.find((b) => b.id === bundleId);
    if (!bundle) return;
    addBagServices(bundle.serviceIds);
    toast.success(
      t(
        `Added ${bundle.serviceIds.length} services to your Visit Bag.`,
        `Huduma ${bundle.serviceIds.length} zimeongezwa kwenye Mfuko wa Ziara.`,
      ),
    );
    void navigate({to: '/visit'});
  };

  const renderFiltersContent = () => (
    <div className="space-y-6">
      {/* Fee filter */}
      <div>
        <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
          {t('Official Fee', 'Ada Rasmi')}
        </h3>
        <div className="mt-2.5 flex flex-col gap-1">
          {(
            [
              {id: 'all', label: t('All services', 'Huduma zote')},
              {id: 'free', label: t('Free only', 'Bure pekee')},
              {id: 'cashless', label: t('Cashless (eCitizen)', 'eCitizen (Mtandao)')},
              {id: 'statutory', label: t('Statutory fee', 'Ada ya kisheria')},
            ] as const
          ).map((opt) => {
            const active = selectedFee === opt.id;
            const count =
              opt.id === 'all'
                ? DIRECTORY_SERVICES.length
                : DIRECTORY_SERVICES.filter((s) => s.feeKind === opt.id).length;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedFee(opt.id)}
                className={`flex min-h-[36px] items-center justify-between rounded-md px-2.5 text-xs transition-colors ${
                  active
                    ? 'bg-neutral-950 font-semibold text-white dark:bg-white dark:text-neutral-950'
                    : 'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-900'
                }`}
              >
                <span>{opt.label}</span>
                <span className={`font-mono tabular-nums ${active ? 'opacity-80' : 'text-neutral-400'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Turnaround speed */}
      <div className="border-t border-neutral-200 pt-5 dark:border-neutral-800">
        <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
          {t('Charter Turnaround', 'Muda wa Huduma')}
        </h3>
        <div className="mt-2.5 flex flex-col gap-1">
          {(
            [
              {id: 'all', label: t('Any timeline', 'Muda wowote')},
              {id: 'instant', label: t('Same day / instant', 'Siku hiyo hiyo')},
              {id: 'days', label: t('1 – 5 working days', 'Siku 1 – 5 za kazi')},
              {id: 'weeks', label: t('1 – 3+ weeks', 'Wiki 1 – 3+')},
            ] as const
          ).map((opt) => {
            const active = selectedSpeed === opt.id;
            const count =
              opt.id === 'all'
                ? DIRECTORY_SERVICES.length
                : DIRECTORY_SERVICES.filter((s) => s.speedBucket === opt.id).length;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedSpeed(opt.id)}
                className={`flex min-h-[36px] items-center justify-between rounded-md px-2.5 text-xs transition-colors ${
                  active
                    ? 'bg-neutral-950 font-semibold text-white dark:bg-white dark:text-neutral-950'
                    : 'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-900'
                }`}
              >
                <span>{opt.label}</span>
                <span className={`font-mono tabular-nums ${active ? 'opacity-80' : 'text-neutral-400'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Required documents filter */}
      <div className="border-t border-neutral-200 pt-5 dark:border-neutral-800">
        <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
          {t('Document required', 'Nyaraka inayohitajika')}
        </h3>
        <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
          {t('Match services requiring these items', 'Chuja huduma zinazohitaji hizi')}
        </p>
        <div className="mt-2.5 flex flex-col gap-1">
          {ALL_DOC_TAGS.map((tag) => {
            const active = selectedDocs.includes(tag);
            const count = DIRECTORY_SERVICES.filter((s) => s.docTags.includes(tag)).length;
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={active}
                onClick={() => toggleDocFilter(tag)}
                className={`flex min-h-[34px] items-center justify-between rounded-md px-2.5 text-xs transition-colors ${
                  active
                    ? 'bg-red-600 font-semibold text-white'
                    : 'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-900'
                }`}
              >
                <span className="truncate">{tag}</span>
                <span className={`font-mono tabular-nums ${active ? 'opacity-85' : 'text-neutral-400'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Agencies */}
      <div className="border-t border-neutral-200 pt-5 dark:border-neutral-800">
        <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
          {t('Government Agency', 'Shirika la Serikali')}
        </h3>
        <div className="mt-2.5 flex flex-col gap-1">
          <button
            type="button"
            aria-pressed={selectedAgency === 'all'}
            onClick={() => setSelectedAgency('all')}
            className={`flex min-h-[34px] items-center justify-between rounded-md px-2.5 text-xs transition-colors ${
              selectedAgency === 'all'
                ? 'bg-neutral-950 font-semibold text-white dark:bg-white dark:text-neutral-950'
                : 'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-900'
            }`}
          >
            <span>{t('All agencies', 'Mashirika yote')}</span>
            <span className="font-mono tabular-nums opacity-70">{DIRECTORY_AGENCIES.length}</span>
          </button>
          {DIRECTORY_AGENCIES.map((ag) => {
            const active =
              selectedAgency === ag.id ||
              selectedAgency.toLowerCase() === ag.code.toLowerCase();
            return (
              <button
                key={ag.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedAgency(ag.id)}
                className={`flex min-h-[34px] items-center justify-between gap-2 rounded-md px-2.5 text-left text-xs transition-colors ${
                  active
                    ? 'bg-neutral-950 font-semibold text-white dark:bg-white dark:text-neutral-950'
                    : 'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-900'
                }`}
              >
                <span className="truncate">
                  <span className="font-mono font-semibold">{ag.code}</span>
                  <span className={active ? 'opacity-80' : 'text-neutral-500 dark:text-neutral-400'}>
                    {' · '}
                    {ag.name}
                  </span>
                </span>
                <span className={`shrink-0 font-mono tabular-nums ${active ? 'opacity-80' : 'text-neutral-400'}`}>
                  {ag.serviceCount}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-[1360px] px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-16 lg:pt-8">
      {/* Calm, search-first masthead */}
      <section className="border-b border-neutral-200 pb-6 dark:border-neutral-800">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-neutral-500 dark:text-neutral-400">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" aria-hidden />
              <select
                value={state.centreProfile.centreId || 'custom'}
                onChange={(e) => selectCentrePreset(e.target.value)}
                aria-label={t('Choose Huduma Centre', 'Chagua Kituo cha Huduma')}
                className="h-8 max-w-full rounded-md border border-neutral-200 bg-neutral-50 px-2 text-xs font-semibold text-neutral-900 focus:border-neutral-950 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100"
              >
                {HUDUMA_CENTRE_PRESETS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.county})
                  </option>
                ))}
                {!findCentrePresetById(state.centreProfile.centreId) && (
                  <option value="custom">{state.centreProfile.centerName}</option>
                )}
              </select>
              <button
                type="button"
                onClick={handleFindNearestCentre}
                disabled={locating}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-2.5 text-xs font-semibold text-neutral-800 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-red-800 dark:hover:bg-red-950/30 dark:hover:text-red-300"
              >
                {locating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                ) : (
                  <LocateFixed className="h-3.5 w-3.5 text-red-600 dark:text-red-400" aria-hidden />
                )}
                <span>
                  {locating ? t('Finding…', 'Inatafuta…') : t('Near me', 'Karibu nami')}
                </span>
              </button>
              {state.centreProfile.centerLocation && (
                <>
                  <span className="hidden sm:inline" aria-hidden>·</span>
                  <span className="hidden sm:inline">{state.centreProfile.centerLocation}</span>
                </>
              )}
              <span aria-hidden>·</span>
              <a
                href={buildMapsDirectionsUrl(
                  state.centreProfile.centerName,
                  state.centreProfile.centerLocation || '',
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-neutral-800 hover:text-red-600 hover:underline dark:text-neutral-200 dark:hover:text-red-400"
              >
                <span>{t('Directions', 'Maelekezo')}</span>
                <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            </div>

            {locationError && (
              <div className="mt-2 flex items-start justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                <span>{locationError}</span>
                <button
                  type="button"
                  aria-label={t('Dismiss message', 'Funga ujumbe')}
                  onClick={() => setLocationError(null)}
                  className="shrink-0 rounded p-0.5 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              </div>
            )}

            {nearestMatches && nearestMatches.length > 0 && (
              <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                      {t('Closest to you:', 'Karibu zaidi nawe:')}
                    </span>
                    {nearestMatches.map(({centre, distanceKm}, idx) => {
                      const active = state.centreProfile.centreId === centre.id;
                      return (
                        <button
                          key={centre.id}
                          type="button"
                          onClick={() => selectCentrePreset(centre.id)}
                          className={`inline-flex items-center gap-1 hover:underline ${
                            active
                              ? 'font-bold text-emerald-950 underline dark:text-white'
                              : 'text-emerald-900/85 dark:text-emerald-200/85'
                          }`}
                        >
                          <span>
                            {idx + 1}. {centre.name.replace('Huduma Centre ', '')}
                          </span>
                          <span className="font-mono text-[11px] opacity-80">
                            (~{formatDistanceKm(distanceKm)})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    aria-label={t('Dismiss nearest centres', 'Funga orodha')}
                    onClick={() => setNearestMatches(null)}
                    className="shrink-0 rounded p-0.5 text-emerald-800 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/40"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-emerald-900/75 dark:text-emerald-200/70">
                  {t(
                    'Straight-line estimates calculated on your device. Your location is never sent or saved.',
                    'Makadirio ya umbali wa moja kwa moja kwenye kifaa chako. Eneo lako halitumwi wala kuhifadhiwa.',
                  )}
                </p>
              </div>
            )}
            <h1
              className="mt-2.5 font-display text-2xl font-bold tracking-tight text-neutral-950 sm:text-3xl lg:text-[36px] lg:leading-[1.14] dark:text-white"
              style={{textWrap: 'balance'}}
            >
              {t(
                'What service do you need today?',
                'Unahitaji huduma gani leo?',
              )}
            </h1>
            <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">
              {t(
                'Tap any service below to see what to bring, official fee, and counter.',
                'Bonyeza huduma yoyote hapa chini kuona nyaraka, ada rasmi na kaunta.',
              )}
            </p>
          </div>

          {/* Minimal utility controls */}
          <div className="flex items-center gap-2">
            <PWAInstallButton compact className="h-9" />
            <div
              role="group"
              aria-label="Language"
              className="inline-flex h-9 items-center rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 font-mono text-xs font-semibold dark:border-neutral-800 dark:bg-neutral-900"
            >
              {(['en', 'sw'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={lang === code}
                  onClick={() => setLang(code)}
                  className={`rounded-md px-2.5 py-1 uppercase transition-colors ${
                    lang === code
                      ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-700 dark:text-white'
                      : 'text-neutral-500 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setThemeMode(isDark ? 'light' : 'dark')}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Primary search bar */}
        <div className="mt-6 max-w-3xl">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
              aria-hidden
            />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && query.trim().length >= 2) {
                  recordSearch(query);
                }
              }}
              placeholder={t(
                'Search services, documents, agencies, or Swahili terms (e.g. kitambulisho, Good Conduct, KRA PIN)...',
                'Tafuta huduma, nyaraka, au mashirika (mf. kitambulisho, pasipoti, KRA PIN, leseni)...',
              )}
              aria-label="Search Huduma services and document requirements"
              className="h-12 w-full rounded-xl border border-neutral-300 bg-white pl-11 pr-20 text-sm text-neutral-950 placeholder:text-neutral-400 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/20 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:placeholder:text-neutral-500 [&::-webkit-search-cancel-button]:hidden"
            />
            <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="rounded p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <kbd className="hidden rounded border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 font-mono text-[11px] text-neutral-500 sm:inline dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-400">
                /
              </kbd>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
            <span className="text-neutral-500 dark:text-neutral-400">
              {t('Common:', 'Maarufu:')}
            </span>
            {QUICK_LOOKUPS.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setQuery(term);
                  recordSearch(term);
                }}
                className="font-medium text-neutral-700 underline-offset-4 transition-colors hover:text-red-600 hover:underline dark:text-neutral-300 dark:hover:text-red-400"
              >
                {term}
              </button>
            ))}
            {state.recentSearches.length > 0 && (
              <>
                <span className="text-neutral-300 dark:text-neutral-700" aria-hidden>
                  |
                </span>
                <span className="text-neutral-500 dark:text-neutral-400">
                  {t('Recent:', 'Ya karibuni:')}
                </span>
                {state.recentSearches.slice(0, 3).map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setQuery(term)}
                    className="text-neutral-600 hover:text-neutral-950 hover:underline dark:text-neutral-400 dark:hover:text-white"
                  >
                    {term}
                  </button>
                ))}
              </>
            )}
            <span className="text-neutral-300 dark:text-neutral-700" aria-hidden>
              |
            </span>
            <button
              type="button"
              onClick={() =>
                document
                  .getElementById('help-find-section')
                  ?.scrollIntoView({behavior: 'smooth'})
              }
              className="font-semibold text-red-600 hover:underline dark:text-red-400"
            >
              {t('Not sure? Help me pick ↓', 'Hujui? Nisaidie kuchagua ↓')}
            </button>
          </div>
        </div>
      </section>

      {/* Live advisories strip (hidden when empty) */}
      {advisories.length > 0 && (
        <section
          aria-label={t('Today at this centre', 'Leo katika kituo hiki')}
          className="mt-6 rounded-xl border border-neutral-200 bg-neutral-50/70 dark:border-neutral-800 dark:bg-neutral-900/60"
        >
          <ul className="divide-y divide-neutral-200/70 dark:divide-neutral-800">
            {advisories.map((item) => {
              const Icon = item.severity === 'info' ? Info : AlertTriangle;
              const tone =
                item.severity === 'urgent'
                  ? 'text-red-600 dark:text-red-400'
                  : item.severity === 'warning'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400';
              return (
                <li key={item.id} className="flex items-start gap-3 px-4 py-3 text-xs">
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone}`} aria-hidden />
                  <div>
                    <span className="font-semibold text-neutral-950 dark:text-white">
                      {item.title}
                    </span>
                    {item.detail && (
                      <span className="ml-2 text-neutral-600 dark:text-neutral-400">
                        {item.detail}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Live desk status alert strip (when any desk is busy or temporarily unavailable) */}
      {(() => {
        const disrupted = DIRECTORY_AGENCIES.map((ag) => {
          const ov = state.counterOverrides[ag.id];
          const st =
            ov?.status === 'busy' || ov?.status === 'unavailable' ? ov.status : 'open';
          return st !== 'open' ? {ag, status: st, counter: ov?.counterNumber?.trim()} : null;
        }).filter((x): x is NonNullable<typeof x> => Boolean(x));
        if (disrupted.length === 0) return null;
        return (
          <section
            aria-label={t('Live desk status updates', 'Hali ya kaunta kwa sasa')}
            className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs dark:border-amber-900/60 dark:bg-amber-950/30"
          >
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{t('Desk status:', 'Hali ya kaunta:')}</span>
            </span>
            {disrupted.map(({ag, status, counter}) => (
              <button
                key={ag.id}
                type="button"
                onClick={() => {
                  setSelectedAgency(ag.id);
                  document
                    .getElementById('services-ledger')
                    ?.scrollIntoView({behavior: 'smooth'});
                }}
                className={`inline-flex items-center gap-1.5 font-medium hover:underline ${
                  status === 'unavailable'
                    ? 'text-red-700 dark:text-red-300'
                    : 'text-amber-900 dark:text-amber-200'
                }`}
              >
                <span className="font-mono font-bold">{ag.code}</span>
                {counter ? <span>({t('Counter', 'Kaunta')} {counter})</span> : null}
                <span>— {localizeDeskStatus(status, lang)}</span>
              </button>
            ))}
          </section>
        );
      })()}

      {/* Main 2-column faceted directory workspace (immediately visible!) */}
      <section id="services-ledger" className="mt-6 grid gap-8 lg:grid-cols-[260px_1fr]">
        {/* Desktop sticky sidebar */}
        <aside
          aria-label="Filter services"
          className="hidden lg:block"
        >
          <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pr-2">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                {t('Filters', 'Vichujio')}
              </h2>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                >
                  {t('Clear all', 'Futa vyote')}
                </button>
              )}
            </div>
            {renderFiltersContent()}
          </div>
        </aside>

        {/* Results column */}
        <div className="min-w-0">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-4 dark:border-neutral-800">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(true)}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-200 px-3 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 lg:hidden dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-900"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>
                  {t('Filters', 'Vichujio')}
                  {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                </span>
              </button>
              <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                <span className="font-mono font-bold tabular-nums text-neutral-950 dark:text-white">
                  {filtered.length}
                </span>{' '}
                {filtered.length === 1 ? t('service', 'huduma') : t('services', 'huduma')}
              </span>
              {(activeFilterCount > 0 || query.trim() !== '') && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                >
                  {t('Reset', 'Futa vichujio')}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Sort services"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortMode)}
                className="h-9 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-800 focus:border-red-600 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
              >
                <option value="popular">{t('Sort: Most used', 'Panga: Maarufu')}</option>
                <option value="fastest">{t('Sort: Fastest', 'Panga: Haraka zaidi')}</option>
                <option value="lowest-fee">{t('Sort: Lowest fee', 'Panga: Ada ndogo')}</option>
                <option value="fewest-docs">{t('Sort: Fewest documents', 'Panga: Nyaraka chache')}</option>
                <option value="agency">{t('Sort: Agency A–Z', 'Panga: Shirika A–Z')}</option>
              </select>

              <div
                role="group"
                aria-label="View mode"
                className="inline-flex h-9 items-center rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 dark:border-neutral-800 dark:bg-neutral-900"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  aria-pressed={viewMode === 'table'}
                  aria-label="Table view"
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                    viewMode === 'table'
                      ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-700 dark:text-white'
                      : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  aria-pressed={viewMode === 'cards'}
                  aria-label="Cards view"
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                    viewMode === 'cards'
                      ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-700 dark:text-white'
                      : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Empty state */}
          {filtered.length === 0 ? (
            <div className="mt-8 rounded-xl border border-neutral-200 px-6 py-12 text-center dark:border-neutral-800">
              <p className="text-sm font-semibold text-neutral-950 dark:text-white">
                {t('No services matched your filters.', 'Hakuna huduma iliyopatikana.')}
              </p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                {t(
                  'Try clearing one or more document or agency filters.',
                  'Jaribu kufuta baadhi ya vichujio au neno la utafutaji.',
                )}
              </p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-4 inline-flex items-center rounded-lg bg-neutral-950 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
              >
                {t('Reset all filters', 'Futa vichujio vyote')}
              </button>
            </div>
          ) : viewMode === 'table' ? (
            /* High-density aligned ledger table */
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-neutral-200 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                    <th className="py-3 pr-4">{t('Service & Agency', 'Huduma na Shirika')}</th>
                    <th className="w-16 py-3 px-2 text-right">{t('Docs', 'Nyaraka')}</th>
                    <th className="w-48 py-3 px-3">{t('Charter Timeline', 'Muda')}</th>
                    <th className="w-40 py-3 px-3 text-right">{t('Official Fee', 'Ada')}</th>
                    <th className="w-24 py-3 pl-2 text-right">{t('Bag', 'Mfuko')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200/80 dark:divide-neutral-800">
                  {filtered.map((rawSvc) => {
                    const svc = localizeService(rawSvc, lang);
                    const inBag = state.visitBag.includes(svc.id);
                    const override = state.counterOverrides[svc.agencyId];
                    const counter = override?.counterNumber?.trim();
                    const deskStatus =
                      override?.status === 'busy' || override?.status === 'unavailable'
                        ? override.status
                        : 'open';
                    return (
                      <tr
                        key={svc.id}
                        className="group transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900/50"
                      >
                        <td className="py-3.5 pr-4">
                          <button
                            type="button"
                            onClick={() => openService(svc.id)}
                            className="block w-full text-left"
                          >
                            <div className="font-display text-sm font-semibold text-neutral-950 transition-colors group-hover:text-red-600 dark:text-white dark:group-hover:text-red-400">
                              {svc.name}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                              <span className="font-mono font-semibold text-neutral-700 dark:text-neutral-300">
                                {svc.agencyCode}
                              </span>
                              <span aria-hidden>·</span>
                              <span>{svc.agencyName}</span>
                              {counter && (
                                <>
                                  <span aria-hidden>·</span>
                                  <span>
                                    {t('Counter', 'Kaunta')} {counter}
                                  </span>
                                </>
                              )}
                              {deskStatus !== 'open' && (
                                <>
                                  <span aria-hidden>·</span>
                                  <span
                                    className={`font-semibold ${
                                      deskStatus === 'unavailable'
                                        ? 'text-red-600 dark:text-red-400'
                                        : 'text-amber-700 dark:text-amber-400'
                                    }`}
                                  >
                                    {localizeDeskStatus(deskStatus, lang)}
                                  </span>
                                </>
                              )}
                            </div>
                          </button>
                        </td>
                        <td className="py-3.5 px-2 text-right font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-400">
                          {svc.requirements.length}
                        </td>
                        <td className="py-3.5 px-3 text-xs text-neutral-700 dark:text-neutral-300">
                          {svc.timeline}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono text-xs font-semibold tabular-nums text-neutral-950 dark:text-white">
                          {svc.fee}
                        </td>
                        <td className="py-3.5 pl-2 text-right">
                          <button
                            type="button"
                            onClick={() => toggleBagService(svc.id)}
                            aria-label={
                              inBag
                                ? `Remove ${svc.name} from visit bag`
                                : `Add ${svc.name} to visit bag`
                            }
                            className={`inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                              inBag
                                ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                                : 'border border-neutral-200 text-neutral-700 hover:border-neutral-950 hover:text-neutral-950 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-white dark:hover:text-white'
                            }`}
                          >
                            {inBag ? (
                              <>
                                <Check className="h-3 w-3" />
                                <span>{t('Added', 'Ndio')}</span>
                              </>
                            ) : (
                              <>
                                <Plus className="h-3 w-3" />
                                <span>{t('Add', 'Ongeza')}</span>
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* Airy 2-column typographic cards */
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {filtered.map((rawSvc) => {
                const svc = localizeService(rawSvc, lang);
                const inBag = state.visitBag.includes(svc.id);
                const override = state.counterOverrides[svc.agencyId];
                const counter = override?.counterNumber?.trim();
                const deskStatus =
                  override?.status === 'busy' || override?.status === 'unavailable'
                    ? override.status
                    : 'open';
                return (
                  <article
                    key={svc.id}
                    className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-5 transition-colors hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-600"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                        <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-200">
                          {svc.agencyCode}
                        </span>
                        <span aria-hidden>·</span>
                        <span className="truncate">{localizeCategory(svc.agencyCategory, lang)}</span>
                        {counter && (
                          <>
                            <span aria-hidden>·</span>
                            <span>
                              {t('Counter', 'Kaunta')} {counter}
                            </span>
                          </>
                        )}
                        {deskStatus !== 'open' && (
                          <>
                            <span aria-hidden>·</span>
                            <span
                              className={`font-semibold ${
                                deskStatus === 'unavailable'
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {localizeDeskStatus(deskStatus, lang)}
                            </span>
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openService(svc.id)}
                        className="mt-1.5 block text-left font-display text-base font-bold text-neutral-950 transition-colors hover:text-red-600 dark:text-white dark:hover:text-red-400"
                      >
                        {svc.name}
                      </button>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                        {svc.summary}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <span className="font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                          {svc.fee}
                        </span>
                        <span className="text-neutral-300 dark:text-neutral-700" aria-hidden>
                          ·
                        </span>
                        <span className="text-neutral-600 dark:text-neutral-400">
                          {svc.timeline}
                        </span>
                        <span className="text-neutral-300 dark:text-neutral-700" aria-hidden>
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                          {svc.requirements.length} {t('docs', 'nyaraka')}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-neutral-100 pt-3.5 dark:border-neutral-800/80">
                      <button
                        type="button"
                        onClick={() => openService(svc.id)}
                        className="text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                      >
                        {t('View checklist', 'Angalia nyaraka')} &rarr;
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleBagService(svc.id)}
                        className={`inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                          inBag
                            ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                            : 'border border-neutral-200 text-neutral-700 hover:border-neutral-950 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-white'
                        }`}
                      >
                        {inBag ? <Check className="h-3 w-3" /> : <Briefcase className="h-3 w-3" />}
                        <span>{inBag ? t('In bag', 'Imepakiwa') : t('Add to bag', 'Ongeza')}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Guided Situation Finder & Multi-Service Bundles (below the main list so search stays effortless) */}
      <div id="help-find-section" className="mt-12 scroll-mt-24 border-t border-neutral-200 pt-8 dark:border-neutral-800">
        <SituationFinder
          onOpenService={openService}
          onAddBundleServices={(ids) => {
            addBagServices(ids);
            toast.success(
              t(
                `Added ${ids.length} services to your Visit Bag.`,
                `Huduma ${ids.length} zimeongezwa kwenye Mfuko wa Ziara.`,
              ),
            );
            void navigate({to: '/visit'});
          }}
        />

        <section className="mt-8">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                {t('Ready-made visit bundles', 'Vifurushi vya kawaida vya ziara')}
              </h2>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                {t(
                  'Going for multiple things? Tap a bundle to combine them into one checklist.',
                  'Unaenda kwa huduma kadhaa? Chagua kifurushi kuziunganisha kwenye orodha moja.',
                )}
              </p>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {LIFE_EVENT_BUNDLES.map((bundle) => (
              <button
                key={bundle.id}
                type="button"
                onClick={() => handleApplyBundle(bundle.id)}
                className="group flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-4 text-left transition-colors hover:border-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-500"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-neutral-950 dark:text-white">
                      {lang === 'sw' ? bundle.titleSw : bundle.titleEn}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
                      {bundle.serviceIds.length} {t('services', 'huduma')}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                    {lang === 'sw' ? bundle.subtitleSw : bundle.subtitleEn}
                  </p>
                </div>
                <div className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400">
                  <span>{t('Open bundle checklist', 'Fungua orodha')}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Mobile sticky Visit Bag action bar */}
      {state.visitBag.length > 0 && (
        <div className="fixed bottom-4 left-4 right-4 z-30 md:hidden print:hidden">
          <button
            type="button"
            onClick={() => void navigate({to: '/visit'})}
            className="flex w-full items-center justify-between rounded-xl bg-neutral-950 px-4 py-3.5 text-sm font-semibold text-white shadow-lg dark:bg-white dark:text-neutral-950"
          >
            <span className="inline-flex items-center gap-2">
              <Briefcase className="h-4 w-4 shrink-0" aria-hidden />
              <span>
                {state.visitBag.length}{' '}
                {state.visitBag.length === 1
                  ? t('service saved', 'huduma imehifadhiwa')
                  : t('services saved', 'huduma zimehifadhiwa')}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-bold">
              <span>{t('View checklist', 'Angalia orodha')}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </span>
          </button>
        </div>
      )}

      {/* Mobile Filter Drawer */}
      {mobileFiltersOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Filter services"
        >
          <button
            type="button"
            aria-label="Close filters"
            onClick={() => setMobileFiltersOpen(false)}
            className="fixed inset-0 bg-neutral-950/45"
          />
          <div className="relative z-10 flex h-full w-full max-w-xs flex-col bg-white shadow-xl dark:bg-neutral-950">
            <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
              <h2 className="font-display text-sm font-bold text-neutral-950 dark:text-white">
                {t('Filters', 'Vichujio')}
              </h2>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-4">{renderFiltersContent()}</div>
            <div className="flex items-center gap-2 border-t border-neutral-200 p-4 dark:border-neutral-800">
              <button
                type="button"
                onClick={clearAllFilters}
                className="h-10 flex-1 rounded-lg border border-neutral-200 text-xs font-semibold text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
              >
                {t('Clear', 'Futa')}
              </button>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="h-10 flex-1 rounded-lg bg-neutral-950 text-xs font-semibold text-white dark:bg-white dark:text-neutral-950"
              >
                {t(`Show ${filtered.length}`, `Onyesha ${filtered.length}`)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Service Detail Slide-over Drawer */}
      <ServiceDetailDrawer
        service={activeService}
        onClose={closeService}
        onSelectService={openService}
      />
    </div>
  );
};
