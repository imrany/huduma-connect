import {Link} from '@tanstack/react-router';
import {Copy, MapPin, Share2, Trash2} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {useToast} from '../../context/ToastContext.tsx';
import {copyTextToClipboard} from '../clipboard.ts';
import {
  buildVisitShareUrl,
  formatVisitChecklistText,
  buildCombinedVisitPlan,
} from '../catalog.ts';
import {localizeService} from '../localize.ts';
import {useDirectoryState} from '../store.ts';
import {AgencyLogo} from '../agencyBranding.tsx';

const MASTER_SCOPE = 'visit-master';

export const VisitPage: React.FC = () => {
  const {lang, t} = useLanguage();
  const toast = useToast();
  const {state, setBagServices, clearBag, toggleDocChecked, clearCheckedScope} =
    useDirectoryState();
  const [removing, setRemoving] = useState<string | null>(null);

  const plan = useMemo(
    () => buildCombinedVisitPlan(state.visitBag),
    [state.visitBag],
  );
  const checked = state.checkedDocs[MASTER_SCOPE] ?? [];
  const allKeys = plan.mergedDocs.map((d) => d.key);
  const allChecked = allKeys.length > 0 && allKeys.every((k) => checked.includes(k));
  const centre = state.centreProfile.centerName;

  const shareText = useMemo(
    () => formatVisitChecklistText(plan, centre),
    [plan, centre],
  );

  const handleShare = async () => {
    const url = buildVisitShareUrl(state.visitBag, window.location.origin);
    const full = `${shareText}\n${url}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({title: 'My Huduma visit checklist', text: full});
        return;
      } catch {
        // user cancelled — fall back to clipboard
      }
    }
    const ok = await copyTextToClipboard(full);
    toast.success(
      ok
        ? t('Checklist copied. Paste it anywhere.', 'Orodha imenakiliwa. Weka mahali popote.')
        : t('Could not copy the checklist.', 'Imeshindikana kunakili orodha.'),
    );
  };

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(shareText);
    toast.success(
      ok
        ? t('Copied.', 'Imenakiliwa.')
        : t('Could not copy.', 'Imeshindikana kunakili.'),
    );
  };

  if (state.visitBag.length === 0) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-8 text-center sm:px-6">
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-neutral-950 dark:text-white">
          {t('Your visit plan is empty', 'Mpango wako wa ziara ni mtupu')}
        </h1>
        <p className="mx-auto mt-2 max-w-md text-neutral-600 dark:text-neutral-400">
          {t(
            'Add the services you need and this page becomes one simple checklist: every document, the total cost, and the desks to visit in order.',
            'Ongeza huduma unazohitaji na ukurasa huu kuwa orodha moja: kila nyaraka, jumla ya gharama, na kaunta zinazofuata.',
          )}
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex h-11 items-center rounded-xl bg-neutral-900 px-6 text-sm font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          {t('Browse services', 'Tazama huduma')}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-8 sm:px-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-neutral-950 dark:text-white">
            {t('My visit checklist', 'Orodha ya ziara yangu')}
          </h1>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-neutral-600 dark:text-neutral-400">
            <MapPin className="h-4 w-4 shrink-0 text-red-600" aria-hidden />
            {centre}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (window.confirm(t('Remove all services?', 'Ondoa huduma zote?'))) {
              clearBag();
            }
          }}
          aria-label={t('Remove all services', 'Ondoa huduma zote')}
          className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-neutral-800"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {/* Summary */}
      <div className="mt-5 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
          <p className="font-display text-lg font-bold text-neutral-950 dark:text-white">
            {plan.services.length}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {t('services', 'huduma')}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
          <p className="font-display text-lg font-bold text-neutral-950 dark:text-white">
            {plan.knownTotalKsh > 0
              ? `Ksh ${plan.knownTotalKsh.toLocaleString()}${plan.hasVariableFees ? '+' : ''}`
              : plan.hasVariableFees
                ? t('Varies', 'Inabadilika')
                : t('Free', 'Bure')}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {t('estimated cost', 'makadirio ya gharama')}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
          <p className="font-display text-lg font-bold text-neutral-950 dark:text-white">
            {new Set(plan.services.map((s) => s.agencyId)).size}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {t('desks to visit', 'kaunta za tembelea')}
          </p>
        </div>
      </div>

      {plan.requiresEcitizenFirst && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {t(
            'Some of these services start on eCitizen (ecitizen.go.ke) before you go to the centre. The agency pages below say which ones.',
            'Baadhi ya huduma hizi huanza kwenye eCitizen (ecitizen.go.ke) kabla ya kwenda kituoni. Kurasa za mashirika hapa chini zinaonyesha.',
          )}
        </p>
      )}
      {plan.requiresPoliceAbstract && (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {t(
            'At least one service needs a police abstract — get it at a police station first.',
            'Angalau huduma moja inahitaji ripoti ya polisi — pata kwanza kwenye kituo cha polisi.',
          )}
        </p>
      )}

      {/* One merged document checklist */}
      <section className="mt-6">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-950 dark:text-white">
            {t('Documents to pack', 'Nyaraka za kupaka')}
          </h2>
          <div className="flex items-center gap-3 text-xs">
            {allChecked ? (
              <button
                type="button"
                onClick={() => clearCheckedScope(MASTER_SCOPE)}
                className="font-medium text-neutral-500 hover:underline"
              >
                {t('Uncheck all', 'Futa alama')}
              </button>
            ) : (
              <span className="text-neutral-500 dark:text-neutral-400">
                {checked.length}/{allKeys.length}
              </span>
            )}
          </div>
        </div>
        <ul className="mt-2 divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
          {plan.mergedDocs.map((doc) => {
            const isCopies = doc.needsCopy;
            return (
              <li key={doc.key}>
                <label className="flex min-h-[48px] cursor-pointer items-center gap-3 px-4 py-2">
                  <input
                    type="checkbox"
                    checked={checked.includes(doc.key)}
                    onChange={() => toggleDocChecked(MASTER_SCOPE, doc.key)}
                    className="h-4 w-4 shrink-0 accent-emerald-600"
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-sm ${
                        checked.includes(doc.key)
                          ? 'text-neutral-400 line-through dark:text-neutral-500'
                          : 'text-neutral-900 dark:text-white'
                      }`}
                    >
                      {doc.label}
                      {isCopies && (
                        <span className="ml-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                          ({t('bring a copy', 'leta nakala')})
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-xs text-neutral-500 dark:text-neutral-400">
                      {doc.services.map((s) => s.agencyCode).join(', ')}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Desks in visiting order */}
      <section className="mt-6">
        <h2 className="text-sm font-semibold text-neutral-950 dark:text-white">
          {t('Desks to visit, in order', 'Kaunta za tembelea, kwa mpangilio')}
        </h2>
        <ol className="mt-2 space-y-2">
          {plan.orderedStops.map((stop, i) => (
            <li
              key={`${stop.agencyId}-${stop.counterLabel}`}
              className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-neutral-900 font-mono text-xs font-bold text-white dark:bg-white dark:text-neutral-900">
                  {i + 1}
                </span>
                <AgencyLogo agencyId={stop.agencyId} className="h-6 w-6 shrink-0" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-neutral-950 dark:text-white">
                    {stop.agencyName}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t('Counter', 'Kaunta')} {stop.counterLabel}
                    {stop.floorWing ? ` · ${stop.floorWing}` : ''}
                  </p>
                </div>
              </div>
              <ul className="mt-2 space-y-0.5 pl-10">
                {stop.services.map((raw) => {
                  const s = localizeService(raw, lang);
                  return (
                    <li key={s.id} className="text-xs text-neutral-600 dark:text-neutral-300">
                      {s.name}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      </section>

      {/* Share / remove */}
      <section className="mt-8 border-t border-neutral-200 pt-5 dark:border-neutral-800">
        <h2 className="text-sm font-semibold text-neutral-950 dark:text-white">
          {t('Take this list with you', 'Chukua orodha hii nawe')}
        </h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-neutral-900 px-4 text-sm font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
          >
            <Share2 className="h-4 w-4" aria-hidden />
            {t('Share checklist', 'Sambaza orodha')}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
          >
            <Copy className="h-4 w-4" aria-hidden />
            {t('Copy text', 'Nakili maandishi')}
          </button>
        </div>
      </section>

      {/* Remove individual services */}
      <section className="mt-8 border-t border-neutral-200 pt-5 dark:border-neutral-800">
        <h2 className="text-sm font-semibold text-neutral-950 dark:text-white">
          {t('Services on this plan', 'Huduma kwenye mpango huu')}
        </h2>
        <ul className="mt-2 space-y-1">
          {plan.services.map((raw) => {
            const s = localizeService(raw, lang);
            return (
              <li
                key={s.id}
                className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800"
              >
                <span className="min-w-0 truncate text-neutral-800 dark:text-neutral-200">
                  {s.name}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRemoving(s.id);
                    setBagServices(state.visitBag.filter((id) => id !== s.id));
                    setRemoving(null);
                  }}
                  disabled={removing === s.id}
                  className="shrink-0 text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                >
                  {t('Remove', 'Ondoa')}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <p className="mt-8 text-center text-[11px] text-neutral-400 dark:text-neutral-500">
        {t(
          'Costs and timelines are estimates from public agency information and can change. Confirm on eCitizen or with the agency before you travel.',
          'Gharama na muda ni makadirio kutoka kwa taarifa za umma na yanaweza kubadilika. Thibitisha kwenye eCitizen au na shirika kabla ya kusafiri.',
        )}
      </p>
    </div>
  );
};
