import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {Check, ExternalLink, RefreshCw, RotateCcw, Save, Sparkles, Trash2, Upload} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_FIELD,
  ADMIN_ROW_DANGER,
  ADMIN_ROW_NEUTRAL,
  AdminEmptyState,
  AdminField,
  AdminSection,
} from '../components/AdminUiPrimitives.tsx';
import {AdminUnsavedDialog} from '../components/AdminUnsavedDialog.tsx';
import {HudumaCentreSelect} from '../components/HudumaCentreSelect.tsx';
import {CentreLogo} from '../components/HudumaLogo.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Textarea} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  DEFAULT_CENTRE_HOURS,
  generateDepartmentAccessCode,
  useAdminActions,
  useAdminGuard,
  useAdminOverviewQuery,
  useAdminRefresh,
} from '../lib/adminHelpers.ts';
import {api, type DepartmentSignupMode, type ThemeMode} from '../lib/api.ts';
import {UI_THEMES} from '../lib/themes.ts';

export const AdminSettingsCentrePage: React.FC = () => {
  const toast = useToast();
  const {
    effectiveTheme,
    uiTheme,
    setUiTheme,
    doodleBackdropEnabled,
    setDoodleBackdropEnabled,
  } = useHuduma();
  const {ready, isOnline, canManageSettings} = useAdminGuard();
  const {data, isLoading, isError, isFetching, dataUpdatedAt, refetch} =
    useAdminOverviewQuery(ready);
  const refreshAll = useAdminRefresh();
  const {isBusy, runAction, checkSupportPhone} = useAdminActions();

  const adminConfigQuery = useQuery({
    queryKey: ['admin-config'],
    enabled: Boolean(ready && canManageSettings && isOnline),
    queryFn: () => api.getAdminConfig(),
  });

  const emblemInputRef = useRef<HTMLInputElement | null>(null);

  // Centre profile state
  const [centerName, setCenterName] = useState('');
  const [centerLocation, setCenterLocation] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [serviceHours, setServiceHours] = useState('');
  const [centerDescription, setCenterDescription] = useState('');
  const [profileInitialized, setProfileInitialized] = useState(false);

  // Theme state
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');
  const [themeForced, setThemeForced] = useState(false);
  const [themeInitialized, setThemeInitialized] = useState(false);

  // Department signup policy state
  const [signupMode, setSignupMode] = useState<DepartmentSignupMode>('open');
  const [signupCode, setSignupCode] = useState('');
  const [signupInitialized, setSignupInitialized] = useState(false);

  // Media limit state
  const [mediaLimitInput, setMediaLimitInput] = useState('5');
  const [mediaInitialized, setMediaInitialized] = useState(false);

  const branding = data?.branding;
  const locationLocked = Boolean(branding?.centerLocation?.trim());

  useEffect(() => {
    if (!branding || profileInitialized) return;
    setCenterName(branding.centerName || '');
    setCenterLocation(branding.centerLocation || '');
    setSupportEmail(branding.supportEmail || '');
    setSupportPhone(branding.supportPhone || '');
    setServiceHours(branding.serviceHours || DEFAULT_CENTRE_HOURS);
    setCenterDescription(branding.centerDescription || '');
    setProfileInitialized(true);
  }, [branding, profileInitialized]);

  useEffect(() => {
    if (!adminConfigQuery.data || themeInitialized) return;
    setThemeMode(adminConfigQuery.data.themeMode || 'system');
    setThemeForced(Boolean(adminConfigQuery.data.themeForced));
    setThemeInitialized(true);
  }, [adminConfigQuery.data, themeInitialized]);

  useEffect(() => {
    if (!data || signupInitialized) return;
    setSignupMode(data.departmentSignupMode || 'open');
    setSignupCode(data.departmentSignupCode || '');
    setSignupInitialized(true);
  }, [data, signupInitialized]);

  useEffect(() => {
    if (!data || mediaInitialized) return;
    setMediaLimitInput(String(data.maxMessageMediaMb ?? 5));
    setMediaInitialized(true);
  }, [data, mediaInitialized]);

  const profileDirty = useMemo(() => {
    if (!branding || !profileInitialized) return false;
    return (
      centerName.trim() !== (branding.centerName || '').trim() ||
      (!locationLocked && centerLocation.trim() !== (branding.centerLocation || '').trim()) ||
      supportEmail.trim() !== (branding.supportEmail || '').trim() ||
      supportPhone.trim() !== (branding.supportPhone || '').trim() ||
      serviceHours.trim() !== (branding.serviceHours || DEFAULT_CENTRE_HOURS).trim() ||
      centerDescription.trim() !== (branding.centerDescription || '').trim()
    );
  }, [
    branding,
    profileInitialized,
    centerName,
    centerLocation,
    locationLocked,
    supportEmail,
    supportPhone,
    serviceHours,
    centerDescription,
  ]);

  const themeDirty = useMemo(() => {
    if (!adminConfigQuery.data || !themeInitialized) return false;
    return (
      themeMode !== (adminConfigQuery.data.themeMode || 'system') ||
      themeForced !== Boolean(adminConfigQuery.data.themeForced)
    );
  }, [adminConfigQuery.data, themeInitialized, themeMode, themeForced]);

  const signupDirty = useMemo(() => {
    if (!data || !signupInitialized) return false;
    return (
      signupMode !== (data.departmentSignupMode || 'open') ||
      signupCode.trim() !== (data.departmentSignupCode || '').trim()
    );
  }, [data, signupInitialized, signupMode, signupCode]);

  const mediaDirty = useMemo(() => {
    if (!data || !mediaInitialized) return false;
    return mediaLimitInput.trim() !== String(data.maxMessageMediaMb ?? 5);
  }, [data, mediaInitialized, mediaLimitInput]);

  const unsavedSections = useMemo(() => {
    const out: string[] = [];
    if (profileDirty) out.push('Centre public profile');
    if (themeDirty) out.push('Theme & appearance');
    if (signupDirty) out.push('Department sign-up policy');
    if (mediaDirty) out.push('Chat media upload limit');
    return out;
  }, [profileDirty, themeDirty, signupDirty, mediaDirty]);

  if (!ready) return null;

  const resetProfile = () => {
    if (!branding) return;
    setCenterName(branding.centerName || '');
    setCenterLocation(branding.centerLocation || '');
    setSupportEmail(branding.supportEmail || '');
    setSupportPhone(branding.supportPhone || '');
    setServiceHours(branding.serviceHours || DEFAULT_CENTRE_HOURS);
    setCenterDescription(branding.centerDescription || '');
  };

  const resetTheme = () => {
    if (!adminConfigQuery.data) return;
    setThemeMode(adminConfigQuery.data.themeMode || 'system');
    setThemeForced(Boolean(adminConfigQuery.data.themeForced));
  };

  const resetSignup = () => {
    if (!data) return;
    setSignupMode(data.departmentSignupMode || 'open');
    setSignupCode(data.departmentSignupCode || '');
  };

  const resetMediaLimit = () => {
    if (!data) return;
    setMediaLimitInput(String(data.maxMessageMediaMb ?? 5));
  };

  const handleSaveProfile = async (): Promise<boolean> => {
    if (!canManageSettings || !branding) return false;
    const cleanName = centerName.trim();
    if (!cleanName) {
      toast.warning('Enter a centre name.');
      return false;
    }
    const cleanEmail = supportEmail.trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      toast.warning('Enter a valid support email address.');
      return false;
    }
    const validPhone = checkSupportPhone(supportPhone);
    if (validPhone === null) return false;

    return runAction(
      'save-centre-profile',
      async () => {
        await api.updateCentreProfile({
          centerName: cleanName,
          ...(!locationLocked ? {centerLocation: centerLocation.trim()} : {}),
          supportEmail: cleanEmail,
          supportPhone: validPhone,
          serviceHours: serviceHours.trim() || DEFAULT_CENTRE_HOURS,
          centerDescription: centerDescription.trim(),
        });
        await refreshAll();
        return 'Saved Huduma Centre profile.';
      },
      'Failed to save centre profile',
    );
  };

  const handleSaveTheme = async (): Promise<boolean> => {
    if (!canManageSettings) return false;
    return runAction(
      'save-theme',
      async () => {
        await api.updateAdminConfig({themeMode, themeForced});
        await refreshAll();
        return 'Saved centre appearance policy.';
      },
      'Failed to save theme settings',
    );
  };

  const handleSaveSignup = async (): Promise<boolean> => {
    if (!canManageSettings) return false;
    const cleanCode = signupCode.trim();
    if (signupMode === 'restricted' && cleanCode.length < 4) {
      toast.warning('Enter a department sign-up code (at least 4 characters).');
      return false;
    }
    return runAction(
      'save-signup-policy',
      async () => {
        await api.updateDepartmentSignupPolicy({
          mode: signupMode,
          ...(signupMode === 'restricted' ? {signupCode: cleanCode} : {}),
        });
        await refreshAll();
        return 'Updated department desk sign-up policy.';
      },
      'Failed to update department sign-up policy',
    );
  };

  const handleSaveMediaLimit = async (overrideMb?: number): Promise<boolean> => {
    if (!canManageSettings) return false;
    const parsed = overrideMb ?? Number(mediaLimitInput.trim());
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      toast.warning('Upload limit must be a whole number between 1 and 100 MB.');
      return false;
    }
    if (overrideMb !== undefined) {
      setMediaLimitInput(String(overrideMb));
    }
    return runAction(
      'save-media-limit',
      async () => {
        await api.updateMessageMediaLimit(parsed);
        await refreshAll();
        return `Set chat media limit to ${parsed} MB.`;
      },
      'Failed to update media upload limit',
    );
  };

  const handleUploadLogoFile = async (file: File) => {
    if (!canManageSettings || !isOnline) return;
    if (!file.type.startsWith('image/')) {
      toast.warning('Choose an image file (PNG, JPG, WebP, or SVG) for the centre emblem.');
      return;
    }
    await runAction(
      'upload-centre-logo',
      async () => {
        await api.uploadCentreLogo(file);
        await refreshAll();
        return 'Updated centre emblem.';
      },
      'Failed to upload centre emblem',
    );
  };

  return (
    <AdminLayout
      title="Centre & appearance"
      description="Configure public centre details, emblem, workspace theme policy, desk registration, and chat media limits."
      breadcrumbs={[{label: 'Configuration'}, {label: 'Centre & appearance'}]}
      onRefresh={() => void refreshAll()}
      isRefreshing={isFetching}
      updatedAt={dataUpdatedAt}
      isError={isError}
      onRetry={() => void refetch()}
      maxWidthClassName="max-w-4xl"
      actions={
        <Link to="/centre" className={ADMIN_ROW_NEUTRAL}>
          <span>View public page</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      }
    >
      <AdminUnsavedDialog
        pathname="/admin/settings"
        hasUnsaved={unsavedSections.length > 0}
        canManageSettings={canManageSettings}
        isOnline={isOnline}
        unsavedSections={unsavedSections}
        centreName={branding?.centerName}
        onDiscard={() => {
          resetProfile();
          resetTheme();
          resetSignup();
          resetMediaLimit();
        }}
        onSaveAll={async () => {
          if (profileDirty && !(await handleSaveProfile())) return false;
          if (themeDirty && !(await handleSaveTheme())) return false;
          if (signupDirty && !(await handleSaveSignup())) return false;
          if (mediaDirty && !(await handleSaveMediaLimit())) return false;
          return true;
        }}
      />

      {!data && isLoading ? (
        <AdminEmptyState>Loading centre configuration…</AdminEmptyState>
      ) : (
        <div className="space-y-8">
          {/* Centre public profile & emblem */}
          <AdminSection
            title="Centre public profile & emblem"
            description="Shown on the public centre landing page, QR posters, and verification notices."
          >
            <div className="space-y-5 pt-4">
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-neutral-200 bg-white/90 p-4 backdrop-blur-[2px] dark:border-neutral-800 dark:bg-neutral-950/85">
                <CentreLogo
                  logoUrl={branding?.logoUrl}
                  centerName={centerName || branding?.centerName}
                  size="lg"
                  framed
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <div>
                    <div className="text-xs font-semibold text-black dark:text-white">
                      Huduma Centre emblem
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Square PNG, JPG, or SVG recommended for posters and #general header.
                    </p>
                  </div>
                  {canManageSettings && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={emblemInputRef}
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) void handleUploadLogoFile(file);
                        }}
                      />
                      <button
                        type="button"
                        disabled={isBusy('upload-centre-logo') || !isOnline}
                        onClick={() => emblemInputRef.current?.click()}
                        className={ADMIN_ROW_NEUTRAL}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>
                          {isBusy('upload-centre-logo')
                            ? 'Uploading…'
                            : branding?.logoUrl
                              ? 'Replace emblem'
                              : 'Upload emblem'}
                        </span>
                      </button>
                      {branding?.logoUrl && (
                        <button
                          type="button"
                          disabled={isBusy('remove-centre-logo') || !isOnline}
                          onClick={() =>
                            void runAction(
                              'remove-centre-logo',
                              async () => {
                                await api.removeCentreLogo();
                                await refreshAll();
                                return 'Removed custom centre emblem.';
                              },
                              'Failed to remove centre emblem',
                              'info',
                            )
                          }
                          className={ADMIN_ROW_DANGER}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSaveProfile();
                }}
                className="space-y-4 rounded-xl border border-neutral-200 bg-white/90 p-5 backdrop-blur-[2px] dark:border-neutral-800 dark:bg-neutral-950/85"
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <AdminField label="Centre name">
                    <Input
                      required
                      disabled={!canManageSettings}
                      value={centerName}
                      onChange={(e) => setCenterName(e.target.value)}
                      className={ADMIN_FIELD}
                    />
                  </AdminField>

                  <AdminField
                    label="Huduma Centre location"
                    hint={
                      locationLocked
                        ? 'Centre location is fixed once assigned during initial setup.'
                        : 'Select the active Huduma Centre branch.'
                    }
                  >
                    {locationLocked ? (
                      <Input readOnly value={centerLocation} className={`${ADMIN_FIELD} cursor-not-allowed bg-neutral-100 text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400`} />
                    ) : (
                      <HudumaCentreSelect
                        value={centerLocation}
                        onChange={setCenterLocation}
                        compact
                      />
                    )}
                  </AdminField>

                  <AdminField label="Support email">
                    <Input
                      type="email"
                      disabled={!canManageSettings}
                      placeholder="support@hudumacentre.go.ke"
                      value={supportEmail}
                      onChange={(e) => setSupportEmail(e.target.value)}
                      className={ADMIN_FIELD}
                    />
                  </AdminField>

                  <AdminField label="Support phone / hotline">
                    <Input
                      type="tel"
                      disabled={!canManageSettings}
                      placeholder="+254 20 6900020 or 1919"
                      value={supportPhone}
                      onChange={(e) => setSupportPhone(e.target.value)}
                      className={ADMIN_FIELD}
                    />
                  </AdminField>

                  <AdminField label="Service hours" className="sm:col-span-2">
                    <Input
                      disabled={!canManageSettings}
                      placeholder={DEFAULT_CENTRE_HOURS}
                      value={serviceHours}
                      onChange={(e) => setServiceHours(e.target.value)}
                      className={ADMIN_FIELD}
                    />
                  </AdminField>

                  <AdminField
                    label="Public description"
                    hint={`${centerDescription.length}/400 characters`}
                    className="sm:col-span-2"
                  >
                    <Textarea
                      rows={3}
                      maxLength={400}
                      disabled={!canManageSettings}
                      placeholder="Describe the services available at this Huduma Centre."
                      value={centerDescription}
                      onChange={(e) => setCenterDescription(e.target.value)}
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                </div>

                {canManageSettings && (
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                    {profileDirty && (
                      <Button type="button" variant="ghost" size="sm" onClick={resetProfile}>
                        Discard
                      </Button>
                    )}
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!profileDirty || isBusy('save-centre-profile') || !isOnline}
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>
                        {isBusy('save-centre-profile') ? 'Saving…' : 'Save centre profile'}
                      </span>
                    </Button>
                  </div>
                )}
              </form>
            </div>
          </AdminSection>

          {/* Theme & appearance */}
          <AdminSection
            title="Theme & appearance"
            description="Set the default color theme for citizens and officers, or enforce a single centre-wide mode."
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveTheme();
              }}
              className="mt-4 space-y-4 rounded-xl border border-neutral-200 bg-white/90 p-5 backdrop-blur-[2px] dark:border-neutral-800 dark:bg-neutral-950/85"
            >
              <div className="grid gap-3 sm:grid-cols-3">
                {(
                  [
                    {id: 'light', title: 'Light', desc: 'High-contrast daylight surface.'},
                    {id: 'dark', title: 'Dark', desc: 'Low-glare charcoal surface.'},
                    {id: 'system', title: 'Follow device', desc: 'Match visitor OS preference.'},
                  ] as const
                ).map((opt) => {
                  const selected = themeMode === opt.id;
                  return (
                    <label
                      key={opt.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-xs transition ${
                        selected
                          ? 'border-red-600 bg-red-50/40 dark:border-red-500 dark:bg-red-950/20'
                          : 'border-neutral-200 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600'
                      }`}
                    >
                      <input
                        type="radio"
                        name="centre-theme-mode"
                        disabled={!canManageSettings}
                        checked={selected}
                        onChange={() => setThemeMode(opt.id)}
                        className="mt-0.5 accent-red-600"
                      />
                      <div>
                        <div className="font-semibold text-black dark:text-white">{opt.title}</div>
                        <div className="mt-0.5 text-neutral-500 dark:text-neutral-400">
                          {opt.desc}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                <input
                  type="checkbox"
                  disabled={!canManageSettings}
                  checked={themeForced}
                  onChange={(e) => setThemeForced(e.target.checked)}
                  className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                />
                <span>Force this theme for all users (disables personal theme switcher)</span>
              </label>

              {canManageSettings && (
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                  {themeDirty && (
                    <Button type="button" variant="ghost" size="sm" onClick={resetTheme}>
                      Discard
                    </Button>
                  )}
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!themeDirty || isBusy('save-theme') || !isOnline}
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{isBusy('save-theme') ? 'Saving…' : 'Save appearance'}</span>
                  </Button>
                </div>
              )}
            </form>

            <div className="mt-4 space-y-4 rounded-xl border border-neutral-200 bg-white/90 p-5 backdrop-blur-[2px] dark:border-neutral-800 dark:bg-neutral-950/85">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden />
                  <div>
                    <div className="text-xs font-semibold text-black dark:text-white">
                      Scribbles &amp; Kenyan doodles background
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      Show your hand-drawn civic &amp; Kenyan doodles behind the admin console, app pages, and chatrooms.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label="Scribbles and Kenyan doodles background"
                  aria-checked={doodleBackdropEnabled}
                  onClick={() => setDoodleBackdropEnabled(!doodleBackdropEnabled)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    doodleBackdropEnabled
                      ? 'border-red-600 bg-red-600'
                      : 'border-neutral-300 bg-neutral-200 dark:border-neutral-700 dark:bg-neutral-800'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                      doodleBackdropEnabled ? 'translate-x-5.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="border-t border-neutral-200 pt-4 dark:border-neutral-800">
                <div className="mb-2.5 flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-black dark:text-white">
                    Surface palette
                  </span>
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Saved for this browser
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {UI_THEMES.map((theme) => {
                    const active = uiTheme === theme.id;
                    const swatch = effectiveTheme === 'dark' ? theme.dark : theme.light;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setUiTheme(theme.id)}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                          active
                            ? 'border-red-600 bg-red-50/50 font-semibold text-black dark:border-red-500 dark:bg-red-950/30 dark:text-white'
                            : 'border-neutral-200 bg-white/80 text-neutral-700 hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900/70 dark:text-neutral-300 dark:hover:border-neutral-600'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0 rounded border"
                          style={{backgroundColor: swatch.canvas, borderColor: swatch.border}}
                        />
                        <span className="min-w-0 flex-1 truncate">{theme.label}</span>
                        {active && <Check className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </AdminSection>

          {/* Department desk sign-up policy */}
          <AdminSection
            title="Department desk sign-up policy"
            description="Control how agencies can self-register a new desk from the public registration page."
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveSignup();
              }}
              className="mt-4 space-y-4 rounded-xl border border-neutral-200 bg-white/90 p-5 backdrop-blur-[2px] dark:border-neutral-800 dark:bg-neutral-950/85"
            >
              <div className="grid gap-3 sm:grid-cols-3">
                {(
                  [
                    {
                      id: 'open',
                      title: 'Open (approval queue)',
                      desc: 'Agencies can submit requests; admins approve before activation.',
                    },
                    {
                      id: 'restricted',
                      title: 'Access code required',
                      desc: 'Agencies must supply the current invite code to apply.',
                    },
                    {
                      id: 'disabled',
                      title: 'Admin only',
                      desc: 'Public desk registration is disabled; only admins create desks.',
                    },
                  ] as const
                ).map((opt) => {
                  const selected = signupMode === opt.id;
                  return (
                    <label
                      key={opt.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-xs transition ${
                        selected
                          ? 'border-red-600 bg-red-50/40 dark:border-red-500 dark:bg-red-950/20'
                          : 'border-neutral-200 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600'
                      }`}
                    >
                      <input
                        type="radio"
                        name="dept-signup-mode"
                        disabled={!canManageSettings}
                        checked={selected}
                        onChange={() => setSignupMode(opt.id)}
                        className="mt-0.5 accent-red-600"
                      />
                      <div>
                        <div className="font-semibold text-black dark:text-white">{opt.title}</div>
                        <div className="mt-0.5 text-neutral-500 dark:text-neutral-400">
                          {opt.desc}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>

              {signupMode === 'restricted' && (
                <div className="flex flex-wrap items-end gap-2">
                  <AdminField label="Department invite access code" className="min-w-[220px] flex-1">
                    <Input
                      required
                      disabled={!canManageSettings}
                      value={signupCode}
                      onChange={(e) => setSignupCode(e.target.value)}
                      placeholder="HUDUMA-XXXX-XXXX"
                      className={`${ADMIN_FIELD} font-mono`}
                    />
                  </AdminField>
                  {canManageSettings && (
                    <button
                      type="button"
                      onClick={() => setSignupCode(generateDepartmentAccessCode())}
                      className={ADMIN_ROW_NEUTRAL}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Generate code</span>
                    </button>
                  )}
                </div>
              )}

              {canManageSettings && (
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                  {signupDirty && (
                    <Button type="button" variant="ghost" size="sm" onClick={resetSignup}>
                      Discard
                    </Button>
                  )}
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!signupDirty || isBusy('save-signup-policy') || !isOnline}
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{isBusy('save-signup-policy') ? 'Saving…' : 'Save policy'}</span>
                  </Button>
                </div>
              )}
            </form>
          </AdminSection>

          {/* Chat media upload limit */}
          <AdminSection
            title="Chat media upload limit"
            description="Maximum file size allowed per attachment in public rooms and service desk threads (1–100 MB)."
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveMediaLimit();
              }}
              className="mt-4 flex flex-wrap items-end justify-between gap-4 rounded-xl border border-neutral-200 bg-white/90 p-5 backdrop-blur-[2px] dark:border-neutral-800 dark:bg-neutral-950/85"
            >
              <AdminField label="Maximum attachment size (MB)" className="w-48">
                <Input
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  disabled={!canManageSettings}
                  value={mediaLimitInput}
                  onChange={(e) => setMediaLimitInput(e.target.value)}
                  className={`${ADMIN_FIELD} font-mono tabular-nums`}
                />
              </AdminField>

              {canManageSettings && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy('save-media-limit') || !isOnline}
                    onClick={() => void handleSaveMediaLimit(5)}
                    className={ADMIN_ROW_NEUTRAL}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset to 5 MB</span>
                  </button>
                  {mediaDirty && (
                    <Button type="button" variant="ghost" size="sm" onClick={resetMediaLimit}>
                      Discard
                    </Button>
                  )}
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!mediaDirty || isBusy('save-media-limit') || !isOnline}
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{isBusy('save-media-limit') ? 'Saving…' : 'Save limit'}</span>
                  </Button>
                </div>
              )}
            </form>
          </AdminSection>
        </div>
      )}
    </AdminLayout>
  );
};
