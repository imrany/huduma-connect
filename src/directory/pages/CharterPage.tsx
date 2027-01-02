import {Link} from '@tanstack/react-router';
import {AlertTriangle, ChevronDown, ExternalLink, Info, Phone, ShieldCheck} from 'lucide-react';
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
      {/* Open Editorial Masthead */}
      <div className="border-b border-neutral-200/80 pb-6 dark:border-neutral-800">
        <p className="font-mono text-xs uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
          {state.centreProfile.centerName}
          <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden>
            ·
          </span>
          {t('Citizen Service Delivery Charter', 'Mkataba wa Huduma kwa Mwananchi')}
        </p>
        <h1
          className="mt-2 font-display text-3xl font-extrabold tracking-tight text-neutral-950 sm:text-4xl dark:text-white"
          style={{textWrap: 'balance'}}
        >
          {t('Service Standards & Citizen Rights', 'Viwango vya Huduma na Haki za Mwananchi')}
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-neutral-600 dark:text-neutral-400">
          {t(
            'Official Huduma Kenya response-time standards, cashless payment guidance, verified contact channels, and today’s centre notices.',
            'Viwango rasmi vya muda wa huduma vya Huduma Kenya, mwongozo wa malipo ya mtandao, njia rasmi za mawasiliano, na taarifa za leo za kituo.',
          )}
        </p>
      </div>

      {/* Charter standards: stacked mobile cards (< md), full table on md+ */}
      <section className="mt-8">
        <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
          {t('Response-Time Commitments', 'Ahadi za Muda wa Majibu')}
        </h2>

        <div className="mt-3 space-y-3 md:hidden">
          {HUDUMA_CHARTER_STANDARDS.map((rawRow) => {
            const row = localizeCharterStandard(rawRow, lang);
            return (
              <article
                key={row.id}
                className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900/60"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-neutral-950 dark:text-white">
                    {row.category}
                  </h3>
                  <span className="shrink-0 font-mono text-xs font-semibold text-green-700 dark:text-green-400">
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

        <div className="mt-3 hidden overflow-x-auto rounded-xl border border-neutral-200 bg-white md:block dark:border-neutral-800 dark:bg-neutral-900/60">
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
                  <td className="px-4 py-3.5 font-medium text-green-700 dark:text-green-400">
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

      {/* Contact channels & Cashless rule */}
      <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900/60">
          <div className="flex items-center gap-2 text-neutral-950 dark:text-white">
            <Phone className="h-4 w-4" aria-hidden />
            <h2 className="font-display text-base font-bold">
              {t('Official Contact Channels', 'Njia Rasmi za Mawasiliano')}
            </h2>
          </div>
          <dl className="mt-4 divide-y divide-neutral-100 text-sm dark:divide-neutral-800">
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-neutral-600 dark:text-neutral-400">
                {t('National Helpline', 'Namba ya Msaada')}
              </dt>
              <dd>
                <a
                  href={`tel:${HUDUMA_CONTACT_CHANNELS.helpline}`}
                  className="font-mono font-bold tabular-nums text-neutral-950 hover:text-red-600 hover:underline dark:text-white dark:hover:text-red-400"
                >
                  {HUDUMA_CONTACT_CHANNELS.helpline}
                </a>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-neutral-600 dark:text-neutral-400">WhatsApp</dt>
              <dd className="font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                {HUDUMA_CONTACT_CHANNELS.whatsapp}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-neutral-600 dark:text-neutral-400">
                {t('Official Payment Portal', 'Tovuti Rasmi ya Malipo')}
              </dt>
              <dd>
                <a
                  href={HUDUMA_CONTACT_CHANNELS.portal}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-neutral-950 hover:text-red-600 hover:underline dark:text-white dark:hover:text-red-400"
                >
                  <span>ecitizen.go.ke</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-neutral-600 dark:text-neutral-400">Huduma Kenya</dt>
              <dd>
                <a
                  href={HUDUMA_CONTACT_CHANNELS.website}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-neutral-950 hover:text-red-600 hover:underline dark:text-white dark:hover:text-red-400"
                >
                  <span>hudumakenya.go.ke</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              </dd>
            </div>
            <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-neutral-600 dark:text-neutral-400">
                {t('Standard Hours', 'Saa za Kazi')}
              </dt>
              <dd className="text-xs font-medium text-neutral-900 dark:text-neutral-200">
                {state.centreProfile.serviceHours || HUDUMA_CONTACT_CHANNELS.hours}
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-6 dark:border-neutral-800 dark:bg-neutral-900/40">
          <div className="flex items-center gap-2 text-neutral-950 dark:text-white">
            <ShieldCheck className="h-4 w-4 text-green-700 dark:text-green-400" aria-hidden />
            <h2 className="font-display text-base font-bold">
              {t('Cashless & Zero-Middlemen Policy', 'Sera ya Kutolipa Taslimu na Bila Madalali')}
            </h2>
          </div>
          <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
            <li>
              {t(
                'All statutory fees are paid cashless through eCitizen (M-Pesa, card, or authorised bank slip). Never hand cash to any person at or outside a counter.',
                'Ada zote za kiserikali zinalipwa kidijitali kupitia eCitizen (M-Pesa, kadi au benki). Usimpe mtu yeyote pesa taslimu.',
              )}
            </li>
            <li>
              {t(
                'Huduma Centre guidance, reception inquiries, and Service Delivery Charter checklists are completely free.',
                'Mwongozo wa mapokezi na orodha za mahitaji ya Huduma Kenya ni bure kabisa.',
              )}
            </li>
            <li>
              {t(
                'Carry original identification documents plus clear photocopies whenever listed in the requirement checklist.',
                'Beba nyaraka halisi pamoja na fotokopi safi kila zinapotajwa kwenye orodha ya mahitaji.',
              )}
            </li>
            <li>
              {t(
                'Report delays, missing notices, or irregular requests to the Centre Manager desk or dial 1919.',
                'Ripoti ucheleweshaji au maombi yasiyo rasmi kwa Meneja wa Kituo au piga 1919.',
              )}
            </li>
          </ul>
        </section>
      </div>

      {/* Step-by-step cashless eCitizen payment guide */}
      <div id="ecitizen-payment" className="scroll-mt-24">
        <PaymentGuideCard />
      </div>

      {/* Today at this centre */}
      <section className="mt-10 border-t border-neutral-200 pt-8 dark:border-neutral-800">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
              {t('Today at This Centre', 'Taarifa za Leo Kwenye Kituo Hiki')}
            </h2>
            <p className="text-xs text-neutral-600 dark:text-neutral-400">
              {t(
                'Local operational updates, queue guidance, or temporary system notices.',
                'Taarifa za uendeshaji za leo, foleni au mifumo.',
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
              'No centre notices posted right now. Standard weekday charter hours apply.',
              'Hakuna taarifa maalum kwa sasa. Saa za kawaida za mkataba zinatumika.',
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
                        : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900/60'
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

      {/* Client-side Follow-Up & Escalation Note helper */}
      <EscalationHelper />

      {/* Common citizen questions (native <details> works even on older browsers) */}
      <section className="mt-12 border-t border-neutral-200 pt-8 dark:border-neutral-800">
        <div className="max-w-3xl">
          <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
            {t('Common Questions Before You Visit', 'Maswali ya Kawaida Kabla ya Ziara')}
          </h2>
          <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
            {t(
              'Straightforward answers to help you avoid wasted trips, delays, or unauthorized fees.',
              'Majibu mafupi na ya moja kwa moja kukusaidia kuepuka safari zisizo na tija, ucheleweshaji, au ada zisizo rasmi.',
            )}
          </p>

          <div className="mt-4 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900/60">
            {CHARTER_FAQS.map((faq) => (
              <details key={faq.id} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-semibold text-neutral-950 hover:bg-neutral-50 dark:text-white dark:hover:bg-neutral-800/40">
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
    </div>
  );
};
