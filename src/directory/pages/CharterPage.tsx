import {Link} from '@tanstack/react-router';
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  ExternalLink,
  Globe,
  Info,
  MessageCircle,
  Phone,
} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {
  readCentreAdvisories,
  subscribeCentreAdvisories,
  type CentreAdvisory,
} from '../../lib/directoryLocalState.ts';
import {HUDUMA_CHARTER_STANDARDS, HUDUMA_CONTACT_CHANNELS} from '../catalog.ts';
import {EscalationHelper} from '../components/EscalationHelper.tsx';
import {PaymentGuideCard} from '../components/PaymentGuideCard.tsx';
import {CHARTER_FAQS} from '../guidance.ts';
import {localizeCharterStandard} from '../localize.ts';
import {useDirectoryState} from '../store.ts';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

export const CharterPage: React.FC = () => {
  const {lang, t} = useLanguage();
  const {state} = useDirectoryState();
  const [advisories, setAdvisories] = useState<CentreAdvisory[]>(() => readCentreAdvisories());

  useEffect(() => {
    return subscribeCentreAdvisories(() => setAdvisories(readCentreAdvisories()));
  }, []);

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      {/* Friendly Open Masthead */}
      <div className="border-b border-neutral-200/80 pb-6 dark:border-neutral-800">
        <p className="text-sm font-medium text-neutral-500 dark:text-neutral-400">
          {state.centreProfile.centerName}
          <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden>
            ·
          </span>
          {t('Citizen help & service charter', 'Msaada na mkataba wa huduma')}
        </p>
        <h1
          className="mt-1.5 font-display text-3xl font-extrabold tracking-tight text-neutral-950 sm:text-4xl dark:text-white"
          style={{textWrap: 'balance'}}
        >
          {t('Help, Payments & Service Standards', 'Msaada, Malipo na Viwango vya Huduma')}
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-neutral-600 dark:text-neutral-400">
          {t(
            'Official Huduma Kenya helplines, step-by-step eCitizen cashless payments, common answers, and response-time promises.',
            'Namba rasmi za Huduma Kenya, hatua za malipo ya eCitizen, majibu ya maswali ya kawaida, na viwango vya muda wa huduma.',
          )}
        </p>
      </div>

      {/* 1. Citizen-First: Official Helplines & Portals */}
      <section className="mt-8" aria-label={t('Official support channels', 'Njia rasmi za msaada')}>
        <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
          {t('Need quick help? Official channels', 'Unahitaji msaada wa haraka?')}
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <a
            href={`tel:${HUDUMA_CONTACT_CHANNELS.helpline}`}
            className={`group flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-5 transition-all hover:border-red-300 hover:shadow-sm dark:border-neutral-800 dark:bg-[#141417] dark:hover:border-red-800 ${FOCUS}`}
          >
            <div className="flex items-center justify-between gap-2 text-neutral-500 dark:text-neutral-400">
              <span className="text-xs font-medium">
                {t('National helpline', 'Namba ya msaada')}
              </span>
              <Phone className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden />
            </div>
            <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-neutral-950 group-hover:text-red-600 dark:text-white dark:group-hover:text-red-400">
              {HUDUMA_CONTACT_CHANNELS.helpline}
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              {t('Tap to call Huduma Contact Centre', 'Gusa kupiga kituo cha Huduma')}
            </p>
          </a>

          <div className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#141417]">
            <div className="flex items-center justify-between gap-2 text-neutral-500 dark:text-neutral-400">
              <span className="text-xs font-medium">WhatsApp</span>
              <MessageCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
            </div>
            <p className="mt-2 font-mono text-lg font-bold tabular-nums text-neutral-950 dark:text-white">
              {HUDUMA_CONTACT_CHANNELS.whatsapp}
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              {t('Official Huduma Kenya inquiry line', 'Namba rasmi ya WhatsApp')}
            </p>
          </div>

          <a
            href={HUDUMA_CONTACT_CHANNELS.portal}
            target="_blank"
            rel="noreferrer"
            className={`group flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-5 transition-all hover:border-neutral-400 hover:shadow-sm dark:border-neutral-800 dark:bg-[#141417] dark:hover:border-neutral-600 ${FOCUS}`}
          >
            <div className="flex items-center justify-between gap-2 text-neutral-500 dark:text-neutral-400">
              <span className="text-xs font-medium">
                {t('Payment & applications', 'Malipo na maombi')}
              </span>
              <ExternalLink className="h-4 w-4 text-neutral-400 group-hover:text-neutral-900 dark:group-hover:text-white" aria-hidden />
            </div>
            <p className="mt-2 font-display text-lg font-bold text-neutral-950 dark:text-white">
              ecitizen.go.ke
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              {t('Official cashless government portal', 'Tovuti rasmi ya malipo ya serikali')}
            </p>
          </a>

          <a
            href={HUDUMA_CONTACT_CHANNELS.website}
            target="_blank"
            rel="noreferrer"
            className={`group flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-5 transition-all hover:border-neutral-400 hover:shadow-sm dark:border-neutral-800 dark:bg-[#141417] dark:hover:border-neutral-600 ${FOCUS}`}
          >
            <div className="flex items-center justify-between gap-2 text-neutral-500 dark:text-neutral-400">
              <span className="text-xs font-medium">
                {t('Hours & official site', 'Saa za kazi na tovuti')}
              </span>
              <Globe className="h-4 w-4 text-neutral-400 group-hover:text-neutral-900 dark:group-hover:text-white" aria-hidden />
            </div>
            <p className="mt-2 font-display text-lg font-bold text-neutral-950 dark:text-white">
              hudumakenya.go.ke
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{state.centreProfile.serviceHours || HUDUMA_CONTACT_CHANNELS.hours}</span>
            </p>
          </a>
        </div>
      </section>

      {/* 2. Step-by-step cashless eCitizen payment guide */}
      <div id="ecitizen-payment" className="scroll-mt-24">
        <PaymentGuideCard />
      </div>

      {/* 3. Common citizen questions */}
      <section className="mt-10">
        <div className="max-w-3xl">
          <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
            {t('Common Questions Before You Visit', 'Maswali ya Kawaida Kabla ya Ziara')}
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            {t(
              'Straightforward answers to help you avoid wasted trips, delays, or unauthorized fees.',
              'Majibu mafupi na ya moja kwa moja kukusaidia kuepuka safari zisizo na tija, ucheleweshaji, au ada zisizo rasmi.',
            )}
          </p>

          <div className="mt-4 divide-y divide-neutral-200 overflow-hidden rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-[#141417]">
            {CHARTER_FAQS.map((faq) => (
              <details key={faq.id} className="group">
                <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-3.5 text-sm font-semibold text-neutral-950 hover:bg-neutral-50 dark:text-white dark:hover:bg-neutral-800/40">
                  <span>{lang === 'sw' ? faq.qSw : faq.qEn}</span>
                  <ChevronDown
                    className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open:rotate-180"
                    aria-hidden
                  />
                </summary>
                <div className="px-5 pb-4 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  {lang === 'sw' ? faq.aSw : faq.aEn}
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Charter standards: stacked mobile cards (< md), full table on md+ */}
      <section className="mt-10 border-t border-neutral-200 pt-8 dark:border-neutral-800">
        <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
          {t('Official Service Charter Commitments', 'Ahadi Rasmi za Mkataba wa Huduma')}
        </h2>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          {t(
            'Expected response and resolution timelines published by Huduma Kenya.',
            'Muda wa majibu na utatuzi uliowekwa rasmi na Huduma Kenya.',
          )}
        </p>

        <div className="mt-4 space-y-3 md:hidden">
          {HUDUMA_CHARTER_STANDARDS.map((rawRow) => {
            const row = localizeCharterStandard(rawRow, lang);
            return (
              <article
                key={row.id}
                className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#141417]"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-neutral-950 dark:text-white">
                    {row.category}
                  </h3>
                  <span className="shrink-0 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {row.fee}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                  {row.requirement}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-neutral-100 pt-2.5 text-xs dark:border-neutral-800">
                  <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                    {row.timeline}
                  </span>
                  <span className="text-neutral-300 dark:text-neutral-700" aria-hidden>
                    ·
                  </span>
                  <span className="text-neutral-500 dark:text-neutral-400">{row.channel}</span>
                </div>
              </article>
            );
          })}
        </div>

        <div className="mt-4 hidden overflow-x-auto rounded-xl border border-neutral-200 bg-white md:block dark:border-neutral-800 dark:bg-[#141417]">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                <th className="px-4 py-3">{t('Service Category', 'Aina ya Huduma')}</th>
                <th className="px-4 py-3">{t('Requirement', 'Mahitaji')}</th>
                <th className="px-4 py-3">{t('Charter Timeline', 'Muda wa Mkataba')}</th>
                <th className="px-4 py-3">{t('Fee', 'Ada')}</th>
                <th className="px-4 py-3">{t('Channel', 'Njia')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {HUDUMA_CHARTER_STANDARDS.map((rawRow) => {
                const row = localizeCharterStandard(rawRow, lang);
                return (
                  <tr key={row.id} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-800/30">
                    <td className="px-4 py-3.5 font-semibold text-neutral-950 dark:text-white">
                      {row.category}
                    </td>
                    <td className="px-4 py-3.5 text-neutral-700 dark:text-neutral-300">
                      {row.requirement}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-neutral-900 dark:text-neutral-200">
                      {row.timeline}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-emerald-700 dark:text-emerald-400">
                      {row.fee}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-neutral-600 dark:text-neutral-400">
                      {row.channel}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. Today at this centre */}
      <section className="mt-10 border-t border-neutral-200 pt-8 dark:border-neutral-800">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
              {t('Today at this centre', 'Taarifa za leo kwenye kituo hiki')}
            </h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              {t(
                'Local queue updates or temporary system notices posted by centre staff.',
                'Taarifa za foleni au mifumo kutoka kwa wasimamizi wa kituo.',
              )}
            </p>
          </div>
          <Link
            to="/manage"
            search={{tab: 'advisories'}}
            className={`text-xs font-semibold text-neutral-950 hover:text-red-600 hover:underline dark:text-white dark:hover:text-red-400 ${FOCUS}`}
          >
            {t('Post or manage notices', 'Weka au simamia taarifa')} →
          </Link>
        </div>

        {advisories.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-neutral-300 bg-neutral-50/50 px-5 py-6 text-sm text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900/30 dark:text-neutral-400">
            {t(
              'No centre notices posted right now. Standard weekday hours apply.',
              'Hakuna taarifa maalum kwa sasa. Saa za kawaida za kazi zinatumika.',
            )}
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {advisories.map((adv) => {
              const isUrgent = adv.severity === 'urgent';
              const isWarn = adv.severity === 'warning';
              return (
                <article
                  key={adv.id}
                  className={`flex items-start gap-3 rounded-xl border p-4 ${
                    isUrgent
                      ? 'border-red-200 bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/30'
                      : isWarn
                        ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/30'
                        : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141417]'
                  }`}
                >
                  {isUrgent || isWarn ? (
                    <AlertTriangle
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        isUrgent
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    />
                  ) : (
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500 dark:text-neutral-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-sm font-bold text-neutral-950 dark:text-white">
                        {adv.title}
                      </h3>
                      <span className="font-mono text-[11px] uppercase text-neutral-500 dark:text-neutral-400">
                        {adv.severity}
                        <span className="mx-1.5" aria-hidden>
                          ·
                        </span>
                        {new Date(adv.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">
                      {adv.detail}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 6. Collapsible Follow-Up & Escalation Note helper */}
      <details className="group mt-10 rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141417]">
        <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 px-6 py-3.5 text-sm font-bold text-neutral-950 hover:text-red-600 dark:text-white dark:hover:text-red-400">
          <span>
            {t(
              'Need to report a delay or write a follow-up note?',
              'Je, unahitaji kuripoti ucheleweshaji au kuandaa ujumbe wa ufuatiliaji?',
            )}
          </span>
          <ChevronDown
            className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <div className="border-t border-neutral-100 px-6 pb-6 pt-2 dark:border-neutral-800 [&>section]:mt-2 [&>section]:border-0 [&>section]:p-0">
          <EscalationHelper />
        </div>
      </details>
    </div>
  );
};
