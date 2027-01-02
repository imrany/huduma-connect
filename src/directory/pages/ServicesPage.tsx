import {useNavigate, useSearch} from '@tanstack/react-router';
import {
  Check,
  ChevronDown,
  Clock,
  MapPin,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {
  readCentreAdvisories,
  subscribeCentreAdvisories,
  type CentreAdvisory,
} from '../../lib/directoryLocalState.ts';
import {AgencyLogo} from '../agencyBranding.tsx';
import {
  ALL_AGENCY_CATEGORIES,
  DIRECTORY_AGENCIES,
  DIRECTORY_SERVICES,
  getServiceById,
  searchDirectoryServices,
  type AgencyCategory,
  type DirectoryService,
  type FeeKind,
} from '../catalog.ts';
import {
  findNearestCentres,
  formatDistanceKm,
  HUDUMA_CENTRE_PRESETS,
  findCentrePresetById,
} from '../centres.ts';
import {buildMapsDirectionsUrl} from '../guidance.ts';
import {localizeCategory, localizeService} from '../localize.ts';
import {useDirectoryState} from '../store.ts';

const POPULAR = ['National ID', 'Good Conduct', 'KRA PIN', 'Passport', 'Birth Certificate'];

const FEE_LABELS: Record<FeeKind, {en: string; sw: string}> = {
  free: {en: 'Free', sw: 'Bure'},
  cashless: {en: 'Paid online first (eCitizen)', sw: 'Lipa mtandaoni kwanza (eCitizen)'},
  statutory: {en: 'Paid at the centre', sw: 'Lipa kwenye kituo'},
};

export const ServicesPage: React.FC = () => {
  const {lang, setLang, t} = useLanguage();
  const navigate = useNavigate();
  const search = useSearch({strict: false}) as {q?: string; service?: string; fee?: string};
  const {state, toggleBagService, updateCentreProfile, recordSearch} = useDirectoryState();

  const searchRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState(search.q ?? '');
  const [category, setCategory] = useState<'all' | AgencyCategory>('all');
  const [feeFilter, setFeeFilter] = useState<'all' | FeeKind>(
    search.fee === 'free' ? 'free' : 'all',
  );
  const [showFilters, setShowFilters] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(search.service ?? null);
  const [advisories, setAdvisories] = useState<CentreAdvisory[]>(() => readCentreAdvisories());
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  useEffect(() => {
    return subscribeCentreAdvisories(() => setAdvisories(readCentreAdvisories()));
  }, []);

  useEffect(() => {
    if (search.q !== undefined) setQuery(search.q);
    if (search.service !== undefined) setActiveId(search.service || null);
    if (search.fee === 'free') setFeeFilter('free');
  }, [search.q, search.service, search.fee]);

  const activeService = useMemo(() => getServiceById(activeId) ?? null, [activeId]);

  const openService = (id: string) => {
    setActiveId(id);
    if (query.trim().length >= 2) recordSearch(query);
    void navigate({to: '/', search: (prev) => ({...prev, service: id}), replace: true});
  };

  const closeService = () => {
    setActiveId(null);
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

  const results = useMemo(() => {
    const base = query.trim()
      ? searchDirectoryServices(query, DIRECTORY_SERVICES)
      : [...DIRECTORY_SERVICES];
    return base.filter(
      (svc) =>
        (category === 'all' || svc.agencyCategory === category) &&
        (feeFilter === 'all' || svc.feeKind === feeFilter),
    );
  }, [query, category, feeFilter]);

  const filtersActive = category !== 'all' || feeFilter !== 'all';

  const findNearest = () => {
    setLocationError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationError(
        t('Location is not available on this device.', 'Eneo halipatikani kwenye kifaa hiki.'),
      );
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const matches = findNearestCentres(pos.coords.latitude, pos.coords.longitude, 1);
        if (matches.length > 0) {
          const top = matches[0];
          updateCentreProfile({
            centreId: top.centre.id,
            centerName: top.centre.name,
            centerLocation: top.centre.location,
            serviceHours: top.centre.hours,
          });
        }
      },
      () => {
        setLocating(false);
        setLocationError(
          t(
            'We could not get your location. Pick your centre from the list instead.',
            'Hatukupata eneo lako. Chagua kituo chako kwenye orodha.',
          ),
        );
      },
      {enableHighAccuracy: false, timeout: 10000, maximumAge: 300000},
    );
  };

  const svc = (raw: DirectoryService) => localizeService(raw, lang);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      {/* Header row: centre picker + language */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <MapPin className="h-4 w-4 shrink-0 text-red-600" aria-hidden />
          <select
            value={state.centreProfile.centreId || 'custom'}
            onChange={(e) => {
              const preset = findCentrePresetById(e.target.value);
              if (!preset) return;
              updateCentreProfile({
                centreId: preset.id,
                centerName: preset.name,
                centerLocation: preset.location,
                serviceHours: preset.hours,
              });
            }}
            aria-label={t('Choose your Huduma Centre', 'Chagua kituo chako cha Huduma')}
            className="max-w-[240px] rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-sm font-medium text-neutral-900 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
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
            onClick={findNearest}
            disabled={locating}
            className="font-medium text-red-600 hover:underline disabled:opacity-60 dark:text-red-400"
          >
            {locating
              ? t('Finding…', 'Inatafuta…')
              : t('Use my location', 'Tumia mahali nilipo')}
          </button>
          <a
            href={buildMapsDirectionsUrl(
              state.centreProfile.centerName,
              state.centreProfile.centerLocation || '',
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-neutral-600 hover:underline dark:text-neutral-300"
          >
            {t('Directions', 'Maelekezo')}
          </a>
        </div>
        <button
          type="button"
          onClick={() => setLang(lang === 'en' ? 'sw' : 'en')}
          className="font-semibold text-neutral-700 hover:underline dark:text-neutral-200"
        >
          {lang === 'en' ? 'Kiswahili' : 'English'}
        </button>
      </div>

      {locationError && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {locationError}
        </p>
      )}

      {advisories.length > 0 && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
          {advisories.slice(0, 3).map((item) => (
            <p key={item.id}>
              <span className="font-semibold">{item.title}</span>
              {item.detail ? <span className="font-normal"> — {item.detail}</span> : null}
            </p>
          ))}
        </div>
      )}

      {/* Welcome + search */}
      <h1 className="mt-8 font-display text-3xl font-extrabold tracking-tight text-neutral-950 sm:text-4xl dark:text-white">
        {t('What do you need to do today?', 'Unahitaji kufanya nini leo?')}
      </h1>
      <p className="mt-2 max-w-lg text-neutral-600 dark:text-neutral-400">
        {t(
          'Search a government service to see the documents to bring, what it costs, and how long it takes.',
          'Tafuta huduma ya serikali uone nyaraka za kubeba, gharama, na muda unachukua.',
        )}
      </p>

      <form
        role="search"
        className="mt-5 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim().length >= 2) recordSearch(query);
        }}
      >
        <div className="flex flex-1 items-center rounded-xl border border-neutral-300 bg-white px-3 focus-within:border-red-600 dark:border-neutral-700 dark:bg-neutral-900">
          <Search className="h-5 w-5 shrink-0 text-neutral-400" aria-hidden />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('e.g. National ID, passport, KRA PIN…', 'k.m. Kitambulisho, pasipoti…')}
            aria-label={t('Search services', 'Tafuta huduma')}
            className="h-12 min-w-0 flex-1 bg-transparent px-2.5 text-base focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={t('Clear', 'Futa')}
              className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-neutral-500 dark:text-neutral-400">
          {t('Popular:', 'Maarufu:')}
        </span>
        {POPULAR.map((term) => (
          <button
            key={term}
            type="button"
            onClick={() => setQuery(term)}
            className="rounded-full border border-neutral-200 bg-white px-3 py-1 font-medium text-neutral-800 hover:border-red-400 hover:text-red-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:text-red-400"
          >
            {term}
          </button>
        ))}
      </div>

      {/* Results header + filters */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-5 dark:border-neutral-800">
        <p className="text-sm font-semibold text-neutral-900 dark:text-white">
          {results.length}{' '}
          {results.length === 1 ? t('service', 'huduma') : t('services', 'huduma')}
        </p>
        <div className="flex items-center gap-2">
          {filtersActive && (
            <button
              type="button"
              onClick={() => {
                setCategory('all');
                setFeeFilter('all');
              }}
              className="text-sm font-medium text-red-600 hover:underline dark:text-red-400"
            >
              {t('Clear filters', 'Futa vichujio')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-sm font-medium dark:border-neutral-700 dark:bg-neutral-900"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
            {t('Filter', 'Chuja')}
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${showFilters ? 'rotate-180' : ''}`}
              aria-hidden
            />
          </button>
        </div>
      </div>

      {showFilters && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCategory('all')}
            aria-pressed={category === 'all'}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${
              category === 'all'
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                : 'border border-neutral-200 bg-white text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
            }`}
          >
            {t('All topics', 'Mada zote')}
          </button>
          {ALL_AGENCY_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              aria-pressed={category === cat}
              className={`rounded-full px-3 py-1.5 text-sm font-medium ${
                category === cat
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                  : 'border border-neutral-200 bg-white text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
              }`}
            >
              {localizeCategory(cat, lang)}
            </button>
          ))}
          <span className="mx-1 hidden w-px self-stretch bg-neutral-200 sm:block dark:bg-neutral-700" />
          <button
            type="button"
            onClick={() => setFeeFilter(feeFilter === 'free' ? 'all' : 'free')}
            aria-pressed={feeFilter === 'free'}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${
              feeFilter === 'free'
                ? 'bg-emerald-700 text-white'
                : 'border border-neutral-200 bg-white text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
            }`}
          >
            {t('Free only', 'Bure tu')}
          </button>
        </div>
      )}

      {/* Service cards */}
      {results.length === 0 ? (
        <div className="mt-6 rounded-xl border border-neutral-200 bg-white px-6 py-12 text-center dark:border-neutral-800 dark:bg-neutral-900">
          <p className="font-semibold text-neutral-950 dark:text-white">
            {t('Nothing matched your search.', 'Hakuna kilingana na utafutaji wako.')}
          </p>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            {t(
              'Try a shorter word, like "ID" or "tax".',
              'Jaribu neno fupi, kama "ID" au "kodi".',
            )}
          </p>
        </div>
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {results.map((raw) => {
            const s = svc(raw);
            const inBag = state.visitBag.includes(s.id);
            return (
              <li key={s.id}>
                <article className="flex h-full flex-col rounded-xl border border-neutral-200 bg-white p-4 transition-colors hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-600">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openService(s.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <span className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                        <AgencyLogo agencyId={s.agencyId} className="h-5 w-5 shrink-0" />
                        <span className="truncate">{s.agencyName}</span>
                      </span>
                      <span className="mt-1.5 block font-display text-base font-bold leading-snug text-neutral-950 dark:text-white">
                        {s.name}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleBagService(s.id)}
                      aria-label={
                        inBag
                          ? t('Remove from my visit', 'Ondoa katika ziara yangu')
                          : t('Add to my visit', 'Weka katika ziara yangu')
                      }
                      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                        inBag
                          ? 'bg-emerald-700 text-white'
                          : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-200'
                      }`}
                    >
                      {inBag ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => openService(s.id)}
                    className="mt-2 flex flex-1 items-end justify-between gap-3 text-left"
                  >
                    <span className="min-w-0 text-sm text-neutral-600 line-clamp-2 dark:text-neutral-400">
                      {s.summary}
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-semibold text-neutral-900 dark:text-white">
                        {s.fee}
                      </span>
                      <span className="flex items-center justify-end gap-1 text-xs text-neutral-500 dark:text-neutral-400">
                        <Clock className="h-3 w-3" aria-hidden />
                        {s.timeline}
                      </span>
                    </span>
                  </button>
                </article>
              </li>
            );
          })}
        </ul>
      )}

      {/* Service detail */}
      {activeService && (
        <ServiceDetail service={svc(activeService)} onClose={closeService} />
      )}
    </div>
  );
};

const ServiceDetail: React.FC<{
  service: DirectoryService;
  onClose: () => void;
}> = ({service, onClose}) => {
  const {lang, t} = useLanguage();
  const {state, toggleBagService, toggleDocChecked} = useDirectoryState();
  const inBag = state.visitBag.includes(service.id);
  const checked = state.checkedDocs[`svc:${service.id}`] ?? [];
  const feeLabel = FEE_LABELS[service.feeKind];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label={t('Close', 'Funga')}
        onClick={onClose}
        className="absolute inset-0 bg-neutral-950/40"
      />
      <div className="absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-2xl bg-white p-6 shadow-2xl sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[440px] sm:rounded-none dark:bg-neutral-900">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <AgencyLogo agencyId={service.agencyId} className="h-5 w-5 shrink-0" />
              <span className="truncate">{service.agencyName}</span>
            </span>
            <h2 className="mt-1 font-display text-xl font-bold text-neutral-950 dark:text-white">
              {service.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close', 'Funga')}
            className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-400">{service.summary}</p>

        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-800">
            <dt className="text-xs text-neutral-500 dark:text-neutral-400">
              {t('Cost', 'Gharama')}
            </dt>
            <dd className="mt-0.5 font-semibold text-neutral-950 dark:text-white">
              {service.fee}
            </dd>
            <dd className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              {lang === 'sw' ? feeLabel.sw : feeLabel.en}
            </dd>
          </div>
          <div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-800">
            <dt className="text-xs text-neutral-500 dark:text-neutral-400">
              {t('How long it takes', 'Muda unachukua')}
            </dt>
            <dd className="mt-0.5 font-semibold text-neutral-950 dark:text-white">
              {service.timeline}
            </dd>
          </div>
        </dl>

        <h3 className="mt-5 text-sm font-semibold text-neutral-950 dark:text-white">
          {t('Documents to bring', 'Nyaraka za kubeba')}
        </h3>
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
          {t(
            'Tick each one as you pack it.',
            'Weka alama unapoyeka kila moja.',
          )}
        </p>
        <ul className="mt-2 space-y-1">
          {service.requirements.map((doc) => (
            <li key={doc}>
              <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800">
                <input
                  type="checkbox"
                  checked={checked.includes(doc)}
                  onChange={() => toggleDocChecked(`svc:${service.id}`, doc)}
                  className="h-4 w-4 accent-red-600"
                />
                <span className="text-neutral-800 dark:text-neutral-200">{doc}</span>
              </label>
            </li>
          ))}
        </ul>

        {service.notes && (
          <p className="mt-3 rounded-lg bg-neutral-50 px-3 py-2 text-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
            {service.notes}
          </p>
        )}

        <button
          type="button"
          onClick={() => toggleBagService(service.id)}
          className={`mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold ${
            inBag
              ? 'bg-emerald-700 text-white hover:bg-emerald-800'
              : 'bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200'
          }`}
        >
          {inBag ? (
            <>
              <Check className="h-4 w-4" />
              {t('Saved to my visit', 'Imehifadhiwa')}
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              {t('Add to my visit', 'Weka kwenye ziara yangu')}
            </>
          )}
        </button>
        {inBag && (
          <p className="mt-2 text-center text-xs text-neutral-500 dark:text-neutral-400">
            {t(
              'Find everything together on the “My Visit” page.',
              'Tazama vyote kwenye ukurasa wa “Ziara Yangu”.',
            )}
          </p>
        )}

        <p className="mt-4 text-center text-[11px] text-neutral-400 dark:text-neutral-500">
          {t(
            'Details are a general guide. Confirm fees and requirements with the agency or on eCitizen before you travel.',
            'Maelezo ni mwongozo tu. Thibitisha ada na nyaraka na shirika au kwenye eCitizen kabla ya kusafiri.',
          )}
        </p>
      </div>
    </div>
  );
};
