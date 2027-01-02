import {Link} from '@tanstack/react-router';
import React, {useState} from 'react';
import {ChevronDown} from 'lucide-react';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {HUDUMA_CONTACT_CHANNELS} from '../catalog.ts';
import {CHARTER_FAQS} from '../guidance.ts';

export const HelpPage: React.FC = () => {
  const {lang, t} = useLanguage();
  const [openId, setOpenId] = useState<string | null>(CHARTER_FAQS[0]?.id ?? null);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-8 sm:px-6">
      <h1 className="font-display text-3xl font-extrabold tracking-tight text-neutral-950 dark:text-white">
        {t('Questions about Huduma Centres', 'Maswali kuhusu Vituo vya Huduma')}
      </h1>
      <p className="mt-2 text-neutral-600 dark:text-neutral-400">
        {t(
          'Short answers to what people ask most. For anything specific to your case, contact the agency directly.',
          'Majibu mafupi ya maswali ya kawaida. Kwa swali lako mahsusi, wasiliana na shirika moja kwa moja.',
        )}
      </p>

      <div className="mt-4 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm dark:border-neutral-800 dark:bg-neutral-900">
        <p className="text-neutral-600 dark:text-neutral-400">
          {t('Huduma Kenya helpline:', 'Namba ya msaada ya Huduma Kenya:')}{' '}
          <a
            href={`tel:${HUDUMA_CONTACT_CHANNELS.helpline}`}
            className="font-mono font-semibold text-neutral-950 hover:underline dark:text-white"
          >
            {HUDUMA_CONTACT_CHANNELS.helpline}
          </a>
        </p>
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
          {t(
            'Official website: hudumakenya.go.ke · Services portal: ecitizen.go.ke',
            'Tovuti rasmi: hudumakenya.go.ke · Portali ya huduma: ecitizen.go.ke',
          )}
        </p>
      </div>

      <ul className="mt-6 space-y-2">
        {CHARTER_FAQS.map((faq) => {
          const open = openId === faq.id;
          const question = lang === 'sw' ? faq.qSw : faq.qEn;
          const answer = lang === 'sw' ? faq.aSw : faq.aEn;
          return (
            <li
              key={faq.id}
              className="rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900"
            >
              <button
                type="button"
                onClick={() => setOpenId(open ? null : faq.id)}
                aria-expanded={open}
                className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left"
              >
                <span className="text-sm font-semibold text-neutral-950 dark:text-white">
                  {question}
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-neutral-400 transition-transform ${
                    open ? 'rotate-180' : ''
                  }`}
                  aria-hidden
                />
              </button>
              {open && (
                <p className="px-4 pb-4 text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
                  {answer}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-8 rounded-xl bg-neutral-100 p-4 text-sm dark:bg-neutral-800">
        <p className="font-semibold text-neutral-950 dark:text-white">
          {t('Planning a visit?', 'Unapanga ziara?')}
        </p>
        <p className="mt-1 text-neutral-600 dark:text-neutral-400">
          {t(
            'Add services to your visit and get one checklist with every document and desk.',
            'Ongeza huduma kwenye ziara yako upate orodha moja ya nyaraka zote na kaunta.',
          )}
        </p>
        <Link
          to="/"
          className="mt-3 inline-flex h-10 items-center rounded-lg bg-neutral-900 px-4 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          {t('Browse services', 'Tazama huduma')}
        </Link>
      </div>
    </div>
  );
};
