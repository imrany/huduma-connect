import {ArrowRight, Check, Compass, Plus, X} from 'lucide-react';
import React, {useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {AgencyLogo} from '../agencyBranding.tsx';
import {getServiceById} from '../catalog.ts';
import {localizeService} from '../localize.ts';
import {useDirectoryState} from '../store.ts';

interface SituationOption {
  id: string;
  titleEn: string;
  titleSw: string;
  descEn: string;
  descSw: string;
  serviceIds: string[];
}

const SITUATIONS: SituationOption[] = [
  {
    id: 'lost-doc',
    titleEn: 'I lost a document',
    titleSw: 'Nimepoteza hati',
    descEn: 'Replace a lost National ID or driving licence.',
    descSw: 'Pata Kitambulisho au leseni mbadala.',
    serviceIds: ['nrb-replacement', 'ntsa-duplicate-dl', 'nrb-collection'],
  },
  {
    id: 'new-job',
    titleEn: 'Starting a new job',
    titleSw: 'Naanza kazi mpya',
    descEn: 'Good Conduct, KRA PIN, NSSF, SHA, and HELB.',
    descSw: 'Cheti cha Maadili, KRA PIN, NSSF, SHA, na HELB.',
    serviceIds: [
      'dci-good-conduct',
      'kra-pin-new',
      'nssf-employee',
      'sha-register',
      'helb-clearance',
      'nea-jobseeker',
    ],
  },
  {
    id: 'turning-18',
    titleEn: 'Turning 18 / first ID',
    titleSw: 'Kutimiza miaka 18 / ID',
    descEn: 'First National ID, birth certificate, and KRA PIN.',
    descSw: 'Kitambulisho cha kwanza, cheti cha kuzaliwa, na KRA PIN.',
    serviceIds: ['nrb-new-id', 'crs-birth', 'crs-late-birth', 'kra-pin-new'],
  },
  {
    id: 'travel',
    titleEn: 'Passport or travel',
    titleSw: 'Pasipoti au safari',
    descEn: 'New passport, renewal, collection, or temp permit.',
    descSw: 'Pasipoti mpya, kuhuisha, kuchukua, au kibali cha muda.',
    serviceIds: ['imm-new-passport', 'imm-renewal', 'imm-collection', 'imm-temp-permit'],
  },
  {
    id: 'driving-car',
    titleEn: 'Car or driving licence',
    titleSw: 'Gari au leseni',
    descEn: 'Renew DL, duplicate licence, search, or transfer.',
    descSw: 'Kuhuisha leseni, nakala, ukaguzi, au kuhamisha umiliki.',
    serviceIds: ['ntsa-dl-renewal', 'ntsa-duplicate-dl', 'ntsa-vehicle-search', 'ntsa-transfer'],
  },
  {
    id: 'business-tax',
    titleEn: 'Business, tax & land',
    titleSw: 'Biashara, kodi na ardhi',
    descEn: 'Business name search, KRA TCC, land search, marriage.',
    descSw: 'Jina la biashara, KRA TCC, ardhi, na ndoa.',
    serviceIds: ['brs-name-search', 'kra-tcc', 'kra-returns', 'lands-search', 'ag-marriage'],
  },
];

interface SituationFinderProps {
  onOpenService: (serviceId: string) => void;
}

export const SituationFinder: React.FC<SituationFinderProps> = ({onOpenService}) => {
  const {lang, t} = useLanguage();
  const {state, toggleBagService} = useDirectoryState();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const active = SITUATIONS.find((s) => s.id === selectedId) ?? null;

  return (
    <section
      aria-label={t('Help me find what I need', 'Nisaidie kupata ninachohitaji')}
      className="rounded-2xl border border-neutral-200/90 bg-white p-5 sm:p-6 dark:border-neutral-800 dark:bg-[#141417]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-neutral-950 sm:text-lg dark:text-white">
            <Compass className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden />
            <span>{t('What brings you to Huduma today?', 'Unahitaji huduma gani leo?')}</span>
          </h2>
          <p className="mt-0.5 text-xs text-neutral-500 sm:text-sm dark:text-neutral-400">
            {t(
              'Pick a common situation to see only the matching checklists.',
              'Chagua hali yako hapa chini uone orodha zinazokufaa pekee.',
            )}
          </p>
        </div>
        {active && (
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-neutral-200 px-3 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-50 hover:text-neutral-950 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
            <span>{t('Close', 'Funga')}</span>
          </button>
        )}
      </div>

      {/* Focused 6-situation grid */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {SITUATIONS.map((sit) => {
          const isSelected = sit.id === selectedId;
          return (
            <button
              key={sit.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedId(isSelected ? null : sit.id)}
              className={`flex min-h-[64px] flex-col justify-center rounded-xl border px-4 py-3 text-left transition-all ${
                isSelected
                  ? 'border-red-600 bg-red-50/70 text-neutral-950 ring-1 ring-red-600/20 dark:border-red-500 dark:bg-red-950/30 dark:text-white'
                  : 'border-neutral-200/80 bg-[#F7F7F4] text-neutral-900 hover:border-neutral-300 hover:bg-white dark:border-neutral-800 dark:bg-neutral-900/70 dark:text-neutral-100 dark:hover:border-neutral-600 dark:hover:bg-neutral-900'
              }`}
            >
              <span className="text-sm font-bold">
                {lang === 'sw' ? sit.titleSw : sit.titleEn}
              </span>
              <span className="mt-0.5 text-xs leading-snug text-neutral-600 dark:text-neutral-400">
                {lang === 'sw' ? sit.descSw : sit.descEn}
              </span>
            </button>
          );
        })}
      </div>

      {/* Matching services */}
      {active && (
        <div className="mt-4 rounded-xl border border-neutral-200 bg-[#F7F7F4] p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
          <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            {t('Checklists for:', 'Orodha za:')}{' '}
            <span className="font-bold text-red-600 dark:text-red-400">
              {lang === 'sw' ? active.titleSw : active.titleEn}
            </span>
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {active.serviceIds.map((id) => {
              const raw = getServiceById(id);
              if (!raw) return null;
              const svc = localizeService(raw, lang);
              const inBag = state.visitBag.includes(svc.id);
              return (
                <div
                  key={svc.id}
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-[#141417]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenService(svc.id)}
                    className="group flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <AgencyLogo agencyId={svc.agencyId} className="h-6 w-6 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-neutral-950 group-hover:text-red-600 dark:text-white dark:group-hover:text-red-400">
                        {svc.name}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                        {svc.agencyCode} · {svc.fee}
                      </p>
                    </div>
                    <ArrowRight
                      className="h-3.5 w-3.5 shrink-0 text-neutral-400 transition-transform group-hover:translate-x-0.5 group-hover:text-red-600 dark:group-hover:text-red-400"
                      aria-hidden
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleBagService(svc.id)}
                    aria-label={inBag ? `Remove ${svc.name} from My Visit` : `Save ${svc.name} to My Visit`}
                    className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                      inBag
                        ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                        : 'border border-neutral-200 bg-neutral-50 text-neutral-800 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700'
                    }`}
                  >
                    {inBag ? <Check className="h-3 w-3" aria-hidden /> : <Plus className="h-3 w-3" aria-hidden />}
                    <span>{inBag ? t('Saved', 'Ndio') : t('Save', 'Hifadhi')}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
