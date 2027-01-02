import {useNavigate, useSearch} from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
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
import heroBuildingImg from '../../assets/images/huduma_nairobi_hero_1798879292383.jpg';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {useToast} from '../../context/ToastContext.tsx';
import {
  readCentreAdvisories,
  subscribeCentreAdvisories,
  type CentreAdvisory,
} from '../../lib/directoryLocalState.ts';
import {AgencyLogo} from '../agencyBranding.tsx';
import {
  ALL_AGENCY_CATEGORIES,
  ALL_DOC_TAGS,
  DIRECTORY_AGENCIES,
  DIRECTORY_SERVICES,
  LIFE_EVENT_BUNDLES,
  getServiceById,
  searchDirectoryServices,
  type AgencyCategory,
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
import {ServiceDetailDrawer} from '../components/ServiceDetailDrawer.tsx';
import {SituationFinder} from '../components/SituationFinder.tsx';
import {buildMapsDirectionsUrl} from '../guidance.ts';
import {localizeCategory, localizeDeskStatus, localizeService} from '../localize.ts';
import {useDirectoryState} from '../store.ts';

type SortMode = 'popular' | 'fastest' | 'lowest-fee' | 'fewest-docs' | 'agency';
type ViewMode = 'cards' | 'table';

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
  const searchFormRef = useRef<HTMLFormElement | null>(null);

  const [query, setQuery] = useState(search.q ?? '');
  const [searchFocused, setSearchFocused] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<'all' | AgencyCategory>('all');
  const [selectedAgency, setSelectedAgency] = useState<string>(search.agency ?? 'all');
  const [selectedFee, setSelectedFee] = useState<'all' | FeeKind>(
    search.fee === 'free' || search.fee === 'cashless' || search.fee === 'statutory'
      ? search.fee
      : 'all',
  );
  const [selectedSpeed, setSelectedSpeed] = useState<'all' | SpeedBucket>('all');
  const [selectedDocs, setSelectedDocs] = useState<DocTag[]>([]);
  const [sortBy, setSortBy] = useState<SortMode>('popular');
  const [viewMode, setViewMode] = useState<ViewMode>('cards');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [activeServiceId, setActiveServiceId] = useState<string | null>(search.service ?? null);
  const [advisories, setAdvisories] = useState<CentreAdvisory[]>(() => readCentreAdvisories());
  const [locating, setLocating] = useState(false);
  const [nearestMatches, setNearestMatches] = useState<NearestCentreMatch[] | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
  const isDark = state.themeMode === 'dark' || (state.themeMode === 'system' && Boolean(prefersDark));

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

  useEffect(() => {
    if (search.agency !== undefined) setSelectedAgency(search.agency || 'all');
    if (search.q !== undefined) setQuery(search.q);
    if (search.service !== undefined) setActiveServiceId(search.service || null);
    if (search.fee === 'free' || search.fee === 'cashless' || search.fee === 'statutory') {
      setSelectedFee(search.fee);
    }
  }, [search.agency, search.q, search.service, search.fee]);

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
    const onPointerDown = (e: PointerEvent) => {
      if (searchFormRef.current && !searchFormRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [activeServiceId]);

  const activeService = useMemo(
    () => getServiceById(activeServiceId) ?? null,
    [activeServiceId],
  );

  const openService = (id: string) => {
    setActiveServiceId(id);
    setSearchFocused(false);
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
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  };

  const clearAllFilters = () => {
    setQuery('');
    setSelectedCategory('all');
    setSelectedAgency('all');
    setSelectedFee('all');
    setSelectedSpeed('all');
    setSelectedDocs([]);
  };

  const instantSuggestions = useMemo(() => {
    if (!query.trim()) return [];
    return searchDirectoryServices(query).slice(0, 5);
  }, [query]);

  const filtered = useMemo(() => {
    const base = query.trim()
      ? searchDirectoryServices(query, DIRECTORY_SERVICES)
      : [...DIRECTORY_SERVICES];

    const list = base.filter((svc) => {
      if (selectedCategory !== 'all' && svc.agencyCategory !== selectedCategory) return false;
      if (
        selectedAgency !== 'all' &&
        svc.agencyId !== selectedAgency &&
        svc.agencyCode.toLowerCase() !== selectedAgency.toLowerCase()
      ) {
        return false;
      }
      if (selectedFee !== 'all' && svc.feeKind !== selectedFee) return false;
      if (selectedSpeed !== 'all' && svc.speedBucket !== selectedSpeed) return false;
      if (selectedDocs.length > 0 && !selectedDocs.every((d) => svc.docTags.includes(d))) {
        return false;
      }
      return true;
    });

    if (query.trim() && sortBy === 'popular') {
      return list;
    }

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
  }, [query, selectedCategory, selectedAgency, selectedFee, selectedSpeed, selectedDocs, sortBy]);

  const activeFilterCount =
    (selectedCategory !== 'all' ? 1 : 0) +
    (selectedAgency !== 'all' ? 1 : 0) +
    (selectedFee !== 'all' ? 1 : 0) +
    (selectedSpeed !== 'all' ? 1 : 0) +
    selectedDocs.length;

  const activeAgencyObj = useMemo(
    () =>
      selectedAgency !== 'all'
        ? DIRECTORY_AGENCIES.find(
            (a) =>
              a.id === selectedAgency || a.code.toLowerCase() === selectedAgency.toLowerCase(),
          ) ?? null
        : null,
    [selectedAgency],
  );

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

  const handleHeroSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchFocused(false);
    if (query.trim().length >= 2) recordSearch(query);
    document.getElementById('services-ledger')?.scrollIntoView({behavior: 'smooth', block: 'start'});
  };

  const renderDrawerFilters = () => (
    <div className="space-y-6">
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
                className={`flex min-h-[44px] sm:min-h-[38px] items-center justify-between rounded-lg px-3 sm:px-2.5 text-xs transition-colors ${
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

      <div className="border-t border-neutral-200 pt-5 dark:border-neutral-800">
        <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
          {t('How fast', 'Muda wa Huduma')}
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
                className={`flex min-h-[44px] sm:min-h-[38px] items-center justify-between rounded-lg px-3 sm:px-2.5 text-xs transition-colors ${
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

      <div className="border-t border-neutral-200 pt-5 dark:border-neutral-800">
        <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
          {t('Document required', 'Nyaraka inayohitajika')}
        </h3>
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
                className={`flex min-h-[44px] sm:min-h-[36px] items-center justify-between rounded-lg px-3 sm:px-2.5 text-xs transition-colors ${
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

      <div className="border-t border-neutral-200 pt-5 dark:border-neutral-800">
        <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
          {t('Government Agency', 'Shirika la Serikali')}
        </h3>
        <div className="mt-2.5 flex flex-col gap-1">
          <button
            type="button"
            aria-pressed={selectedAgency === 'all'}
            onClick={() => setSelectedAgency('all')}
            className={`flex min-h-[44px] sm:min-h-[36px] items-center justify-between rounded-lg px-3 sm:px-2.5 text-xs transition-colors ${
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
                className={`flex min-h-[44px] sm:min-h-[36px] items-center justify-between gap-2 rounded-lg px-3 sm:px-2.5 text-left text-xs transition-colors ${
                  active
                    ? 'bg-neutral-950 font-semibold text-white dark:bg-white dark:text-neutral-950'
                    : 'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-900'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2 truncate">
                  <AgencyLogo agencyId={ag.id} className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    <span className="font-mono font-semibold">{ag.code}</span>
                    <span className={active ? 'opacity-80' : 'text-neutral-500 dark:text-neutral-400'}>
                      {' · '}
                      {ag.name}
                    </span>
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
    <div className="mx-auto w-full max-w-[1360px] px-4 pb-12 pt-5 sm:px-6 sm:pt-8 lg:px-8 lg:pb-20 lg:pt-10">
      {/* Feedback banners for Geolocation */}
      {locationError && (
        <div className="mb-5 flex items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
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
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-100">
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

      {/* Open Editorial Split Hero (zero enclosing card box clutter) */}
      <section className="grid grid-cols-1 items-center gap-8 pb-8 lg:grid-cols-12 lg:gap-12 lg:pb-12">
        <div className="lg:col-span-7">
          {/* Quiet unboxed centre selector + language/theme actions */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-neutral-600 dark:text-neutral-400">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5 font-medium text-neutral-900 dark:text-neutral-100">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" aria-hidden />
                <div className="relative inline-flex items-center">
                  <select
                    value={state.centreProfile.centreId || 'custom'}
                    onChange={(e) => selectCentrePreset(e.target.value)}
                    aria-label={t('Choose Huduma Centre', 'Chagua Kituo cha Huduma')}
                    className="max-w-[230px] appearance-none truncate bg-transparent pr-5 text-xs font-semibold text-neutral-950 underline decoration-neutral-300 underline-offset-4 hover:decoration-neutral-950 focus:outline-none sm:max-w-xs dark:text-white dark:decoration-neutral-700"
                  >
                    {HUDUMA_CENTRE_PRESETS.map((c) => (
                      <option key={c.id} value={c.id} className="bg-white text-neutral-950 dark:bg-neutral-900 dark:text-white">
                        {c.name} ({c.county})
                      </option>
                    ))}
                    {!findCentrePresetById(state.centreProfile.centreId) && (
                      <option value="custom">{state.centreProfile.centerName}</option>
                    )}
                  </select>
                  <ChevronDown className="pointer-events-none -ml-4 h-3.5 w-3.5 text-neutral-500" aria-hidden />
                </div>
              </span>
              <span className="text-neutral-300 dark:text-neutral-700" aria-hidden>
                ·
              </span>
              <button
                type="button"
                onClick={handleFindNearestCentre}
                disabled={locating}
                className="inline-flex items-center gap-1 font-semibold text-red-600 hover:underline disabled:opacity-60 dark:text-red-400"
              >
                {locating ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                ) : (
                  <LocateFixed className="h-3 w-3" aria-hidden />
                )}
                <span>{locating ? t('Locating…', 'Inatafuta…') : t('Nearest', 'Karibu')}</span>
              </button>
              <span className="text-neutral-300 dark:text-neutral-700" aria-hidden>
                ·
              </span>
              <a
                href={buildMapsDirectionsUrl(
                  state.centreProfile.centerName,
                  state.centreProfile.centerLocation || '',
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium hover:text-neutral-950 hover:underline dark:hover:text-white"
              >
                <span>{t('Directions', 'Maelekezo')}</span>
                <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setLang(lang === 'en' ? 'sw' : 'en')}
                className="font-mono font-semibold text-neutral-700 hover:text-neutral-950 hover:underline dark:text-neutral-300 dark:hover:text-white"
              >
                {lang === 'en' ? 'Kiswahili' : 'English'}
              </button>
              <span className="text-neutral-300 dark:text-neutral-700" aria-hidden>
                ·
              </span>
              <button
                type="button"
                onClick={() => setThemeMode(isDark ? 'light' : 'dark')}
                aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                className="inline-flex items-center gap-1 font-medium text-neutral-700 hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-white"
              >
                {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                <span>{isDark ? t('Light', 'Mwanga') : t('Dark', 'Giza')}</span>
              </button>
            </div>
          </div>

          <h1
            className="mt-4 font-display font-extrabold tracking-tight text-neutral-950 dark:text-white"
            style={{
              fontSize: 'clamp(2rem, 3.8vw, 3.25rem)',
              lineHeight: 1.07,
              textWrap: 'balance',
            }}
          >
            {t(
              'Every Huduma service, prepared before you go.',
              'Kila huduma ya Huduma, tayari kabla hujaenda.',
            )}
          </h1>

          <p className="mt-3.5 max-w-xl text-base leading-relaxed text-neutral-600 dark:text-neutral-400">
            {t(
              'Check required documents, official cashless eCitizen fees, and counter turnaround times across all 14 government agencies — zero guesswork.',
              'Angalia nyaraka zinazohitajika, ada rasmi za eCitizen, na muda wa kaunta kwa mashirika yote 14 ya serikali.',
            )}
          </p>

          {/* Unified Elevated Search Field */}
          <form
            ref={searchFormRef}
            onSubmit={handleHeroSearchSubmit}
            role="search"
            className="relative mt-6"
          >
            <div className="flex items-center rounded-2xl border border-neutral-200 bg-white p-1.5 shadow-md shadow-neutral-950/[0.05] transition-shadow focus-within:border-red-600 focus-within:shadow-lg dark:border-neutral-800 dark:bg-[#141417] dark:focus-within:border-red-500">
              <Search
                className="ml-3 h-5 w-5 shrink-0 text-neutral-400"
                aria-hidden
              />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder={t(
                  'Search ID, Good Conduct, KRA PIN, Passport…',
                  'Tafuta Kitambulisho, Pasipoti, KRA PIN…',
                )}
                aria-label={t(
                  'Search Huduma services and document requirements',
                  'Tafuta huduma za Huduma na nyaraka',
                )}
                className="h-11 min-w-0 flex-1 bg-transparent px-3 text-base text-neutral-950 placeholder:text-neutral-400 focus:outline-none dark:text-white dark:placeholder:text-neutral-500 [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label={t('Clear search', 'Futa utafutaji')}
                  className="mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              )}
              <button
                type="submit"
                className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-red-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-red-700 sm:px-6"
              >
                {t('Search', 'Tafuta')}
              </button>
            </div>

            {searchFocused && instantSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-30 mt-2 max-h-[55vh] overflow-y-auto rounded-2xl border border-neutral-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-[#18181b]">
                <div className="border-b border-neutral-100 bg-neutral-50 px-4 py-2 text-[11px] font-semibold text-neutral-500 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-400">
                  {t('Instant matches — tap to open checklist', 'Matokeo ya haraka — bonyeza kufungua')}
                </div>
                <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {instantSuggestions.map((rawSvc) => {
                    const svc = localizeService(rawSvc, lang);
                    return (
                      <li key={svc.id}>
                        <button
                          type="button"
                          onClick={() => openService(svc.id)}
                          className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/80"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <AgencyLogo agencyId={svc.agencyId} className="h-6 w-6 shrink-0" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-neutral-950 dark:text-white">
                                {svc.name}
                              </p>
                              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                                {svc.agencyCode} · {svc.requirements.length} {t('docs', 'nyaraka')} · {svc.timeline}
                              </p>
                            </div>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-2 font-mono text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                            <span>{svc.fee}</span>
                            <ArrowRight className="h-3.5 w-3.5 text-red-600 dark:text-red-400" aria-hidden />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </form>

          {/* Clean unboxed inline quick lookups */}
          <div className="no-scrollbar -mx-1 mt-4 flex flex-nowrap items-center gap-x-3 gap-y-1 overflow-x-auto px-1 pb-1 text-xs sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
            <span className="shrink-0 font-medium text-neutral-500 dark:text-neutral-400">
              {t('Popular:', 'Maarufu:')}
            </span>
            {QUICK_LOOKUPS.map((term, i) => {
              const active = query.toLowerCase() === term.toLowerCase();
              return (
                <React.Fragment key={term}>
                  {i > 0 && (
                    <span className="hidden text-neutral-300 sm:inline dark:text-neutral-700" aria-hidden>
                      ·
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setQuery(term);
                      recordSearch(term);
                    }}
                    className={`min-h-[36px] shrink-0 whitespace-nowrap py-1 transition-colors hover:underline sm:min-h-0 ${
                      active
                        ? 'font-bold text-red-600 underline dark:text-red-400'
                        : 'font-medium text-neutral-800 hover:text-red-600 dark:text-neutral-200 dark:hover:text-red-400'
                    }`}
                  >
                    {term}
                  </button>
                </React.Fragment>
              );
            })}
            <span className="hidden text-neutral-300 sm:inline dark:text-neutral-700" aria-hidden>
              ·
            </span>
            <button
              type="button"
              onClick={() =>
                document
                  .getElementById('help-find-section')
                  ?.scrollIntoView({behavior: 'smooth'})
              }
              className="min-h-[36px] shrink-0 whitespace-nowrap py-1 font-semibold text-red-600 hover:underline sm:min-h-0 dark:text-red-400"
            >
              {t('Help me choose ↓', 'Nisaidie ↓')}
            </button>
          </div>
        </div>

        {/* Architectural Nairobi Civic Visual Showcase (clean framed photo + measured scrim) */}
        <div className="hidden lg:col-span-5 lg:block">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-gradient-to-br from-neutral-800 via-neutral-900 to-emerald-950 shadow-lg shadow-neutral-950/10">
            {!heroImgFailed ? (
              <img
                src={heroBuildingImg}
                alt={`${state.centreProfile.centerName} civic service plaza`}
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center p-8 text-center text-white/80">
                <Building2 className="h-12 w-12 text-white/70" aria-hidden />
                <p className="mt-3 font-display text-lg font-bold text-white">
                  {state.centreProfile.centerName}
                </p>
              </div>
            )}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent"
            />
            <div className="absolute inset-x-0 bottom-0 p-6 text-white">
              <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-white/80">
                {DIRECTORY_SERVICES.length} {t('services', 'huduma')} · {DIRECTORY_AGENCIES.length}{' '}
                {t('agencies', 'mashirika')} · {t('Cashless via eCitizen', 'Malipo ya eCitizen')}
              </p>
              <p className="mt-1 font-display text-lg font-bold text-white">
                {state.centreProfile.centerName}
              </p>
              {state.centreProfile.serviceHours && (
                <p className="mt-0.5 text-xs text-white/85">{state.centreProfile.serviceHours}</p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Live advisories strip (hidden when empty) */}
      {advisories.length > 0 && (
        <section
          aria-label={t('Today at this centre', 'Leo katika kituo hiki')}
          className="mb-6 rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141417]"
        >
          <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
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

      {/* Live desk status alert strip */}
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
            className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30"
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

      {/* Main Services Directory Section */}
      <section
        id="services-ledger"
        className="scroll-mt-20 border-t border-neutral-200/80 pt-6 dark:border-neutral-800"
      >
        {/* Editorial Underline Category Tabs */}
        <div
          role="tablist"
          aria-label={t('Browse by topic', 'Vinjari kwa mada')}
          className="no-scrollbar -mx-4 flex flex-nowrap items-center gap-6 overflow-x-auto border-b border-neutral-200/80 px-4 sm:mx-0 sm:gap-7 sm:px-0 dark:border-neutral-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === 'all'}
            onClick={() => setSelectedCategory('all')}
            className={`min-h-[44px] shrink-0 whitespace-nowrap border-b-2 py-2.5 text-sm transition-colors ${
              selectedCategory === 'all'
                ? 'border-red-600 font-semibold text-neutral-950 dark:border-red-500 dark:text-white'
                : 'border-transparent font-medium text-neutral-500 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            {t('All Services', 'Huduma Zote')}
            <span className="ml-1.5 font-mono text-xs opacity-60">
              {DIRECTORY_SERVICES.length}
            </span>
          </button>
          {ALL_AGENCY_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[44px] shrink-0 whitespace-nowrap border-b-2 py-2.5 text-sm transition-colors ${
                  active
                    ? 'border-red-600 font-semibold text-neutral-950 dark:border-red-500 dark:text-white'
                    : 'border-transparent font-medium text-neutral-500 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                {localizeCategory(cat, lang)}
              </button>
            );
          })}
        </div>

        {/* Clean Uncluttered Filter & Sort Row */}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="no-scrollbar -mx-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
            <span className="shrink-0 text-sm font-semibold text-neutral-950 dark:text-white">
              <span className="font-mono tabular-nums">{filtered.length}</span>{' '}
              {filtered.length === 1 ? t('service', 'huduma') : t('services', 'huduma')}
            </span>

            {activeAgencyObj && (
              <button
                type="button"
                onClick={() => setSelectedAgency('all')}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-neutral-950 px-2.5 text-xs font-semibold text-white dark:bg-white dark:text-neutral-950"
              >
                <AgencyLogo agencyId={activeAgencyObj.id} className="h-3.5 w-3.5 shrink-0" />
                <span>{activeAgencyObj.code}</span>
                <X className="h-3 w-3 opacity-80" aria-hidden />
              </button>
            )}

            <button
              type="button"
              aria-pressed={selectedFee === 'free'}
              onClick={() => setSelectedFee((prev) => (prev === 'free' ? 'all' : 'free'))}
              className={`inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-xs font-medium transition-colors sm:h-8 ${
                selectedFee === 'free'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-white text-neutral-700 hover:bg-neutral-100 dark:bg-[#141417] dark:text-neutral-300 dark:hover:bg-neutral-800'
              }`}
            >
              {t('Free only', 'Bure pekee')}
            </button>
            <button
              type="button"
              aria-pressed={selectedSpeed === 'instant'}
              onClick={() =>
                setSelectedSpeed((prev) => (prev === 'instant' ? 'all' : 'instant'))
              }
              className={`inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-xs font-medium transition-colors sm:h-8 ${
                selectedSpeed === 'instant'
                  ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                  : 'bg-white text-neutral-700 hover:bg-neutral-100 dark:bg-[#141417] dark:text-neutral-300 dark:hover:bg-neutral-800'
              }`}
            >
              {t('Same day', 'Siku hiyo')}
            </button>
            <button
              type="button"
              onClick={() => setFiltersOpen(true)}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-white px-3 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 sm:h-8 dark:bg-[#141417] dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
              <span>
                {t('Filters', 'Vichujio')}
                {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </span>
            </button>
            {(activeFilterCount > 0 || query.trim() !== '') && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="shrink-0 whitespace-nowrap px-2 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
              >
                {t('Reset', 'Futa yote')}
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 sm:justify-end">
            <select
              aria-label="Sort services"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              className="h-9 min-w-0 flex-1 rounded-lg bg-white px-2.5 text-xs font-medium text-neutral-800 focus:outline-none sm:h-8 sm:flex-none dark:bg-[#141417] dark:text-neutral-200"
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
              className="inline-flex h-9 shrink-0 items-center rounded-lg bg-white p-0.5 sm:h-8 dark:bg-[#141417]"
            >
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                aria-pressed={viewMode === 'cards'}
                aria-label="Cards view"
                className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors sm:h-7 sm:w-7 ${
                  viewMode === 'cards'
                    ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                    : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-pressed={viewMode === 'table'}
                aria-label="List view"
                className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors sm:h-7 sm:w-7 ${
                  viewMode === 'table'
                    ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                    : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                <List className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          </div>
        </div>

        {/* Empty state */}
        {filtered.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-neutral-200 bg-white px-6 py-14 text-center dark:border-neutral-800 dark:bg-[#141417]">
            <p className="text-base font-semibold text-neutral-950 dark:text-white">
              {t('No matching services found.', 'Hakuna huduma iliyopatikana.')}
            </p>
            <p className="mt-1.5 text-sm text-neutral-500 dark:text-neutral-400">
              {t(
                'Try another word like "ID", "Passport", "KRA", or reset filters to see all 38 services.',
                'Jaribu neno lingine kama "Kitambulisho", "Pasipoti", "KRA", au futa vichujio.',
              )}
            </p>
            <button
              type="button"
              onClick={clearAllFilters}
              className="mt-5 inline-flex h-10 items-center rounded-lg bg-neutral-950 px-5 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
            >
              {t('Show all services', 'Onyesha huduma zote')}
            </button>
          </div>
        ) : viewMode === 'cards' ? (
          /* Clean, unboxed interior Service Cards (zero nested card-in-card clutter) */
          <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
                  className="group flex flex-col justify-between rounded-2xl border border-neutral-200/80 bg-white p-6 transition-all hover:border-neutral-400 hover:shadow-md hover:shadow-neutral-950/[0.04] dark:border-neutral-800 dark:bg-[#141417] dark:hover:border-neutral-600"
                >
                  <div>
                    {/* Quiet unboxed Agency attribution row */}
                    <div className="flex items-center gap-2.5 text-xs text-neutral-500 dark:text-neutral-400">
                      <AgencyLogo agencyId={svc.agencyId} className="h-6 w-6 shrink-0" />
                      <span className="font-mono font-bold text-neutral-900 dark:text-neutral-100">
                        {svc.agencyCode}
                      </span>
                      <span aria-hidden>·</span>
                      <span className="truncate">{svc.agencyName}</span>
                      {counter && (
                        <>
                          <span aria-hidden>·</span>
                          <span className="shrink-0 font-mono font-medium text-emerald-700 dark:text-emerald-400">
                            {t('Ctr', 'Knt')} {counter}
                          </span>
                        </>
                      )}
                      {deskStatus !== 'open' && (
                        <>
                          <span aria-hidden>·</span>
                          <span
                            className={`shrink-0 font-semibold ${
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

                    {/* Dominant Title & Generous Summary */}
                    <button
                      type="button"
                      onClick={() => openService(svc.id)}
                      className="mt-4 block w-full text-left font-display text-lg font-bold leading-snug text-neutral-950 transition-colors group-hover:text-red-600 dark:text-white dark:group-hover:text-red-400"
                    >
                      {svc.name}
                    </button>

                    <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                      {svc.summary}
                    </p>
                  </div>

                  <div className="mt-6">
                    {/* Hairline unboxed Key Facts Row */}
                    <div className="flex items-baseline justify-between gap-3 border-t border-neutral-100 pt-4 text-xs dark:border-neutral-800/80">
                      <span
                        className={`font-mono text-sm font-bold tabular-nums ${
                          svc.feeKind === 'free'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-neutral-950 dark:text-white'
                        }`}
                      >
                        {svc.fee}
                      </span>
                      <span className="truncate text-neutral-500 dark:text-neutral-400">
                        {svc.timeline}
                        <span className="mx-1.5 text-neutral-300 dark:text-neutral-700" aria-hidden>
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          {svc.requirements.length} {t('docs', 'nyaraka')}
                        </span>
                      </span>
                    </div>

                    {/* Clean Actions */}
                    <div className="mt-4 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openService(svc.id)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-neutral-950 transition-colors hover:text-red-600 dark:text-neutral-100 dark:hover:text-red-400"
                      >
                        <span>{t('What to bring', 'Nyaraka zinazohitajika')}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-red-600 dark:text-red-400" aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleBagService(svc.id)}
                        className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-colors ${
                          inBag
                            ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                            : 'bg-neutral-100 text-neutral-900 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700'
                        }`}
                      >
                        {inBag ? (
                          <Check className="h-3.5 w-3.5" aria-hidden />
                        ) : (
                          <Plus className="h-3.5 w-3.5" aria-hidden />
                        )}
                        <span>{inBag ? t('Saved', 'Imepakiwa') : t('Save', 'Ongeza')}</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          /* Clean Table / List View */
          <div className="mt-5 overflow-x-auto rounded-2xl border border-neutral-200/80 bg-white dark:border-neutral-800 dark:bg-[#141417]">
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50/80 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-400">
                  <th className="py-3 pl-5 pr-4">{t('Service & Agency', 'Huduma na Shirika')}</th>
                  <th className="w-16 px-2 py-3 text-right">{t('Docs', 'Nyaraka')}</th>
                  <th className="w-48 px-3 py-3">{t('Charter Timeline', 'Muda')}</th>
                  <th className="w-40 px-3 py-3 text-right">{t('Official Fee', 'Ada')}</th>
                  <th className="w-28 py-3 pl-2 pr-5 text-right">{t('Bag', 'Mfuko')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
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
                      className="group transition-colors hover:bg-neutral-50/80 dark:hover:bg-neutral-900/50"
                    >
                      <td className="py-3.5 pl-5 pr-4">
                        <button
                          type="button"
                          onClick={() => openService(svc.id)}
                          className="flex w-full items-center gap-3 text-left"
                        >
                          <AgencyLogo agencyId={svc.agencyId} className="h-5 w-5 shrink-0" />
                          <div className="min-w-0">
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
                          </div>
                        </button>
                      </td>
                      <td className="px-2 py-3.5 text-right font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-400">
                        {svc.requirements.length}
                      </td>
                      <td className="px-3 py-3.5 text-xs text-neutral-700 dark:text-neutral-300">
                        {svc.timeline}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-xs font-semibold tabular-nums text-neutral-950 dark:text-white">
                        {svc.fee}
                      </td>
                      <td className="py-3.5 pl-2 pr-5 text-right">
                        <button
                          type="button"
                          onClick={() => toggleBagService(svc.id)}
                          aria-label={
                            inBag
                              ? `Remove ${svc.name} from visit bag`
                              : `Add ${svc.name} to visit bag`
                          }
                          className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                            inBag
                              ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                              : 'bg-neutral-100 text-neutral-800 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700'
                          }`}
                        >
                          {inBag ? (
                            <>
                              <Check className="h-3 w-3" />
                              <span>{t('Saved', 'Ndio')}</span>
                            </>
                          ) : (
                            <>
                              <Plus className="h-3 w-3" />
                              <span>{t('Save', 'Ongeza')}</span>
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
        )}
      </section>

      {/* Guided Situation Finder & Multi-Service Bundles */}
      <div
        id="help-find-section"
        className="mt-14 scroll-mt-24 border-t border-neutral-200/80 pt-10 dark:border-neutral-800"
      >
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

        <section className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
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

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {LIFE_EVENT_BUNDLES.map((bundle) => (
              <button
                key={bundle.id}
                type="button"
                onClick={() => handleApplyBundle(bundle.id)}
                className="group flex flex-col justify-between rounded-2xl border border-neutral-200/80 bg-white p-5 text-left transition-all hover:border-neutral-400 hover:shadow-sm dark:border-neutral-800 dark:bg-[#141417] dark:hover:border-neutral-600"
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
                  <p className="mt-1.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                    {lang === 'sw' ? bundle.subtitleSw : bundle.subtitleEn}
                  </p>
                </div>
                <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400">
                  <span>{t('Open bundle checklist', 'Fungua orodha')}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Filter Bottom Sheet (mobile) / Slide-over Drawer (desktop) */}
      {filtersOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-end sm:items-stretch"
          role="dialog"
          aria-modal="true"
          aria-label="Filter services"
        >
          <button
            type="button"
            aria-label="Close filters"
            onClick={() => setFiltersOpen(false)}
            className="fixed inset-0 bg-neutral-950/45 backdrop-blur-[1px]"
          />
          <div className="relative z-10 flex max-h-[86vh] w-full flex-col rounded-t-3xl bg-white shadow-xl sm:h-full sm:max-h-none sm:max-w-sm sm:rounded-none dark:bg-[#141417]">
            <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-neutral-300 sm:hidden dark:bg-neutral-700" aria-hidden />
            <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-3.5 dark:border-neutral-800">
              <h2 className="font-display text-sm font-bold text-neutral-950 dark:text-white">
                {t('Filter services', 'Chuja huduma')}
              </h2>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                aria-label={t('Close filters', 'Funga vichujio')}
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 sm:h-9 sm:w-9 dark:text-neutral-400 dark:hover:bg-neutral-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">{renderDrawerFilters()}</div>
            <div className="pb-safe flex items-center gap-2 border-t border-neutral-200 p-4 dark:border-neutral-800">
              <button
                type="button"
                onClick={clearAllFilters}
                className="h-11 flex-1 rounded-xl border border-neutral-200 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 sm:h-10 sm:rounded-lg dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900"
              >
                {t('Clear all', 'Futa vyote')}
              </button>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="h-11 flex-1 rounded-xl bg-neutral-950 text-xs font-semibold text-white hover:bg-neutral-800 sm:h-10 sm:rounded-lg dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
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
