import {AlertCircle, CheckCircle2, RotateCcw, ShieldCheck} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';

export interface ReadinessInput {
  needsPoliceAbstract: boolean;
  needsEcitizenFirst: boolean;
  needsOriginalId: boolean;
  needsPhotocopy: boolean;
  needsPhoneEmail: boolean;
  needsBiometrics: boolean;
  noDocsNeeded?: boolean;
}

interface ReadinessQuestion {
  id: string;
  labelEn: string;
  labelSw: string;
  hintEn: string;
  hintSw: string;
}

const STORAGE_PREFIX = 'huduma-guide-readiness:v1:';

function readStoredAnswers(scopeKey: string): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + scopeKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function writeStoredAnswers(scopeKey: string, next: Record<string, boolean>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_PREFIX + scopeKey, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export const ReadinessCheck: React.FC<{
  input: ReadinessInput;
  compact?: boolean;
  scopeKey?: string;
  onStatusChange?: (status: {readyCount: number; total: number}) => void;
}> = ({input, compact = false, scopeKey = 'global', onStatusChange}) => {
  const {lang, t} = useLanguage();
  const [answers, setAnswers] = useState<Record<string, boolean>>(() =>
    readStoredAnswers(scopeKey),
  );

  // Re-sync when switching services in the drawer
  useEffect(() => {
    setAnswers(readStoredAnswers(scopeKey));
  }, [scopeKey]);

  const questions = useMemo<ReadinessQuestion[]>(() => {
    if (input.noDocsNeeded) return [];
    const list: ReadinessQuestion[] = [];
    if (input.needsPoliceAbstract) {
      list.push({
        id: 'police',
        labelEn: 'Do you already have an original Police Abstract?',
        labelSw: 'Je, tayari una Police Abstract halisi?',
        hintEn: 'Get this at any police station before queuing for lost replacements.',
        hintSw: 'Ipate kituo cha polisi kabla ya kupanga foleni ya kadi mbadala.',
      });
    }
    if (input.needsEcitizenFirst) {
      list.push({
        id: 'ecitizen',
        labelEn: 'Is your eCitizen payment receipt or M-Pesa ready?',
        labelSw: 'Je, risiti yako ya eCitizen au M-Pesa iko tayari?',
        hintEn: 'Counters are strictly cashless — do not carry cash for statutory fees.',
        hintSw: 'Kaunta hazipokei pesa taslimu — lipa kidijitali kupitia eCitizen.',
      });
    }
    if (input.needsOriginalId) {
      list.push({
        id: 'original-id',
        labelEn: 'Are you carrying the original ID / Birth Certificate?',
        labelSw: 'Je, umebeba Kitambulisho / Cheti halisi?',
        hintEn: 'Photocopies alone are not accepted for identity verification.',
        hintSw: 'Fotokopi pekee hazikubaliwi bila hati halisi.',
      });
    }
    if (input.needsPhotocopy) {
      list.push({
        id: 'copies',
        labelEn: 'Do you have clear photocopies ready?',
        labelSw: 'Je, una fotokopi safi tayari?',
        hintEn: 'Preparing copies beforehand helps avoid leaving the queue.',
        hintSw: 'Kuwa na fotokopi mapema kunakuepusha kutoka kwenye foleni.',
      });
    }
    if (input.needsPhoneEmail) {
      list.push({
        id: 'otp',
        labelEn: 'Is your registered phone number active for OTP SMS?',
        labelSw: 'Je, simu yako iliyosajiliwa iko hewani kwa OTP SMS?',
        hintEn: 'You will need live SMS access for iTax, eCitizen, or SHA verification.',
        hintSw: 'Utahitaji kupokea ujumbe wa OTP kwa iTax, eCitizen au SHA.',
      });
    }
    if (input.needsBiometrics) {
      list.push({
        id: 'in-person',
        labelEn: 'Are you attending in person for biometrics / photo?',
        labelSw: 'Je, unafika mwenyewe kwa alama za vidole / picha?',
        hintEn: 'Representatives cannot complete biometric enrolment on your behalf.',
        hintSw: 'Mwakilishi hawezi kufanya alama za vidole kwa niaba yako.',
      });
    }
    return list;
  }, [input]);

  const readyCount = questions.filter((q) => Boolean(answers[q.id])).length;

  useEffect(() => {
    if (onStatusChange) {
      onStatusChange({readyCount, total: questions.length});
    }
  }, [onStatusChange, readyCount, questions.length]);

  if (questions.length === 0) return null;

  const allReady = readyCount === questions.length;

  const toggle = (id: string) => {
    setAnswers((prev) => {
      const next = {...prev, [id]: !prev[id]};
      writeStoredAnswers(scopeKey, next);
      return next;
    });
  };

  const reset = () => {
    setAnswers({});
    writeStoredAnswers(scopeKey, {});
  };

  return (
    <section
      className={`rounded-xl border print:hidden ${
        allReady
          ? 'border-green-200 bg-green-50/70 dark:border-green-900/60 dark:bg-green-950/25'
          : 'border-neutral-200 bg-neutral-50/70 dark:border-neutral-800 dark:bg-neutral-900/40'
      } ${compact ? 'p-4' : 'p-5'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {allReady ? (
            <ShieldCheck className="h-4 w-4 text-green-700 dark:text-green-400" aria-hidden />
          ) : (
            <AlertCircle className="h-4 w-4 text-neutral-600 dark:text-neutral-400" aria-hidden />
          )}
          <h3 className="font-display text-sm font-bold text-neutral-950 dark:text-white">
            {t('Am I Ready to Queue?', 'Je, Niko Tayari Kupanga Foleni?')}
          </h3>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={`font-mono text-xs font-semibold tabular-nums ${
              allReady
                ? 'text-green-700 dark:text-green-400'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            {allReady
              ? t('Ready to queue', 'Uko tayari')
              : `${readyCount}/${questions.length} ${t('confirmed', 'tayari')}`}
          </span>
          {readyCount > 0 && (
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white"
            >
              <RotateCcw className="h-3 w-3" aria-hidden />
              <span>{t('Reset', 'Weka upya')}</span>
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 space-y-2">
        {questions.map((q) => {
          const checked = Boolean(answers[q.id]);
          return (
            <button
              key={q.id}
              type="button"
              aria-pressed={checked}
              onClick={() => toggle(q.id)}
              className={`flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                checked
                  ? 'border-green-300 bg-white dark:border-green-800 dark:bg-neutral-900'
                  : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900/80 dark:hover:border-neutral-600'
              }`}
            >
              <CheckCircle2
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  checked
                    ? 'text-green-700 dark:text-green-400'
                    : 'text-neutral-300 dark:text-neutral-600'
                }`}
                aria-hidden
              />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-neutral-950 dark:text-white">
                  {lang === 'sw' ? q.labelSw : q.labelEn}
                </span>
                <span className="mt-0.5 block text-[11px] text-neutral-500 dark:text-neutral-400">
                  {lang === 'sw' ? q.hintSw : q.hintEn}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};

