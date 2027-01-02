import {Printer} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {HudumaLogoMark} from '../../components/HudumaLogo.tsx';
import {QrCodeSvg} from '../../components/QrCodeSvg.tsx';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {
  DIRECTORY_AGENCIES,
  DIRECTORY_SERVICES,
  HUDUMA_CONTACT_CHANNELS,
} from '../catalog.ts';
import {useDirectoryState} from '../store.ts';

type PosterMode = 'all' | 'entrance' | 'agency' | 'service';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

export const QrPackPage: React.FC = () => {
  const {t} = useLanguage();
  const {state} = useDirectoryState();
  const [mode, setMode] = useState<PosterMode>('all');
  const [agencyId, setAgencyId] = useState(DIRECTORY_AGENCIES[0]?.id ?? 'nrb');
  const [serviceId, setServiceId] = useState(DIRECTORY_SERVICES[0]?.id ?? 'nrb-new-id');

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const selectedAgency = useMemo(
    () => DIRECTORY_AGENCIES.find((a) => a.id === agencyId) ?? DIRECTORY_AGENCIES[0],
    [agencyId],
  );
  const selectedService = useMemo(
    () => DIRECTORY_SERVICES.find((s) => s.id === serviceId) ?? DIRECTORY_SERVICES[0],
    [serviceId],
  );

  const cards = useMemo(() => {
    if (mode === 'entrance') {
      return [
        {
          id: 'entrance',
          eyebrow: state.centreProfile.centerName,
          title: 'Scan Before You Queue',
          subtitle: 'Check exact required documents, official fees, and turnaround times for every agency desk inside this centre.',
          meta: `${DIRECTORY_AGENCIES.length} agencies · ${DIRECTORY_SERVICES.length} services · Free`,
          counter: state.centreProfile.centerLocation,
          url: `${origin}/`,
        },
      ];
    }
    if (mode === 'agency' && selectedAgency) {
      const ov = state.counterOverrides[selectedAgency.id];
      const counter = [
        ov?.counterNumber?.trim() ? `Counter ${ov.counterNumber.trim()}` : '',
        ov?.floorWing?.trim() || '',
      ]
        .filter(Boolean)
        .join(' · ');
      return [
        {
          id: selectedAgency.id,
          eyebrow: `${selectedAgency.code} · ${state.centreProfile.centerName}`,
          title: selectedAgency.name,
          subtitle: selectedAgency.summary,
          meta: `${selectedAgency.serviceCount} services · ${selectedAgency.feeSummary} · Fastest: ${selectedAgency.fastestTimeline}`,
          counter,
          url: `${origin}/?agency=${encodeURIComponent(selectedAgency.id)}`,
        },
      ];
    }
    if (mode === 'service' && selectedService) {
      const ov = state.counterOverrides[selectedService.agencyId];
      const counter = [
        ov?.counterNumber?.trim() ? `Counter ${ov.counterNumber.trim()}` : '',
        ov?.floorWing?.trim() || '',
      ]
        .filter(Boolean)
        .join(' · ');
      return [
        {
          id: selectedService.id,
          eyebrow: `${selectedService.agencyCode} · ${selectedService.agencyName}`,
          title: selectedService.name,
          subtitle: selectedService.summary,
          meta: `${selectedService.fee} · ${selectedService.timeline} · ${selectedService.requirements.length} required items`,
          counter,
          url: `${origin}/?service=${encodeURIComponent(selectedService.id)}`,
        },
      ];
    }
    return DIRECTORY_AGENCIES.map((ag) => {
      const ov = state.counterOverrides[ag.id];
      const counter = [
        ov?.counterNumber?.trim() ? `Counter ${ov.counterNumber.trim()}` : '',
        ov?.floorWing?.trim() || '',
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        id: ag.id,
        eyebrow: `${ag.code} · ${state.centreProfile.centerName}`,
        title: ag.name,
        subtitle: ag.agency,
        meta: `${ag.serviceCount} services · ${ag.feeSummary}`,
        counter,
        url: `${origin}/?agency=${encodeURIComponent(ag.id)}`,
      };
    });
  }, [mode, origin, selectedAgency, selectedService, state.centreProfile, state.counterOverrides]);

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Screen-only controls */}
      <div className="border-b border-neutral-200 pb-6 print:hidden dark:border-neutral-800">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              {state.centreProfile.centerName}
              <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden>
                ·
              </span>
              {t('Printable QR Posters', 'Mabango ya QR ya Kuchapisha')}
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-neutral-950 sm:text-4xl dark:text-white">
              {t('Counter QR Pack (A4)', 'Kifurushi cha QR za Kaunta (A4)')}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-neutral-600 dark:text-neutral-400">
              {t(
                'Generate instant, login-free QR posters for your entrance, reception, or individual agency desks. Citizens scan once to view exact document checklists on their phones.',
                'Tengeneza mabango ya QR bila kuingia akaunti kwa ajili ya mlango mkuu au kaunta maalum. Mwananchi anaskani mara moja kuona orodha kamili ya nyaraka.',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className={`inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-neutral-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 ${FOCUS}`}
          >
            <Printer className="h-4 w-4" />
            <span>{t('Print A4', 'Chapisha A4')}</span>
          </button>
        </div>

        {/* Mode tabs */}
        <div className="mt-6 flex flex-wrap items-center gap-2">
          {(
            [
              {id: 'all', label: t(`All Counters Pack (${DIRECTORY_AGENCIES.length})`, `Kaunta Zote (${DIRECTORY_AGENCIES.length})`)},
              {id: 'entrance', label: t('Main Entrance', 'Mlango Mkuu')},
              {id: 'agency', label: t('Single Agency', 'Shirika Moja')},
              {id: 'service', label: t('Single Service', 'Huduma Moja')},
            ] as const
          ).map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setMode(tab.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${FOCUS} ${
                  active
                    ? 'border-neutral-950 bg-neutral-950 text-white dark:border-white dark:bg-white dark:text-neutral-950'
                    : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}

          {mode === 'agency' && (
            <select
              value={agencyId}
              onChange={(e) => setAgencyId(e.target.value)}
              aria-label="Choose agency"
              className="ml-0 h-8 rounded-lg border border-neutral-300 bg-white px-2.5 text-xs text-neutral-900 sm:ml-2 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
            >
              {DIRECTORY_AGENCIES.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.name}
                </option>
              ))}
            </select>
          )}

          {mode === 'service' && (
            <select
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
              aria-label="Choose service"
              className="ml-0 h-8 max-w-xs rounded-lg border border-neutral-300 bg-white px-2.5 text-xs text-neutral-900 sm:ml-2 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
            >
              {DIRECTORY_SERVICES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.agencyCode} — {s.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Printable sheet grid */}
      <div
        className={`mt-8 grid gap-5 print:mt-0 print:gap-4 ${
          mode === 'all'
            ? 'grid-cols-1 sm:grid-cols-2 print:grid-cols-2'
            : 'mx-auto max-w-xl grid-cols-1 print:max-w-none'
        }`}
      >
        {cards.map((card) => (
          <article
            key={card.id}
            className="break-inside-avoid overflow-hidden rounded-xl border border-neutral-300 bg-white text-neutral-950 print:rounded-lg print:border-neutral-400"
          >
            {/* Kenyan civic tricolor hairline */}
            <div className="grid h-1.5 grid-cols-3" aria-hidden>
              <span className="bg-neutral-950" />
              <span className="bg-red-600" />
              <span className="bg-green-700" />
            </div>

            <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between print:flex-row print:p-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <HudumaLogoMark className="h-5 w-5 shrink-0" />
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-neutral-600">
                    {card.eyebrow}
                  </span>
                </div>
                <h2 className="mt-2 font-display text-lg font-bold leading-snug text-neutral-950 print:text-base">
                  {card.title}
                </h2>
                {card.counter && (
                  <p className="mt-1 font-mono text-xs font-bold text-green-800">
                    {card.counter}
                  </p>
                )}
                <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
                  {card.subtitle}
                </p>
                <p className="mt-2.5 text-[11px] font-semibold text-neutral-900">
                  {card.meta}
                </p>
                <div className="mt-3 border-t border-neutral-200 pt-2 text-[10px] text-neutral-600">
                  <span className="font-semibold text-neutral-900">Cashless via eCitizen</span>
                  <span className="mx-1.5 text-neutral-300" aria-hidden>
                    ·
                  </span>
                  <span>Helpline {HUDUMA_CONTACT_CHANNELS.helpline}</span>
                  <span className="mx-1.5 text-neutral-300" aria-hidden>
                    ·
                  </span>
                  <span>Scan to open checklist</span>
                </div>
              </div>

              <div className="shrink-0 self-center rounded-lg border border-neutral-200 bg-white p-2">
                <QrCodeSvg
                  value={card.url}
                  size={mode === 'all' ? 116 : 168}
                  fgColor="#0A0A0A"
                  bgColor="#FFFFFF"
                  ariaLabel={`QR code for ${card.title}`}
                />
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};
