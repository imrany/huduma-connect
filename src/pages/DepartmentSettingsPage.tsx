import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useSearch} from '@tanstack/react-router';
import {
  ArrowLeft,
  Building2,
  Check,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  MapPin,
  QrCode,
  Save,
  ScanFace,
  ScrollText,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {DepartmentServicesEditor} from '../components/DepartmentServicesEditor.tsx';
import {ImagePickerDropzone} from '../components/ImagePickerDropzone.tsx';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {PasswordStrengthHints} from '../components/PasswordStrengthHints.tsx';
import {PWAInstallButton} from '../components/PWAInstallButton.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {Card} from '../components/ui/card.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {Input, Select, Textarea} from '../components/ui/input.tsx';
import {SkeletonFormSections, SkeletonList} from '../components/ui/skeleton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  maskValue,
  type DepartmentManagerItem,
  type LookupUserCandidate,
} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';
import {bannerReveal, staggerContainer, staggerItem} from '../lib/motion.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {validateKenyanNationalId} from '../lib/nationalId.ts';
import {hasAdminRight} from '../lib/permissions.ts';
import {evaluatePasswordStrength} from '../lib/password.ts';
import {validateKenyanPhone, validateKenyanSupportPhone} from '../lib/phone.ts';
import {deriveDepartmentShortCode} from '../lib/shortCode.ts';

export const DepartmentSettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {user, isAuthLoading, isOnline} = useHuduma();
  const toast = useToast();
  const searchParams = useSearch({strict: false}) as {dept?: string};

  const {data: channelsData, isLoading: loadingChannels} = useQuery({
    queryKey: ['channels', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getChannels(),
  });

  const canManageAllDepts = hasAdminRight(user, 'canManageDepartments');

  const editableDepartments = useMemo(() => {
    const all = (channelsData?.channels || []).filter((c) => !c.isGeneral);
    if (!user) return [];
    if (canManageAllDepts) return all;
    if (user.role === 'department') return all.filter((c) => c.id === user.departmentId);
    return [];
  }, [channelsData?.channels, user, canManageAllDepts]);

  const [selectedSlug, setSelectedSlug] = useState<string>('');
  const backNav = useGoBack(`/channels/${selectedSlug || 'general'}`, 'Room', {
    isAuthenticated: Boolean(user),
    ignorePathnames: selectedSlug ? [`/channels/${selectedSlug}/rules`] : [],
  });

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (user.role === 'manager' && !canManageAllDepts) {
      void navigate({to: '/admin'});
      return;
    }
    if (user.role === 'citizen') {
      void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
    }
  }, [user, isAuthLoading, canManageAllDepts, navigate]);

  useEffect(() => {
    if (editableDepartments.length === 0) return;
    if (searchParams?.dept && editableDepartments.some((d) => d.slug === searchParams.dept)) {
      setSelectedSlug(searchParams.dept);
      return;
    }
    if (!selectedSlug || !editableDepartments.some((d) => d.slug === selectedSlug)) {
      setSelectedSlug(editableDepartments[0].slug);
    }
  }, [editableDepartments, searchParams?.dept, selectedSlug]);

  const {data: deptDetail, isLoading: loadingDetail} = useQuery({
    queryKey: ['department-settings', selectedSlug],
    enabled: Boolean(user && user.role !== 'citizen' && selectedSlug && isOnline),
    queryFn: () => api.getDepartmentSettings(selectedSlug),
  });

  const {data: managersData, isLoading: loadingManagers} = useQuery({
    queryKey: ['department-managers', selectedSlug],
    enabled: Boolean(user && user.role !== 'citizen' && selectedSlug && isOnline),
    queryFn: () => api.getDepartmentManagers(selectedSlug),
  });

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const dept = deptDetail?.department;
  const centerLocation = bootstrap?.branding?.centerLocation?.trim() || '';
  const managers = managersData?.managers || [];
  const activeManagerCount = managers.filter((m) => !m.isBlocked).length;

  const [name, setName] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [description, setDescription] = useState('');
  const [counterNumber, setCounterNumber] = useState('');
  const [floorWing, setFloorWing] = useState('');
  const [officeLocation, setOfficeLocation] = useState('');
  const [serviceHours, setServiceHours] = useState('');
  const [servicesOffered, setServicesOffered] = useState('');
  const [companyEmail, setCompanyEmail] = useState('');
  const [companyPhone, setCompanyPhone] = useState('');
  const [accentColor, setAccentColor] = useState('#DC2626');
  const [requiresFaceVerification, setRequiresFaceVerification] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Desk Managers state
  const [managerMode, setManagerMode] = useState<'existing' | 'new'>('existing');
  const [existingIdentifier, setExistingIdentifier] = useState('');
  const [lookupResult, setLookupResult] = useState<LookupUserCandidate | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [newMgrName, setNewMgrName] = useState('');
  const [newMgrEmail, setNewMgrEmail] = useState('');
  const [newMgrPhone, setNewMgrPhone] = useState('');
  const [newMgrNationalId, setNewMgrNationalId] = useState('');
  const [newMgrPassword, setNewMgrPassword] = useState('');
  const [newMgrConfirmPassword, setNewMgrConfirmPassword] = useState('');
  const [addingManager, setAddingManager] = useState(false);
  const [revealedManagerIds, setRevealedManagerIds] = useState<ReadonlySet<number>>(new Set());
  const [managerToRemove, setManagerToRemove] = useState<DepartmentManagerItem | null>(null);
  const [removingManager, setRemovingManager] = useState(false);

  const [nameEditedByUser, setNameEditedByUser] = useState(false);
  const logoTouchedRef = useRef(false);
  const logoAutoFilledRef = useRef(false);
  const autoFilledFieldsRef = useRef<{
    description?: string;
    servicesOffered?: string;
    companyEmail?: string;
    companyPhone?: string;
    serviceHours?: string;
  }>({});
  const lookupAbortRef = useRef<AbortController | null>(null);
  const lookupSeqRef = useRef(0);
  const lastLookupQueryRef = useRef('');

  useEffect(() => {
    if (!dept) return;
    lookupAbortRef.current?.abort();
    lookupSeqRef.current += 1;
    lastLookupQueryRef.current = '';
    logoTouchedRef.current = false;
    logoAutoFilledRef.current = false;
    autoFilledFieldsRef.current = {};
    setNameEditedByUser(false);
    setName(dept.name || '');
    setShortCode(dept.shortCode || '');
    setDescription(dept.description || '');
    setCounterNumber(dept.counterNumber || '');
    setFloorWing(dept.floorWing || '');
    setOfficeLocation(centerLocation || dept.officeLocation || '');
    setServiceHours(dept.serviceHours || '');
    setServicesOffered(dept.servicesOffered || '');
    setCompanyEmail(dept.companyEmail || '');
    setCompanyPhone(dept.companyPhone || '');
    setAccentColor(dept.accentColor || '#DC2626');
    setRequiresFaceVerification(Boolean(dept.requiresFaceVerification));
    setLogoFile(null);
    setLogoPreview(dept.logoUrl || null);
  }, [dept, centerLocation]);

  useEffect(() => {
    return () => {
      lookupAbortRef.current?.abort();
    };
  }, []);

  const clearAutoFilledFields = () => {
    lookupAbortRef.current?.abort();
    lookupSeqRef.current += 1;
    lastLookupQueryRef.current = '';
    const prev = autoFilledFieldsRef.current;
    if (prev.description) setDescription((cur) => (cur === prev.description ? '' : cur));
    if (prev.servicesOffered) setServicesOffered((cur) => (cur === prev.servicesOffered ? '' : cur));
    if (prev.companyEmail) setCompanyEmail((cur) => (cur === prev.companyEmail ? '' : cur));
    if (prev.companyPhone) setCompanyPhone((cur) => (cur === prev.companyPhone ? '' : cur));
    if (prev.serviceHours) setServiceHours((cur) => (cur === prev.serviceHours ? '' : cur));
    if (logoAutoFilledRef.current && !logoTouchedRef.current) {
      logoAutoFilledRef.current = false;
      setLogoFile(null);
      setLogoPreview(dept?.logoUrl || null);
    }
    autoFilledFieldsRef.current = {};
  };

  useEffect(() => {
    if (!nameEditedByUser || !isOnline || !selectedSlug) return;
    const query = name.trim();
    if (query.length < 3 || query.toLowerCase() === lastLookupQueryRef.current) return;

    const timer = window.setTimeout(() => {
      lookupAbortRef.current?.abort();
      const controller = new AbortController();
      lookupAbortRef.current = controller;
      const seq = ++lookupSeqRef.current;
      lastLookupQueryRef.current = query.toLowerCase();

      void (async () => {
        try {
          const hint = await api.getDepartmentDetailsHint(query, controller.signal);
          if (controller.signal.aborted || seq !== lookupSeqRef.current || !hint.found) return;
          if (hint.description) {
            setDescription((prev) => {
              if (!prev.trim() || prev === autoFilledFieldsRef.current.description) {
                autoFilledFieldsRef.current.description = hint.description;
                return hint.description!;
              }
              return prev;
            });
          }
          if (hint.servicesOffered) {
            setServicesOffered((prev) => {
              if (!prev.trim() || prev === autoFilledFieldsRef.current.servicesOffered) {
                autoFilledFieldsRef.current.servicesOffered = hint.servicesOffered;
                return hint.servicesOffered!;
              }
              return prev;
            });
          }
          if (hint.companyEmail) {
            setCompanyEmail((prev) => {
              if (!prev.trim() || prev === autoFilledFieldsRef.current.companyEmail) {
                autoFilledFieldsRef.current.companyEmail = hint.companyEmail;
                return hint.companyEmail!;
              }
              return prev;
            });
          }
          if (hint.companyPhone && validateKenyanSupportPhone(hint.companyPhone).valid) {
            const norm = validateKenyanSupportPhone(hint.companyPhone).normalized;
            setCompanyPhone((prev) => {
              if (!prev.trim() || prev === autoFilledFieldsRef.current.companyPhone) {
                autoFilledFieldsRef.current.companyPhone = norm;
                return norm;
              }
              return prev;
            });
          }
          if (hint.serviceHours) {
            setServiceHours((prev) => {
              if (!prev.trim() || prev === autoFilledFieldsRef.current.serviceHours) {
                autoFilledFieldsRef.current.serviceHours = hint.serviceHours;
                return hint.serviceHours!;
              }
              return prev;
            });
          }
          if (hint.logoUrl && !logoTouchedRef.current && (!dept?.logoUrl || logoAutoFilledRef.current)) {
            const file = await api.fetchDepartmentAssetFile(hint.logoUrl, controller.signal);
            if (file && !controller.signal.aborted && seq === lookupSeqRef.current && !logoTouchedRef.current) {
              logoAutoFilledRef.current = true;
              setLogoFile(file);
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string' && seq === lookupSeqRef.current) {
                  setLogoPreview(reader.result);
                }
              };
              reader.readAsDataURL(file);
            }
          }
        } catch {
          // stop silently
        }
      })();
    }, 700);

    return () => window.clearTimeout(timer);
  }, [nameEditedByUser, isOnline, selectedSlug, name, dept?.logoUrl]);

  useEffect(() => {
    setLookupResult(null);
    setRevealedManagerIds(new Set());
  }, [selectedSlug]);

  if (isAuthLoading || !user || user.role === 'citizen' || (user.role === 'manager' && !canManageAllDepts)) return null;

  const deskAccent = /^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : '#DC2626';

  const handleLogoChange = (file: File | undefined) => {
    if (!file) return;
    logoTouchedRef.current = true;
    logoAutoFilledRef.current = false;
    setLogoFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlug) return;
    setStatusMsg(null);
    setErrorMsg(null);

    let normalizedPhone = '';
    if (companyPhone.trim()) {
      const phoneCheck = validateKenyanSupportPhone(companyPhone);
      if (!phoneCheck.valid) {
        const msg = phoneCheck.error || 'Enter a valid Kenyan phone number or 4-digit support code.';
        setErrorMsg(msg);
        toast.warning(msg);
        return;
      }
      normalizedPhone = phoneCheck.normalized;
    }

    setSaving(true);
    try {
      const form = new FormData();
      form.append('name', name);
      form.append('shortCode', shortCode);
      form.append('description', description);
      form.append('counterNumber', counterNumber);
      form.append('floorWing', floorWing);
      form.append('officeLocation', centerLocation || officeLocation);
      form.append('serviceHours', serviceHours);
      form.append('servicesOffered', servicesOffered);
      form.append('companyEmail', companyEmail);
      form.append('companyPhone', normalizedPhone);
      form.append('accentColor', deskAccent);
      form.append('requiresFaceVerification', requiresFaceVerification ? 'true' : 'false');
      if (logoFile) {
        form.append('logo', logoFile);
      }

      await api.updateDepartmentSettings(selectedSlug, form);
      await queryClient.invalidateQueries({queryKey: ['department-settings', selectedSlug]});
      await queryClient.invalidateQueries({queryKey: ['channels']});
      await queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
      await queryClient.invalidateQueries({queryKey: ['admin-overview']});
      fireCelebrationConfetti();
      const msg = 'Department counter number, location, and desk details updated.';
      setStatusMsg(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save department settings';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleLookupCandidate = async () => {
    const query = existingIdentifier.trim();
    if (!query) {
      toast.warning('Enter an email, phone number, or National ID to search.');
      return;
    }
    setLookingUp(true);
    setLookupResult(null);
    try {
      const res = await api.lookupUser(query);
      setLookupResult(res.user);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No matching account found.');
    } finally {
      setLookingUp(false);
    }
  };

  const handleAddManager = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlug) return;

    if (managerMode === 'existing') {
      if (!existingIdentifier.trim()) {
        toast.warning('Enter the user email, phone number, or National ID.');
        return;
      }
      setAddingManager(true);
      try {
        await api.addDepartmentManager(selectedSlug, {
          mode: 'existing',
          identifier: existingIdentifier.trim(),
        });
        setExistingIdentifier('');
        setLookupResult(null);
        await Promise.all([
          queryClient.invalidateQueries({queryKey: ['department-managers', selectedSlug]}),
          queryClient.invalidateQueries({queryKey: ['channels']}),
          queryClient.invalidateQueries({queryKey: ['admin-overview']}),
        ]);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Unable to attach desk manager.');
      } finally {
        setAddingManager(false);
      }
      return;
    }

    const phoneCheck = validateKenyanPhone(newMgrPhone);
    if (!phoneCheck.valid) {
      toast.warning(phoneCheck.error || 'Enter a valid Kenyan phone number.');
      return;
    }
    const idCheck = validateKenyanNationalId(newMgrNationalId);
    if (!idCheck.valid) {
      toast.warning(
        idCheck.error ||
          'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits).',
      );
      return;
    }
    const strength = evaluatePasswordStrength(newMgrPassword);
    if (!strength.valid) {
      toast.warning(strength.error || 'Choose a stronger password.');
      return;
    }
    if (newMgrPassword !== newMgrConfirmPassword) {
      toast.warning('Passwords do not match.');
      return;
    }

    setAddingManager(true);
    try {
      await api.addDepartmentManager(selectedSlug, {
        mode: 'new',
        name: newMgrName.trim(),
        email: newMgrEmail.trim(),
        phone: phoneCheck.normalized,
        nationalId: idCheck.normalized,
        password: newMgrPassword,
      });
      setNewMgrName('');
      setNewMgrEmail('');
      setNewMgrPhone('');
      setNewMgrNationalId('');
      setNewMgrPassword('');
      setNewMgrConfirmPassword('');
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['department-managers', selectedSlug]}),
        queryClient.invalidateQueries({queryKey: ['channels']}),
        queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      ]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create desk manager.');
    } finally {
      setAddingManager(false);
    }
  };

  const handleConfirmRemoveManager = async () => {
    if (!managerToRemove || !selectedSlug) return;
    setRemovingManager(true);
    try {
      await api.removeDepartmentManager(selectedSlug, managerToRemove.id);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['department-managers', selectedSlug]}),
        queryClient.invalidateQueries({queryKey: ['channels']}),
        queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      ]);
      setManagerToRemove(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to remove desk manager.');
    } finally {
      setRemovingManager(false);
    }
  };

  const toggleRevealManager = (id: number) => {
    setRevealedManagerIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="min-h-screen text-black dark:text-neutral-100">
      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8 sm:py-10">
        {/* Back button at top, followed by title and desk actions */}
        <div className="space-y-4 border-b border-neutral-200 pb-6 dark:border-neutral-800">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={backNav.goBack}
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{backNav.label}</span>
            </Button>
            <PWAInstallButton />
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white sm:text-3xl">
                Department Desk Settings
              </h1>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                Configure your Huduma counter number, branch location, operating hours, and desk managers.
              </p>
            </div>

            {selectedSlug && (
              <div className="flex flex-wrap items-center gap-2.5">
                <Link to="/poster" search={{type: 'department', dept: selectedSlug}}>
                  <Button
                    size="sm"
                    style={{backgroundColor: deskAccent, borderColor: deskAccent}}
                    className="text-white hover:opacity-90"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>Request Poster</span>
                  </Button>
                </Link>
                <Link to="/departments/$slug" params={{slug: selectedSlug}}>
                  <Button variant="outline" size="sm">
                    <ExternalLink className="h-3.5 w-3.5" style={{color: deskAccent}} />
                    <span>Public Page</span>
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </div>

        {canManageAllDepts && editableDepartments.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 pb-5 dark:border-neutral-800">
            <div>
              <div className="text-xs font-semibold text-black dark:text-white">
                Select Department Desk
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Choose a department to configure its Huduma counter number, branding, and officers.
              </p>
            </div>
            <Select
              value={selectedSlug}
              onChange={(e) => {
                setSelectedSlug(e.target.value);
                setStatusMsg(null);
                setErrorMsg(null);
              }}
              className="w-auto min-w-[240px] py-2"
            >
              {editableDepartments.map((d) => (
                <option key={d.id} value={d.slug}>
                  {d.name} ({d.shortCode})
                </option>
              ))}
            </Select>
          </div>
        )}

        <AnimatePresence>
          {statusMsg && (
            <motion.div
              key="dept-settings-status"
              {...bannerReveal}
              className="flex items-center gap-2 rounded-xl border border-neutral-300 bg-neutral-50 px-4 py-3 text-sm font-medium text-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
            >
              <Check className="h-4 w-4 shrink-0" style={{color: deskAccent}} />
              <span>{statusMsg}</span>
            </motion.div>
          )}

          {errorMsg && (
            <motion.div
              key="dept-settings-error"
              {...bannerReveal}
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              {errorMsg}
            </motion.div>
          )}
        </AnimatePresence>

        {loadingChannels || loadingDetail ? (
          <SkeletonFormSections
            sections={3}
            fieldsPerSection={3}
            label="Loading department configuration"
          />
        ) : editableDepartments.length === 0 ? (
          <Card className="p-8 text-center">
            <Building2 className="mx-auto h-8 w-8 text-neutral-400" />
            <h2 className="mt-3 font-display text-base font-semibold text-black dark:text-white">
              No Department Assigned
            </h2>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Register or create a department first to configure its Huduma counter and location.
            </p>
          </Card>
        ) : (
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
            className="space-y-6"
          >
            {/* Live Citizen-Facing Preview Strip */}
            <motion.section
              variants={staggerItem}
              className="relative overflow-hidden rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900"
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-1"
                style={{backgroundColor: deskAccent}}
              />
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  {logoPreview ? (
                    <MediaImage
                      src={logoPreview}
                      alt={name || 'Department Logo'}
                      referrerPolicy="no-referrer"
                      wrapperClassName="h-14 w-14 shrink-0 rounded-xl border border-neutral-200 dark:border-neutral-700"
                      placeholderContent={<span className="text-xs font-bold">{shortCode || 'DEPT'}</span>}
                      fallback={
                        <div
                          style={{backgroundColor: deskAccent}}
                          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
                        >
                          {shortCode || 'DEPT'}
                        </div>
                      }
                      className="h-full w-full bg-white object-contain p-1 dark:bg-neutral-950"
                    />
                  ) : (
                    <div
                      style={{backgroundColor: deskAccent}}
                      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
                    >
                      {shortCode || 'DEPT'}
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-black dark:text-white">
                        {name || 'Department Name'}
                      </h2>
                      <span className="font-mono text-xs font-semibold" style={{color: deskAccent}}>
                        · {shortCode || 'CODE'}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                      <span
                        className="inline-flex items-center gap-1 font-medium"
                        style={{color: deskAccent}}
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        <span>
                          {counterNumber
                            ? `Counter ${counterNumber.replace(/^counter\s+/i, '')}`
                            : 'Counter not set'}
                          {floorWing ? ` · ${floorWing}` : ''}
                          {officeLocation ? ` · ${officeLocation}` : ''}
                        </span>
                      </span>
                      {serviceHours && (
                        <span className="inline-flex items-center gap-1 text-neutral-500 dark:text-neutral-400">
                          <Clock className="h-3.5 w-3.5" />
                          <span>{serviceHours}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                {dept && (
                  <Link
                    to="/channels/$channelId/rules"
                    params={{channelId: dept.slug}}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 hover:text-black dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700 dark:hover:text-white"
                  >
                    <ScrollText className="h-3.5 w-3.5" />
                    <span>Edit room rules &amp; description</span>
                  </Link>
                )}
              </div>
            </motion.section>

            {/* Department Settings Form */}
            <motion.form
              variants={staggerItem}
              onSubmit={(e) => void handleSave(e)}
              className="space-y-6"
            >
              {/* Section 1: Huduma Counter & Physical Location */}
              <Card className="p-6">
                <h3 className="font-display text-base font-bold text-black dark:text-white">
                  Huduma Counter &amp; Location
                </h3>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                  Citizens see your counter number, floor, and centre branch inside the room header
                  and directory.
                </p>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Counter / Desk Number
                    </label>
                    <Input
                      type="text"
                      required
                      value={counterNumber}
                      onChange={(e) => setCounterNumber(e.target.value)}
                      placeholder="e.g. Counter 14 or Desk B-03"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Floor / Wing
                    </label>
                    <Input
                      type="text"
                      value={floorWing}
                      onChange={(e) => setFloorWing(e.target.value)}
                      placeholder="e.g. Ground Floor, East Wing"
                    />
                  </div>

                  {centerLocation ? (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        <label htmlFor="dept-settings-office-location">
                          Huduma Centre Branch / Physical Location
                        </label>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                          <Lock className="h-3 w-3" aria-hidden />
                          <span>Auto-filled</span>
                        </span>
                      </div>
                      <input
                        id="dept-settings-office-location"
                        type="text"
                        required
                        readOnly
                        value={centerLocation}
                        className="w-full cursor-not-allowed rounded-lg border border-neutral-200 bg-neutral-100 px-3 py-2 text-sm font-medium text-neutral-700 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        Huduma Centre Branch / Physical Location
                      </label>
                      <Input
                        type="text"
                        required
                        value={officeLocation}
                        onChange={(e) => setOfficeLocation(e.target.value)}
                        placeholder="e.g. Huduma Centre GPO, Nairobi"
                      />
                    </div>
                  )}

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Operating Service Hours
                    </label>
                    <Input
                      type="text"
                      value={serviceHours}
                      onChange={(e) => setServiceHours(e.target.value)}
                      placeholder="e.g. Mon–Fri, 8:00 AM – 5:00 PM"
                    />
                  </div>
                </div>
              </Card>

              {/* Section 2: Agency Details & Services */}
              <Card className="p-6">
                <h3 className="font-display text-base font-bold text-black dark:text-white">
                  Department Identity &amp; Services
                </h3>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Department / Agency Name
                    </label>
                    <Input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        if (nextName.trim().toLowerCase() !== name.trim().toLowerCase()) {
                          clearAutoFilledFields();
                        }
                        const prevDerived = deriveDepartmentShortCode(name);
                        if (!shortCode.trim() || shortCode === prevDerived) {
                          setShortCode(deriveDepartmentShortCode(nextName));
                        }
                        setNameEditedByUser(true);
                        setName(nextName);
                      }}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        Short Code
                      </label>
                      <Input
                        type="text"
                        required
                        maxLength={6}
                        value={shortCode}
                        onChange={(e) =>
                          setShortCode(
                            e.target.value
                              .toUpperCase()
                              .replace(/[^A-Z0-9-]/g, '')
                              .slice(0, 6),
                          )
                        }
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        Accent
                      </label>
                      <input
                        type="color"
                        value={deskAccent}
                        onChange={(e) => setAccentColor(e.target.value)}
                        className="h-[42px] w-full cursor-pointer rounded-lg border border-neutral-300 bg-white p-1 dark:border-neutral-700 dark:bg-neutral-900"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Channel Description
                    </label>
                    <Input
                      type="text"
                      required
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>

                  <DepartmentServicesEditor
                    className="sm:col-span-2"
                    value={servicesOffered}
                    onChange={setServicesOffered}
                    onUserInteract={() => {
                      delete autoFilledFieldsRef.current.servicesOffered;
                    }}
                    accentColor={accentColor}
                    departmentHint={{name, shortCode, slug: dept?.slug, description}}
                    autoFilled={Boolean(
                      autoFilledFieldsRef.current.servicesOffered &&
                        servicesOffered === autoFilledFieldsRef.current.servicesOffered,
                    )}
                    label="Services offered at this Huduma Centre"
                    description="List each service citizens can process at this counter. Each service automatically displays its Huduma Kenya Service Charter requirements, timeline, and fee."
                    placeholder="e.g. PIN registration, renewals, clearances"
                  />

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Official Department Email
                    </label>
                    <Input
                      type="email"
                      value={companyEmail}
                      onChange={(e) => setCompanyEmail(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Department Phone Line
                    </label>
                    <Input
                      type="tel"
                      value={companyPhone}
                      onChange={(e) => setCompanyPhone(e.target.value)}
                      placeholder="+254 7XX XXX XXX or 1919"
                    />
                  </div>

                  <ImagePickerDropzone
                    className="sm:col-span-2"
                    label="Department logo"
                    file={logoFile}
                    previewUrl={logoPreview}
                    previewAlt={`${name || 'Department'} logo preview`}
                    emptyTitle="Choose a department logo"
                    emptyDescription="Drag & drop an image, paste, or click to browse (PNG, JPG, WEBP, SVG, ICO up to 5 MB)."
                    savedTitle="Current department logo"
                    filledDescription={
                      logoFile
                        ? 'Click, paste, or drag & drop to replace, or remove to revert before saving.'
                        : 'Click, paste, or drag & drop a new image to replace the current department logo.'
                    }
                    canRemove={Boolean(logoFile)}
                    removeLabel="Revert"
                    onSelectFile={(picked) => {
                      logoTouchedRef.current = true;
                      setErrorMsg(null);
                      handleLogoChange(picked);
                    }}
                    onRemove={() => {
                      logoTouchedRef.current = true;
                      setLogoFile(null);
                      setLogoPreview(dept?.logoUrl || null);
                    }}
                    onError={(msg) => {
                      setErrorMsg(msg);
                      toast.warning(msg);
                    }}
                  />

                  <label className="sm:col-span-2 flex cursor-pointer items-start gap-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 transition hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900/60 dark:hover:border-neutral-700">
                    <input
                      type="checkbox"
                      checked={requiresFaceVerification}
                      onChange={(e) => setRequiresFaceVerification(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-red-600 focus:ring-red-600 dark:border-neutral-700"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-black dark:text-white">
                        <ScanFace className="h-4 w-4 shrink-0" style={{color: deskAccent}} />
                        <span>Require citizen face verification before messaging</span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                        Citizens who already set up a face ID complete a quick live match before sending messages here. Citizens without one yet can set up and verify their face directly inside this chat.
                      </p>
                    </div>
                  </label>
                </div>

                <div className="mt-6 flex justify-end border-t border-neutral-100 pt-5 dark:border-neutral-800">
                  <Button
                    type="submit"
                    size="lg"
                    disabled={saving || !isOnline}
                    style={{backgroundColor: deskAccent, borderColor: deskAccent}}
                    className="text-white hover:opacity-90"
                  >
                    <Save className="h-4 w-4" />
                    <span>{saving ? 'Saving Desk Settings...' : 'Save Department Settings'}</span>
                  </Button>
                </div>
              </Card>
            </motion.form>

            {/* Section 3: Desk Managers / Officers */}
            <motion.section variants={staggerItem}>
              <Card className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-4 dark:border-neutral-800">
                  <div>
                    <h3 className="flex items-center gap-2 font-display text-base font-bold text-black dark:text-white">
                      <Users className="h-4 w-4" style={{color: deskAccent}} />
                      <span>Desk Managers ({managers.length})</span>
                    </h3>
                    <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                      Attach existing verified accounts (by email, phone, or ID) or create new officer
                      accounts to co-manage {name || 'this department'}.
                    </p>
                  </div>
                </div>

                {/* Current managers list */}
                <div className="mt-4">
                  {loadingManagers ? (
                    <SkeletonList rows={3} withAvatar withAction label="Loading assigned desk managers" />
                  ) : managers.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-neutral-200 p-4 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                      No officers are currently assigned to this desk.
                    </div>
                  ) : (
                    <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                      {managers.map((m) => {
                        const revealed = revealedManagerIds.has(m.id);
                        const isSelf = m.id === user.id;
                        const cannotRemoveLast = !m.isBlocked && activeManagerCount <= 1;
                        return (
                          <li
                            key={m.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <UserAvatar
                                name={m.name}
                                color={m.avatarColor || deskAccent}
                                src={m.avatarUrl}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="truncate text-sm font-semibold text-black dark:text-white">
                                    {m.name}
                                    {isSelf ? ' (you)' : ''}
                                  </span>
                                  {m.isBlocked && (
                                    <span className="rounded-md bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                                      Blocked
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                                  <span>{revealed ? m.email : maskValue(m.email, 'email')}</span>
                                  {m.phone && (
                                    <span>{revealed ? m.phone : maskValue(m.phone, 'phone')}</span>
                                  )}
                                  {m.nationalId && (
                                    <span className="font-mono">
                                      ID: {revealed ? m.nationalId : maskValue(m.nationalId, 'id')}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => toggleRevealManager(m.id)}
                                aria-label={revealed ? 'Hide contact details' : 'Reveal contact details'}
                              >
                                {revealed ? (
                                  <EyeOff className="h-3.5 w-3.5" />
                                ) : (
                                  <Eye className="h-3.5 w-3.5" />
                                )}
                                <span>{revealed ? 'Hide' : 'Reveal'}</span>
                              </Button>

                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={cannotRemoveLast || !isOnline}
                                title={
                                  cannotRemoveLast
                                    ? 'At least one active officer must remain on this desk'
                                    : undefined
                                }
                                onClick={() => setManagerToRemove(m)}
                                className="border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Remove</span>
                              </Button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {/* Add manager form */}
                <form
                  onSubmit={(e) => void handleAddManager(e)}
                  className="mt-6 space-y-4 border-t border-neutral-200 pt-5 dark:border-neutral-800"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs font-semibold text-black dark:text-white">
                      Add Department Manager
                    </div>
                    <div className="grid grid-cols-2 gap-1 rounded-lg border border-neutral-200 bg-neutral-50 p-1 dark:border-neutral-700 dark:bg-neutral-900">
                      <button
                        type="button"
                        onClick={() => setManagerMode('existing')}
                        className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                          managerMode === 'existing'
                            ? 'bg-white text-black shadow-xs dark:bg-neutral-800 dark:text-white'
                            : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                        }`}
                      >
                        Existing User
                      </button>
                      <button
                        type="button"
                        onClick={() => setManagerMode('new')}
                        className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                          managerMode === 'new'
                            ? 'bg-white text-black shadow-xs dark:bg-neutral-800 dark:text-white'
                            : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                        }`}
                      >
                        New Officer Account
                      </button>
                    </div>
                  </div>

                  {managerMode === 'existing' ? (
                    <div className="space-y-3">
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                          type="text"
                          value={existingIdentifier}
                          onChange={(e) => {
                            setExistingIdentifier(e.target.value);
                            setLookupResult(null);
                          }}
                          placeholder="Enter email, phone (+254...), or National ID"
                          className="flex-1"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          disabled={lookingUp || !isOnline}
                          onClick={() => void handleLookupCandidate()}
                        >
                          <Search className="h-3.5 w-3.5" />
                          <span>{lookingUp ? 'Searching...' : 'Find User'}</span>
                        </Button>
                      </div>

                      {lookupResult && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
                          <div className="flex items-center gap-2.5">
                            <UserCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                            <div>
                              <div className="font-semibold text-black dark:text-white">
                                {lookupResult.name}{' '}
                                <span className="font-normal text-neutral-600 dark:text-neutral-400">
                                  ({lookupResult.role})
                                </span>
                              </div>
                              <div className="text-neutral-600 dark:text-neutral-400">
                                {maskValue(lookupResult.email, 'email')} ·{' '}
                                {maskValue(lookupResult.phone, 'phone')} · ID{' '}
                                {maskValue(lookupResult.nationalId, 'id')}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          disabled={addingManager || !isOnline || !existingIdentifier.trim()}
                          style={{backgroundColor: deskAccent, borderColor: deskAccent}}
                          className="text-white hover:opacity-90"
                        >
                          <UserPlus className="h-4 w-4" />
                          <span>
                            {addingManager ? 'Attaching Manager...' : 'Attach as Desk Manager'}
                          </span>
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                            Officer Full Name
                          </label>
                          <Input
                            type="text"
                            required
                            value={newMgrName}
                            onChange={(e) => setNewMgrName(e.target.value)}
                            placeholder="e.g. Grace Wanjiku"
                          />
                        </div>
                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                            Official Email
                          </label>
                          <Input
                            type="email"
                            required
                            value={newMgrEmail}
                            onChange={(e) => setNewMgrEmail(e.target.value)}
                            placeholder="officer@agency.go.ke"
                          />
                        </div>
                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                            Phone Number
                          </label>
                          <Input
                            type="tel"
                            required
                            value={newMgrPhone}
                            onChange={(e) => setNewMgrPhone(e.target.value)}
                            placeholder="+254 7XX XXX XXX"
                          />
                        </div>
                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                            National ID
                          </label>
                          <Input
                            type="text"
                            required
                            value={newMgrNationalId}
                            onChange={(e) => setNewMgrNationalId(e.target.value)}
                            placeholder="Unique National ID"
                          />
                        </div>
                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                            Password
                          </label>
                          <Input
                            type="password"
                            required
                            autoComplete="new-password"
                            value={newMgrPassword}
                            onChange={(e) => setNewMgrPassword(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                            Confirm Password
                          </label>
                          <Input
                            type="password"
                            required
                            autoComplete="new-password"
                            value={newMgrConfirmPassword}
                            onChange={(e) => setNewMgrConfirmPassword(e.target.value)}
                          />
                        </div>
                        {newMgrPassword && (
                          <div className="sm:col-span-2">
                            <PasswordStrengthHints
                              password={newMgrPassword}
                              confirmPassword={newMgrConfirmPassword}
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          disabled={addingManager || !isOnline}
                          style={{backgroundColor: deskAccent, borderColor: deskAccent}}
                          className="text-white hover:opacity-90"
                        >
                          <UserPlus className="h-4 w-4" />
                          <span>
                            {addingManager ? 'Creating Officer...' : 'Create Desk Manager'}
                          </span>
                        </Button>
                      </div>
                    </div>
                  )}
                </form>
              </Card>
            </motion.section>
          </motion.div>
        )}
      </main>

      {/* Remove manager confirmation dialog */}
      <Dialog
        open={Boolean(managerToRemove)}
        onOpenChange={(open) => {
          if (!open && !removingManager) setManagerToRemove(null);
        }}
        maxWidthClassName="max-w-md"
      >
        {managerToRemove && (
          <>
            <DialogHeader onClose={() => !removingManager && setManagerToRemove(null)}>
              <DialogTitle>Remove {managerToRemove.name} from desk?</DialogTitle>
              <DialogDescription>
                They will lose officer access to {name || 'this department'} and revert to a standard
                citizen account.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                You can re-attach this user anytime using their email, phone number, or National ID.
              </p>
            </DialogBody>
            <DialogFooter>
              <Button
                variant="outline"
                size="sm"
                disabled={removingManager}
                onClick={() => setManagerToRemove(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={removingManager || !isOnline}
                onClick={() => void handleConfirmRemoveManager()}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{removingManager ? 'Removing...' : 'Remove Manager'}</span>
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </div>
  );
};
