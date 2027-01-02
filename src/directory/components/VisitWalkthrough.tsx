import {AlertTriangle, ArrowRight, CheckCircle2, Phone, UserCheck} from 'lucide-react';
import React, {useMemo} from 'react';
import {Link} from '@tanstack/react-router';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {HUDUMA_CONTACT_CHANNELS, type DirectoryService} from '../catalog.ts';
import {buildServiceGuidance} from '../guidance.ts';

interface VisitWalkthroughProps {
  service: DirectoryService;
  counterLabel?: string;
  floorLabel?: string;
}

export const VisitWalkthrough: React.FC<VisitWalkthroughProps> = ({
  service,
  counterLabel,
  floorLabel,
}) => {
  const {lang, t} = useLanguage();

  const guidance = useMemo(
    () => buildServiceGuidance(service, lang, counterLabel, floorLabel),
    [service, lang, counterLabel, floorLabel],
  );

  return (
    <section className="mt-6 space-y-5 border-t border-neutral-200 pt-5 dark:border-neutral-800">
      {/* Step-by-step visit journey */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-neutral-950 dark:text-white">
            {t('How this visit works (step by step)', 'Jinsi ziara hii inavyofanyika (hatua kwa hatua)')}
          </h3>
          <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            {guidance.steps.length} {t('steps', 'hatua')}
          </span>
        </div>

        <ol className="mt-3 space-y-3">
          {guidance.steps.map((step, index) => (
            <li key={step.id} className="flex items-start gap-3">
              <span
                className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-neutral-300 bg-white font-mono text-[11px] font-bold text-neutral-950 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                aria-hidden
              >
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  {step.phase}
                </p>
                <p className="mt-0.5 text-xs font-semibold text-neutral-950 dark:text-white">
                  {step.title}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                  {step.detail}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      {/* Attendance rule */}
      <div className="flex items-start gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50/70 px-3.5 py-2.5 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-300">
        <UserCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-500 dark:text-neutral-400" aria-hidden />
        <div>
          <span className="font-semibold text-neutral-950 dark:text-white">
            {t('Who must attend:', 'Nani anatakiwa kufika:')}{' '}
          </span>
          <span>{guidance.whoMustAttend}</span>
        </div>
      </div>

      {/* Common mistakes to avoid */}
      {guidance.pitfalls.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5 dark:border-amber-900/50 dark:bg-amber-950/20">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              {t('Common reasons people get turned away', 'Sababu za kawaida za kurudishwa')}
            </span>
          </div>
          <ul className="mt-2 space-y-1 text-xs leading-relaxed text-amber-950/90 dark:text-amber-100/85">
            {guidance.pitfalls.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Need help / escalation */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400 print:hidden">
        <a
          href={`tel:${HUDUMA_CONTACT_CHANNELS.helpline}`}
          className="inline-flex items-center gap-1.5 font-medium text-neutral-900 hover:text-red-600 hover:underline dark:text-neutral-200 dark:hover:text-red-400"
        >
          <Phone className="h-3.5 w-3.5" aria-hidden />
          <span>
            {t('Stuck or delayed? Call', 'Umekwama au umechelewa? Piga')}{' '}
            {HUDUMA_CONTACT_CHANNELS.helpline}
          </span>
        </a>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {service.feeKind !== 'free' && (
            <Link
              to="/charter"
              hash="ecitizen-payment"
              className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              <span>{t('How to pay on eCitizen', 'Jinsi ya kulipa eCitizen')}</span>
              <ArrowRight className="h-3 w-3" aria-hidden />
            </Link>
          )}
          <Link
            to="/charter"
            className="inline-flex items-center gap-1 font-semibold text-neutral-900 hover:text-red-600 hover:underline dark:text-neutral-200 dark:hover:text-red-400"
          >
            <span>{t('Service Charter & FAQ', 'Mkataba & Maswali')}</span>
            <ArrowRight className="h-3 w-3" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
};
