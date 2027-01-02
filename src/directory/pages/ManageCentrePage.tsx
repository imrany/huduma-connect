import {useNavigate, useSearch} from '@tanstack/react-router';
import {Download, KeyRound, Plus, RotateCcw, Trash2, Upload} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {useToast} from '../../context/ToastContext.tsx';
import {
  clearChecklistFeedback,
  readCentreAdvisories,
  readChecklistFeedback,
  subscribeCentreAdvisories,
  subscribeChecklistFeedback,
  summarizeChecklistFeedback,
  writeCentreAdvisories,
  type AdvisorySeverity,
  type CentreAdvisory,
  type ChecklistFeedbackEntry,
} from '../../lib/directoryLocalState.ts';
import {DIRECTORY_AGENCIES, getServiceById} from '../catalog.ts';
import {HUDUMA_CENTRE_PRESETS, findCentrePresetById} from '../centres.ts';
import {CmSyncBar} from '../components/CmSyncBar.tsx';
import {type DirectoryStateSnapshot, useDirectoryState} from '../store.ts';
import {
  clearCmFeedback,
  deleteCmAdvisory,
  getCmToken,
  pushCmAdvisory,
  rotateCmPasscode,
  subscribeCmToken,
} from '../syncApi.ts';

type ManageTab = 'profile' | 'counters' | 'advisories' | 'feedback' | 'backup';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

export const ManageCentrePage: React.FC = () => {
  const {t} = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();
  const search = useSearch({strict: false}) as {tab?: string};

  const {
    state,
    updateCentreProfile,
    updateCounterOverride,
    resetAllDirectoryData,
    importDirectorySnapshot,
  } = useDirectoryState();

  const initialTab: ManageTab =
    search.tab === 'counters' ||
    search.tab === 'advisories' ||
    search.tab === 'feedback' ||
    search.tab === 'backup'
      ? search.tab
      : 'profile';

  const [tab, setTab] = useState<ManageTab>(initialTab);

  // Sync tab when URL search param changes
  useEffect(() => {
    if (
      search.tab === 'profile' ||
      search.tab === 'counters' ||
      search.tab === 'advisories' ||
      search.tab === 'feedback' ||
      search.tab === 'backup'
    ) {
      setTab(search.tab);
    }
  }, [search.tab]);

  // Advisories state
  const [advisories, setAdvisories] = useState<CentreAdvisory[]>(() => readCentreAdvisories());
  const [advTitle, setAdvTitle] = useState('');
  const [advDetail, setAdvDetail] = useState('');
  const [advSeverity, setAdvSeverity] = useState<AdvisorySeverity>('info');

  // Feedback state
  const [feedback, setFeedback] = useState<ChecklistFeedbackEntry[]>(() => readChecklistFeedback());

  // Reset confirmation (no window.confirm)
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmClearFeedback, setConfirmClearFeedback] = useState(false);
  const [clearingFeedback, setClearingFeedback] = useState(false);
  const [isCmSignedIn, setIsCmSignedIn] = useState(() => Boolean(getCmToken()));
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [rotatingPasscode, setRotatingPasscode] = useState(false);

  useEffect(() => {
    const unsubA = subscribeCentreAdvisories(() => setAdvisories(readCentreAdvisories()));
    const unsubF = subscribeChecklistFeedback(() => setFeedback(readChecklistFeedback()));
    const unsubAuth = subscribeCmToken(() => setIsCmSignedIn(Boolean(getCmToken())));
    return () => {
      unsubA();
      unsubF();
      unsubAuth();
    };
  }, []);

  const handleClearFeedback = async () => {
    setClearingFeedback(true);
    try {
      if (getCmToken()) {
        const res = await clearCmFeedback();
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
      }
      clearChecklistFeedback();
      setConfirmClearFeedback(false);
      toast.info(t('Feedback reports cleared.', 'Maoni yote yamefutwa.'));
    } finally {
      setClearingFeedback(false);
    }
  };

  const handleRotatePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPasscode.trim().length < 6) {
      toast.error(
        t('New passcode must be at least 6 characters.', 'Nenosiri jipya lazima liwe na angalau herufi 6.'),
      );
      return;
    }
    setRotatingPasscode(true);
    try {
      const res = await rotateCmPasscode(currentPasscode.trim(), newPasscode.trim());
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setCurrentPasscode('');
      setNewPasscode('');
      toast.success(
        t('Centre Manager passcode updated.', 'Nenosiri la msimamizi limebadilishwa.'),
      );
    } finally {
      setRotatingPasscode(false);
    }
  };

  const feedbackSummary = useMemo(
    () => summarizeChecklistFeedback(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [feedback],
  );

  const changeTab = (next: ManageTab) => {
    setTab(next);
    void navigate({to: '/manage', search: {tab: next}, replace: true});
  };

  const handlePublishAdvisory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advTitle.trim() || !advDetail.trim()) return;
    const title = advTitle.trim();
    const detail = advDetail.trim();
    if (getCmToken()) {
      const res = await pushCmAdvisory({title, detail, severity: advSeverity});
      if (res.ok) {
        writeCentreAdvisories(res.advisories);
        setAdvTitle('');
        setAdvDetail('');
        toast.success(t('Notice published live to all citizens.', 'Taarifa imechapishwa moja kwa moja.'));
        return;
      }
      toast.error(res.error);
      return;
    }
    const item: CentreAdvisory = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      detail,
      severity: advSeverity,
      updatedAt: new Date().toISOString(),
    };
    writeCentreAdvisories([item, ...advisories].slice(0, 12));
    setAdvTitle('');
    setAdvDetail('');
    toast.success(t('Notice saved locally on this device.', 'Taarifa imehifadhiwa kwenye kifaa hiki.'));
  };

  const handleRemoveAdvisory = async (id: string) => {
    if (getCmToken()) {
      const res = await deleteCmAdvisory(id);
      if (res.ok) {
        writeCentreAdvisories(res.advisories);
        toast.info(t('Notice removed from server.', 'Taarifa imeondolewa.'));
        return;
      }
      toast.error(res.error);
      return;
    }
    writeCentreAdvisories(advisories.filter((a) => a.id !== id));
    toast.info(t('Notice removed.', 'Taarifa imeondolewa.'));
  };

  const handleExportFeedbackCsv = () => {
    const header = ['Created At', 'Scope', 'Service Name', 'Rating', 'Note'];
    const rows = feedback.map((f) => {
      const svc = getServiceById(f.scopeKey);
      return [
        f.createdAt,
        f.scopeKey,
        svc?.name ?? f.scopeKey,
        f.rating,
        f.note ?? '',
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'huduma-guide-feedback.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      directory: state,
      advisories,
      feedback,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'huduma-guide-backup.json';
    a.click();
    URL.revokeObjectURL(url);
    toast.success(t('Backup downloaded.', 'Nakala ya hifadhi imepakuliwa.'));
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        directory?: Partial<DirectoryStateSnapshot>;
        advisories?: CentreAdvisory[];
      };
      if (parsed.directory && typeof parsed.directory === 'object') {
        importDirectorySnapshot(parsed.directory);
      }
      if (Array.isArray(parsed.advisories)) {
        writeCentreAdvisories(parsed.advisories);
      }
      toast.success(t('Backup imported successfully.', 'Nakala imeingizwa kikamilifu.'));
    } catch {
      toast.error(t('Invalid backup JSON file.', 'Faili ya nakala si sahihi.'));
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="mx-auto max-w-[1160px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="border-b border-neutral-200 pb-6 dark:border-neutral-800">
        <p className="text-sm font-medium text-neutral-500 dark:text-neutral-400">
          {t('Zero-setup local console', 'Usimamizi wa kituo')}
        </p>
        <h1
          className="mt-1.5 font-display text-3xl font-extrabold tracking-tight text-neutral-950 sm:text-4xl dark:text-white"
          style={{textWrap: 'balance'}}
        >
          {t('Manage Centre', 'Simamia Kituo')}
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-neutral-600 dark:text-neutral-400">
          {t(
            'Customise centre details, map local counter numbers, publish daily notices, review citizen checklist feedback, and back up your settings directly on this device.',
            'Badilisha taarifa za kituo, weka namba za kaunta, tangaza taarifa za leo, kagua maoni ya wananchi, na hifadhi mipangilio kwenye kifaa hiki.',
          )}
        </p>

        <nav
          aria-label="Manage sections"
          className="mt-6 flex flex-wrap gap-1 border-b border-neutral-200 -mb-[25px] dark:border-neutral-800"
        >
          {(
            [
              {id: 'profile', label: t('Profile', 'Wasifu')},
              {id: 'counters', label: t('Counters', 'Kaunta')},
              {id: 'advisories', label: `${t('Advisories', 'Taarifa')} (${advisories.length})`},
              {id: 'feedback', label: `${t('Feedback', 'Maoni')} (${feedback.length})`},
              {id: 'backup', label: t('Backup', 'Hifadhi')},
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => changeTab(item.id)}
                className={`border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors ${FOCUS} ${
                  active
                    ? 'border-red-600 text-neutral-950 dark:text-white'
                    : 'border-transparent text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      <CmSyncBar
        onServerFeedbackLoaded={(entries) => setFeedback(entries)}
        onServerAdvisoriesChanged={(next) => setAdvisories(next)}
      />

      <div className="mt-8">
        {/* Profile Tab */}
        {tab === 'profile' && (
          <section className="max-w-xl space-y-4">
            <label className="block">
              <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                {t('Quick-select Huduma Centre', 'Chagua Kituo cha Huduma Haraka')}
              </span>
              <select
                value={state.centreProfile.centreId || 'custom'}
                onChange={(e) => {
                  const preset = findCentrePresetById(e.target.value);
                  if (preset) {
                    updateCentreProfile({
                      centreId: preset.id,
                      centerName: preset.name,
                      centerLocation: preset.location,
                      serviceHours: preset.hours,
                    });
                  }
                }}
                className="mt-1 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
              >
                {HUDUMA_CENTRE_PRESETS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.county})
                  </option>
                ))}
                <option value="custom">{t('Custom / Other Centre', 'Kituo Kingine')}</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                {t('Centre Name', 'Jina la Kituo')}
              </span>
              <input
                type="text"
                value={state.centreProfile.centerName}
                onChange={(e) => updateCentreProfile({centerName: e.target.value})}
                className="mt-1 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                {t('Location / Building', 'Mahali / Jengo')}
              </span>
              <input
                type="text"
                value={state.centreProfile.centerLocation}
                onChange={(e) => updateCentreProfile({centerLocation: e.target.value})}
                className="mt-1 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                {t('Service Hours', 'Saa za Huduma')}
              </span>
              <input
                type="text"
                value={state.centreProfile.serviceHours}
                onChange={(e) => updateCentreProfile({serviceHours: e.target.value})}
                className="mt-1 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
              />
            </label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  {t('Support Phone', 'Simu ya Msaada')}
                </span>
                <input
                  type="text"
                  value={state.centreProfile.supportPhone}
                  onChange={(e) => updateCentreProfile({supportPhone: e.target.value})}
                  className="mt-1 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  {t('Support Email', 'Barua pepe')}
                </span>
                <input
                  type="email"
                  value={state.centreProfile.supportEmail}
                  onChange={(e) => updateCentreProfile({supportEmail: e.target.value})}
                  placeholder="centre@example.go.ke"
                  className="mt-1 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                />
              </label>
            </div>
            <p className="pt-2 text-xs text-neutral-500 dark:text-neutral-400">
              {t(
                'Changes save automatically and immediately appear on the Directory, Visit Planner, Charter, and printable QR posters.',
                'Mabadiliko yanahifadhiwa moja kwa moja na kuonekana kwenye Orodha, Mpango wa Ziara, Mkataba na QR.',
              )}
            </p>
          </section>
        )}

        {/* Counters Tab */}
        {tab === 'counters' && (
          <section>
            <p className="mb-4 text-sm text-neutral-600 dark:text-neutral-400">
              {t(
                'Assign your local counter numbers and floor/wing labels. These appear inside the Agencies page, Visit Planner sequence, and A4 QR Pack.',
                'Weka namba halisi za kaunta na ghorofa za kituo chako. Zitaonekana kwenye Mashirika, Mpango wa Ziara na QR Pack.',
              )}
            </p>
            <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900/60">
              <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                    <th className="px-4 py-3">{t('Agency', 'Shirika')}</th>
                    <th className="w-36 px-4 py-3">{t('Counter #', 'Namba ya Kaunta')}</th>
                    <th className="w-52 px-4 py-3">{t('Floor / Wing', 'Ghorofa / Upande')}</th>
                    <th className="w-48 px-4 py-3">{t('Desk Status', 'Hali ya Kaunta')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                  {DIRECTORY_AGENCIES.map((ag) => {
                    const ov = state.counterOverrides[ag.id] ?? {
                      counterNumber: '',
                      floorWing: '',
                      status: 'open' as const,
                    };
                    const currentStatus =
                      ov.status === 'busy' || ov.status === 'unavailable' ? ov.status : 'open';
                    return (
                      <tr key={ag.id}>
                        <td className="px-4 py-2.5">
                          <span className="font-mono text-xs font-bold text-neutral-500 dark:text-neutral-400">
                            {ag.code}
                          </span>
                          <span className="ml-2 font-medium text-neutral-950 dark:text-white">
                            {ag.name}
                          </span>
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="text"
                            value={ov.counterNumber}
                            onChange={(e) =>
                              updateCounterOverride(ag.id, {
                                ...ov,
                                counterNumber: e.target.value,
                              })
                            }
                            placeholder="e.g. 4–6"
                            aria-label={`${ag.name} counter number`}
                            className="h-9 w-full rounded-md border border-neutral-300 bg-white px-2.5 font-mono text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="text"
                            value={ov.floorWing}
                            onChange={(e) =>
                              updateCounterOverride(ag.id, {
                                ...ov,
                                floorWing: e.target.value,
                              })
                            }
                            placeholder="e.g. Ground Floor, East"
                            aria-label={`${ag.name} floor or wing`}
                            className="h-9 w-full rounded-md border border-neutral-300 bg-white px-2.5 text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <select
                            value={currentStatus}
                            onChange={(e) =>
                              updateCounterOverride(ag.id, {
                                ...ov,
                                status: e.target.value as 'open' | 'busy' | 'unavailable',
                              })
                            }
                            aria-label={`${ag.name} desk status`}
                            className={`h-9 w-full rounded-md border bg-white px-2 text-xs font-medium focus:border-neutral-950 focus:outline-none dark:bg-neutral-900 ${
                              currentStatus === 'unavailable'
                                ? 'border-red-300 text-red-700 dark:border-red-800 dark:text-red-300'
                                : currentStatus === 'busy'
                                  ? 'border-amber-300 text-amber-800 dark:border-amber-800 dark:text-amber-300'
                                  : 'border-neutral-300 text-neutral-900 dark:border-neutral-700 dark:text-white'
                            }`}
                          >
                            <option value="open">{t('Open', 'Wazi')}</option>
                            <option value="busy">{t('Busy', 'Foleni kubwa')}</option>
                            <option value="unavailable">
                              {t('Temporarily unavailable', 'Imesitishwa kwa muda')}
                            </option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Advisories Tab */}
        {tab === 'advisories' && (
          <section className="space-y-8">
            <form
              onSubmit={handlePublishAdvisory}
              className="max-w-2xl space-y-4 rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/60"
            >
              <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                {t('Publish a Centre Notice', 'Chapisha Taarifa ya Kituo')}
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <label className="block sm:col-span-2">
                  <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    {t('Headline', 'Kichwa')}
                  </span>
                  <input
                    type="text"
                    required
                    value={advTitle}
                    onChange={(e) => setAdvTitle(e.target.value)}
                    placeholder={t('e.g., DCI biometrics system back online', 'k.m., Mfumo wa DCI umerudi hewani')}
                    className="mt-1 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    {t('Severity', 'Uzito')}
                  </span>
                  <select
                    value={advSeverity}
                    onChange={(e) => setAdvSeverity(e.target.value as AdvisorySeverity)}
                    className="mt-1 h-10 w-full rounded-lg border border-neutral-300 bg-white px-2.5 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                  >
                    <option value="info">{t('Info', 'Taarifa')}</option>
                    <option value="warning">{t('Warning', 'Onyo')}</option>
                    <option value="urgent">{t('Urgent', 'Dharura')}</option>
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  {t('Details', 'Maelezo')}
                </span>
                <textarea
                  rows={3}
                  required
                  value={advDetail}
                  onChange={(e) => setAdvDetail(e.target.value)}
                  placeholder={t(
                    'Short practical note for citizens visiting today…',
                    'Maelezo mafupi kwa wananchi wanaofika leo…',
                  )}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                />
              </label>
              <button
                type="submit"
                className={`inline-flex h-10 items-center gap-2 rounded-lg bg-neutral-950 px-4 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 ${FOCUS}`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t('Publish Notice', 'Chapisha Taarifa')}</span>
              </button>
            </form>

            <div>
              <h3 className="font-display text-sm font-bold text-neutral-950 dark:text-white">
                {t('Active Notices', 'Taarifa Zinazoonekana Sasa')}
              </h3>
              {advisories.length === 0 ? (
                <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
                  {t('No notices published yet.', 'Hakuna taarifa zilizochapishwa bado.')}
                </p>
              ) : (
                <div className="mt-3 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900/60">
                  {advisories.map((adv) => (
                    <div key={adv.id} className="flex items-start justify-between gap-4 p-4">
                      <div>
                        <p className="text-sm font-semibold text-neutral-950 dark:text-white">
                          {adv.title}{' '}
                          <span className="ml-2 font-mono text-[11px] uppercase text-neutral-500 dark:text-neutral-400">
                            {adv.severity}
                          </span>
                        </p>
                        <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                          {adv.detail}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAdvisory(adv.id)}
                        aria-label={`Remove ${adv.title}`}
                        className="shrink-0 rounded-md p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-neutral-800 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Feedback Tab */}
        {tab === 'feedback' && (
          <section className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <span className="block font-mono text-2xl font-bold tabular-nums text-neutral-950 dark:text-white">
                    {feedbackSummary.total}
                  </span>
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t('Total reports', 'Jumla ya maoni')}
                  </span>
                </div>
                <div>
                  <span className="block font-mono text-2xl font-bold tabular-nums text-green-700 dark:text-green-400">
                    {feedbackSummary.accurate}
                  </span>
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t('Accurate', 'Sahihi')}
                  </span>
                </div>
                <div>
                  <span className="block font-mono text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
                    {feedbackSummary.missing}
                  </span>
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t('Missing item', 'Inakosa kitu')}
                  </span>
                </div>
                <div>
                  <span className="block font-mono text-2xl font-bold tabular-nums text-red-600 dark:text-red-400">
                    {feedbackSummary.outdated}
                  </span>
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t('Outdated fee', 'Ada imebadilika')}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={feedback.length === 0}
                  onClick={handleExportFeedbackCsv}
                  className={`inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3.5 text-xs font-semibold text-neutral-900 hover:bg-neutral-50 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800 ${FOCUS}`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t('Export CSV', 'Pakua CSV')}</span>
                </button>

                {feedback.length > 0 && !confirmClearFeedback && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearFeedback(true)}
                    className={`inline-flex h-9 items-center gap-2 rounded-lg border border-red-300 bg-white px-3.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/40 ${FOCUS}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t('Clear feedback', 'Futa maoni')}</span>
                  </button>
                )}

                {confirmClearFeedback && (
                  <>
                    <button
                      type="button"
                      disabled={clearingFeedback}
                      onClick={() => void handleClearFeedback()}
                      className={`inline-flex h-9 items-center gap-2 rounded-lg bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 ${FOCUS}`}
                    >
                      <span>
                        {clearingFeedback
                          ? t('Clearing…', 'Inafuta…')
                          : t('Confirm clear', 'Thibitisha kufuta')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearFeedback(false)}
                      className="h-9 rounded-lg px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    >
                      {t('Cancel', 'Ghairi')}
                    </button>
                  </>
                )}
              </div>
            </div>

            {feedback.length === 0 ? (
              <p className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50/50 px-5 py-8 text-center text-sm text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900/30 dark:text-neutral-400">
                {t(
                  'No checklist feedback submitted on this device yet.',
                  'Hakuna maoni ya orodha yaliyowasilishwa kwenye kifaa hiki bado.',
                )}
              </p>
            ) : (
              <div className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900/60">
                {feedback.map((entry) => {
                  const svc = getServiceById(entry.scopeKey);
                  return (
                    <div key={entry.id} className="p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-neutral-950 dark:text-white">
                          {svc?.name ?? entry.scopeKey}
                        </span>
                        <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                          {entry.rating.toUpperCase()}
                          <span className="mx-1.5" aria-hidden>
                            ·
                          </span>
                          {new Date(entry.createdAt).toLocaleString()}
                        </span>
                      </div>
                      {entry.note && (
                        <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">
                          {entry.note}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Backup Tab */}
        {tab === 'backup' && (
          <section className="max-w-xl space-y-6">
            <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/60">
              <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                {t('Export & Import Local Data', 'Hifadhi na Rudisha Data')}
              </h2>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                {t(
                  'Download your centre profile, counter numbers, saved trips, notices, and feedback as a single JSON file.',
                  'Pakua taarifa za kituo, namba za kaunta, ziara zilizohifadhiwa, matangazo na maoni kama faili ya JSON.',
                )}
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className={`inline-flex h-10 items-center gap-2 rounded-lg bg-neutral-950 px-4 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 ${FOCUS}`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t('Download JSON Backup', 'Pakua Nakala ya JSON')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`inline-flex h-10 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 text-xs font-semibold text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800 ${FOCUS}`}
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{t('Import JSON Backup', 'Ingiza Nakala ya JSON')}</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  onChange={(e) => void handleImportFile(e)}
                  className="hidden"
                />
              </div>
            </div>

            {isCmSignedIn && (
              <form
                onSubmit={(e) => void handleRotatePasscode(e)}
                className="space-y-4 rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/60"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-neutral-600 dark:text-neutral-400" aria-hidden />
                  <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                    {t('Change Centre Manager Passcode', 'Badilisha Nenosiri la Msimamizi')}
                  </h2>
                </div>
                <p className="text-xs text-neutral-600 dark:text-neutral-400">
                  {t(
                    'Rotate the shared server passcode used to publish live counter numbers, statuses, and notices.',
                    'Badilisha nenosiri linalotumika kuchapisha namba za kaunta, hali, na matangazo.',
                  )}
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                      {t('Current passcode', 'Nenosiri la sasa')}
                    </span>
                    <input
                      type="password"
                      required
                      value={currentPasscode}
                      onChange={(e) => setCurrentPasscode(e.target.value)}
                      autoComplete="current-password"
                      className="mt-1 h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                      {t('New passcode (min 6 chars)', 'Nenosiri jipya (angalau herufi 6)')}
                    </span>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPasscode}
                      onChange={(e) => setNewPasscode(e.target.value)}
                      autoComplete="new-password"
                      className="mt-1 h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={rotatingPasscode}
                  className={`inline-flex h-9 items-center gap-2 rounded-lg bg-neutral-950 px-4 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 ${FOCUS}`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>
                    {rotatingPasscode
                      ? t('Updating…', 'Inasasisha…')
                      : t('Update Passcode', 'Sasisha Nenosiri')}
                  </span>
                </button>
              </form>
            )}

            <div className="rounded-xl border border-red-200 bg-red-50/50 p-5 dark:border-red-900/60 dark:bg-red-950/20">
              <h2 className="font-display text-base font-bold text-red-900 dark:text-red-200">
                {t('Reset Local Directory Data', 'Futa Data Zote za Kifaa Hiki')}
              </h2>
              <p className="mt-1 text-xs text-red-800/90 dark:text-red-200/80">
                {t(
                  'Resets centre profile, counter numbers, visit bag, checked checklists, saved trips, and published notices back to defaults.',
                  'Inarudisha wasifu wa kituo, namba za kaunta, mfuko wa ziara, ziara zilizohifadhiwa na taarifa zote kwenye hali ya mwanzo.',
                )}
              </p>
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className={`mt-4 inline-flex h-9 items-center gap-2 rounded-lg border border-red-300 bg-white px-3.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/40 ${FOCUS}`}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t('Reset all data', 'Futa data zote')}</span>
                </button>
              ) : (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      resetAllDirectoryData();
                      writeCentreAdvisories([]);
                      setConfirmReset(false);
                      toast.info(t('Local data reset to defaults.', 'Data zote zimerudishwa mwanzo.'));
                    }}
                    className={`inline-flex h-9 items-center gap-2 rounded-lg bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-700 ${FOCUS}`}
                  >
                    <span>{t('Confirm reset', 'Thibitisha kufuta')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="h-9 rounded-lg px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                  >
                    {t('Cancel', 'Ghairi')}
                  </button>
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
