import {AlertCircle, CheckCircle2, FileQuestion, Send} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {useLanguage} from '../context/LanguageContext.tsx';
import {
  appendChecklistFeedback,
  subscribeChecklistFeedback,
  summarizeChecklistFeedback,
  type ChecklistFeedbackRating,
} from '../lib/directoryLocalState.ts';
import {submitPublicFeedback} from '../directory/syncApi.ts';

export const DepartmentChecklistFeedback: React.FC<{
  scopeKey: string;
  accentColor?: string;
}> = ({scopeKey, accentColor = '#DC2626'}) => {
  const {t} = useLanguage();
  const [summary, setSummary] = useState(() => summarizeChecklistFeedback(scopeKey));
  const [selected, setSelected] = useState<ChecklistFeedbackRating | null>(null);
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    setSummary(summarizeChecklistFeedback(scopeKey));
    return subscribeChecklistFeedback(() => setSummary(summarizeChecklistFeedback(scopeKey)));
  }, [scopeKey]);

  const handleVote = (rating: ChecklistFeedbackRating) => {
    if (rating === 'accurate') {
      appendChecklistFeedback({scopeKey, rating});
      void submitPublicFeedback({scopeKey, rating});
      setSelected(rating);
      setSubmitted(true);
      setNote('');
      return;
    }
    setSelected(rating);
    setSubmitted(false);
  };

  const handleNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const cleanNote = note.trim() || undefined;
    appendChecklistFeedback({
      scopeKey,
      rating: selected,
      note: cleanNote,
    });
    void submitPublicFeedback({scopeKey, rating: selected, note: cleanNote});
    setSubmitted(true);
    setNote('');
  };

  return (
    <div className="print:hidden space-y-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs">
          <span className="font-semibold text-neutral-900 dark:text-neutral-100">
            {t('Was this checklist accurate?', 'Je, orodha hii ilikuwa sahihi?')}
          </span>
          <span className="ml-2 text-neutral-500 dark:text-neutral-400">
            {t('Anonymous · no sign-in required', 'Bila jina · huhitaji kuingia')}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleVote('accurate')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition ${
              selected === 'accurate' && submitted
                ? 'border-emerald-700 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-neutral-200 bg-white text-neutral-700 hover:border-black hover:text-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-white dark:hover:text-white'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" aria-hidden />
            <span>{t('Accurate', 'Sahihi')}</span>
          </button>

          <button
            type="button"
            onClick={() => handleVote('missing')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition ${
              selected === 'missing'
                ? 'border-amber-600 bg-amber-50 text-amber-900 dark:border-amber-500 dark:bg-amber-950/40 dark:text-amber-300'
                : 'border-neutral-200 bg-white text-neutral-700 hover:border-black hover:text-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-white dark:hover:text-white'
            }`}
          >
            <FileQuestion className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" aria-hidden />
            <span>{t('Missing item', 'Hati imekosekana')}</span>
          </button>

          <button
            type="button"
            onClick={() => handleVote('outdated')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition ${
              selected === 'outdated'
                ? 'border-red-600 bg-red-50 text-red-800 dark:border-red-500 dark:bg-red-950/40 dark:text-red-300'
                : 'border-neutral-200 bg-white text-neutral-700 hover:border-black hover:text-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-white dark:hover:text-white'
            }`}
          >
            <AlertCircle className="h-3.5 w-3.5" style={{color: accentColor}} aria-hidden />
            <span>{t('Outdated fee', 'Ada imebadilika')}</span>
          </button>
        </div>
      </div>

      {(selected === 'missing' || selected === 'outdated') && !submitted && (
        <form onSubmit={handleNoteSubmit} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              selected === 'missing'
                ? t('Which document was requested? (optional)', 'Ni hati ipi iliyohitajika? (hiari)')
                : t('What fee or timeline changed? (optional)', 'Ni ada au muda gani ulibadilika? (hiari)')
            }
            aria-label="Feedback detail"
            className="h-8 max-w-md flex-1 rounded-md border border-neutral-300 bg-white px-2.5 text-xs text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:placeholder:text-neutral-500"
          />
          <button
            type="submit"
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-neutral-950 px-3 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
          >
            <Send className="h-3 w-3" aria-hidden />
            <span>{t('Send', 'Tuma')}</span>
          </button>
        </form>
      )}

      {submitted && (
        <p className="text-xs font-medium text-[#15803D] dark:text-emerald-400">
          {t(
            'Thank you — your feedback helps keep counter requirements accurate.',
            'Asante — maoni yako yanasaidia kuweka mahitaji ya kaunta kuwa sahihi.',
          )}
        </p>
      )}

      {summary.total > 0 && (
        <p className="font-mono text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
          {t(
            `Recorded here: ${summary.accurate} accurate · ${summary.missing} missing item · ${summary.outdated} outdated fee`,
            `Rekodi hapa: ${summary.accurate} sahihi · ${summary.missing} imekosekana · ${summary.outdated} ada imebadilika`,
          )}
        </p>
      )}
    </div>
  );
};
