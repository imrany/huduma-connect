import {Link, useNavigate} from '@tanstack/react-router';
import {KeyRound, Shield, ShieldCheck, User, UserPlus} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_FIELD,
  ADMIN_FOCUS_RING,
  ADMIN_ROW_NEUTRAL,
  AdminField,
  AdminSettingsSection,
} from '../components/AdminUiPrimitives.tsx';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Select} from '../components/ui/input.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  ADMIN_ROLE_LABELS,
  permissionsMatchPreset,
  useAdminActions,
  useAdminGuard,
  useAdminOverviewQuery,
  useAdminRefresh,
} from '../lib/adminHelpers.ts';
import {api, type UserRole} from '../lib/api.ts';
import {validateKenyanNationalId} from '../lib/nationalId.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {
  DEFAULT_MANAGER_PERMISSIONS,
  MANAGER_PERMISSION_ITEMS,
  MANAGER_PERMISSION_PRESETS,
  countGrantedRights,
  type ManagerPermissions,
} from '../lib/permissions.ts';

export const AdminUserCreatePage: React.FC = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const {ready, isOnline, isAdminAccount} = useAdminGuard('canManageUsers');
  const {data} = useAdminOverviewQuery(ready);
  const refreshAll = useAdminRefresh();
  const {isBusy, runAction, checkPhone} = useAdminActions();

  const approvedDepts = useMemo(
    () => (data?.departments || []).filter((d) => !d.isGeneral && d.isApproved !== false),
    [data?.departments],
  );

  const [role, setRole] = useState<UserRole>('department');
  const [departmentId, setDepartmentId] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [location, setLocation] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [managerPermissions, setManagerPermissions] = useState<ManagerPermissions>({
    ...DEFAULT_MANAGER_PERMISSIONS,
  });

  if (!ready) return null;

  const centreLoc = (data?.branding?.centerLocation || '').trim();
  const locationLocked = role !== 'citizen' && Boolean(centreLoc);
  const effectiveLocation = locationLocked ? centreLoc : location;
  const effectiveDeptId = departmentId || (approvedDepts[0] ? String(approvedDepts[0].id) : '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const strength = evaluatePasswordStrength(password);
    if (!strength.valid) {
      toast.warning(strength.error || 'Choose a stronger password.', {title: 'Weak password'});
      return;
    }
    if (password !== confirmPassword) {
      toast.warning('Passwords do not match.', {title: 'Password mismatch'});
      return;
    }

    const cleanPasscode = passcode.trim();
    if (cleanPasscode && (cleanPasscode.length < 4 || cleanPasscode.length > 12)) {
      toast.warning('Quick-login passcode must be between 4 and 12 characters or digits.', {
        title: 'Invalid passcode',
      });
      return;
    }

    const validatedPhone = checkPhone(phone);
    if (validatedPhone === null) return;

    let normalizedId = nationalId.trim();
    if (normalizedId) {
      const idCheck = validateKenyanNationalId(normalizedId);
      if (!idCheck.valid) {
        toast.warning(
          idCheck.error ||
            'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits).',
        );
        return;
      }
      normalizedId = idCheck.normalized;
    }

    if (role === 'department' && !Number(effectiveDeptId)) {
      toast.warning('Select a department desk for this officer account.');
      return;
    }

    const ok = await runAction(
      'create-user',
      async () => {
        await api.createUser({
          name: name.trim(),
          email: email.trim(),
          phone: validatedPhone,
          nationalId: normalizedId,
          location: effectiveLocation.trim(),
          password,
          ...(cleanPasscode ? {passcode: cleanPasscode} : {}),
          role,
          departmentId: role === 'department' ? Number(effectiveDeptId) : null,
          ...(isAdminAccount && role === 'manager' ? {permissions: managerPermissions} : {}),
        });
        await refreshAll();
        return `Created ${ADMIN_ROLE_LABELS[role] || role} account for ${name.trim()}.`;
      },
      'Failed to create user',
    );

    if (ok) {
      void navigate({to: '/admin/users'});
    }
  };

  return (
    <AdminLayout
      title="Create account"
      description="Provision a new citizen, department officer, centre manager, or administrator account."
      breadcrumbs={[
        {label: 'Members & Compliance'},
        {label: 'Users directory', to: '/admin/users'},
        {label: 'Create account'},
      ]}
      maxWidthClassName="max-w-4xl"
      actions={
        <Link to="/admin/users" className={ADMIN_ROW_NEUTRAL}>
          Cancel
        </Link>
      }
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="divide-y divide-neutral-200 border-t border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800"
      >
        <AdminSettingsSection
          id="create-role"
          icon={<Shield className="h-4 w-4" />}
          title="Role & placement"
          description="Choose account access level and department desk assignment if applicable."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <AdminField label="Role">
              <Select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className={ADMIN_FIELD}
              >
                <option value="department">Department officer</option>
                {isAdminAccount && <option value="manager">Centre manager</option>}
                {isAdminAccount && <option value="admin">Administrator</option>}
                <option value="citizen">Citizen</option>
              </Select>
            </AdminField>

            {role === 'department' && (
              <AdminField label="Department desk">
                <Select
                  required
                  value={effectiveDeptId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className={ADMIN_FIELD}
                >
                  <option value="">Select department…</option>
                  {approvedDepts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.shortCode})
                    </option>
                  ))}
                </Select>
              </AdminField>
            )}
          </div>
        </AdminSettingsSection>

        <AdminSettingsSection
          id="create-identity"
          icon={<User className="h-4 w-4" />}
          title="Identity & contact"
          description="Account holder details used for identification and notifications."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <AdminField label="Full name">
              <Input
                required
                placeholder="Jane Wanjiku"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={ADMIN_FIELD}
              />
            </AdminField>
            <AdminField label="Email address">
              <Input
                type="email"
                required
                placeholder="officer@huduma.go.ke"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={ADMIN_FIELD}
              />
            </AdminField>
            <AdminField label="Phone number">
              <Input
                type="tel"
                placeholder="+254 712 345 678"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={ADMIN_FIELD}
              />
            </AdminField>
            <AdminField label="National ID / Maisha Namba">
              <Input
                placeholder="12345678 (7–9 digits)"
                value={nationalId}
                onChange={(e) => setNationalId(e.target.value)}
                className={`${ADMIN_FIELD} font-mono`}
              />
            </AdminField>
            <AdminField
              label={role === 'citizen' ? 'County / residence' : 'Huduma Centre branch'}
              hint={
                locationLocked
                  ? 'Locked to the configured Huduma Centre location.'
                  : undefined
              }
              className="sm:col-span-2"
            >
              <Input
                readOnly={locationLocked}
                placeholder="e.g. Nairobi, Mombasa, Kisumu"
                value={effectiveLocation}
                onChange={(e) => setLocation(e.target.value)}
                className={`${ADMIN_FIELD} ${locationLocked ? 'cursor-not-allowed bg-neutral-100 text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400' : ''}`}
              />
            </AdminField>
          </div>
        </AdminSettingsSection>

        <AdminSettingsSection
          id="create-credentials"
          icon={<KeyRound className="h-4 w-4" />}
          title="Sign-in credentials"
          description="Set an initial strong password and an optional quick-login passcode."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <AdminField label="Password">
              <Input
                type="password"
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={ADMIN_FIELD}
              />
            </AdminField>
            <AdminField label="Confirm password">
              <Input
                type="password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={ADMIN_FIELD}
              />
            </AdminField>

            <div className="sm:col-span-2">
              <PasswordStrengthHints password={password} confirmPassword={confirmPassword} />
            </div>

            <AdminField
              label="Quick-login passcode (optional)"
              hint="4–12 characters or digits for fast station sign-in."
              className="sm:col-span-2"
            >
              <Input
                type="password"
                minLength={4}
                maxLength={12}
                autoComplete="off"
                placeholder="Optional 4–12 digit/character passcode"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                className={`${ADMIN_FIELD} font-mono sm:max-w-xs`}
              />
            </AdminField>
          </div>
        </AdminSettingsSection>

        {isAdminAccount && role === 'manager' && (
          <AdminSettingsSection
            id="create-rights"
            icon={<ShieldCheck className="h-4 w-4" />}
            title="Manager rights"
            description="Choose which admin console capabilities this manager can access."
            actions={
              <span className="font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-400">
                {countGrantedRights(managerPermissions)} of {MANAGER_PERMISSION_ITEMS.length} enabled
              </span>
            }
          >
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {MANAGER_PERMISSION_PRESETS.map((preset) => {
                  const active = permissionsMatchPreset(managerPermissions, preset.permissions);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setManagerPermissions({...preset.permissions})}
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
                  const checked = Boolean(managerPermissions[item.key]);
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
                          setManagerPermissions((prev) => ({
                            ...prev,
                            [item.key]: e.target.checked,
                          }))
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
          </AdminSettingsSection>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-6">
          <Link to="/admin/users" className={ADMIN_ROW_NEUTRAL}>
            Cancel
          </Link>
          <Button type="submit" size="sm" disabled={isBusy('create-user') || !isOnline}>
            <UserPlus className="h-3.5 w-3.5" />
            <span>{isBusy('create-user') ? 'Creating…' : 'Create account'}</span>
          </Button>
        </div>
      </form>
    </AdminLayout>
  );
};
