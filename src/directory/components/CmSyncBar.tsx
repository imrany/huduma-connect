import {Cloud, CloudOff, Lock, LogOut, RefreshCw, ShieldCheck} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {useToast} from '../../context/ToastContext.tsx';
import {
  readCentreAdvisories,
  writeCentreAdvisories,
  type CentreAdvisory,
  type ChecklistFeedbackEntry,
} from '../../lib/directoryLocalState.ts';
import {
  claimCmPasscode,
  fetchCmFeedback,
  fetchCmStatus,
  getCmToken,
  loginCmPasscode,
  pushCmAdvisory,
  pushCmCounters,
  pushCmProfile,
  setCmToken,
  subscribeCmToken,
  type CmAuthMode,
} from '../syncApi.ts';
import {useDirectoryState} from '../store.ts';

interface CmSyncBarProps {
  onServerFeedbackLoaded?: (entries: ChecklistFeedbackEntry[]) => void;
  onServerAdvisoriesChanged?: (advisories: CentreAdvisory[]) => void;
}

export const CmSyncBar: React.FC<CmSyncBarProps> = ({
  onServerFeedbackLoaded,
  onServerAdvisoriesChanged,
}) => {
  const {t} = useLanguage();
  const toast = useToast();
  const {state} = useDirectoryState();

  const [mode, setMode] = useState<CmAuthMode | null>(null);
  const [signedIn, setSignedIn] = useState<boolean>(() => Boolean(getCmToken()));
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastPublished, setLastPublished] = useState<string | null>(null);

  useEffect(() => {
    void fetchCmStatus().then((m) => setMode(m));
    return subscribeCmToken(() => setSignedIn(Boolean(getCmToken())));
  }, []);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setBusy(true);
    setError(null);
    const result =
      mode === 'setup'
        ? await claimCmPasscode(passcode.trim())
        : await loginCmPasscode(passcode.trim());
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }
    setMode(result.mode);
    setPasscode('');
    toast.success(
      mode === 'setup'
        ? t('Centre Manager passcode saved and unlocked.', 'Nywila ya Meneja imehifadhiwa.')
        : t('Live sync unlocked.', 'Usawazishaji wa moja kwa moja umefunguliwa.'),
    );
    const fb = await fetchCmFeedback();
    if (fb && onServerFeedbackLoaded) onServerFeedbackLoaded(fb);
  };

  const handlePublishAll = async () => {
    setBusy(true);
    const profRes = await pushCmProfile(state.centreProfile);
    if (!profRes.ok) {
      setBusy(false);
      toast.error(profRes.error);
      return;
    }
    const cntRes = await pushCmCounters(state.counterOverrides);
    if (!cntRes.ok) {
      setBusy(false);
      toast.error(cntRes.error);
      return;
    }
    setLastPublished(cntRes.updatedAt);
    setBusy(false);
    toast.success(
      t(
        'Published centre profile & counter numbers to all citizens.',
        'Taarifa za kituo na kaunta zimechapishwa kwa wananchi wote.',
      ),
    );
  };

  const handleSyncLocalAdvisories = async () => {
    const local = readCentreAdvisories();
    if (local.length === 0) {
      toast.info(t('No local notices to push.', 'Hakuna taarifa za kuchapisha.'));
      return;
    }
    setBusy(true);
    const latest = local[0];
    const res = await pushCmAdvisory({
      title: latest.title,
      detail: latest.detail,
      severity: latest.severity,
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    writeCentreAdvisories(res.advisories);
    onServerAdvisoriesChanged?.(res.advisories);
    setLastPublished(res.updatedAt);
    toast.success(t('Latest notice published live.', 'Taarifa ya hivi punde imechapishwa.'));
  };

  const handleRefreshFeedback = async () => {
    setBusy(true);
    const fb = await fetchCmFeedback();
    setBusy(false);
    if (!fb) {
      toast.error(t('Could not load server feedback.', 'Imeshindwa kupakia maoni.'));
      return;
    }
    onServerFeedbackLoaded?.(fb);
    toast.success(
      t(`Loaded ${fb.length} shared feedback entries.`, `Maoni ${fb.length} yamepakiwa.`),
    );
  };

  if (mode === null) {
    return (
      <div className="mt-6 flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50/60 px-4 py-3 text-xs text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900/40 dark:text-neutral-400">
        <CloudOff className="h-4 w-4 shrink-0" aria-hidden />
        <span>
          {t(
            'Working locally on this device (server sync unavailable offline).',
            'Unatumia hifadhi ya kifaa hiki (usawazishaji haupatikani bila mtandao).',
          )}
        </span>
      </div>
    );
  }

  return (
    <section className="mt-6 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/50">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-2.5">
          {signedIn ? (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-green-700 dark:text-green-400" />
          ) : (
            <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-neutral-600 dark:text-neutral-400" />
          )}
          <div className="text-xs">
            <h2 className="font-semibold text-neutral-950 dark:text-white">
              {signedIn
                ? t('Live Centre Sync Unlocked', 'Usawazishaji wa Moja kwa Moja Uko Wazi')
                : mode === 'setup'
                  ? t(
                      'Set First-Time Centre Manager Passcode',
                      'Weka Nywila ya Kwanza ya Meneja wa Kituo',
                    )
                  : t('Publish Updates to Every Citizen', 'Chapisha Taarifa kwa Kila Mwananchi')}
            </h2>
            <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
              {signedIn
                ? lastPublished
                  ? `${t('Last published:', 'Mwisho kuchapishwa:')} ${new Date(lastPublished).toLocaleTimeString()}`
                  : t(
                      'Push your centre name, counter numbers, and notices to the shared server so every scanning citizen sees them.',
                      'Tuma jina la kituo, namba za kaunta na taarifa ili kila mwananchi anayeskani azione.',
                    )
                : mode === 'setup'
                  ? t(
                      'Choose a passcode (6+ characters) to enable shared server publishing. You can also set ADMIN_PASSCODE in Settings → Secrets.',
                      'Chagua nywila (herufi 6+) kuwezesha kuchapisha taarifa kwa wananchi wote.',
                    )
                  : t(
                      'Local editing is always free. Unlock with your Centre Manager passcode to push changes live to all phones.',
                      'Hariri kwa uhuru kwenye kifaa hiki. Ingiza nywila ya Meneja kuchapisha kwa simu zote.',
                    )}
            </p>
          </div>
        </div>

        {!signedIn ? (
          <form onSubmit={(e) => void handleAuthSubmit(e)} className="flex flex-wrap items-center gap-2">
            <input
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={
                mode === 'setup'
                  ? t('New passcode (6+ chars)', 'Nywila mpya (6+)')
                  : t('CM passcode', 'Nywila ya CM')
              }
              aria-label="Centre Manager passcode"
              className="h-9 w-44 rounded-lg border border-neutral-300 bg-white px-2.5 text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={busy || passcode.trim().length < (mode === 'setup' ? 6 : 1)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-40 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden />
              <span>{mode === 'setup' ? t('Set Passcode', 'Weka Nywila') : t('Unlock', 'Fungua')}</span>
            </button>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePublishAll()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Cloud className="h-3.5 w-3.5" aria-hidden />
              <span>{t('Publish Profile & Counters', 'Chapisha Wasifu & Kaunta')}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSyncLocalAdvisories()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-900 hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800"
            >
              <span>{t('Push Latest Notice', 'Tuma Taarifa')}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRefreshFeedback()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-900 hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden />
              <span>{t('Load Feedback', 'Pakia Maoni')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCmToken(null);
                toast.info(t('Signed out of live sync.', 'Umetoka kwenye usawazishaji.'));
              }}
              aria-label="Lock live sync"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-600 hover:text-red-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        )}
      </div>
      {error && <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
    </section>
  );
};
