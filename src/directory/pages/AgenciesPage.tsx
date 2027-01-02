import {useNavigate} from '@tanstack/react-router';
import React, {useState} from 'react';
import {ChevronDown} from 'lucide-react';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {AgencyLogo} from '../agencyBranding.tsx';
import {
  DIRECTORY_AGENCIES,
  DIRECTORY_SERVICES,
} from '../catalog.ts';
import {localizeAgency, localizeService} from '../localize.ts';

export const AgenciesPage: React.FC = () => {
  const {lang, t} = useLanguage();
  const navigate = useNavigate();
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-8 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-extrabold tracking-tight text-neutral-950 dark:text-white">
        {t('Which agency do you need?', 'Unahitaji shirika gani?')}
      </h1>
      <p className="mt-2 max-w-lg text-neutral-600 dark:text-neutral-400">
        {t(
          'Each desk at a Huduma Centre is run by one government agency. Tap one to see its services.',
          'Kila kaunta kwenye kituo cha Huduma inasimamiwa na shirika moja. Gusa moja uone huduma zake.',
        )}
      </p>

      <ul className="mt-6 divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
        {DIRECTORY_AGENCIES.map((raw) => {
          const agency = localizeAgency(raw, lang);
          const open = openId === agency.id;
          const services = DIRECTORY_SERVICES.filter((s) => s.agencyId === agency.id);
          return (
            <li key={agency.id}>
              <button
                type="button"
                onClick={() => setOpenId(open ? null : agency.id)}
                aria-expanded={open}
                className="flex min-h-[64px] w-full items-center justify-between gap-3 px-4 py-3 text-left"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <AgencyLogo agencyId={agency.id} className="h-9 w-9 shrink-0" />
                  <span className="min-w-0">
                    <span className="block truncate font-display text-sm font-bold text-neutral-950 dark:text-white">
                      {agency.name}
                    </span>
                    <span className="block truncate text-xs text-neutral-500 dark:text-neutral-400">
                      {services.length}{' '}
                      {services.length === 1
                        ? t('service', 'huduma')
                        : t('services', 'huduma')}
                    </span>
                  </span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-neutral-400 transition-transform ${
                    open ? 'rotate-180' : ''
                  }`}
                  aria-hidden
                />
              </button>
              {open && (
                <div className="px-4 pb-4">
                  <p className="text-sm text-neutral-600 dark:text-neutral-400">
                    {agency.summary}
                  </p>
                  <ul className="mt-3 space-y-1">
                    {services.map((rawSvc) => {
                      const s = localizeService(rawSvc, lang);
                      return (
                        <li key={s.id}>
                          <button
                            type="button"
                            onClick={() =>
                              void navigate({to: '/', search: {service: s.id}})
                            }
                            className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800"
                          >
                            <span className="truncate font-medium text-neutral-900 dark:text-white">
                              {s.name}
                            </span>
                            <span className="shrink-0 text-xs text-neutral-500 dark:text-neutral-400">
                              {s.fee}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};
