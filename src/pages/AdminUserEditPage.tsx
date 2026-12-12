import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useParams} from '@tanstack/react-router';
import {ArrowLeft, CreditCard, Lock, Save, ShieldAlert, ShieldCheck} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {
  ADMIN_FIELD,
  ADMIN_FOCUS_RING,
  AdminEmptyState,
  AdminField,
  AdminSection,
  adminErrorText,
} from '../components/AdminUiPrimitives.tsx';
import {KenyaLocationPicker} from '../components/KenyaLocationPicker.tsx';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Select} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {validateKenyanLocationInput, type LocationSource} from '../data/kenyaLocations.ts';
import {api, type AdminOverviewData, type UserRole} from '../lib/api.ts';
import {validateKenyanNationalId} from '../lib/nationalId.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {
  MANAGER_PERMISSION_ITEMS,
  MANAGER_PERMISSION_PRESETS,
  countGrantedRights,
  hasAdminRight,
  parsePermissions,
  type ManagerPermissionKey,
  type ManagerPermissions,
} from '../lib/permissions.ts';
import {validateKenyanPhone} from '../lib/phone.ts';

type AdminUserRow = AdminOverviewData['users'][number];

type EditUserDraft = {
  id: number;
  name: string;
  email: string;
  phone: string;
  nationalId: string;
  location: string;
  locationSource: LocationSource;
  locationVerificationToken: string | null;
  avatarColor: string;
  avatarUrl: string | null;
  role: UserRole;
  departmentId: string;
  permissions: ManagerPermissions;
  isBlocked: boolean;
  isLocked: boolean;
  lockReason: string;
  unlockAccount: boolean;
  password: string;
  confirmPassword: string;
  passcode: string;
  clearPasscode: boolean;
  revokeSessions: boolean;
};

function permissionsMatchPreset(
  perms: ManagerPermissions,
  preset: ManagerPermissions,
): boolean {
  return (Object.keys(preset) as ManagerPermissionKey[]).every(
    (k) => Boolean(perms[k]) === Boolean(preset[k]),
  );
}

export const AdminUserEditPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {userId} = useParams({strict: false}) as {userId?: string};
  const numericUserId = Number(userId);
  const {user, isAuthLoading, isOnline} = useHuduma();
  const toast = useToast();

  const canManageUsers = hasAdminRight(user, 'canManageUsers');
  const isAdminAccount = user?.role === 'admin';

  const backNav = useGoBack('/admin?tab=users', 'Users', {
    isAuthenticated: Boolean(user),
  });

  const {data, isLoading, error} = useQuery({
    queryKey: ['admin-overview'],
    enabled: Boolean(user && canManageUsers),
    queryFn: () => api.getAdminOverview(),
  });

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (!canManageUsers) {
      toast.warning('You do not have permission to edit user accounts.');
      void navigate({to: '/admin'});
    }
  }, [user, isAuthLoading, canManageUsers, navigate, toast]);

  const approvedDepts = useMemo(
    () => (data?.departments || []).filter((d) => !d.isGeneral && d.isApproved !== false),
    [data?.departments],
  );

  const target: AdminUserRow | undefined = useMemo(
    () => (data?.users || []).find((u) => u.id === numericUserId),
    [data?.users, numericUserId],
  );

  const isTargetPrimaryAdmin = Boolean(target?.isPrimaryAdmin);
  const isSelf = Boolean(target && user && target.id === user.id);
  const requiresFullAdmin = Boolean(
    target && (target.role === 'admin' || target.role === 'manager'),
  );
  const isProtected = Boolean(
    target && (isTargetPrimaryAdmin || isSelf || (!isAdminAccount && requiresFullAdmin)),
  );

  const [draft, setDraft] = useState<EditUserDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [showDeverifyConfirm, setShowDeverifyConfirm] = useState(false);
  const [deverifyReason, setDeverifyReason] = useState('');
  const [deverifying, setDeverifying] = useState(false);

  useEffect(() => {
    if (!target) return;
    const defaultDeptId = target.departmentId
      ? String(target.departmentId)
      : approvedDepts[0]
        ? String(approvedDepts[0].id)
        : '';
    setDraft({
      id: target.id,
      name: target.name,
      email: target.email,
      phone: target.phone || '',
      nationalId: target.nationalId || '',
      location: target.location || data?.branding?.centerLocation?.trim() || '',
      locationSource: target.locationSource || 'self_declared',
      locationVerificationToken: null,
      avatarColor: target.avatarColor,
      avatarUrl: target.avatarUrl ?? null,
      role: target.role,
      departmentId: defaultDeptId,
      permissions: parsePermissions(target.permissions),
      isBlocked: Boolean(target.isBlocked),
      isLocked: Boolean(target.isLocked),
      lockReason: target.lockReason || '',
      unlockAccount: false,
      password: '',
      confirmPassword: '',
      passcode: '',
      clearPasscode: false,
      revokeSessions: false,
    });
  }, [target, approvedDepts, data?.branding?.centerLocation]);

  const patchDraft = (patch: Partial<EditUserDraft>) =>
    setDraft((prev) => (prev ? {...prev, ...patch} : prev));

  const checkPhone = (value: string) => {
    if (!value.trim()) return '';
    const result = validateKenyanPhone(value);
    if (!result.valid) {
      toast.warning(result.error || 'Enter a valid Kenyan phone number.');
      return null;
    }
    return result.normalized;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !canManageUsers || isProtected || saving) return;

    const cleanName = draft.name.trim();
    const cleanEmail = draft.email.trim();
    if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
      toast.warning('Enter a valid full name and email address.');
      return;
    }
    const phone = checkPhone(draft.phone);
    if (phone === null) return;

    let normalizedEditNationalId = draft.nationalId.trim();
    if (normalizedEditNationalId) {
      const idCheck = validateKenyanNationalId(normalizedEditNationalId);
      if (!idCheck.valid) {
        toast.warning(
          idCheck.error ||
            'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits).',
        );
        return;
      }
      normalizedEditNationalId = idCheck.normalized;
    }

    if ((draft.role === 'admin' || draft.role === 'manager') && !isAdminAccount) {
      toast.warning('Only administrators can assign manager or administrator roles.');
      return;
    }
    if (draft.role === 'department' && !Number(draft.departmentId)) {
      toast.warning('Select a department for this department officer.');
      return;
    }

    if (draft.password) {
      const strength = evaluatePasswordStrength(draft.password);
      if (!strength.valid) {
        toast.warning(strength.error || 'Choose a stronger password.', {title: 'Weak password'});
        return;
      }
      if (draft.password !== draft.confirmPassword) {
        toast.warning('New passwords do not match.', {title: 'Password mismatch'});
        return;
      }
    }

    const cleanPasscode = draft.passcode.trim();
    if (cleanPasscode && (cleanPasscode.length < 4 || cleanPasscode.length > 12)) {
      toast.warning('Quick-login passcode must be between 4 and 12 characters or digits.', {
        title: 'Invalid passcode',
      });
      return;
    }

    let locationPayload: {
      location?: string;
      county?: string;
      subCounty?: string;
      locationVerificationToken?: string;
    } = {};
    const locationModified =
      draft.location.trim() !== (target?.location || '').trim() ||
      Boolean(draft.locationVerificationToken);
    if (locationModified || draft.role === 'citizen') {
      const locCheck = validateKenyanLocationInput(
        {location: draft.location},
        {requireSubCounty: draft.role === 'citizen'},
      );
      if (draft.role === 'citizen' && !locCheck.valid) {
        toast.warning(locCheck.error);
        return;
      }
      if (locCheck.valid) {
        locationPayload = {
          location: locCheck.formatted,
          county: locCheck.county,
          subCounty: locCheck.subCounty,
          ...(draft.locationVerificationToken
            ? {locationVerificationToken: draft.locationVerificationToken}
            : {}),
        };
      } else {
        locationPayload = {location: draft.location.trim()};
      }
    }

    setSaving(true);
    try {
      await api.updateUserRole(draft.id, {
        name: cleanName,
        email: cleanEmail,
        phone,
        nationalId: normalizedEditNationalId,
        ...locationPayload,
        role: draft.role,
        departmentId: draft.role === 'department' ? Number(draft.departmentId) : null,
        ...(isAdminAccount && draft.role === 'manager' ? {permissions: draft.permissions} : {}),
        isBlocked: draft.isBlocked,
        ...(draft.unlockAccount ? {unlockAccount: true} : {}),
        ...(draft.password ? {password: draft.password} : {}),
        ...(draft.clearPasscode
          ? {clearPasscode: true}
          : cleanPasscode
            ? {passcode: cleanPasscode}
            : {}),
        ...(draft.revokeSessions ? {revokeSessions: true} : {}),
      });
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['admin-overview']}),
        queryClient.invalidateQueries({queryKey: ['channels']}),
      ]);
      toast.success(`Saved updates for ${cleanName}.`);
      backNav.goBack();
    } catch (err) {
      toast.error(adminErrorText(err, 'Failed to save user changes'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeverifyNationalId = async () => {
    if (!target || !canManageUsers || isProtected || deverifying || !isOnline) return;
    setDeverifying(true);
    try {
      await api.deverifyUserNationalId(target.id, deverifyReason.trim() || undefined);
      setShowDeverifyConfirm(false);
      setDeverifyReason('');
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['admin-overview']}),
        queryClient.invalidateQueries({queryKey: ['channels']}),
      ]);
      toast.info(`De-verified ${target.name}’s National ID. They will be prompted to verify again.`);
    } catch (err) {
      toast.error(adminErrorText(err, 'Failed to de-verify National ID'));
    } finally {
      setDeverifying(false);
    }
  };

  if (isAuthLoading || !user || !canManageUsers) return null;

  return (
    <div className="min-h-screen text-black dark:text-neutral-100">
      <main className="mx-auto max-w-4xl space-y-8 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={backNav.goBack} disabled={saving}>
            <ArrowLeft className="h-4 w-4" />
            <span>{backNav.label}</span>
          </Button>

          <Link
            to="/admin"
            search={{tab: 'users'}}
            className="text-xs font-medium text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white"
          >
            All users directory
          </Link>
        </div>

        {isLoading ? (
          <AdminEmptyState>Loading account details…</AdminEmptyState>
        ) : error || !target ? (
          <div className="space-y-4 rounded-xl border border-neutral-200 p-6 dark:border-neutral-800">
            <h1 className="font-display text-lg font-bold">Account unavailable</h1>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              {error
                ? adminErrorText(error, 'Could not load this user account.')
                : 'This user account could not be found or may have been deleted.'}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={backNav.goBack}>
              Return to Users
            </Button>
          </div>
        ) : isProtected ? (
          <div className="space-y-4 rounded-xl border border-neutral-200 p-6 dark:border-neutral-800">
            <div className="flex items-center gap-3">
              <UserAvatar
                name={target.name}
                color={target.avatarColor}
                src={target.avatarUrl}
                size="sm"
              />
              <div>
                <h1 className="font-display text-lg font-bold text-black dark:text-white">
                  {target.name}
                </h1>
                <p className="text-xs text-neutral-600 dark:text-neutral-400">{target.email}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {isSelf
                  ? 'Manage your own profile, password, and security settings from your Account Settings page.'
                  : isTargetPrimaryAdmin
                    ? 'The primary Centre Administrator account is protected and cannot be modified here.'
                    : 'Only the Centre Administrator can modify manager or administrator accounts.'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={backNav.goBack}>
                Back to Users
              </Button>
              {isSelf && (
                <Button type="button" size="sm" onClick={() => void navigate({to: '/settings'})}>
                  Open my settings
                </Button>
              )}
            </div>
          </div>
        ) : draft ? (
          <form onSubmit={(e) => void handleSave(e)} className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 pb-6 dark:border-neutral-800">
              <div className="flex min-w-0 items-center gap-3.5">
                <UserAvatar
                  name={draft.name || 'User'}
                  color={draft.avatarColor}
                  src={draft.avatarUrl}
                  size="md"
                />
                <div className="min-w-0">
                  <h1 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                    Edit account &amp; rights
                  </h1>
                  <p className="mt-0.5 truncate text-xs text-neutral-600 dark:text-neutral-400">
                    {draft.email}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={saving}
                  onClick={backNav.goBack}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={saving || !isOnline}>
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? 'Saving…' : 'Save changes'}</span>
                </Button>
              </div>
            </div>

            <AdminSection
              title="Profile details"
              description="Update contact information, national identification number, and branch location."
            >
              <div className="grid gap-4 pt-4 sm:grid-cols-2">
                <AdminField label="Full name">
                  <Input
                    required
                    value={draft.name}
                    onChange={(e) => patchDraft({name: e.target.value})}
                    className={ADMIN_FIELD}
                  />
                </AdminField>
                <AdminField label="Email address">
                  <Input
                    type="email"
                    required
                    value={draft.email}
                    onChange={(e) => patchDraft({email: e.target.value})}
                    className={ADMIN_FIELD}
                  />
                </AdminField>
                <AdminField label="Phone number">
                  <Input
                    type="tel"
                    placeholder="+254 7XX XXX XXX"
                    value={draft.phone}
                    onChange={(e) => patchDraft({phone: e.target.value})}
                    className={ADMIN_FIELD}
                  />
                </AdminField>
                <AdminField label="National ID">
                  <Input
                    value={draft.nationalId}
                    onChange={(e) => patchDraft({nationalId: e.target.value})}
                    className={ADMIN_FIELD}
                  />
                </AdminField>
                <AdminField label="County / residence" className="sm:col-span-2">
                  <KenyaLocationPicker
                    compact
                    value={draft.location}
                    locationSource={draft.locationSource}
                    verificationToken={draft.locationVerificationToken}
                    required={draft.role === 'citizen'}
                    showGpsButton={false}
                    idPrefix="admin-user-edit-location"
                    onChange={(next) =>
                      patchDraft({
                        location: next.location,
                        locationSource: next.locationSource,
                        locationVerificationToken: next.verificationToken,
                      })
                    }
                  />
                </AdminField>
              </div>
            </AdminSection>

            <AdminSection
              title="National ID verification"
              description="Review this user's Kenyan National ID verification state or require them to re-verify."
              actions={
                <span
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                    target.nationalIdStatus === 'verified'
                      ? 'bg-emerald-600 text-white'
                      : target.nationalIdStatus === 'pending_review'
                        ? 'bg-amber-600 text-white'
                        : target.nationalIdStatus === 'rejected'
                          ? 'bg-red-600 text-white'
                          : 'bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                  }`}
                >
                  {target.nationalIdStatus === 'verified'
                    ? 'Verified'
                    : target.nationalIdStatus === 'pending_review'
                      ? 'Pending review'
                      : target.nationalIdStatus === 'rejected'
                        ? 'Rejected'
                        : 'Unverified'}
                </span>
              }
            >
              <div className="space-y-3 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-neutral-50/70 p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/50">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 font-semibold text-black dark:text-white">
                      <CreditCard className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" />
                      <span>
                        {target.nationalIdStatus === 'verified'
                          ? 'National ID verified'
                          : target.nationalIdStatus === 'pending_review'
                            ? 'National ID pending review'
                            : target.nationalIdStatus === 'rejected'
                              ? 'Previous National ID check rejected'
                              : 'National ID not yet verified'}
                      </span>
                    </div>
                    <p className="text-neutral-600 dark:text-neutral-400">
                      {target.nationalIdStatus === 'verified'
                        ? `Verified${target.nationalIdVerifiedMethod ? ` via ${target.nationalIdVerifiedMethod.replace(/_/g, ' ')}` : ''}${target.nationalIdVerifiedAt ? ` on ${new Date(target.nationalIdVerifiedAt).toLocaleDateString()}` : ''}. De-verifying removes stored ID photos and prompts the user to verify again.`
                        : target.nationalIdStatus === 'pending_review'
                          ? 'Pending review photos are retained encrypted. De-verifying cancels the review and prompts the user to verify again.'
                          : 'The user will be prompted to complete National ID verification with their physical card photo.'}
                    </p>
                  </div>

                  {(target.nationalIdStatus === 'verified' ||
                    target.nationalIdStatus === 'pending_review') &&
                    !showDeverifyConfirm && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={deverifying || !isOnline}
                        onClick={() => setShowDeverifyConfirm(true)}
                      >
                        <ShieldAlert className="h-3.5 w-3.5 text-red-600" />
                        <span>De-verify National ID</span>
                      </Button>
                    )}
                </div>

                {showDeverifyConfirm &&
                  (target.nationalIdStatus === 'verified' ||
                    target.nationalIdStatus === 'pending_review') && (
                    <div className="space-y-3 rounded-lg border border-red-200 bg-red-50/60 p-3.5 text-xs dark:border-red-900/60 dark:bg-red-950/25">
                      <div className="font-semibold text-red-900 dark:text-red-200">
                        Confirm National ID de-verification for {target.name}
                      </div>
                      <p className="text-red-800 dark:text-red-300">
                        This resets their verification status to unverified, deletes saved ID card photos, and immediately prompts them to verify their National ID again.
                      </p>
                      <AdminField label="Reason (optional)">
                        <Input
                          value={deverifyReason}
                          maxLength={240}
                          onChange={(e) => setDeverifyReason(e.target.value)}
                          placeholder="e.g. Blurry ID document or expired verification"
                          className={ADMIN_FIELD}
                        />
                      </AdminField>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={deverifying}
                          onClick={() => {
                            setShowDeverifyConfirm(false);
                            setDeverifyReason('');
                          }}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={deverifying || !isOnline}
                          onClick={() => void handleDeverifyNationalId()}
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          <span>{deverifying ? 'De-verifying…' : 'Confirm de-verify'}</span>
                        </Button>
                      </div>
                    </div>
                  )}
              </div>
            </AdminSection>

            <AdminSection
              title="Role & account status"
              description="Assign desk placement, centre role, or suspend sign-in access."
            >
              <div className="grid gap-4 pt-4 sm:grid-cols-2">
                <AdminField label="Role">
                  <Select
                    value={draft.role}
                    onChange={(e) => patchDraft({role: e.target.value as UserRole})}
                    className={ADMIN_FIELD}
                  >
                    <option value="citizen">Citizen</option>
                    <option value="department">Department officer</option>
                    {isAdminAccount && <option value="manager">Centre manager</option>}
                    {isAdminAccount && <option value="admin">Administrator</option>}
                  </Select>
                </AdminField>

                {draft.role === 'department' ? (
                  <AdminField label="Assigned department">
                    <Select
                      required
                      value={draft.departmentId}
                      onChange={(e) => patchDraft({departmentId: e.target.value})}
                      className={ADMIN_FIELD}
                    >
                      <option value="">Choose a department</option>
                      {approvedDepts.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.shortCode})
                        </option>
                      ))}
                    </Select>
                  </AdminField>
                ) : (
                  <AdminField label="Account status">
                    <Select
                      value={draft.isBlocked ? 'blocked' : 'active'}
                      onChange={(e) => patchDraft({isBlocked: e.target.value === 'blocked'})}
                      className={ADMIN_FIELD}
                    >
                      <option value="active">Active</option>
                      <option value="blocked">Blocked (sign-in disabled)</option>
                    </Select>
                  </AdminField>
                )}

                {draft.role === 'department' && (
                  <AdminField label="Account status" className="sm:col-span-2">
                    <Select
                      value={draft.isBlocked ? 'blocked' : 'active'}
                      onChange={(e) => patchDraft({isBlocked: e.target.value === 'blocked'})}
                      className={ADMIN_FIELD}
                    >
                      <option value="active">Active</option>
                      <option value="blocked">Blocked (sign-in disabled)</option>
                    </Select>
                  </AdminField>
                )}
              </div>
            </AdminSection>

            {isAdminAccount && draft.role === 'manager' && (
              <AdminSection
                title="Manager rights"
                description="Grant or revoke specific operational capabilities for this manager."
                actions={
                  <span className="font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-400">
                    {countGrantedRights(draft.permissions)} of {MANAGER_PERMISSION_ITEMS.length} enabled
                  </span>
                }
              >
                <div className="space-y-4 pt-4">
                  <div className="flex flex-wrap gap-2">
                    {MANAGER_PERMISSION_PRESETS.map((preset) => {
                      const active = permissionsMatchPreset(draft.permissions, preset.permissions);
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => patchDraft({permissions: {...preset.permissions}})}
                          className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition ${ADMIN_FOCUS_RING} ${
                            active
                              ? 'border-red-600 bg-red-600 text-white'
                              : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {MANAGER_PERMISSION_ITEMS.map((item) => {
                      const checked = Boolean(draft.permissions[item.key]);
                      return (
                        <label
                          key={item.key}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs transition ${
                            checked
                              ? 'border-red-300 bg-red-50/40 dark:border-red-900/60 dark:bg-red-950/20'
                              : 'border-neutral-200 bg-white hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              patchDraft({
                                permissions: {
                                  ...draft.permissions,
                                  [item.key]: e.target.checked,
                                },
                              })
                            }
                            className="mt-0.5 h-4 w-4 rounded border-neutral-300 accent-red-600"
                          />
                          <span className="min-w-0">
                            <span className="block font-semibold text-black dark:text-white">
                              {item.label}
                            </span>
                            <span className="mt-0.5 block text-neutral-600 dark:text-neutral-400">
                              {item.description}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </AdminSection>
            )}

            <AdminSection
              title="Security & sessions"
              description="Reset credentials, quick-login passcode, lock state, or active browser sessions."
            >
              <div className="grid gap-4 pt-4 sm:grid-cols-2">
                <AdminField
                  label="Reset password (optional)"
                  hint="Leave blank to keep the current password."
                >
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={draft.password}
                    onChange={(e) => patchDraft({password: e.target.value})}
                    className={ADMIN_FIELD}
                  />
                </AdminField>
                <AdminField label="Confirm new password">
                  <Input
                    type="password"
                    autoComplete="new-password"
                    disabled={!draft.password}
                    value={draft.confirmPassword}
                    onChange={(e) => patchDraft({confirmPassword: e.target.value})}
                    className={ADMIN_FIELD}
                  />
                </AdminField>

                {draft.password && (
                  <div className="sm:col-span-2">
                    <PasswordStrengthHints
                      password={draft.password}
                      confirmPassword={draft.confirmPassword}
                    />
                  </div>
                )}

                <AdminField
                  label="New quick-login passcode (optional)"
                  hint="4–12 characters or digits."
                >
                  <Input
                    type="password"
                    minLength={4}
                    maxLength={12}
                    autoComplete="off"
                    disabled={draft.clearPasscode}
                    placeholder="Leave blank to keep unchanged"
                    value={draft.passcode}
                    onChange={(e) => patchDraft({passcode: e.target.value})}
                    className={`${ADMIN_FIELD} font-mono`}
                  />
                </AdminField>

                <div className="space-y-2.5 self-end pb-1">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                    <input
                      type="checkbox"
                      checked={draft.clearPasscode}
                      onChange={(e) =>
                        patchDraft({
                          clearPasscode: e.target.checked,
                          ...(e.target.checked ? {passcode: ''} : {}),
                        })
                      }
                      className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                    />
                    <span>Clear quick-login passcode</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                    <input
                      type="checkbox"
                      checked={draft.revokeSessions}
                      onChange={(e) => patchDraft({revokeSessions: e.target.checked})}
                      className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                    />
                    <span>Sign out all active sessions on save</span>
                  </label>
                </div>

                {draft.isLocked && (
                  <div className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/30">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      <span>This account is currently locked</span>
                    </div>
                    {draft.lockReason && (
                      <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                        Reason: {draft.lockReason}
                      </p>
                    )}
                    <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs font-medium text-amber-900 dark:text-amber-200">
                      <input
                        type="checkbox"
                        checked={draft.unlockAccount}
                        onChange={(e) => patchDraft({unlockAccount: e.target.checked})}
                        className="h-4 w-4 rounded border-amber-400 accent-red-600"
                      />
                      <span>Unlock account and clear failed sign-in attempts on save</span>
                    </label>
                  </div>
                )}
              </div>
            </AdminSection>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-200 pt-5 dark:border-neutral-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={saving}
                onClick={backNav.goBack}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving || !isOnline}>
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving…' : 'Save changes'}</span>
              </Button>
            </div>
          </form>
        ) : null}
      </main>
    </div>
  );
};
