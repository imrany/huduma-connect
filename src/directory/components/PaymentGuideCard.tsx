import {ExternalLink, ShieldAlert} from 'lucide-react';
import React from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {HUDUMA_CONTACT_CHANNELS} from '../catalog.ts';

export const PaymentGuideCard: React.FC = () => {
  const {lang, t} = useLanguage();
  const sw = lang === 'sw';

  const steps = sw
    ? [
        {
          title: 'Fungua tovuti rasmi ya eCitizen',
          detail: 'Tembelea ecitizen.go.ke na uingie kwa kutumia namba yako ya Kitambulisho au akaunti iliyosajiliwa.',
        },
        {
          title: 'Tengeneza ankara (invoice) rasmi',
          detail: 'Chagua huduma unayohitaji ili upate namba rasmi ya ankara na kiasi halisi cha kisheria.',
        },
        {
          title: 'Lipa kupitia M-Pesa au benki',
          detail: 'Fuata maelekezo ya malipo yanayoonekana ndani ya eCitizen pekee. Hakikisha jina la mpokeaji ni huduma ya serikali.',
        },
        {
          title: 'Hifadhi SMS na risiti ya malipo',
          detail: 'Pakua risiti au hifadhi ujumbe wa uthibitisho wa M-Pesa ili uonyeshe kwenye kaunta utakapoitwa.',
        },
      ]
    : [
        {
          title: 'Open the official eCitizen portal',
          detail: 'Go to ecitizen.go.ke and sign in with your registered National ID or account credentials.',
        },
        {
          title: 'Generate your official invoice',
          detail: 'Select the service you need to get the official invoice number and exact statutory fee amount.',
        },
        {
          title: 'Pay via M-Pesa or bank prompt',
          detail: 'Follow only the payment instructions shown inside eCitizen. Confirm the recipient shows the official government service.',
        },
        {
          title: 'Save your confirmation SMS & receipt',
          detail: 'Keep the M-Pesa SMS and downloaded eCitizen receipt ready on your phone or printed when called to the desk.',
        },
      ];

  return (
    <section className="mt-10 border-t border-neutral-200 pt-8 dark:border-neutral-800">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
            {t('How to Pay Cashless on eCitizen', 'Jinsi ya Kulipa Bila Taslimu Kupitia eCitizen')}
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            {t(
              'Follow these 4 steps whenever a service lists a statutory or eCitizen fee.',
              'Fuata hatua hizi 4 kila wakati huduma ina ada ya kisheria au ya eCitizen.',
            )}
          </p>
        </div>
        <a
          href={HUDUMA_CONTACT_CHANNELS.portal}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3.5 text-xs font-semibold text-neutral-950 transition-colors hover:border-neutral-950 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
        >
          <span>ecitizen.go.ke</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      </div>

      <ol className="mt-4 grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-neutral-200 bg-neutral-200 sm:grid-cols-2 lg:grid-cols-4 dark:border-neutral-800 dark:bg-neutral-800">
        {steps.map((step, i) => (
          <li
            key={step.title}
            className="bg-white p-5 dark:bg-[#0D0D0F]"
          >
            <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
              0{i + 1}.
            </span>
            <p className="mt-2 text-sm font-bold text-neutral-950 dark:text-white">
              {step.title}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
              {step.detail}
            </p>
          </li>
        ))}
      </ol>

      <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/60 px-4 py-3 text-xs text-red-950 dark:border-red-900/50 dark:bg-red-950/25 dark:text-red-200">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden />
        <p>
          <span className="font-semibold">
            {t('Important:', 'Muhimu:')}{' '}
          </span>
          {t(
            'Never send statutory fees to personal phone numbers, brokers, or cash collectors outside a counter. Always verify the exact invoice inside ecitizen.go.ke.',
            'Kamwe usitume ada rasmi kwa namba binafsi za simu, madalali, au watoza pesa taslimu nje ya kaunta. Hakiki ankara ndani ya ecitizen.go.ke pekee.',
          )}
        </p>
      </div>
    </section>
  );
};
