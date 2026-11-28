import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useSearch} from '@tanstack/react-router';
import {
  ArrowLeft,
  Building2,
  Check,
  Clock,
  ExternalLink,
  ImagePlus,
  MapPin,
  QrCode,
  Save,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useMemo, useState} from 'react';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {PWAInstallButton} from '../components/PWAInstallButton.tsx';
import {Button} from '../components/ui/button.tsx';
import {Card} from '../components/ui/card.tsx';
import {Input, Select, Textarea} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';
import {bannerReveal, staggerContainer, staggerItem} from '../lib/motion.ts';
import {validateKenyanPhone} from '../lib/phone.ts';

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

  const editableDepartments = useMemo(() => {
    const all = (channelsData?.channels || []).filter((c) => !c.isGeneral);
    if (!user) return [];
    if (user.role === 'admin') return all;
    if (user.role === 'department') return all.filter((c) => c.id === user.departmentId);
    return [];
  }, [channelsData?.channels, user]);

  const [selectedSlug, setSelectedSlug] = useState<string>('');

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (user.role === 'manager') {
      void navigate({to: '/admin'});
      return;
    }
    if (user.role === 'citizen') {
      void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
    }
  }, [user, isAuthLoading, navigate]);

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

  const dept = deptDetail?.department;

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
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [accentColor, setAccentColor] = useState('#DC2626');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!dept) return;
    setName(dept.name || '');
    setShortCode(dept.shortCode || '');
    setDescription(dept.description || '');
    setCounterNumber(dept.counterNumber || '');
    setFloorWing(dept.floorWing || '');
    setOfficeLocation(dept.officeLocation || '');
    setServiceHours(dept.serviceHours || '');
    setServicesOffered(dept.servicesOffered || '');
    setCompanyEmail(dept.companyEmail || '');
    setCompanyPhone(dept.companyPhone || '');
    setRegistrationNumber(dept.registrationNumber || '');
    setAccentColor(dept.accentColor || '#DC2626');
    setLogoFile(null);
    setLogoPreview(dept.logoUrl || null);
  }, [dept]);

  if (isAuthLoading || !user || user.role === 'citizen' || user.role === 'manager') return null;

  const handleLogoChange = (file: File | undefined) => {
    if (!file) return;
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
      const phoneCheck = validateKenyanPhone(companyPhone);
      if (!phoneCheck.valid) {
        const msg = phoneCheck.error || 'Enter a valid Kenyan phone number.';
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
      form.append('officeLocation', officeLocation);
      form.append('serviceHours', serviceHours);
      form.append('servicesOffered', servicesOffered);
      form.append('companyEmail', companyEmail);
      form.append('companyPhone', normalizedPhone);
      form.append('registrationNumber', registrationNumber);
      form.append('accentColor', accentColor);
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
      toast.success(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save department settings';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-black">
      <OfflineBanner />

      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8 sm:py-10">
        {/* Back button at top, followed by title and desk actions */}
        <div className="space-y-4 border-b border-neutral-200 pb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                void navigate({
                  to: '/channels/$channelId',
                  params: {channelId: selectedSlug || 'general'},
                })
              }
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Room</span>
            </Button>
            <PWAInstallButton />
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-black sm:text-3xl">
                Department Desk Settings
              </h1>
              <p className="mt-1 text-sm text-neutral-600">
                Configure your Huduma counter number, branch location, operating hours, and citizen-facing profile.
              </p>
            </div>

            {selectedSlug && (
              <div className="flex flex-wrap items-center gap-2.5">
                <Link to="/poster" search={{type: 'department', dept: selectedSlug}}>
                  <Button size="sm">
                    <QrCode className="h-3.5 w-3.5" />
                    <span>Request Poster</span>
                  </Button>
                </Link>
                <Link to="/departments/$slug" params={{slug: selectedSlug}}>
                  <Button variant="outline" size="sm">
                    <ExternalLink className="h-3.5 w-3.5 text-red-600" />
                    <span>Public Page</span>
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </div>
        {user.role === 'admin' && editableDepartments.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 pb-5">
            <div>
              <div className="text-xs font-semibold text-black">Select Department Desk</div>
              <p className="text-xs text-neutral-500">
                Choose a department to configure its Huduma counter number and location.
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
              className="flex items-center gap-2 rounded-xl border border-neutral-300 bg-neutral-50 px-4 py-3 text-sm font-medium text-black"
            >
              <Check className="h-4 w-4 shrink-0 text-red-600" />
              <span>{statusMsg}</span>
            </motion.div>
          )}

          {errorMsg && (
            <motion.div
              key="dept-settings-error"
              {...bannerReveal}
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {errorMsg}
            </motion.div>
          )}
        </AnimatePresence>

        {loadingChannels || loadingDetail ? (
          <Card className="p-8 text-center text-sm text-neutral-500">
            Loading department configuration...
          </Card>
        ) : editableDepartments.length === 0 ? (
          <Card className="p-8 text-center">
            <Building2 className="mx-auto h-8 w-8 text-neutral-400" />
            <h2 className="mt-3 font-display text-base font-semibold text-black">
              No Department Assigned
            </h2>
            <p className="mt-1 text-xs text-neutral-500">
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
              className="rounded-2xl border border-neutral-200 bg-white p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  {logoPreview ? (
                    <img
                      src={logoPreview}
                      alt={name || 'Department Logo'}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-xl border border-neutral-200 object-cover shrink-0"
                    />
                  ) : (
                    <div
                      style={{backgroundColor: accentColor}}
                      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
                    >
                      {shortCode || 'DEPT'}
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-black">
                        {name || 'Department Name'}
                      </h2>
                      <span className="font-mono text-xs font-semibold text-red-600">
                        · {shortCode || 'CODE'}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-600">
                      <span className="inline-flex items-center gap-1 font-medium text-red-600">
                        <MapPin className="h-3.5 w-3.5" />
                        <span>
                          {counterNumber ? `Counter ${counterNumber.replace(/^counter\s+/i, '')}` : 'Counter not set'}
                          {floorWing ? ` · ${floorWing}` : ''}
                          {officeLocation ? ` · ${officeLocation}` : ''}
                        </span>
                      </span>
                      {serviceHours && (
                        <span className="inline-flex items-center gap-1 text-neutral-500">
                          <Clock className="h-3.5 w-3.5" />
                          <span>{serviceHours}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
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
                <h3 className="font-display text-base font-bold text-black">
                  Huduma Counter & Location
                </h3>
                <p className="mt-1 text-xs text-neutral-500">
                  Citizens see your counter number, floor, and centre branch inside the room header
                  and directory.
                </p>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700">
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
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                      Floor / Wing
                    </label>
                    <Input
                      type="text"
                      value={floorWing}
                      onChange={(e) => setFloorWing(e.target.value)}
                      placeholder="e.g. Ground Floor, East Wing"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700">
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

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700">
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
                <h3 className="font-display text-base font-bold text-black">
                  Department Identity & Services
                </h3>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                      Department / Agency Name
                    </label>
                    <Input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                        Short Code
                      </label>
                      <Input
                        type="text"
                        required
                        maxLength={6}
                        value={shortCode}
                        onChange={(e) => setShortCode(e.target.value.toUpperCase())}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                        Accent
                      </label>
                      <input
                        type="color"
                        value={accentColor}
                        onChange={(e) => setAccentColor(e.target.value)}
                        className="h-[42px] w-full cursor-pointer rounded-lg border border-neutral-300 bg-white p-1"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                      Channel Description
                    </label>
                    <Input
                      type="text"
                      required
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                      Services Offered at This Counter
                    </label>
                    <Textarea
                      rows={2}
                      value={servicesOffered}
                      onChange={(e) => setServicesOffered(e.target.value)}
                      placeholder="List citizen services processed at this desk (e.g. PIN registration, renewals, clearances)"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                      Official Department Email
                    </label>
                    <Input
                      type="email"
                      value={companyEmail}
                      onChange={(e) => setCompanyEmail(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                      Department Phone Line
                    </label>
                    <Input
                      type="tel"
                      value={companyPhone}
                      onChange={(e) => setCompanyPhone(e.target.value)}
                      placeholder="+254 7XX XXX XXX"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                      Agency / Registration Code
                    </label>
                    <Input
                      type="text"
                      value={registrationNumber}
                      onChange={(e) => setRegistrationNumber(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                      Update Department Logo
                    </label>
                    <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-600 transition hover:border-red-500">
                      <ImagePlus className="h-4 w-4 shrink-0 text-neutral-400" />
                      <span className="truncate">
                        {logoFile ? logoFile.name : 'Choose a new logo image'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleLogoChange(e.target.files?.[0])}
                      />
                    </label>
                  </div>
                </div>

                <div className="mt-6 flex justify-end border-t border-neutral-100 pt-5">
                  <Button
                    type="submit"
                    size="lg"
                    disabled={saving || !isOnline}
                  >
                    <Save className="h-4 w-4" />
                    <span>{saving ? 'Saving Desk Settings...' : 'Save Department Settings'}</span>
                  </Button>
                </div>
              </Card>
            </motion.form>
          </motion.div>
        )}
      </main>
    </div>
  );
};
