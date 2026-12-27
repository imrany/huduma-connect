import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {
  Building2,
  ExternalLink,
  Film,
  MessageCircle,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_FIELD,
  ADMIN_ROW_DANGER,
  ADMIN_ROW_NEUTRAL,
  AdminEmptyState,
  AdminField,
  AdminSettingsSection,
} from '../components/AdminUiPrimitives.tsx';
import {AdminUnsavedDialog} from '../components/AdminUnsavedDialog.tsx';
import {HudumaCentreSelect} from '../components/HudumaCentreSelect.tsx';
import {CentreLogo} from '../components/HudumaLogo.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Textarea} from '../components/ui/input.tsx';
import {SkeletonFormSections} from '../components/ui/skeleton.tsx';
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

export const AdminSettingsCentrePage: React.FC = () => {
  const toast = useToast();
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

  // Private messaging policy state (disabled by default)
  const [citizenDmEnabled, setCitizenDmEnabled] = useState(false);
  const [dmPolicyInitialized, setDmPolicyInitialized] = useState(false);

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
    if (!adminConfigQuery.data || dmPolicyInitialized) return;
    setCitizenDmEnabled(adminConfigQuery.data.citizenToCitizenDmEnabled === true);
    setDmPolicyInitialized(true);
  }, [adminConfigQuery.data, dmPolicyInitialized]);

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

  const dmPolicyDirty = useMemo(() => {
    if (!adminConfigQuery.data || !dmPolicyInitialized) return false;
    return citizenDmEnabled !== (adminConfigQuery.data.citizenToCitizenDmEnabled === true);
  }, [adminConfigQuery.data, dmPolicyInitialized, citizenDmEnabled]);

  const unsavedSections = useMemo(() => {
    const out: string[] = [];
    if (profileDirty) out.push('Centre public profile');
    if (themeDirty) out.push('Theme & appearance');
    if (signupDirty) out.push('Department sign-up policy');
    if (mediaDirty) out.push('Chat media upload limit');
    if (dmPolicyDirty) out.push('Private messaging policy');
    return out;
  }, [profileDirty, themeDirty, signupDirty, mediaDirty, dmPolicyDirty]);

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

  const resetDmPolicy = () => {
    if (!adminConfigQuery.data) return;
    setCitizenDmEnabled(adminConfigQuery.data.citizenToCitizenDmEnabled === true);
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

  const handleSaveDmPolicy = async (): Promise<boolean> => {
    if (!canManageSettings) return false;
    return runAction(
      'save-dm-policy',
      async () => {
        await api.updateAdminConfig({citizenToCitizenDmEnabled: citizenDmEnabled});
        await refreshAll();
        return citizenDmEnabled
          ? 'Enabled private direct messages across the workspace.'
          : 'Disabled private direct messages and hid Private chats across the workspace.';
      },
      'Failed to update private messaging policy',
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
          resetDmPolicy();
        }}
        onSaveAll={async () => {
          if (profileDirty && !(await handleSaveProfile())) return false;
          if (themeDirty && !(await handleSaveTheme())) return false;
          if (signupDirty && !(await handleSaveSignup())) return false;
          if (mediaDirty && !(await handleSaveMediaLimit())) return false;
          if (dmPolicyDirty && !(await handleSaveDmPolicy())) return false;
          return true;
        }}
      />

      {!data && isLoading ? (
        <SkeletonFormSections
          sections={4}
          fieldsPerSection={3}
          label="Loading centre configuration"
          className="border-t border-neutral-200 dark:border-neutral-800"
        />
      ) : (
        <div className="divide-y divide-neutral-200 border-t border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {/* Centre public profile & emblem */}
          <AdminSettingsSection
            id="centre-profile"
            icon={<Building2 className="h-4 w-4" />}
            title="Centre profile & emblem"
            description="Shown on the public centre landing page, QR posters, and verification notices."
          >
            <div className="flex flex-wrap items-center gap-4">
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
              className="space-y-4 border-t border-neutral-100 pt-6 dark:border-neutral-800"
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
                    <Input
                      readOnly
                      value={centerLocation}
                      className={`${ADMIN_FIELD} cursor-not-allowed bg-neutral-100 text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400`}
                    />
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
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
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
          </AdminSettingsSection>

          {/* Theme & appearance */}
          <AdminSettingsSection
            id="centre-appearance"
            icon={<Palette className="h-4 w-4" />}
            title="Theme & appearance"
            description="Set the default light or dark color theme policy for citizens and officers."
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveTheme();
              }}
              className="space-y-4"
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
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition ${
                        selected
                          ? 'border-red-600 bg-red-50/50 dark:border-red-500 dark:bg-red-950/25'
                          : 'border-neutral-200 bg-white/60 hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900/60 dark:hover:border-neutral-600'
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
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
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
          </AdminSettingsSection>

          {/* Department desk sign-up policy */}
          <AdminSettingsSection
            id="desk-signup-policy"
            icon={<ShieldCheck className="h-4 w-4" />}
            title="Desk sign-up policy"
            description="Control how agencies can self-register a new desk from the public registration page."
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveSignup();
              }}
              className="space-y-4"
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
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition ${
                        selected
                          ? 'border-red-600 bg-red-50/50 dark:border-red-500 dark:bg-red-950/25'
                          : 'border-neutral-200 bg-white/60 hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900/60 dark:hover:border-neutral-600'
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
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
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
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-200/80 bg-neutral-50/70 px-3 py-2.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/50">
                <span className="text-neutral-600 dark:text-neutral-400">
                  Citizen &amp; officer sign-up ID card verification:{' '}
                  <strong className="text-black dark:text-white">
                    {adminConfigQuery.data?.enforceSignupIdVerification !== false
                      ? 'Enforced (ID captured automatically)'
                      : 'Optional (manual entry allowed)'}
                  </strong>
                </span>
                <Link
                  to="/admin/settings/privacy"
                  className="font-semibold text-red-600 hover:underline dark:text-red-400"
                >
                  Configure in Biometrics &amp; DPA
                </Link>
              </div>
            </form>
          </AdminSettingsSection>

          {/* Chat media upload limit */}
          <AdminSettingsSection
            id="media-limit"
            icon={<Film className="h-4 w-4" />}
            title="Chat media upload limit"
            description="Maximum file size allowed per attachment in public rooms and service desk threads (1–100 MB)."
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveMediaLimit();
              }}
              className="flex flex-wrap items-end justify-between gap-4"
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
          </AdminSettingsSection>

          {/* Private messaging policy */}
          <AdminSettingsSection
            id="dm-policy"
            icon={<MessageCircle className="h-4 w-4" />}
            title="Private messaging policy"
            description="Control whether 1-to-1 private chats are available across the workspace."
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveDmPolicy();
              }}
              className="space-y-3"
            >
              <label
                className={`flex items-start gap-2.5 rounded-xl border border-neutral-200 bg-white/60 p-3.5 text-xs transition dark:border-neutral-800 dark:bg-neutral-900/60 ${
                  canManageSettings
                    ? 'cursor-pointer hover:border-neutral-400 dark:hover:border-neutral-600'
                    : 'cursor-not-allowed opacity-70'
                }`}
              >
                <input
                  type="checkbox"
                  checked={citizenDmEnabled}
                  disabled={!canManageSettings}
                  onChange={(e) => setCitizenDmEnabled(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-neutral-300 accent-red-600"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-black dark:text-white">
                      Allow citizen-to-citizen direct messages
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${
                        citizenDmEnabled
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-neutral-500 dark:text-neutral-400'
                      }`}
                    >
                      {citizenDmEnabled ? 'Enabled' : 'Disabled (default)'}
                    </span>
                  </div>
                  <p className="mt-1 text-neutral-500 dark:text-neutral-400">
                    Disabled by default to prevent unsolicited messages and impersonation between
                    visitors. When turned off, the Private chats section and quick-message actions
                    are hidden across the app and direct-message pages are disabled, while
                    #chatrooms and private 1-to-1 department service desks stay active. Re-enabling
                    this option restores Private chats and any previous conversations.
                  </p>
                </div>
              </label>

              {canManageSettings && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {dmPolicyDirty && (
                    <Button type="button" variant="ghost" size="sm" onClick={resetDmPolicy}>
                      Discard
                    </Button>
                  )}
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!dmPolicyDirty || isBusy('save-dm-policy') || !isOnline}
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{isBusy('save-dm-policy') ? 'Saving…' : 'Save policy'}</span>
                  </Button>
                </div>
              )}
            </form>
          </AdminSettingsSection>
        </div>
      )}
    </AdminLayout>
  );
};
