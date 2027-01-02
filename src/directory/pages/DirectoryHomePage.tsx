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
  const [showAllServices, setShowAllServices] = useState(false);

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

  const isFiltering = Boolean(query.trim()) || activeFilterCount > 0;
  const displayedServices = useMemo(
    () => (isFiltering || showAllServices ? filtered : filtered.slice(0, 10)),
    [filtered, isFiltering, showAllServices],
  );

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
                className={`flex min-h-[44px] sm:min-h-[38px] items-center justify-between rounded-md px-3 sm:px-2.5 text-xs transition-colors ${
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
                className={`flex min-h-[44px] sm:min-h-[38px] items-center justify-between rounded-md px-3 sm:px-2.5 text-xs transition-colors ${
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
                className={`flex min-h-[44px] sm:min-h-[36px] items-center justify-between rounded-md px-3 sm:px-2.5 text-xs transition-colors ${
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
            className={`flex min-h-[44px] sm:min-h-[36px] items-center justify-between rounded-md px-3 sm:px-2.5 text-xs transition-colors ${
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
                className={`flex min-h-[44px] sm:min-h-[36px] items-center justify-between gap-2 rounded-md px-3 sm:px-2.5 text-left text-xs transition-colors ${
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
    <div>
      {/* Integrated Civic Utility Bar */}
      <div className="border-b border-neutral-200 bg-[#F7F7F5] dark:border-neutral-800 dark:bg-[#111114]">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 text-xs sm:px-6 lg:px-8">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
            <label className="inline-flex min-w-0 items-center gap-1.5 text-neutral-600 dark:text-neutral-400">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" aria-hidden />
              <span className="hidden sm:inline">{t('Centre:', 'Kituo:')}</span>
              <span className="relative inline-flex items-center">
                <select
                  value={state.centreProfile.centreId || 'custom'}
                  onChange={(e) => selectCentrePreset(e.target.value)}
                  aria-label={t('Choose Huduma Centre', 'Chagua Kituo cha Huduma')}
                  className="max-w-[210px] cursor-pointer appearance-none truncate bg-transparent pr-5 font-semibold text-neutral-950 focus:outline-none sm:max-w-xs dark:text-white"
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
              </span>
            </label>

            <span className="text-neutral-300 dark:text-neutral-700" aria-hidden>·</span>

            <button
              type="button"
              onClick={handleFindNearestCentre}
              disabled={locating}
              className="inline-flex min-h-[32px] items-center gap-1 font-semibold text-red-600 hover:underline disabled:opacity-60 dark:text-red-400"
            >
              {locating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <LocateFixed className="h-3.5 w-3.5" aria-hidden />
              )}
              <span>{locating ? t('Locating…', 'Inatafuta…') : t('Find nearest', 'Kituo cha karibu')}</span>
            </button>

            <span className="text-neutral-300 dark:text-neutral-700" aria-hidden>·</span>

            <a
              href={buildMapsDirectionsUrl(
                state.centreProfile.centerName,
                state.centreProfile.centerLocation || '',
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[32px] items-center gap-1 font-medium text-neutral-700 hover:text-neutral-950 hover:underline dark:text-neutral-300 dark:hover:text-white"
            >
              <span>{t('Directions', 'Maelekezo')}</span>
              <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'sw' : 'en')}
              className="min-h-[32px] font-semibold text-neutral-800 hover:text-red-600 hover:underline dark:text-neutral-200 dark:hover:text-red-400"
            >
              {lang === 'en' ? 'Kiswahili' : 'English'}
            </button>
            <span className="text-neutral-300 dark:text-neutral-700" aria-hidden>·</span>
            <button
              type="button"
              onClick={() => setThemeMode(isDark ? 'light' : 'dark')}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex min-h-[32px] items-center gap-1 font-medium text-neutral-700 hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-white"
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isDark ? t('Light', 'Mwanga') : t('Dark', 'Giza')}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1360px] px-4 pb-12 pt-6 sm:px-6 sm:pt-10 lg:px-8 lg:pb-20">
        {/* Feedback banners for Geolocation */}
        {locationError && (
          <div className="mb-6 flex items-start justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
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
          <div className="mb-6 rounded-lg border border-emerald-300 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-100">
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

        {/* Editorial Civic Hero on Clean White */}
        <section className="grid grid-cols-1 items-center gap-8 pb-8 lg:grid-cols-12 lg:gap-12 lg:pb-10">
          <div className="lg:col-span-7">
            <h1
              className="font-display font-extrabold tracking-tight text-neutral-950 dark:text-white"
              style={{
                fontSize: 'clamp(2.1rem, 4vw, 3.25rem)',
                lineHeight: 1.08,
                textWrap: 'balance',
              }}
            >
              {t(
                'Check what to carry before you visit Huduma.',
                'Angalia nyaraka za kubeba kabla ya kufika Huduma.',
              )}
            </h1>

            <p className="mt-3 max-w-xl text-base leading-relaxed text-neutral-600 dark:text-neutral-400">
              {t(
                'Look up exact documents, official eCitizen fees, and service timelines across 19 government desks.',
                'Pata orodha kamili za nyaraka, ada rasmi za eCitizen, na muda wa huduma kwa kaunta 19 za serikali.',
              )}
            </p>

            {/* Authoritative Public-Service Search Input */}
            <form
              ref={searchFormRef}
              onSubmit={handleHeroSearchSubmit}
              role="search"
              className="relative mt-6"
            >
              <div className="flex items-stretch overflow-hidden rounded-lg border-2 border-neutral-900 bg-white focus-within:border-red-600 dark:border-neutral-600 dark:bg-[#141417] dark:focus-within:border-red-500">
                <div className="flex items-center pl-3.5 text-neutral-400">
                  <Search className="h-5 w-5 shrink-0" aria-hidden />
                </div>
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
                  className="h-12 min-w-0 flex-1 bg-transparent px-3 text-base text-neutral-950 placeholder:text-neutral-400 focus:outline-none dark:text-white dark:placeholder:text-neutral-500 [&::-webkit-search-cancel-button]:hidden"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label={t('Clear search', 'Futa utafutaji')}
                    className="flex w-10 shrink-0 items-center justify-center text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                )}
                <button
                  type="submit"
                  className="inline-flex h-12 shrink-0 items-center justify-center bg-red-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-red-700 sm:px-6"
                >
                  {t('Search', 'Tafuta')}
                </button>
              </div>

              {searchFocused && instantSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-[55vh] overflow-y-auto rounded-lg border border-neutral-300 bg-white shadow-lg dark:border-neutral-700 dark:bg-[#141417]">
                  <div className="border-b border-neutral-200 bg-[#F7F7F5] px-4 py-2 text-[11px] font-semibold text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                    {t('Quick matches — tap to view documents', 'Matokeo ya haraka — bonyeza kufungua')}
                  </div>
                  <ul className="divide-y divide-neutral-200/80 dark:divide-neutral-800">
                    {instantSuggestions.map((rawSvc) => {
                      const svc = localizeService(rawSvc, lang);
                      return (
                        <li key={svc.id}>
                          <button
                            type="button"
                            onClick={() => openService(svc.id)}
                            className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[#F7F7F5] dark:hover:bg-neutral-800/70"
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

            {/* Unboxed inline popular searches */}
            <div className="no-scrollbar -mx-1 mt-4 flex flex-nowrap items-center gap-x-3 gap-y-1 overflow-x-auto px-1 pb-1 text-xs sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
              <span className="shrink-0 text-neutral-500 dark:text-neutral-400">
                {t('Commonly searched:', 'Maarufu:')}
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
            </div>
          </div>

          {/* Framed Architectural Photo with Clean Caption Bar Underneath */}
          <div className="hidden lg:col-span-5 lg:block">
            <figure className="overflow-hidden rounded-lg border border-neutral-200 bg-[#F7F7F5] dark:border-neutral-800 dark:bg-[#141417]">
              <div className="aspect-[4/3] w-full overflow-hidden bg-neutral-200 dark:bg-neutral-900">
                {!heroImgFailed ? (
                  <img
                    src={heroBuildingImg}
                    alt={`${state.centreProfile.centerName} civic service plaza`}
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center p-8 text-center text-neutral-600 dark:text-neutral-400">
                    <Building2 className="h-10 w-10" aria-hidden />
                    <p className="mt-2 font-display text-sm font-bold text-neutral-900 dark:text-white">
                      {state.centreProfile.centerName}
                    </p>
                  </div>
                )}
              </div>
              <figcaption className="flex items-center justify-between gap-3 border-t border-neutral-200 px-4 py-2.5 text-xs dark:border-neutral-800">
                <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                  {state.centreProfile.centerName}
                </span>
                {state.centreProfile.serviceHours && (
                  <span className="truncate text-neutral-500 dark:text-neutral-400">
                    {state.centreProfile.serviceHours}
                  </span>
                )}
              </figcaption>
            </figure>
          </div>
        </section>

        {/* Live advisories strip (hidden when empty) */}
        {advisories.length > 0 && (
          <section
            aria-label={t('Today at this centre', 'Leo katika kituo hiki')}
            className="mb-8 rounded-lg border border-neutral-200 bg-[#F7F7F5] dark:border-neutral-800 dark:bg-[#141417]"
          >
            <ul className="divide-y divide-neutral-200/80 dark:divide-neutral-800">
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
              aria-label={t('Centre desk notices', 'Taarifa za kaunta')}
              className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-amber-300 bg-amber-50/80 px-4 py-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>{t('Desk notices:', 'Taarifa za kaunta:')}</span>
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

        {/* Guided Situation Index */}
        <div id="help-find-section" className="mb-10 scroll-mt-24">
          <SituationFinder onOpenService={openService} />
        </div>

        {/* Main Services Directory Section */}
        <section id="services-ledger" className="scroll-mt-20 border-t border-neutral-200 pt-7 dark:border-neutral-800">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-bold tracking-tight text-neutral-950 sm:text-xl dark:text-white">
              {t('All Huduma services', 'Huduma zote za Huduma')}
            </h2>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              <span className="font-mono font-semibold tabular-nums text-neutral-900 dark:text-neutral-200">
                {filtered.length}
              </span>{' '}
              {filtered.length === 1 ? t('service shown', 'huduma imeonyeshwa') : t('services shown', 'huduma zimeonyeshwa')}
            </span>
          </div>

          {/* Editorial Underline Category Tabs */}
          <div
            role="tablist"
            aria-label={t('Browse by topic', 'Vinjari kwa mada')}
            className="no-scrollbar -mx-4 mt-3 flex flex-nowrap items-center gap-6 overflow-x-auto border-b border-neutral-200 px-4 sm:mx-0 sm:gap-7 sm:px-0 dark:border-neutral-800"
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
              {t('All', 'Zote')}{' '}
              <span className="ml-1 font-mono text-xs opacity-60">{DIRECTORY_SERVICES.length}</span>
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

          {/* Clean Flat Filter & Sort Strip */}
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="no-scrollbar -mx-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
              {activeAgencyObj && (
                <button
                  type="button"
                  onClick={() => setSelectedAgency('all')}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-neutral-950 px-2.5 text-xs font-semibold text-white dark:bg-white dark:text-neutral-950"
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
                className={`inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-md border px-3 text-xs font-medium transition-colors sm:h-8 ${
                  selectedFee === 'free'
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400 dark:border-neutral-700 dark:bg-[#141417] dark:text-neutral-300'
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
                className={`inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-md border px-3 text-xs font-medium transition-colors sm:h-8 ${
                  selectedSpeed === 'instant'
                    ? 'border-neutral-950 bg-neutral-950 text-white dark:border-white dark:bg-white dark:text-neutral-950'
                    : 'border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400 dark:border-neutral-700 dark:bg-[#141417] dark:text-neutral-300'
                }`}
              >
                {t('Same day', 'Siku hiyo')}
              </button>
              <button
                type="button"
                onClick={() => setFiltersOpen(true)}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-400 sm:h-8 dark:border-neutral-700 dark:bg-[#141417] dark:text-neutral-300"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
                <span>
                  {t('More filters', 'Vichujio')}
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
                className="h-9 min-w-0 flex-1 rounded-md border border-neutral-300 bg-white px-2.5 text-xs font-medium text-neutral-800 focus:border-neutral-950 focus:outline-none sm:h-8 sm:flex-none dark:border-neutral-700 dark:bg-[#141417] dark:text-neutral-200"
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
                className="inline-flex h-9 shrink-0 items-center rounded-md border border-neutral-300 bg-white p-0.5 sm:h-8 dark:border-neutral-700 dark:bg-[#141417]"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  aria-pressed={viewMode === 'cards'}
                  aria-label="Directory list view"
                  className={`inline-flex h-7 w-7 items-center justify-center rounded transition-colors ${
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
                  aria-label="Table view"
                  className={`inline-flex h-7 w-7 items-center justify-center rounded transition-colors ${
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
            <div className="mt-6 rounded-lg border border-neutral-200 bg-[#F7F7F5] px-6 py-14 text-center dark:border-neutral-800 dark:bg-[#141417]">
              <p className="text-base font-semibold text-neutral-950 dark:text-white">
                {t('No matching services found.', 'Hakuna huduma iliyopatikana.')}
              </p>
              <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">
                {t(
                  'Try another word like "ID", "Passport", "KRA", or reset filters to see all 38 services.',
                  'Jaribu neno lingine kama "Kitambulisho", "Pasipoti", "KRA", au futa vichujio.',
                )}
              </p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-5 inline-flex h-10 items-center rounded-md bg-neutral-950 px-5 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
              >
                {t('Show all services', 'Onyesha huduma zote')}
              </button>
            </div>
          ) : viewMode === 'cards' ? (
            /* Editorial 2-Column Ruled Civic Directory (zero boxy card bloat) */
            <>
              <div className="mt-5 grid grid-cols-1 border-t border-neutral-200 lg:grid-cols-2 lg:gap-x-10 dark:border-neutral-800">
                {displayedServices.map((rawSvc) => {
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
                      className="group flex items-start justify-between gap-4 border-b border-neutral-200 py-5 transition-colors dark:border-neutral-800"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3.5">
                        <AgencyLogo agencyId={svc.agencyId} className="mt-0.5 h-8 w-8 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                            <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                              {svc.agencyName}
                            </span>
                            {counter && (
                              <>
                                <span aria-hidden>·</span>
                                <span className="font-medium text-emerald-700 dark:text-emerald-400">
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
                            className="mt-1 inline-flex items-baseline gap-1.5 text-left font-display text-base font-bold leading-snug text-neutral-950 transition-colors group-hover:text-red-600 group-hover:underline sm:text-[17px] dark:text-white dark:group-hover:text-red-400"
                          >
                            <span>{svc.name}</span>
                          </button>

                          <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                            {svc.summary}
                          </p>

                          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                            <span
                              className={`font-mono font-bold tabular-nums ${
                                svc.feeKind === 'free'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-neutral-900 dark:text-neutral-100'
                              }`}
                            >
                              {svc.fee}
                            </span>
                            <span aria-hidden>·</span>
                            <span>{svc.timeline}</span>
                            <span aria-hidden>·</span>
                            <span>
                              {svc.requirements.length} {t('docs', 'nyaraka')}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleBagService(svc.id)}
                        className={`mt-1 inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-md px-3.5 text-xs font-semibold transition-colors ${
                          inBag
                            ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                            : 'border border-neutral-300 bg-white text-neutral-900 hover:border-neutral-950 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:border-neutral-500'
                        }`}
                      >
                        {inBag ? (
                          <Check className="h-3.5 w-3.5" aria-hidden />
                        ) : (
                          <Plus className="h-3.5 w-3.5" aria-hidden />
                        )}
                        <span>{inBag ? t('Saved', 'Imepakiwa') : t('Save', 'Hifadhi')}</span>
                      </button>
                    </article>
                  );
                })}
              </div>

              {!isFiltering && filtered.length > 10 && (
                <div className="mt-7 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setShowAllServices((v) => !v)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-neutral-300 bg-white px-6 text-xs font-semibold text-neutral-950 transition-colors hover:border-neutral-950 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:border-neutral-500"
                  >
                    {showAllServices
                      ? t('Show fewer services', 'Onyesha huduma chache')
                      : t(
                          `Show all ${filtered.length} services (${filtered.length - 10} more)`,
                          `Onyesha huduma zote ${filtered.length} (${filtered.length - 10} zaidi)`,
                        )}
                  </button>
                </div>
              )}
            </>
          ) : (
            /* Clean Table View */
            <>
              <div className="mt-5 overflow-x-auto rounded-lg border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141417]">
                <table className="w-full min-w-[680px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-[#F7F7F5] text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                      <th className="py-3 pl-5 pr-4">{t('Service & Agency', 'Huduma na Shirika')}</th>
                      <th className="w-16 px-2 py-3 text-right">{t('Docs', 'Nyaraka')}</th>
                      <th className="w-48 px-3 py-3">{t('Timeline', 'Muda')}</th>
                      <th className="w-40 px-3 py-3 text-right">{t('Official Fee', 'Ada')}</th>
                      <th className="w-28 py-3 pl-2 pr-5 text-right">{t('Visit', 'Ziara')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200/80 dark:divide-neutral-800">
                    {displayedServices.map((rawSvc) => {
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
                          className="group transition-colors hover:bg-[#F7F7F5] dark:hover:bg-neutral-900/50"
                        >
                          <td className="py-3.5 pl-5 pr-4">
                            <button
                              type="button"
                              onClick={() => openService(svc.id)}
                              className="flex w-full items-center gap-3 text-left"
                            >
                              <AgencyLogo agencyId={svc.agencyId} className="h-5 w-5 shrink-0" />
                              <div className="min-w-0">
                                <div className="font-display text-sm font-semibold text-neutral-950 transition-colors group-hover:text-red-600 group-hover:underline dark:text-white dark:group-hover:text-red-400">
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
                                  ? `Remove ${svc.name} from My Visit`
                                  : `Save ${svc.name} to My Visit`
                              }
                              className={`inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                                inBag
                                  ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                                  : 'border border-neutral-300 bg-white text-neutral-800 hover:border-neutral-950 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200'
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
                                  <span>{t('Save', 'Hifadhi')}</span>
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
              {!isFiltering && filtered.length > 10 && (
                <div className="mt-7 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setShowAllServices((v) => !v)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-neutral-300 bg-white px-6 text-xs font-semibold text-neutral-950 transition-colors hover:border-neutral-950 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:border-neutral-500"
                  >
                    {showAllServices
                      ? t('Show fewer services', 'Onyesha huduma chache')
                      : t(
                          `Show all ${filtered.length} services (${filtered.length - 10} more)`,
                          `Onyesha huduma zote ${filtered.length} (${filtered.length - 10} zaidi)`,
                        )}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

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
            <div className="relative z-10 flex max-h-[86vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:h-full sm:max-h-none sm:max-w-sm sm:rounded-none dark:bg-[#141417]">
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
                  className="h-11 flex-1 rounded-md border border-neutral-300 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 sm:h-10 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900"
                >
                  {t('Clear all', 'Futa vyote')}
                </button>
                <button
                  type="button"
                  onClick={() => setFiltersOpen(false)}
                  className="h-11 flex-1 rounded-md bg-neutral-950 text-xs font-semibold text-white hover:bg-neutral-800 sm:h-10 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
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
    </div>
  );
};
