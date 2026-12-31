import {useQuery} from '@tanstack/react-query';
import {AlertCircle, Bell, CheckCircle2, Copy, LifeBuoy, Mail, Save, Send} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_FIELD,
  ADMIN_ROW_NEUTRAL,
  AdminEmptyState,
  AdminField,
  AdminSettingsSection,
} from '../components/AdminUiPrimitives.tsx';
import {AdminUnsavedDialog} from '../components/AdminUnsavedDialog.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input} from '../components/ui/input.tsx';
import {SkeletonFormSections} from '../components/ui/skeleton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  useAdminActions,
  useAdminGuard,
  useAdminOverviewQuery,
  useAdminRefresh,
  validateVapidContactInput,
} from '../lib/adminHelpers.ts';
import {api, DEVELOPER_CONTACT_EMAIL} from '../lib/api.ts';

export const AdminSettingsDeliveryPage: React.FC = () => {
  const toast = useToast();
  const {user} = useHuduma();
  const {ready, isOnline, canManageSettings, developerEmail} = useAdminGuard();
  const overviewQuery = useAdminOverviewQuery(ready);
  const refreshAll = useAdminRefresh();
  const {isBusy, runAction} = useAdminActions();

  const configQuery = useQuery({
    queryKey: ['admin-config'],
    enabled: Boolean(ready && canManageSettings && isOnline),
    queryFn: () => api.getAdminConfig(),
  });

  const [initialized, setInitialized] = useState(false);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpFrom, setSmtpFrom] = useState('');
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [clearSmtpPass, setClearSmtpPass] = useState(false);
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [webpushEnabled, setWebpushEnabled] = useState(false);
  const [vapidSubject, setVapidSubject] = useState('');
  const [testRecipientEmail, setTestRecipientEmail] = useState('');

  const cfg = configQuery.data;

  useEffect(() => {
    if (!testRecipientEmail && user?.email) {
      setTestRecipientEmail(user.email);
    }
  }, [testRecipientEmail, user?.email]);

  useEffect(() => {
    if (!cfg || initialized) return;
    setEmailEnabled(Boolean(cfg.emailEnabled));
    setSmtpHost(cfg.smtpHost || '');
    setSmtpPort(cfg.smtpPort || '587');
    setSmtpFrom(cfg.smtpFrom || '');
    setSmtpUser(cfg.smtpUser || '');
    setSmtpPass('');
    setClearSmtpPass(false);
    setSmtpSecure(Boolean(cfg.smtpSecure));
    setWebpushEnabled(Boolean(cfg.webpushEnabled));
    setVapidSubject(cfg.vapidSubject || '');
    setInitialized(true);
  }, [cfg, initialized]);

  const isDirty = useMemo(() => {
    if (!cfg || !initialized) return false;
    return (
      emailEnabled !== Boolean(cfg.emailEnabled) ||
      smtpHost.trim() !== (cfg.smtpHost || '').trim() ||
      smtpPort.trim() !== (cfg.smtpPort || '587').trim() ||
      smtpFrom.trim() !== (cfg.smtpFrom || '').trim() ||
      smtpUser.trim() !== (cfg.smtpUser || '').trim() ||
      smtpPass.length > 0 ||
      clearSmtpPass ||
      smtpSecure !== Boolean(cfg.smtpSecure) ||
      webpushEnabled !== Boolean(cfg.webpushEnabled) ||
      vapidSubject.trim() !== (cfg.vapidSubject || '').trim()
    );
  }, [
    cfg,
    initialized,
    emailEnabled,
    smtpHost,
    smtpPort,
    smtpFrom,
    smtpUser,
    smtpPass,
    clearSmtpPass,
    smtpSecure,
    webpushEnabled,
    vapidSubject,
  ]);

  if (!ready) return null;

  const resetForm = () => {
    if (!cfg) return;
    setEmailEnabled(Boolean(cfg.emailEnabled));
    setSmtpHost(cfg.smtpHost || '');
    setSmtpPort(cfg.smtpPort || '587');
    setSmtpFrom(cfg.smtpFrom || '');
    setSmtpUser(cfg.smtpUser || '');
    setSmtpPass('');
    setClearSmtpPass(false);
    setSmtpSecure(Boolean(cfg.smtpSecure));
    setWebpushEnabled(Boolean(cfg.webpushEnabled));
    setVapidSubject(cfg.vapidSubject || '');
  };

  const handleSave = async (): Promise<boolean> => {
    if (!canManageSettings) return false;
    const cleanPort = smtpPort.trim();
    if (cleanPort) {
      const portNum = Number(cleanPort);
      if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
        toast.warning('SMTP port must be a whole number between 1 and 65535.');
        return false;
      }
    }
    const vapidErr = validateVapidContactInput(vapidSubject, webpushEnabled, cfg?.vapidKeySource);
    if (vapidErr) {
      toast.warning(vapidErr);
      return false;
    }

    const ok = await runAction(
      'save-delivery-config',
      async () => {
        const updated = await api.updateAdminConfig({
          emailEnabled,
          smtpHost: smtpHost.trim(),
          smtpPort: cleanPort || '587',
          smtpFrom: smtpFrom.trim(),
          smtpUser: smtpUser.trim(),
          ...(clearSmtpPass ? {clearSmtpPass: true} : smtpPass ? {smtpPass} : {}),
          smtpSecure,
          webpushEnabled,
          vapidSubject: vapidSubject.trim(),
        });
        setSmtpPass('');
        setClearSmtpPass(false);
        setVapidSubject(updated.vapidSubject || '');
        await refreshAll();
        return 'Saved email & browser notification settings.';
      },
      'Failed to save delivery settings',
    );
    return ok;
  };

  const handleTestSmtp = async () => {
    if (!canManageSettings || isDirty) return;
    const recipient = (testRecipientEmail || user?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      toast.warning('Enter a valid recipient email address for the SMTP test.');
      return;
    }
    await runAction(
      'test-smtp-config',
      async () => {
        const res = await api.testAdminSmtpEmail(recipient);
        await refreshAll();
        return `Test email delivered to ${res.smtpTestedRecipient}. Sign-up email verification is now active.`;
      },
      'SMTP test failed',
    );
  };

  const contactDevEmail = developerEmail || DEVELOPER_CONTACT_EMAIL;

  return (
    <AdminLayout
      title="Email & alerts"
      description="Configure outbound SMTP email delivery, Web Push browser alerts, and developer support contact."
      breadcrumbs={[{label: 'Configuration'}, {label: 'Email & alerts'}]}
      onRefresh={() => void refreshAll()}
      isRefreshing={configQuery.isFetching}
      updatedAt={configQuery.dataUpdatedAt}
      isError={configQuery.isError}
      onRetry={() => void configQuery.refetch()}
      maxWidthClassName="max-w-4xl"
    >
      <AdminUnsavedDialog
        pathname="/admin/settings/delivery"
        hasUnsaved={isDirty}
        canManageSettings={canManageSettings}
        isOnline={isOnline}
        unsavedSections={isDirty ? ['Email & browser alerts'] : []}
        centreName={overviewQuery.data?.branding?.centerName}
        onDiscard={resetForm}
        onSaveAll={handleSave}
      />

      {!canManageSettings ? (
        <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
          <p className="rounded-lg bg-neutral-100/80 px-4 py-3 text-sm text-neutral-700 dark:bg-neutral-900/70 dark:text-neutral-300">
            Settings access (Centre profile &amp; settings capability) is required to view or modify
            SMTP credentials and notification keys.
          </p>
        </div>
      ) : !cfg && configQuery.isLoading ? (
        <SkeletonFormSections
          sections={3}
          fieldsPerSection={3}
          label="Loading delivery configuration"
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
            id="smtp-delivery"
            icon={<Mail className="h-4 w-4" />}
            title="Email & SMTP delivery"
            description={
              cfg?.emailSupported
                ? 'SMTP mail transport is configured and ready for password resets and official notices.'
                : 'Enable and fill in your SMTP relay credentials to send citizen emails.'
            }
          >
            <div className="space-y-4">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-black dark:text-white">
                <input
                  type="checkbox"
                  checked={emailEnabled}
                  onChange={(e) => setEmailEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                />
                <span>Enable outbound email notifications &amp; recovery codes</span>
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <AdminField label="SMTP host">
                  <Input
                    placeholder="smtp.example.go.ke"
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    className={ADMIN_FIELD}
                  />
                </AdminField>

                <AdminField label="SMTP port" hint="Common ports: 587 (STARTTLS) or 465 (TLS)">
                  <Input
                    type="number"
                    min={1}
                    max={65535}
                    placeholder="587"
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(e.target.value)}
                    className={`${ADMIN_FIELD} font-mono tabular-nums`}
                  />
                </AdminField>

                <AdminField label="From email address">
                  <Input
                    placeholder="Huduma Guide <noreply@hudumacentre.go.ke>"
                    value={smtpFrom}
                    onChange={(e) => setSmtpFrom(e.target.value)}
                    className={ADMIN_FIELD}
                  />
                </AdminField>

                <AdminField label="SMTP username">
                  <Input
                    autoComplete="off"
                    placeholder="smtp-user"
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                    className={ADMIN_FIELD}
                  />
                </AdminField>

                <AdminField
                  label="SMTP password"
                  hint={
                    cfg?.hasSmtpPassword && !clearSmtpPass
                      ? 'A saved password is stored encrypted. Leave blank to keep it.'
                      : undefined
                  }
                >
                  <Input
                    type="password"
                    autoComplete="new-password"
                    disabled={clearSmtpPass}
                    placeholder={cfg?.hasSmtpPassword ? '••••••••••••' : 'Enter SMTP password'}
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    className={ADMIN_FIELD}
                  />
                </AdminField>

                <div className="space-y-2.5 self-end pb-1">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                    <input
                      type="checkbox"
                      checked={smtpSecure}
                      onChange={(e) => setSmtpSecure(e.target.checked)}
                      className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                    />
                    <span>Use implicit TLS (port 465)</span>
                  </label>

                  {cfg?.hasSmtpPassword && (
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-red-700 dark:text-red-400">
                      <input
                        type="checkbox"
                        checked={clearSmtpPass}
                        onChange={(e) => {
                          setClearSmtpPass(e.target.checked);
                          if (e.target.checked) setSmtpPass('');
                        }}
                        className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                      />
                      <span>Clear saved SMTP password on save</span>
                    </label>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-neutral-200 bg-neutral-50/80 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/50">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-black dark:text-white">
                      {cfg?.smtpTested && !isDirty ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>SMTP tested — sign-up email verification active</span>
                        </>
                      ) : (
                        <>
                          <AlertCircle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                          <span>
                            {isDirty
                              ? 'Save changes before testing SMTP'
                              : cfg?.emailSupported
                                ? 'SMTP saved — test delivery to enable sign-up email verification'
                                : 'SMTP not ready for testing'}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-[11px] leading-relaxed text-neutral-600 dark:text-neutral-400">
                      {cfg?.smtpTested && !isDirty
                        ? `Last verified${cfg.smtpTestedAt ? ` on ${new Date(cfg.smtpTestedAt).toLocaleString()}` : ''}${cfg.smtpTestedRecipient ? ` to ${cfg.smtpTestedRecipient}` : ''}. New sign-ups must verify their email, and users can enable Email OTP 2FA.`
                        : 'New sign-up accounts require 6-digit email verification only after SMTP is configured and passes a live test email.'}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Input
                    type="email"
                    placeholder="test-recipient@example.go.ke"
                    value={testRecipientEmail}
                    onChange={(e) => setTestRecipientEmail(e.target.value)}
                    className={`${ADMIN_FIELD} sm:flex-1`}
                    disabled={!cfg?.emailSupported || isDirty || isBusy('test-smtp-config')}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleTestSmtp()}
                    disabled={
                      !cfg?.emailSupported ||
                      isDirty ||
                      isBusy('test-smtp-config') ||
                      !isOnline
                    }
                    className="shrink-0"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{isBusy('test-smtp-config') ? 'Sending test…' : 'Send test email'}</span>
                  </Button>
                </div>
              </div>
            </div>
          </AdminSettingsSection>

          <AdminSettingsSection
            id="web-push"
            icon={<Bell className="h-4 w-4" />}
            title="Browser push notifications"
            description="Allow citizens and officers on desktop or mobile PWAs to receive live inquiry alerts."
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-black dark:text-white">
                  <input
                    type="checkbox"
                    checked={webpushEnabled}
                    onChange={(e) => setWebpushEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                  />
                  <span>Enable Web Push alerts</span>
                </label>

                <span className="inline-flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                  <Bell className="h-3.5 w-3.5 text-neutral-400" aria-hidden />
                  <span>
                    {cfg?.webpushSupported
                      ? 'Web Push & VAPID keys active'
                      : 'Keys generated automatically when enabled'}
                  </span>
                </span>
              </div>

              <AdminField
                label="VAPID contact URI"
                hint="Optional push contact (e.g. mailto:admin@huduma.go.ke or https://huduma.go.ke). Defaults to your centre support email if blank."
              >
                <Input
                  placeholder="mailto:support@hudumacentre.go.ke"
                  value={vapidSubject}
                  onChange={(e) => setVapidSubject(e.target.value)}
                  className={ADMIN_FIELD}
                />
              </AdminField>

              {cfg?.vapidPublicKeyPreview && (
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Public key fingerprint:{' '}
                  <code className="font-mono text-neutral-800 dark:text-neutral-200">
                    {cfg.vapidPublicKeyPreview}
                  </code>
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                {isDirty && (
                  <Button type="button" variant="ghost" size="sm" onClick={resetForm}>
                    Discard
                  </Button>
                )}
                <Button
                  type="submit"
                  size="sm"
                  disabled={!isDirty || isBusy('save-delivery-config') || !isOnline}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>
                    {isBusy('save-delivery-config') ? 'Saving…' : 'Save email & alert settings'}
                  </span>
                </Button>
              </div>
            </div>
          </AdminSettingsSection>

          <AdminSettingsSection
            id="developer-support"
            icon={<LifeBuoy className="h-4 w-4" />}
            title="Platform support"
            description="Reach out for deployment diagnostics, VAPID/SMTP troubleshooting, or platform upgrades."
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-black dark:text-white">
                  Developer email
                </div>
                <div className="mt-0.5 font-mono text-xs text-neutral-600 dark:text-neutral-400">
                  {contactDevEmail}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(contactDevEmail);
                      toast.success('Copied developer email address.');
                    } catch {
                      toast.info(contactDevEmail);
                    }
                  }}
                  className={ADMIN_ROW_NEUTRAL}
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy email</span>
                </button>
                <a href={`mailto:${contactDevEmail}`} className={ADMIN_ROW_NEUTRAL}>
                  <Mail className="h-3.5 w-3.5" />
                  <span>Email developer</span>
                </a>
              </div>
            </div>
          </AdminSettingsSection>
        </form>
      )}
    </AdminLayout>
  );
};
