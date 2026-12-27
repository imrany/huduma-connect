import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {
  ArrowRight,
  CreditCard,
  History,
  MessageCircle,
  Save,
  Scale,
  ScanFace,
  ShieldCheck,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_FIELD,
  ADMIN_TABLE_SURFACE,
  AdminEmptyState,
  AdminField,
  AdminSettingsSection,
} from '../components/AdminUiPrimitives.tsx';
import {AdminUnsavedDialog} from '../components/AdminUnsavedDialog.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input} from '../components/ui/input.tsx';
import {SkeletonFormSections} from '../components/ui/skeleton.tsx';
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
  const [enforceSignupIdVerification, setEnforceSignupIdVerification] = useState(true);
  const [dpoName, setDpoName] = useState('');
  const [dpoEmail, setDpoEmail] = useState('');
  const [dpoPhone, setDpoPhone] = useState('');
  const [odpcReg, setOdpcReg] = useState('');

  const cfg = configQuery.data;

  useEffect(() => {
    if (!cfg || initialized) return;
    setFaceMode(cfg.faceVerificationMode === 'manual' ? 'manual' : 'auto');
    setFaceAuthEnabled(cfg.faceAuthEnabled !== false);
    setEnforceSignupIdVerification(cfg.enforceSignupIdVerification !== false);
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
      enforceSignupIdVerification !== (cfg.enforceSignupIdVerification !== false) ||
      dpoName.trim() !== (cfg.dpoName || '').trim() ||
      dpoEmail.trim() !== (cfg.dpoEmail || '').trim() ||
      dpoPhone.trim() !== (cfg.dpoPhone || '').trim() ||
      odpcReg.trim() !== (cfg.odpcRegistrationNumber || '').trim()
    );
  }, [
    cfg,
    initialized,
    faceMode,
    faceAuthEnabled,
    enforceSignupIdVerification,
    dpoName,
    dpoEmail,
    dpoPhone,
    odpcReg,
  ]);

  if (!ready) return null;

  const resetForm = () => {
    if (!cfg) return;
    setFaceMode(cfg.faceVerificationMode === 'manual' ? 'manual' : 'auto');
    setFaceAuthEnabled(cfg.faceAuthEnabled !== false);
    setEnforceSignupIdVerification(cfg.enforceSignupIdVerification !== false);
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
          enforceSignupIdVerification,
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
        <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
          <p className="rounded-lg bg-neutral-100/80 px-4 py-3 text-sm text-neutral-700 dark:bg-neutral-900/70 dark:text-neutral-300">
            Settings access (Centre profile &amp; settings capability) is required to edit biometric
            and data protection controls.
          </p>
        </div>
      ) : !cfg && configQuery.isLoading ? (
        <SkeletonFormSections
          sections={3}
          fieldsPerSection={2}
          label="Loading privacy and biometric configuration"
          className="border-t border-neutral-200 dark:border-neutral-800"
        />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
          className="divide-y divide-neutral-200 border-t border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800"
        >
          <AdminSettingsSection
            id="face-policy"
            icon={<ScanFace className="h-4 w-4" />}
            title="Face verification & sign-in"
            description="Control automated liveness matching and whether users can authenticate with their face."
          >
            <div className="space-y-4">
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
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3.5 text-xs transition ${
                        selected
                          ? 'border-red-600 bg-red-50/50 dark:border-red-500 dark:bg-red-950/25'
                          : 'border-neutral-200 bg-white/60 hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900/60 dark:hover:border-neutral-600'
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
                <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-300">
                  Local automated face models are not currently bundled on this server; checks fall
                  back to manual review until models are present.
                </p>
              )}
            </div>
          </AdminSettingsSection>

          <AdminSettingsSection
            id="signup-id-policy"
            icon={<CreditCard className="h-4 w-4" />}
            title="Sign-up ID verification"
            description="Require citizens and new officers to verify their Kenyan National ID or Maisha card during sign-up."
          >
            <div className="space-y-3">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-neutral-200 bg-white/60 p-3.5 text-xs transition hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900/60 dark:hover:border-neutral-600">
                <input
                  type="checkbox"
                  checked={enforceSignupIdVerification}
                  onChange={(e) => setEnforceSignupIdVerification(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-neutral-300 accent-red-600"
                />
                <div>
                  <div className="font-semibold text-black dark:text-white">
                    Enforce ID verification for sign-up
                  </div>
                  <p className="mt-1 text-neutral-500 dark:text-neutral-400">
                    When enabled, the manual National ID input field on sign-up is disabled—users
                    must upload or capture the front of their ID card and the system captures the
                    ID number automatically. Uncheck to allow manual National ID entry without
                    requiring an ID photo.
                  </p>
                </div>
              </label>

              <div className="flex flex-wrap items-center justify-end gap-2">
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
                    {isBusy('save-privacy-config') ? 'Saving…' : 'Save verification settings'}
                  </span>
                </Button>
              </div>
            </div>
          </AdminSettingsSection>

          <AdminSettingsSection
            id="dpo-odpc"
            icon={<Scale className="h-4 w-4" />}
            title="Kenya DPA (DPO & ODPC)"
            description="Published on the centre privacy notice so citizens know how to reach your Data Protection Officer."
          >
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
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

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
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
            </div>
          </AdminSettingsSection>

          <AdminSettingsSection
            id="compliance-shortcuts"
            icon={<History className="h-4 w-4" />}
            title="Audit & queues"
            description="Inspect identity verification reviews and the compliance audit log directly."
          >
            <div className={`divide-y divide-neutral-200/60 dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
              <Link
                to="/admin/audit-log"
                className="flex items-center justify-between gap-3 px-3 py-3.5 text-xs transition hover:text-red-600 dark:hover:text-red-400"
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
                className="flex items-center justify-between gap-3 px-3 py-3.5 text-xs transition hover:text-red-600 dark:hover:text-red-400"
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
              <Link
                to="/admin/settings"
                hash="dm-policy"
                className="flex items-center justify-between gap-3 px-3 py-3.5 text-xs transition hover:text-red-600 dark:hover:text-red-400"
              >
                <div className="flex items-center gap-3">
                  <MessageCircle className="h-4 w-4 text-red-600" aria-hidden />
                  <div>
                    <div className="font-semibold text-black dark:text-white">
                      Citizen-to-citizen direct messages
                    </div>
                    <div className="text-neutral-500 dark:text-neutral-400">
                      Currently{' '}
                      {cfg?.citizenToCitizenDmEnabled === true
                        ? 'enabled'
                        : 'disabled (default)'}{' '}
                      · Manage in Centre &amp; appearance
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-neutral-400" aria-hidden />
              </Link>
            </div>
          </AdminSettingsSection>
        </form>
      )}
    </AdminLayout>
  );
};
