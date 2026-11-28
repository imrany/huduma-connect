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
import {motion} from 'motion/react';
import React, {useEffect, useMemo, useState} from 'react';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {PWAInstallButton} from '../components/PWAInstallButton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';

export const DepartmentSettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {user, isOnline} = useHuduma();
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
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (user.role === 'citizen') {
      void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
    }
  }, [user, navigate]);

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

  if (!user || user.role === 'citizen') return null;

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
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);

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
      form.append('companyPhone', companyPhone);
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
      setStatusMsg('Department counter number, location, and desk details updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save department settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-black">
      <OfflineBanner />

      <header className="border-b border-neutral-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-8">
          <button
            type="button"
            onClick={() =>
              void navigate({
                to: '/channels/$channelId',
                params: {channelId: selectedSlug || 'general'},
              })
            }
            className="flex items-center gap-2 text-sm font-medium text-neutral-600 transition hover:text-black whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Room</span>
          </button>

          <h1 className="font-display text-base font-bold text-black whitespace-nowrap shrink-0">
            Department Desk Settings
          </h1>

          <div className="flex items-center gap-3 shrink-0">
            {selectedSlug && (
              <>
                <Link
                  to="/poster"
                  search={{type: 'department', dept: selectedSlug}}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700 whitespace-nowrap"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>Request Poster</span>
                </Link>
                <Link
                  to="/departments/$slug"
                  params={{slug: selectedSlug}}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-black transition hover:border-black whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-red-600" />
                  <span>Public Page</span>
                </Link>
              </>
            )}
            <PWAInstallButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
        {user.role === 'admin' && editableDepartments.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 pb-5">
            <div>
              <div className="text-xs font-semibold text-black">Select Department Desk</div>
              <p className="text-xs text-neutral-500">
                Choose a department to configure its Huduma counter number and location.
              </p>
            </div>
            <select
              value={selectedSlug}
              onChange={(e) => {
                setSelectedSlug(e.target.value);
                setStatusMsg(null);
                setErrorMsg(null);
              }}
              className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-sm font-medium text-black focus:border-red-600 focus:outline-none"
            >
              {editableDepartments.map((d) => (
                <option key={d.id} value={d.slug}>
                  {d.name} ({d.shortCode})
                </option>
              ))}
            </select>
          </div>
        )}

        {statusMsg && (
          <motion.div
            initial={{opacity: 0, y: -4}}
            animate={{opacity: 1, y: 0}}
            className="flex items-center gap-2 rounded-xl border border-neutral-300 bg-neutral-50 px-4 py-3 text-sm font-medium text-black"
          >
            <Check className="h-4 w-4 shrink-0 text-red-600" />
            <span>{statusMsg}</span>
          </motion.div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {errorMsg}
          </div>
        )}

        {loadingChannels || loadingDetail ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading department configuration...
          </div>
        ) : editableDepartments.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <Building2 className="mx-auto h-8 w-8 text-slate-400" />
            <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
              No Department Assigned
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Register or create a department first to configure its Huduma counter and location.
            </p>
          </div>
        ) : (
          <>
            {/* Live Citizen-Facing Preview Strip */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  {logoPreview ? (
                    <img
                      src={logoPreview}
                      alt={name || 'Department Logo'}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-xl border border-slate-200 object-cover shrink-0"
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
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Clock className="h-3.5 w-3.5" />
                          <span>{serviceHours}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Department Settings Form */}
            <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
              {/* Section 1: Huduma Counter & Physical Location */}
              <section className="rounded-2xl border border-slate-200 bg-white p-6">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Huduma Counter & Location
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Citizens see your counter number, floor, and centre branch inside the room header
                  and directory.
                </p>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Counter / Desk Number
                    </label>
                    <input
                      type="text"
                      required
                      value={counterNumber}
                      onChange={(e) => setCounterNumber(e.target.value)}
                      placeholder="e.g. Counter 14 or Desk B-03"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Floor / Wing
                    </label>
                    <input
                      type="text"
                      value={floorWing}
                      onChange={(e) => setFloorWing(e.target.value)}
                      placeholder="e.g. Ground Floor, East Wing"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Huduma Centre Branch / Physical Location
                    </label>
                    <input
                      type="text"
                      required
                      value={officeLocation}
                      onChange={(e) => setOfficeLocation(e.target.value)}
                      placeholder="e.g. Huduma Centre GPO, Nairobi"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Operating Service Hours
                    </label>
                    <input
                      type="text"
                      value={serviceHours}
                      onChange={(e) => setServiceHours(e.target.value)}
                      placeholder="e.g. Mon–Fri, 8:00 AM – 5:00 PM"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                    />
                  </div>
                </div>
              </section>

              {/* Section 2: Agency Details & Services */}
              <section className="rounded-2xl border border-slate-200 bg-white p-6">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Department Identity & Services
                </h3>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Department / Agency Name
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        Short Code
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={shortCode}
                        onChange={(e) => setShortCode(e.target.value.toUpperCase())}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700">
                        Accent
                      </label>
                      <input
                        type="color"
                        value={accentColor}
                        onChange={(e) => setAccentColor(e.target.value)}
                        className="h-[42px] w-full cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Channel Description
                    </label>
                    <input
                      type="text"
                      required
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Services Offered at This Counter
                    </label>
                    <textarea
                      rows={2}
                      value={servicesOffered}
                      onChange={(e) => setServicesOffered(e.target.value)}
                      placeholder="List citizen services processed at this desk (e.g. PIN registration, renewals, clearances)"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Official Department Email
                    </label>
                    <input
                      type="email"
                      value={companyEmail}
                      onChange={(e) => setCompanyEmail(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Department Phone Line
                    </label>
                    <input
                      type="tel"
                      value={companyPhone}
                      onChange={(e) => setCompanyPhone(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Agency / Registration Code
                    </label>
                    <input
                      type="text"
                      value={registrationNumber}
                      onChange={(e) => setRegistrationNumber(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-red-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Update Department Logo
                    </label>
                    <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-3.5 py-2 text-xs text-neutral-600 transition hover:border-red-500">
                      <ImagePlus className="h-4 w-4 shrink-0 text-slate-400" />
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
                  <button
                    type="submit"
                    disabled={saving || !isOnline}
                    className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Save className="h-4 w-4" />
                    <span>{saving ? 'Saving Desk Settings...' : 'Save Department Settings'}</span>
                  </button>
                </div>
              </section>
            </form>
          </>
        )}
      </main>
    </div>
  );
};
