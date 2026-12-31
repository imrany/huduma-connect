import {useNavigate} from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  Lock,
  ScanFace,
  UserCheck,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_FIELD,
  ADMIN_FOCUS_RING,
  ADMIN_ROW_NEUTRAL,
  AdminField,
  adminErrorText,
} from '../components/AdminUiPrimitives.tsx';
import {DepartmentServicesEditor} from '../components/DepartmentServicesEditor.tsx';
import {ImagePickerDropzone} from '../components/ImagePickerDropzone.tsx';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {NumberedTitle, StepProgressHeader} from '../components/StepProgressHeader.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {Input, Textarea} from '../components/ui/input.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  ADMIN_ROLE_LABELS,
  DEFAULT_CENTRE_HOURS,
  readSessionJson,
  useAdminActions,
  useAdminGuard,
  useAdminOverviewQuery,
  useAdminRefresh,
} from '../lib/adminHelpers.ts';
import {api, type LookupUserCandidate, type UserRole} from '../lib/api.ts';
import {FAST_TRANSITION} from '../lib/motion.ts';
import {validateKenyanNationalId} from '../lib/nationalId.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {validateKenyanSupportPhone} from '../lib/phone.ts';
import {deriveDepartmentShortCode} from '../lib/shortCode.ts';
import {usePasswordVisibility, usePersistedInput} from '../lib/usePersistedInput.ts';

const EMPTY_DEPT = {
  name: '',
  shortCode: '',
  description: '',
  companyEmail: '',
  companyPhone: '',
  officeLocation: '',
  counterNumber: '',
  floorWing: '',
  serviceHours: '',
  servicesOffered: '',
  rules: '',
  accentColor: '#059669',
  requiresFaceVerification: false,
};

const EMPTY_DEPT_MANAGER_NEW = {
  name: '',
  email: '',
  phone: '',
  nationalId: '',
  password: '',
  confirmPassword: '',
};

const DeptStepHeader: React.FC<{
  n: string;
  title: string;
  description: React.ReactNode;
  step: 1 | 2 | 3;
  onGo?: (step: 1 | 2 | 3) => void;
}> = ({n, title, description, step, onGo}) => (
  <StepProgressHeader
    headingAs="h3"
    headingClassName="font-display text-lg font-bold text-black dark:text-white"
    descriptionClassName="mt-1 text-xs text-neutral-600 dark:text-neutral-400"
    navClassName="flex shrink-0 items-center gap-1.5 pt-2"
    dotFocusRingClassName={ADMIN_FOCUS_RING}
    progressLabel="Add department progress"
    title={<NumberedTitle n={n}>{title}</NumberedTitle>}
    description={description}
    step={step}
    total={3}
    onGo={onGo ? (s) => onGo(s as 1 | 2 | 3) : undefined}
  />
);

export const AdminDepartmentCreatePage: React.FC = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const {ready, isOnline} = useAdminGuard('canManageDepartments');
  const {data} = useAdminOverviewQuery(ready);
  const refreshAll = useAdminRefresh();
  const {checkPhone, checkSupportPhone} = useAdminActions();

  const [deptForm, setDeptForm] = useState(() => readSessionJson('admin-add-dept-form', EMPTY_DEPT));
  const [deptCreateStepRaw, setDeptCreateStepRaw] = usePersistedInput('1', {
    storageKey: 'admin-add-dept-step',
    debounceMs: 50,
  });
  const deptCodeTouchedRef = useRef(false);
  const deptNameInputRef = useRef<HTMLInputElement | null>(null);
  const touchedFieldsRef = useRef<Set<string>>(new Set());
  const autoFilledFieldsRef = useRef<Set<string>>(new Set());
  const logoTouchedRef = useRef(false);
  const logoAutoFilledRef = useRef(false);
  const lastLookupQueryRef = useRef('');
  const lookupSeqRef = useRef(0);
  const lookupAbortRef = useRef<AbortController | null>(null);
  const deptLogoRef = useRef<File | null>(null);

  const adminDeptStep1Ready = Boolean(
    deptForm.name.trim() &&
      deptForm.shortCode.trim() &&
      deptForm.shortCode.trim().toUpperCase() !== 'GEN' &&
      deptForm.description.trim(),
  );
  const adminDeptStep2Ready = Boolean(
    adminDeptStep1Ready &&
      (!deptForm.companyEmail.trim() || deptForm.companyEmail.trim().includes('@')) &&
      (!deptForm.companyPhone.trim() || validateKenyanSupportPhone(deptForm.companyPhone).valid),
  );
  const deptCreateStep: 1 | 2 | 3 =
    deptCreateStepRaw === '3' && adminDeptStep2Ready
      ? 3
      : (deptCreateStepRaw === '2' || deptCreateStepRaw === '3') && adminDeptStep1Ready
        ? 2
        : 1;

  const [deptLogo, setDeptLogo] = useState<File | null>(null);
  const [deptLogoPreview, setDeptLogoPreview] = useState<string | null>(null);
  const [deptManagerModeRaw, setDeptManagerModeRaw] = usePersistedInput('existing', {
    storageKey: 'admin-add-dept-mgr-mode',
    debounceMs: 50,
  });
  const deptManagerMode: 'existing' | 'new' = deptManagerModeRaw === 'new' ? 'new' : 'existing';
  const setDeptManagerMode = (m: 'existing' | 'new') => setDeptManagerModeRaw(m);
  const [deptManagerIdentifier, setDeptManagerIdentifier] = usePersistedInput('', {
    storageKey: 'admin-add-dept-mgr-ident',
  });
  const [deptManagerCandidate, setDeptManagerCandidate] = useState<LookupUserCandidate | null>(null);
  const [deptManagerLookupError, setDeptManagerLookupError] = useState('');
  const [deptManagerLookupBusy, setDeptManagerLookupBusy] = useState(false);
  const [deptManagerNew, setDeptManagerNew] = useState(() => ({
    ...EMPTY_DEPT_MANAGER_NEW,
    ...readSessionJson('admin-add-dept-mgr-new', {
      name: '',
      email: '',
      phone: '',
      nationalId: '',
    }),
  }));
  const deptManagerPasswordVis = usePasswordVisibility();
  const deptManagerConfirmVis = usePasswordVisibility();
  const [deptFormError, setDeptFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deptRecoveryNotice, setDeptRecoveryNotice] = useState<{
    deptName: string;
    officerEmail: string;
    codes: string[];
  } | null>(null);
  const [copiedDeptCodes, setCopiedDeptCodes] = useState(false);

  const nonGeneralDepts = useMemo(
    () => (data?.departments || []).filter((d) => !d.isGeneral),
    [data?.departments],
  );
  const allUsers = data?.users || [];
  const eligibleExistingUsers = useMemo(
    () => allUsers.filter((u) => u.role !== 'admin' && !u.isBlocked),
    [allUsers],
  );
  const matchingExistingUsers = useMemo(() => {
    const q = deptManagerIdentifier.trim().toLowerCase();
    const list = q
      ? eligibleExistingUsers.filter((u) =>
          [u.name, u.email, u.phone, u.nationalId].some((v) =>
            v?.toLowerCase().includes(q),
          ),
        )
      : eligibleExistingUsers;
    return list.slice(0, 6);
  }, [eligibleExistingUsers, deptManagerIdentifier]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem('admin-add-dept-form', JSON.stringify(deptForm));
    } catch {
      // ignore
    }
  }, [deptForm]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        'admin-add-dept-mgr-new',
        JSON.stringify({
          name: deptManagerNew.name,
          email: deptManagerNew.email,
          phone: deptManagerNew.phone,
          nationalId: deptManagerNew.nationalId,
        }),
      );
    } catch {
      // ignore
    }
  }, [
    deptManagerNew.name,
    deptManagerNew.email,
    deptManagerNew.phone,
    deptManagerNew.nationalId,
  ]);

  useEffect(() => {
    if (!deptLogo) {
      setDeptLogoPreview(null);
      return;
    }
    const url = URL.createObjectURL(deptLogo);
    setDeptLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [deptLogo]);

  useEffect(() => {
    const configuredLocation = data?.branding?.centerLocation?.trim() || '';
    if (configuredLocation) {
      setDeptForm((prev) =>
        prev.officeLocation === configuredLocation
          ? prev
          : {...prev, officeLocation: configuredLocation},
      );
    }
    if (!deptCodeTouchedRef.current && deptForm.name.trim() && !deptForm.shortCode.trim()) {
      const derived = deriveDepartmentShortCode(deptForm.name);
      if (derived) {
        setDeptForm((prev) => (prev.shortCode.trim() ? prev : {...prev, shortCode: derived}));
      }
    }
  }, [data?.branding?.centerLocation, deptForm.name, deptForm.shortCode]);

  useEffect(() => {
    deptLogoRef.current = deptLogo;
  }, [deptLogo]);

  useEffect(() => {
    return () => {
      lookupAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!ready || !isOnline) return;
    const query = deptForm.name.trim();
    if (query.length < 3 || query.toLowerCase() === lastLookupQueryRef.current) {
      return;
    }

    const timer = window.setTimeout(() => {
      lookupAbortRef.current?.abort();
      const controller = new AbortController();
      lookupAbortRef.current = controller;
      const seq = ++lookupSeqRef.current;
      lastLookupQueryRef.current = query.toLowerCase();

      void (async () => {
        try {
          const hint = await api.getDepartmentDetailsHint(query, controller.signal);
          if (controller.signal.aborted || seq !== lookupSeqRef.current || !hint.found) {
            return;
          }

          setDeptForm((prev) => {
            if (prev.name.trim().toLowerCase() !== query.toLowerCase()) return prev;
            const next = {...prev};
            const canFill = (key: keyof typeof EMPTY_DEPT) => {
              if (touchedFieldsRef.current.has(key)) return false;
              const current = prev[key];
              if (typeof current === 'string' && !current.trim()) return true;
              return autoFilledFieldsRef.current.has(key);
            };

            if (hint.shortCode && !deptCodeTouchedRef.current && hint.shortCode !== 'GEN') {
              next.shortCode = hint.shortCode.slice(0, 6);
              autoFilledFieldsRef.current.add('shortCode');
            }
            if (hint.description && canFill('description')) {
              next.description = hint.description;
              autoFilledFieldsRef.current.add('description');
            }
            if (hint.companyEmail && canFill('companyEmail')) {
              next.companyEmail = hint.companyEmail;
              autoFilledFieldsRef.current.add('companyEmail');
            }
            if (
              hint.companyPhone &&
              validateKenyanSupportPhone(hint.companyPhone).valid &&
              canFill('companyPhone')
            ) {
              next.companyPhone = validateKenyanSupportPhone(hint.companyPhone).normalized;
              autoFilledFieldsRef.current.add('companyPhone');
            }
            if (hint.serviceHours && canFill('serviceHours')) {
              next.serviceHours = hint.serviceHours;
              autoFilledFieldsRef.current.add('serviceHours');
            }
            if (hint.servicesOffered && canFill('servicesOffered')) {
              next.servicesOffered = hint.servicesOffered;
              autoFilledFieldsRef.current.add('servicesOffered');
            }
            if (
              hint.accentColor &&
              /^#[0-9a-fA-F]{6}$/.test(hint.accentColor) &&
              !touchedFieldsRef.current.has('accentColor') &&
              (prev.accentColor === EMPTY_DEPT.accentColor ||
                autoFilledFieldsRef.current.has('accentColor'))
            ) {
              next.accentColor = hint.accentColor;
              autoFilledFieldsRef.current.add('accentColor');
            }
            return next;
          });

          if (
            hint.logoUrl &&
            !logoTouchedRef.current &&
            (!deptLogoRef.current || logoAutoFilledRef.current)
          ) {
            const file = await api.fetchDepartmentAssetFile(hint.logoUrl, controller.signal);
            if (
              file &&
              !controller.signal.aborted &&
              seq === lookupSeqRef.current &&
              !logoTouchedRef.current
            ) {
              logoAutoFilledRef.current = true;
              setDeptLogo(file);
            }
          }
        } catch {
          // stop quietly when unavailable or unmatched
        }
      })();
    }, 700);

    return () => window.clearTimeout(timer);
  }, [ready, isOnline, deptForm.name]);

  useEffect(() => {
    if (ready) {
      deptNameInputRef.current?.focus({preventScroll: true});
    }
  }, [ready]);

  if (!ready) return null;

  const goToDeptCreateStep = (step: 1 | 2 | 3) => {
    setDeptCreateStepRaw(String(step));
    setDeptFormError(null);
  };

  const clearAutoFilledDeptFields = () => {
    lookupAbortRef.current?.abort();
    lookupSeqRef.current += 1;
    lastLookupQueryRef.current = '';

    const keys = Array.from(autoFilledFieldsRef.current);
    if (keys.length > 0) {
      setDeptForm((prev) => {
        const next = {...prev};
        for (const key of keys) {
          if (key === 'name' || key === 'shortCode') continue;
          if (touchedFieldsRef.current.has(key)) continue;
          if (key === 'accentColor') {
            next.accentColor = EMPTY_DEPT.accentColor;
          } else if (key in EMPTY_DEPT) {
            (next as Record<string, unknown>)[key] = '';
          }
        }
        return next;
      });
      autoFilledFieldsRef.current.clear();
    }

    if (logoAutoFilledRef.current && !logoTouchedRef.current) {
      logoAutoFilledRef.current = false;
      setDeptLogo(null);
    }
  };

  const editDept = (patch: Partial<typeof EMPTY_DEPT>) => {
    setDeptFormError(null);
    for (const k of Object.keys(patch)) {
      if (k !== 'name' && k !== 'shortCode') {
        touchedFieldsRef.current.add(k);
        autoFilledFieldsRef.current.delete(k);
      }
    }
    setDeptForm((prev) => ({...prev, ...patch}));
  };

  const selectExistingManager = (u: {
    id: number;
    name: string;
    email: string;
    phone: string;
    nationalId: string;
    role: UserRole;
    departmentId: number | null;
    departmentName?: string | null;
  }) => {
    const deptName =
      u.departmentName ??
      (u.departmentId ? nonGeneralDepts.find((d) => d.id === u.departmentId)?.name ?? null : null);
    setDeptManagerCandidate({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      nationalId: u.nationalId,
      role: u.role,
      departmentId: u.departmentId,
      departmentName: deptName,
    });
    setDeptManagerIdentifier(u.email);
    setDeptManagerLookupError('');
    setDeptFormError(null);
  };

  const resetDeptFormDraft = () => {
    lookupAbortRef.current?.abort();
    lookupSeqRef.current += 1;
    lastLookupQueryRef.current = '';
    deptCodeTouchedRef.current = false;
    touchedFieldsRef.current.clear();
    autoFilledFieldsRef.current.clear();
    logoTouchedRef.current = false;
    logoAutoFilledRef.current = false;
    setDeptForm(EMPTY_DEPT);
    setDeptCreateStepRaw('1');
    setDeptLogo(null);
    setDeptManagerMode(eligibleExistingUsers.length > 0 ? 'existing' : 'new');
    setDeptManagerIdentifier('');
    setDeptManagerCandidate(null);
    setDeptManagerLookupError('');
    setDeptManagerNew(EMPTY_DEPT_MANAGER_NEW);
    setDeptFormError(null);
    try {
      window.sessionStorage.removeItem('admin-add-dept-form');
      window.sessionStorage.removeItem('admin-add-dept-step');
      window.sessionStorage.removeItem('admin-add-dept-mgr-new');
      window.sessionStorage.removeItem('admin-add-dept-mgr-ident');
    } catch {
      // ignore
    }
  };

  const handleLookupDeptManager = async () => {
    const q = deptManagerIdentifier.trim();
    if (!q) {
      setDeptManagerLookupError('Enter a name, email, phone number, or National ID.');
      return;
    }

    const ql = q.toLowerCase();
    const localExact = eligibleExistingUsers.find(
      (u) =>
        u.email.toLowerCase() === ql ||
        u.phone === q ||
        u.nationalId === q ||
        u.name.toLowerCase() === ql,
    );
    if (localExact) {
      selectExistingManager(localExact);
      return;
    }

    setDeptManagerLookupBusy(true);
    setDeptManagerLookupError('');
    setDeptManagerCandidate(null);
    try {
      const res = await api.lookupUser(q);
      if (res.user.role === 'admin') {
        setDeptManagerLookupError('Primary administrators cannot be assigned as desk officers.');
        return;
      }
      selectExistingManager(res.user);
    } catch (err) {
      if (matchingExistingUsers.length === 1) {
        selectExistingManager(matchingExistingUsers[0]);
        return;
      }
      setDeptManagerLookupError(adminErrorText(err, 'No matching active user found.'));
    } finally {
      setDeptManagerLookupBusy(false);
    }
  };

  const handleNextAdminDeptStep = () => {
    setDeptFormError(null);
    const failStep = (msg: string) => {
      setDeptFormError(msg);
      toast.warning(msg);
    };

    if (deptCreateStep === 1) {
      const cleanName = deptForm.name.trim();
      const cleanCode =
        deptForm.shortCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 6) ||
        deriveDepartmentShortCode(cleanName);
      const cleanDesc = deptForm.description.trim();
      if (!cleanName || !cleanCode || !cleanDesc) {
        failStep('Department name, short code, and description are required.');
        return;
      }
      if (cleanCode === 'GEN') {
        failStep('Short code GEN is reserved for the Centre Directory.');
        return;
      }
      goToDeptCreateStep(2);
      return;
    }

    if (deptCreateStep === 2) {
      const cleanCompanyEmail = deptForm.companyEmail.trim();
      if (cleanCompanyEmail && !cleanCompanyEmail.includes('@')) {
        failStep('Enter a valid official department email address.');
        return;
      }
      const phone = checkSupportPhone(deptForm.companyPhone);
      if (phone === null) {
        setDeptFormError(
          'Enter a valid Kenyan phone number or 4-digit support code (or leave blank).',
        );
        return;
      }
      if (phone) {
        editDept({companyPhone: phone});
      }
      goToDeptCreateStep(3);
    }
  };

  const handleCreateDepartment = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (deptCreateStep < 3) {
      handleNextAdminDeptStep();
      return;
    }
    setDeptFormError(null);

    const fail = (msg: string, step?: 1 | 2 | 3) => {
      if (step) setDeptCreateStepRaw(String(step));
      setDeptFormError(msg);
      toast.warning(msg);
    };

    const cleanName = deptForm.name.trim();
    const cleanCode =
      deptForm.shortCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 6) ||
      deriveDepartmentShortCode(cleanName);
    const cleanDesc = deptForm.description.trim();
    if (!cleanName || !cleanCode || !cleanDesc) {
      fail('Department name, short code, and description are required.', 1);
      return;
    }
    if (cleanCode === 'GEN') {
      fail('Short code GEN is reserved for the Centre Directory.', 1);
      return;
    }
    const cleanCompanyEmail = deptForm.companyEmail.trim();
    if (cleanCompanyEmail && !cleanCompanyEmail.includes('@')) {
      fail('Enter a valid official department email address.', 2);
      return;
    }
    const phone = checkSupportPhone(deptForm.companyPhone);
    if (phone === null) {
      setDeptCreateStepRaw('2');
      setDeptFormError(
        'Enter a valid Kenyan phone number or 4-digit support code (or leave blank).',
      );
      return;
    }

    let managerPhoneNormalized = '';
    let resolvedCandidate = deptManagerCandidate;
    if (deptManagerMode === 'existing') {
      if (!resolvedCandidate && matchingExistingUsers.length === 1) {
        resolvedCandidate = matchingExistingUsers[0];
        selectExistingManager(resolvedCandidate);
      }
      if (!resolvedCandidate && !deptManagerIdentifier.trim()) {
        fail('Select an existing user or enter their email, phone, or ID to attach as desk manager.');
        return;
      }
    } else if (deptManagerMode === 'new') {
      if (
        !deptManagerNew.name.trim() ||
        !deptManagerNew.email.trim() ||
        !deptManagerNew.phone.trim() ||
        !deptManagerNew.nationalId.trim()
      ) {
        fail('Fill in all desk manager account fields.');
        return;
      }
      if (!deptManagerNew.email.trim().includes('@')) {
        fail('Enter a valid email address for the desk manager.');
        return;
      }
      const checkedManagerPhone = checkPhone(deptManagerNew.phone);
      if (!checkedManagerPhone) {
        if (checkedManagerPhone === '') {
          fail('Enter the desk manager’s phone number.');
        } else {
          setDeptFormError('Enter a valid Kenyan phone number for the desk manager.');
        }
        return;
      }
      managerPhoneNormalized = checkedManagerPhone;
      const mgrIdCheck = validateKenyanNationalId(deptManagerNew.nationalId);
      if (!mgrIdCheck.valid) {
        fail(
          mgrIdCheck.error ||
            'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits) for the desk manager.',
        );
        return;
      }
      const strength = evaluatePasswordStrength(deptManagerNew.password);
      if (!strength.valid) {
        fail(strength.error || 'Choose a stronger password for the desk manager.');
        return;
      }
      if (deptManagerNew.password !== deptManagerNew.confirmPassword) {
        fail('Desk manager passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('name', cleanName);
      form.append('shortCode', cleanCode);
      form.append('description', cleanDesc);
      form.append('companyEmail', cleanCompanyEmail);
      form.append('companyPhone', phone);
      form.append(
        'officeLocation',
        data?.branding?.centerLocation?.trim() || deptForm.officeLocation.trim() || '',
      );
      form.append('counterNumber', deptForm.counterNumber.trim());
      form.append('floorWing', deptForm.floorWing.trim());
      form.append(
        'serviceHours',
        deptForm.serviceHours.trim() || data?.branding?.serviceHours || '',
      );
      form.append('servicesOffered', deptForm.servicesOffered.trim());
      form.append('rules', deptForm.rules.trim());
      form.append('accentColor', deptForm.accentColor);
      form.append(
        'requiresFaceVerification',
        deptForm.requiresFaceVerification ? 'true' : 'false',
      );
      form.append('managerMode', deptManagerMode);

      if (deptManagerMode === 'existing') {
        if (resolvedCandidate) {
          form.append('managerUserId', String(resolvedCandidate.id));
          form.append('managerIdentifier', resolvedCandidate.email);
        } else {
          form.append('managerIdentifier', deptManagerIdentifier.trim());
        }
      } else if (deptManagerMode === 'new') {
        form.append('managerName', deptManagerNew.name.trim());
        form.append('managerEmail', deptManagerNew.email.trim());
        form.append('managerPhone', managerPhoneNormalized);
        form.append(
          'managerNationalId',
          validateKenyanNationalId(deptManagerNew.nationalId).normalized ||
            deptManagerNew.nationalId.trim(),
        );
        form.append('managerPassword', deptManagerNew.password);
      }
      if (deptLogo) form.append('logo', deptLogo);

      const res = await api.createDepartment(form);
      const createdDeptName = res.department?.name || cleanName;
      const createdOfficerEmail =
        deptManagerMode === 'new' ? deptManagerNew.email.trim() : resolvedCandidate?.email || '';

      resetDeptFormDraft();
      await refreshAll();
      toast.success(`${createdDeptName} service desk created.`);

      if (res.recoveryCodes && res.recoveryCodes.length > 0 && createdOfficerEmail) {
        setCopiedDeptCodes(false);
        setDeptRecoveryNotice({
          deptName: createdDeptName,
          officerEmail: createdOfficerEmail,
          codes: res.recoveryCodes,
        });
      } else {
        void navigate({to: '/admin/departments'});
      }
    } catch (err) {
      const message = adminErrorText(err, 'Failed to create department');
      setDeptFormError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdminLayout
      title="Add service desk"
      description="Create a new government agency desk, public profile, QR poster, and lead officer account."
      breadcrumbs={[
        {label: 'Service desks', to: '/admin/departments'},
        {label: 'New desk'},
      ]}
      maxWidthClassName="max-w-4xl"
    >
      <form
        onSubmit={(e) => void handleCreateDepartment(e)}
        className="border-t border-neutral-200 pt-5 dark:border-neutral-800"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
          <span>Step {deptCreateStep} of 3</span>
          <button
            type="button"
            onClick={resetDeptFormDraft}
            className="font-medium text-neutral-600 transition hover:text-black dark:text-neutral-400 dark:hover:text-white"
          >
            Reset draft
          </button>
        </div>

        <AnimatePresence mode="wait">
          {deptCreateStep === 1 && (
            <motion.div
              key="admin-dept-step-1"
              initial={{opacity: 0, x: 10}}
              animate={{opacity: 1, x: 0}}
              exit={{opacity: 0, x: -10}}
              transition={FAST_TRANSITION}
              className="space-y-5"
            >
              <DeptStepHeader
                n="01"
                title="Department identity"
                description="Set which agency this room represents. Creating it opens the live desk, public page, and QR poster immediately."
                step={1}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <AdminField label="Department / company name *">
                  <Input
                    ref={deptNameInputRef}
                    required
                    placeholder="e.g. Kenya Revenue Authority"
                    value={deptForm.name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      if (nextName.trim().toLowerCase() !== deptForm.name.trim().toLowerCase()) {
                        clearAutoFilledDeptFields();
                      }
                      const patch: Partial<typeof EMPTY_DEPT> = {name: nextName};
                      if (!deptCodeTouchedRef.current || !deptForm.shortCode.trim()) {
                        patch.shortCode = deriveDepartmentShortCode(nextName);
                      }
                      editDept(patch);
                    }}
                    className={ADMIN_FIELD}
                  />
                </AdminField>

                <div className="grid grid-cols-3 gap-2">
                  <AdminField
                    label={
                      deptForm.shortCode &&
                      deptForm.shortCode === deriveDepartmentShortCode(deptForm.name)
                        ? 'Short code * (Auto)'
                        : 'Short code *'
                    }
                    className="col-span-2"
                  >
                    <Input
                      required
                      maxLength={6}
                      placeholder="KRA"
                      value={deptForm.shortCode}
                      onChange={(e) => {
                        const nextCode = e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9-]/g, '')
                          .slice(0, 6);
                        deptCodeTouchedRef.current =
                          Boolean(nextCode) &&
                          nextCode !== deriveDepartmentShortCode(deptForm.name);
                        editDept({shortCode: nextCode});
                      }}
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                  <AdminField label="Accent">
                    <input
                      type="color"
                      value={deptForm.accentColor}
                      onChange={(e) => editDept({accentColor: e.target.value})}
                      className="h-10 w-full cursor-pointer rounded-lg border border-neutral-300 bg-white p-1 dark:border-neutral-700 dark:bg-neutral-900"
                    />
                  </AdminField>
                </div>

                <AdminField label="Services description *" className="sm:col-span-2">
                  <Input
                    required
                    placeholder="Describe the citizen services handled in this room"
                    value={deptForm.description}
                    onChange={(e) => editDept({description: e.target.value})}
                    className={ADMIN_FIELD}
                  />
                </AdminField>

                <ImagePickerDropzone
                  className="sm:col-span-2"
                  label="Department / company logo (optional)"
                  file={deptLogo}
                  previewUrl={deptLogoPreview}
                  previewAlt="Selected department logo"
                  emptyTitle="Upload official department logo (optional)"
                  emptyDescription="Drag & drop an image, paste, or click to browse (PNG, JPG, WEBP, SVG, ICO under 5 MB)."
                  filledDescription="Click, paste, or drag & drop a new image to replace."
                  onSelectFile={(file) => {
                    logoTouchedRef.current = true;
                    logoAutoFilledRef.current = false;
                    setDeptFormError(null);
                    setDeptLogo(file);
                  }}
                  onRemove={() => {
                    logoTouchedRef.current = true;
                    logoAutoFilledRef.current = false;
                    setDeptLogo(null);
                  }}
                  onError={(msg) => {
                    setDeptFormError(msg);
                    toast.warning(msg);
                  }}
                />
              </div>

              {deptFormError && (
                <div
                  role="alert"
                  className="rounded-lg bg-red-50/80 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300"
                >
                  {deptFormError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => void navigate({to: '/admin/departments'})}
                  className={ADMIN_ROW_NEUTRAL}
                >
                  Cancel
                </button>
                <Button type="button" onClick={handleNextAdminDeptStep}>
                  <span>Continue to contact &amp; counter</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </motion.div>
          )}

          {deptCreateStep === 2 && (
            <motion.div
              key="admin-dept-step-2"
              initial={{opacity: 0, x: 10}}
              animate={{opacity: 1, x: 0}}
              exit={{opacity: 0, x: -10}}
              transition={FAST_TRANSITION}
              className="space-y-5"
            >
              <DeptStepHeader
                n="02"
                title="Contact & counter"
                description={`How citizens and the centre reach ${deptForm.name.trim() || 'this desk'}, where to find it, and room guidelines.`}
                step={2}
                onGo={goToDeptCreateStep}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <AdminField label="Official department email (optional)">
                  <Input
                    type="email"
                    placeholder="desk@agency.go.ke"
                    value={deptForm.companyEmail}
                    onChange={(e) => editDept({companyEmail: e.target.value})}
                    className={ADMIN_FIELD}
                  />
                </AdminField>
                <AdminField label="Department phone line (optional)">
                  <Input
                    type="tel"
                    placeholder="+254 712 345 678 or 1919"
                    value={deptForm.companyPhone}
                    onChange={(e) => editDept({companyPhone: e.target.value})}
                    className={ADMIN_FIELD}
                  />
                </AdminField>

                {data?.branding?.centerLocation ? (
                  <div className="sm:col-span-2">
                    <div className="mb-1 flex items-center justify-between text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      <label htmlFor="admin-dept-office-location">Huduma Centre location</label>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                        <Lock className="h-3 w-3" aria-hidden />
                        <span>Auto-filled</span>
                      </span>
                    </div>
                    <input
                      id="admin-dept-office-location"
                      type="text"
                      readOnly
                      value={data.branding.centerLocation}
                      className="w-full cursor-not-allowed rounded-lg border border-neutral-200 bg-neutral-100 px-3 py-2 text-sm font-medium text-neutral-700 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                    />
                  </div>
                ) : (
                  <AdminField label="Huduma Centre location (optional)" className="sm:col-span-2">
                    <Input
                      placeholder="Main Huduma Centre"
                      value={deptForm.officeLocation}
                      onChange={(e) => editDept({officeLocation: e.target.value})}
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                )}

                <AdminField label="Counter number (optional)">
                  <Input
                    placeholder="e.g. Counter 14"
                    value={deptForm.counterNumber}
                    onChange={(e) => editDept({counterNumber: e.target.value})}
                    className={ADMIN_FIELD}
                  />
                </AdminField>
                <AdminField label="Floor / wing (optional)">
                  <Input
                    placeholder="e.g. Ground floor, East wing"
                    value={deptForm.floorWing}
                    onChange={(e) => editDept({floorWing: e.target.value})}
                    className={ADMIN_FIELD}
                  />
                </AdminField>
                <AdminField label="Service hours (optional)">
                  <Input
                    placeholder={data?.branding?.serviceHours || DEFAULT_CENTRE_HOURS}
                    value={deptForm.serviceHours}
                    onChange={(e) => editDept({serviceHours: e.target.value})}
                    className={ADMIN_FIELD}
                  />
                </AdminField>
                <DepartmentServicesEditor
                  className="sm:col-span-2 border-t border-neutral-200 pt-4 dark:border-neutral-800"
                  value={deptForm.servicesOffered}
                  onChange={(next) => editDept({servicesOffered: next})}
                  accentColor={deptForm.accentColor}
                  autoFilled={autoFilledFieldsRef.current.has('servicesOffered')}
                  label="Services offered at this Huduma Centre (optional)"
                  description="List each service citizens can access at this desk. Press Enter after each item, or paste a comma-separated list."
                  placeholder="e.g. PIN registration, Tax compliance, Returns"
                />
                <AdminField label="Room rules (optional)" className="sm:col-span-2">
                  <Textarea
                    rows={2}
                    placeholder="Guidelines citizens see when viewing this room's rules & description"
                    value={deptForm.rules}
                    onChange={(e) => editDept({rules: e.target.value})}
                    className={ADMIN_FIELD}
                  />
                </AdminField>

                <label className="sm:col-span-2 flex cursor-pointer items-start gap-3 rounded-lg border border-neutral-200 bg-neutral-50/70 p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/60">
                  <input
                    type="checkbox"
                    checked={deptForm.requiresFaceVerification}
                    onChange={(e) =>
                      editDept({requiresFaceVerification: e.target.checked})
                    }
                    className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-red-600 focus:ring-red-600 dark:border-neutral-700"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-black dark:text-white">
                      <ScanFace className="h-3.5 w-3.5 text-red-600" aria-hidden />
                      <span>Require citizen face verification before messaging</span>
                    </div>
                    <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
                      Citizens verify against their account face ID (or enroll and verify on the
                      spot if not set up yet).
                    </p>
                  </div>
                </label>
              </div>

              {deptFormError && (
                <div
                  role="alert"
                  className="rounded-lg bg-red-50/80 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300"
                >
                  {deptFormError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => goToDeptCreateStep(1)}
                  className={ADMIN_ROW_NEUTRAL}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
                <Button type="button" onClick={handleNextAdminDeptStep}>
                  <span>Continue to officer account</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </motion.div>
          )}

          {deptCreateStep === 3 && (
            <motion.div
              key="admin-dept-step-3"
              initial={{opacity: 0, x: 10}}
              animate={{opacity: 1, x: 0}}
              exit={{opacity: 0, x: -10}}
              transition={FAST_TRANSITION}
              className="space-y-5"
            >
              <DeptStepHeader
                n="03"
                title="Attach desk officer account"
                description={`Every department desk must be linked to an officer account for ${deptForm.name.trim() || 'this desk'}${deptForm.shortCode.trim() ? ` (${deptForm.shortCode.trim()})` : ''}. You can add extra desk managers later in Department Settings.`}
                step={3}
                onGo={goToDeptCreateStep}
              />

              <div
                role="tablist"
                aria-label="Officer account option"
                className="grid grid-cols-2 gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 p-1 dark:border-neutral-800 dark:bg-neutral-900"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={deptManagerMode === 'existing'}
                  onClick={() => {
                    setDeptManagerMode('existing');
                    setDeptManagerLookupError('');
                    setDeptFormError(null);
                  }}
                  className={`rounded-md px-3 py-2 text-xs font-semibold transition ${ADMIN_FOCUS_RING} ${
                    deptManagerMode === 'existing'
                      ? 'bg-red-600 text-white'
                      : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  Link existing user ({eligibleExistingUsers.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={deptManagerMode === 'new'}
                  onClick={() => {
                    setDeptManagerMode('new');
                    setDeptManagerLookupError('');
                    setDeptFormError(null);
                  }}
                  className={`rounded-md px-3 py-2 text-xs font-semibold transition ${ADMIN_FOCUS_RING} ${
                    deptManagerMode === 'new'
                      ? 'bg-red-600 text-white'
                      : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  Create new officer account
                </button>
              </div>

              {deptManagerMode === 'existing' ? (
                deptManagerCandidate ? (
                  <div className="space-y-4 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3 dark:border-neutral-800">
                      <div className="flex items-center gap-3">
                        <UserAvatar name={deptManagerCandidate.name} size="md" />
                        <div>
                          <div className="flex items-center gap-1.5 text-sm font-semibold text-black dark:text-white">
                            <span>{deptManagerCandidate.name}</span>
                            <UserCheck className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden />
                          </div>
                          <div className="text-xs text-neutral-500 dark:text-neutral-400">
                            Assigned as lead desk manager for {deptForm.name.trim() || 'this room'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDeptManagerCandidate(null);
                          setDeptManagerIdentifier('');
                        }}
                        className="text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                      >
                        Use a different account
                      </button>
                    </div>

                    <dl className="grid gap-3 text-xs sm:grid-cols-2">
                      <div>
                        <dt className="text-neutral-500 dark:text-neutral-400">Officer email</dt>
                        <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                          {deptManagerCandidate.email}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-neutral-500 dark:text-neutral-400">Officer phone</dt>
                        <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                          {deptManagerCandidate.phone || 'Not set'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-neutral-500 dark:text-neutral-400">National ID</dt>
                        <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                          {deptManagerCandidate.nationalId || 'Not set'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-neutral-500 dark:text-neutral-400">Current role</dt>
                        <dd className="mt-0.5 font-medium text-neutral-900 dark:text-neutral-100">
                          {ADMIN_ROLE_LABELS[deptManagerCandidate.role] || deptManagerCandidate.role}
                        </dd>
                      </div>
                    </dl>

                    {deptManagerCandidate.departmentId && (
                      <div className="rounded-lg bg-amber-50/80 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/35 dark:text-amber-300">
                        Currently assigned to{' '}
                        {deptManagerCandidate.departmentName || 'another department'} — adding this
                        room will reassign them here.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                    {eligibleExistingUsers.length === 0 ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-700 dark:text-neutral-300">
                        <span>
                          No citizen or officer accounts exist yet to attach. Create a new officer
                          account for this desk instead.
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setDeptManagerMode('new');
                            setDeptFormError(null);
                          }}
                          className={ADMIN_ROW_NEUTRAL}
                        >
                          Switch to Create new officer account
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className="text-xs text-neutral-600 dark:text-neutral-400">
                          Select or search an existing user by name, email, phone number, or
                          National ID to assign as officer for {deptForm.name.trim() || 'this desk'}.
                        </p>

                        <div className="flex flex-wrap items-end gap-2">
                          <AdminField
                            label="Account email, phone, name, or National ID"
                            className="min-w-[220px] flex-1"
                          >
                            <Input
                              value={deptManagerIdentifier}
                              onChange={(e) => {
                                setDeptManagerIdentifier(e.target.value);
                                setDeptManagerCandidate(null);
                                setDeptManagerLookupError('');
                                setDeptFormError(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleLookupDeptManager();
                                }
                              }}
                              placeholder="officer@agency.go.ke, +254..., or ID"
                              className={ADMIN_FIELD}
                            />
                          </AdminField>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={deptManagerLookupBusy || !isOnline}
                            onClick={() => void handleLookupDeptManager()}
                          >
                            {deptManagerLookupBusy ? 'Searching…' : 'Find user'}
                          </Button>
                        </div>

                        {deptManagerLookupError && (
                          <p className="text-xs font-medium text-red-600 dark:text-red-400">
                            {deptManagerLookupError}
                          </p>
                        )}

                        {matchingExistingUsers.length > 0 && (
                          <div className="border-t border-neutral-200 pt-2 dark:border-neutral-800">
                            <div className="py-1.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                              {deptManagerIdentifier.trim()
                                ? `Matching accounts (${matchingExistingUsers.length})`
                                : `Available accounts (${eligibleExistingUsers.length}) — click to assign`}
                            </div>
                            <ul className="max-h-48 divide-y divide-neutral-200/80 overflow-y-auto dark:divide-neutral-800">
                              {matchingExistingUsers.map((candidate) => {
                                const currentDeptName = candidate.departmentId
                                  ? nonGeneralDepts.find((d) => d.id === candidate.departmentId)
                                      ?.name
                                  : null;
                                return (
                                  <li key={candidate.id}>
                                    <button
                                      type="button"
                                      onClick={() => selectExistingManager(candidate)}
                                      className={`flex w-full items-center justify-between gap-3 py-2 text-left text-xs transition hover:bg-white dark:hover:bg-neutral-900 ${ADMIN_FOCUS_RING}`}
                                    >
                                      <div className="min-w-0">
                                        <div className="truncate font-semibold text-black dark:text-white">
                                          {candidate.name}
                                        </div>
                                        <div className="truncate text-neutral-500 dark:text-neutral-400">
                                          {candidate.email}
                                          {candidate.phone ? ` · ${candidate.phone}` : ''}
                                          {` · ${ADMIN_ROLE_LABELS[candidate.role] || candidate.role}`}
                                          {currentDeptName ? ` (${currentDeptName})` : ''}
                                        </div>
                                      </div>
                                      <span className="shrink-0 font-semibold text-red-600 dark:text-red-400">
                                        Select
                                      </span>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <AdminField label="Officer full name *">
                    <Input
                      required
                      autoComplete="off"
                      placeholder="Officer full name"
                      value={deptManagerNew.name}
                      onChange={(e) => {
                        setDeptFormError(null);
                        setDeptManagerNew((p) => ({...p, name: e.target.value}));
                      }}
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                  <AdminField label="Officer login email *">
                    <Input
                      type="email"
                      required
                      autoComplete="off"
                      placeholder="officer@agency.go.ke"
                      value={deptManagerNew.email}
                      onChange={(e) => {
                        setDeptFormError(null);
                        setDeptManagerNew((p) => ({...p, email: e.target.value}));
                      }}
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                  <AdminField label="Officer phone (+254) *">
                    <Input
                      type="tel"
                      required
                      placeholder="+254 7XX XXX XXX"
                      value={deptManagerNew.phone}
                      onChange={(e) => {
                        setDeptFormError(null);
                        setDeptManagerNew((p) => ({...p, phone: e.target.value}));
                      }}
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                  <AdminField label="Officer National ID *">
                    <Input
                      required
                      placeholder="e.g. 34567890"
                      value={deptManagerNew.nationalId}
                      onChange={(e) => {
                        setDeptFormError(null);
                        setDeptManagerNew((p) => ({...p, nationalId: e.target.value}));
                      }}
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                  <AdminField label="Officer password *">
                    <div className="relative">
                      <Input
                        type={deptManagerPasswordVis.type}
                        required
                        autoComplete="new-password"
                        value={deptManagerNew.password}
                        onChange={(e) => {
                          setDeptFormError(null);
                          setDeptManagerNew((p) => ({...p, password: e.target.value}));
                        }}
                        className={`${ADMIN_FIELD} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={deptManagerPasswordVis.toggle}
                        aria-label={deptManagerPasswordVis.visible ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:text-neutral-500 dark:hover:text-neutral-200"
                      >
                        {deptManagerPasswordVis.visible ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </AdminField>
                  <AdminField label="Confirm password *">
                    <div className="relative">
                      <Input
                        type={deptManagerConfirmVis.type}
                        required
                        autoComplete="new-password"
                        value={deptManagerNew.confirmPassword}
                        onChange={(e) => {
                          setDeptFormError(null);
                          setDeptManagerNew((p) => ({...p, confirmPassword: e.target.value}));
                        }}
                        className={`${ADMIN_FIELD} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={deptManagerConfirmVis.toggle}
                        aria-label={
                          deptManagerConfirmVis.visible
                            ? 'Hide confirm password'
                            : 'Show confirm password'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:text-neutral-500 dark:hover:text-neutral-200"
                      >
                        {deptManagerConfirmVis.visible ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </AdminField>
                  {deptManagerNew.password && (
                    <div className="sm:col-span-2">
                      <PasswordStrengthHints
                        password={deptManagerNew.password}
                        confirmPassword={deptManagerNew.confirmPassword}
                      />
                    </div>
                  )}
                </div>
              )}

              {deptFormError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  {deptFormError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => goToDeptCreateStep(2)}
                  className={ADMIN_ROW_NEUTRAL}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void navigate({to: '/admin/departments'})}
                    className={ADMIN_ROW_NEUTRAL}
                  >
                    Cancel
                  </button>
                  <Button type="submit" disabled={submitting || !isOnline}>
                    <span>{submitting ? 'Adding room…' : 'Add room'}</span>
                    {!submitting && <ArrowRight className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </form>

      <Dialog
        open={Boolean(deptRecoveryNotice)}
        onOpenChange={(open) => {
          if (!open) {
            setDeptRecoveryNotice(null);
            void navigate({to: '/admin/departments'});
          }
        }}
        maxWidthClassName="max-w-md"
      >
        {deptRecoveryNotice && (
          <>
            <DialogHeader
              onClose={() => {
                setDeptRecoveryNotice(null);
                void navigate({to: '/admin/departments'});
              }}
            >
              <DialogTitle>{deptRecoveryNotice.deptName} desk created</DialogTitle>
              <DialogDescription>
                One-time recovery codes for the new officer account (
                {deptRecoveryNotice.officerEmail}). Save or share securely.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 font-mono text-xs text-neutral-900 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100">
                {deptRecoveryNotice.codes.map((code) => (
                  <div
                    key={code}
                    className="select-all rounded bg-white px-2 py-1 text-center dark:bg-neutral-950"
                  >
                    {code}
                  </div>
                ))}
              </div>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void navigator.clipboard.writeText(deptRecoveryNotice.codes.join('\n')).then(() => {
                    setCopiedDeptCodes(true);
                  });
                }}
              >
                {copiedDeptCodes ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedDeptCodes ? 'Copied' : 'Copy codes'}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setDeptRecoveryNotice(null);
                  void navigate({to: '/admin/departments'});
                }}
              >
                Done
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </AdminLayout>
  );
};
