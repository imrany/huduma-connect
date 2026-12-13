import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {ArrowRight, History, Save, ScanFace, ShieldCheck} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_FIELD,
  ADMIN_ROW_NEUTRAL,
  AdminEmptyState,
  AdminField,
  AdminSection,
} from '../components/AdminUiPrimitives.tsx';
import {AdminUnsavedDialog} from '../components/AdminUnsavedDialog.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input} from '../components/ui/input.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  useAdminActions,
  useAdminGuard,
  useAdminOverviewQuery,
  useAdminRefresh,
} from '../lib/adminHelpers.ts';
import {api, type FaceVerificationMode} from '../lib/api.ts';

export const AdminSettingsPrivacyPage: React.FC = () => {
  const toast = useToast();
  const {ready, isOnline, canManageSettings} = useAdminGuard();
  const overviewQuery = useAdminOverviewQuery(ready);
  const refreshAll = useAdminRefresh();
  const {isBusy, runAction, checkSupportPhone} = useAdminActions();

  const configQuery = useQuery({
    queryKey: ['admin-config'],
    enabled: Boolean(ready && canManageSettings && isOnline),
    queryFn: () => api.getAdminConfig(),
  });

  const [initialized, setInitialized] = useState(false);
  const [faceMode, setFaceMode] = useState<FaceVerificationMode>('auto');
  const [faceAuthEnabled, setFaceAuthEnabled] = useState(true);
  const [dpoName, setDpoName] = useState('');
  const [dpoEmail, setDpoEmail] = useState('');
  const [dpoPhone, setDpoPhone] = useState('');
  const [odpcReg, setOdpcReg] = useState('');

  const cfg = configQuery.data;

  useEffect(() => {
    if (!cfg || initialized) return;
    setFaceMode(cfg.faceVerificationMode === 'manual' ? 'manual' : 'auto');
    setFaceAuthEnabled(cfg.faceAuthEnabled !== false);
    setDpoName(cfg.dpoName || '');
    setDpoEmail(cfg.dpoEmail || '');
    setDpoPhone(cfg.dpoPhone || '');
    setOdpcReg(cfg.odpcRegistrationNumber || '');
    setInitialized(true);
  }, [cfg, initialized]);

  const isDirty = useMemo(() => {
    if (!cfg || !initialized) return false;
    return (
      faceMode !== (cfg.faceVerificationMode === 'manual' ? 'manual' : 'auto') ||
      faceAuthEnabled !== (cfg.faceAuthEnabled !== false) ||
      dpoName.trim() !== (cfg.dpoName || '').trim() ||
      dpoEmail.trim() !== (cfg.dpoEmail || '').trim() ||
      dpoPhone.trim() !== (cfg.dpoPhone || '').trim() ||
      odpcReg.trim() !== (cfg.odpcRegistrationNumber || '').trim()
    );
  }, [cfg, initialized, faceMode, faceAuthEnabled, dpoName, dpoEmail, dpoPhone, odpcReg]);

  if (!ready) return null;

  const resetForm = () => {
    if (!cfg) return;
    setFaceMode(cfg.faceVerificationMode === 'manual' ? 'manual' : 'auto');
    setFaceAuthEnabled(cfg.faceAuthEnabled !== false);
    setDpoName(cfg.dpoName || '');
    setDpoEmail(cfg.dpoEmail || '');
    setDpoPhone(cfg.dpoPhone || '');
    setOdpcReg(cfg.odpcRegistrationNumber || '');
  };

  const handleSave = async (): Promise<boolean> => {
    if (!canManageSettings) return false;
    const cleanDpoEmail = dpoEmail.trim();
    if (cleanDpoEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanDpoEmail)) {
      toast.warning('Enter a valid Data Protection Officer (DPO) email address.');
      return false;
    }
    const validPhone = checkSupportPhone(dpoPhone);
    if (validPhone === null) return false;

    return runAction(
      'save-privacy-config',
      async () => {
        await api.updateAdminConfig({
          faceVerificationMode: faceMode,
          faceAuthEnabled,
          dpoName: dpoName.trim(),
          dpoEmail: cleanDpoEmail,
          dpoPhone: validPhone,
          odpcRegistrationNumber: odpcReg.trim(),
        });
        await refreshAll();
        return 'Saved biometric and Kenya DPA governance settings.';
      },
      'Failed to save privacy & biometric settings',
    );
  };

  return (
    <AdminLayout
      title="Biometrics & DPA compliance"
      description="Configure face verification behavior, Data Protection Officer (DPO) contact details, and ODPC registration."
      breadcrumbs={[{label: 'Configuration'}, {label: 'Biometrics & DPA'}]}
      onRefresh={() => void refreshAll()}
      isRefreshing={configQuery.isFetching}
      updatedAt={configQuery.dataUpdatedAt}
      isError={configQuery.isError}
      onRetry={() => void configQuery.refetch()}
      maxWidthClassName="max-w-4xl"
    >
      <AdminUnsavedDialog
        pathname="/admin/settings/privacy"
        hasUnsaved={isDirty}
        canManageSettings={canManageSettings}
        isOnline={isOnline}
        unsavedSections={isDirty ? ['Biometrics & DPA governance'] : []}
        centreName={overviewQuery.data?.branding?.centerName}
        onDiscard={resetForm}
        onSaveAll={handleSave}
      />

      {!canManageSettings ? (
        <div className="rounded-xl border border-neutral-200 bg-white/90 p-6 text-sm text-neutral-600 backdrop-blur-[2px] dark:border-neutral-800 dark:bg-neutral-950/85 dark:text-neutral-400">
          Settings access (Centre profile &amp; settings capability) is required to edit biometric
          and data protection controls.
        </div>
      ) : !cfg && configQuery.isLoading ? (
        <AdminEmptyState>Loading privacy &amp; biometric configuration…</AdminEmptyState>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
          className="space-y-8"
        >
          <AdminSection
            title="Face verification & sign-in policy"
            description="Control whether automated liveness + biometric matching is used and whether users can authenticate with their face."
          >
            <div className="mt-4 space-y-4 rounded-xl border border-neutral-200 bg-white/90 p-5 backdrop-blur-[2px] dark:border-neutral-800 dark:bg-neutral-950/85">
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    {
                      id: 'auto',
                      title: 'Automated face matching',
                      desc: 'Matches live liveness captures automatically using local descriptors when confident; queues ambiguous cases for review.',
                    },
                    {
                      id: 'manual',
                      title: 'Manual officer review',
                      desc: 'Queues captured snapshots for human verification without automated approval.',
                    },
                  ] as const
                ).map((opt) => {
                  const selected = faceMode === opt.id;
                  return (
                    <label
                      key={opt.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3.5 text-xs transition ${
                        selected
                          ? 'border-red-600 bg-red-50/40 dark:border-red-500 dark:bg-red-950/20'
                          : 'border-neutral-200 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600'
                      }`}
                    >
                      <input
                        type="radio"
                        name="face-verification-mode"
                        checked={selected}
                        onChange={() => setFaceMode(opt.id)}
                        className="mt-0.5 accent-red-600"
                      />
                      <div>
                        <div className="flex items-center gap-1.5 font-semibold text-black dark:text-white">
                          <ScanFace className="h-3.5 w-3.5 text-red-600" aria-hidden />
                          <span>{opt.title}</span>
                        </div>
                        <p className="mt-1 text-neutral-500 dark:text-neutral-400">{opt.desc}</p>
                      </div>
                    </label>
                  );
                })}
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-neutral-800 dark:text-neutral-200">
                <input
                  type="checkbox"
                  checked={faceAuthEnabled}
                  onChange={(e) => setFaceAuthEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                />
                <span>
                  Allow face verification for sign-in, unlocking, account recovery, and device
                  linking
                </span>
              </label>

              {cfg && !cfg.faceVerificationAutoSupported && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  Local automated face models are not currently bundled on this server; checks fall
                  back to manual review until models are present.
                </p>
              )}
            </div>
          </AdminSection>

          <AdminSection
            title="Kenya Data Protection Act, 2019 (DPO & ODPC)"
            description="Published on the centre privacy notice and compliance documents so citizens know how to reach your Data Protection Officer."
          >
            <div className="mt-4 grid gap-4 rounded-xl border border-neutral-200 bg-white/90 p-5 backdrop-blur-[2px] sm:grid-cols-2 dark:border-neutral-800 dark:bg-neutral-950/85">
              <AdminField label="Data Protection Officer (DPO) name">
                <Input
                  placeholder="Full name or office title"
                  value={dpoName}
                  onChange={(e) => setDpoName(e.target.value)}
                  className={ADMIN_FIELD}
                />
              </AdminField>

              <AdminField label="ODPC registration number">
                <Input
                  placeholder="Optional certificate number"
                  value={odpcReg}
                  onChange={(e) => setOdpcReg(e.target.value)}
                  className={`${ADMIN_FIELD} font-mono`}
                />
              </AdminField>

              <AdminField label="DPO contact email">
                <Input
                  type="email"
                  placeholder="dpo@hudumacentre.go.ke"
                  value={dpoEmail}
                  onChange={(e) => setDpoEmail(e.target.value)}
                  className={ADMIN_FIELD}
                />
              </AdminField>

              <AdminField label="DPO telephone / hotline">
                <Input
                  type="tel"
                  placeholder="+254 20 6900020 or 1919"
                  value={dpoPhone}
                  onChange={(e) => setDpoPhone(e.target.value)}
                  className={ADMIN_FIELD}
                />
              </AdminField>
            </div>
          </AdminSection>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800">
            {isDirty && (
              <Button type="button" variant="ghost" size="sm" onClick={resetForm}>
                Discard
              </Button>
            )}
            <Button
              type="submit"
              size="sm"
              disabled={!isDirty || isBusy('save-privacy-config') || !isOnline}
            >
              <Save className="h-3.5 w-3.5" />
              <span>
                {isBusy('save-privacy-config') ? 'Saving…' : 'Save privacy & biometric settings'}
              </span>
            </Button>
          </div>
        </form>
      )}

      <AdminSection
        title="Audit & verification shortcuts"
        description="Inspect identity verification reviews and the compliance audit log directly."
      >
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Link
            to="/admin/audit-log"
            className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white/90 p-4 text-xs backdrop-blur-[2px] transition hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950/85 dark:hover:border-neutral-600"
          >
            <div className="flex items-center gap-3">
              <History className="h-4 w-4 text-red-600" aria-hidden />
              <div>
                <div className="font-semibold text-black dark:text-white">
                  Compliance audit trail
                </div>
                <div className="text-neutral-500 dark:text-neutral-400">
                  Consent, ID reads, exports &amp; security events
                </div>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-neutral-400" aria-hidden />
          </Link>

          <Link
            to="/admin/verifications"
            className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white/90 p-4 text-xs backdrop-blur-[2px] transition hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-950/85 dark:hover:border-neutral-600"
          >
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-4 w-4 text-red-600" aria-hidden />
              <div>
                <div className="font-semibold text-black dark:text-white">
                  Verifications &amp; requests
                </div>
                <div className="text-neutral-500 dark:text-neutral-400">
                  Review National IDs, exports &amp; desk access
                </div>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-neutral-400" aria-hidden />
          </Link>
        </div>
      </AdminSection>
    </AdminLayout>
  );
};
