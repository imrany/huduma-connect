import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useParams} from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Clock,
  Hash,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  QrCode,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {motion} from 'motion/react';
import React, {useState} from 'react';
import {PWAInstallButton} from '../components/PWAInstallButton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';

export const DepartmentPublicPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {slug} = useParams({from: '/departments/$slug'});
  const {user, isOnline} = useHuduma();

  const [joining, setJoining] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const {data, isLoading, error} = useQuery({
    queryKey: ['public-department', slug, user?.id],
    queryFn: () => api.getPublicDepartment(slug),
    retry: 1,
  });

  const dept = data?.department;
  const branding = data?.branding;
  const otherDepartments = data?.otherDepartments || [];
  const isJoined = Boolean(data?.isJoined);

  const handleJoinUs = async () => {
    if (!dept) return;
    setActionErr(null);
    setActionMsg(null);

    if (!user) {
      void navigate({
        to: '/login',
        search: {mode: 'citizen', join: dept.slug},
      });
      return;
    }

    if (user.role !== 'citizen') {
      if (user.role === 'admin' || user.departmentId === dept.id) {
        void navigate({to: '/channels/$channelId', params: {channelId: dept.slug}});
      } else {
        setActionErr('Only citizen accounts join department service rooms for personal inquiries.');
      }
      return;
    }

    setJoining(true);
    try {
      await api.joinDepartment(dept.slug);
      fireCelebrationConfetti();
      await queryClient.invalidateQueries({queryKey: ['public-department', slug]});
      await queryClient.invalidateQueries({queryKey: ['channels']});
      setActionMsg(`${dept.name} has been added to your personal chats.`);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to join department');
    } finally {
      setJoining(false);
    }
  };

  const handleLeave = async () => {
    if (!dept || !user) return;
    setActionErr(null);
    setActionMsg(null);
    setJoining(true);
    try {
      await api.leaveDepartment(dept.slug);
      await queryClient.invalidateQueries({queryKey: ['public-department', slug]});
      await queryClient.invalidateQueries({queryKey: ['channels']});
      setActionMsg(`${dept.name} removed from your chat list.`);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to update membership');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-black">
      {/* 3-Zone Top Bar */}
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <Link to="/info" className="flex items-center gap-3 shrink-0">
            {branding?.logoUrl ? (
              <img
                src={branding.logoUrl}
                alt={branding.appName}
                className="h-8 w-8 rounded-lg border border-neutral-200 object-cover"
              />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-600 text-white">
                <ShieldCheck className="h-4 w-4" />
              </div>
            )}
            <span className="font-display text-base font-bold tracking-tight text-black whitespace-nowrap">
              {branding?.appName || 'Huduma Connect'}
            </span>
          </Link>

          <nav className="hidden items-center gap-6 md:flex">
            <Link
              to="/info"
              className="border-b-2 border-transparent py-1 text-sm font-medium text-neutral-600 transition hover:text-black whitespace-nowrap shrink-0"
            >
              About System
            </Link>
            {!user && (
              <>
                <Link
                  to="/login"
                  search={{mode: 'login'}}
                  className="border-b-2 border-transparent py-1 text-sm font-medium text-neutral-600 transition hover:text-black whitespace-nowrap shrink-0"
                >
                  Sign In
                </Link>
                <Link
                  to="/login"
                  search={{mode: 'citizen'}}
                  className="border-b-2 border-transparent py-1 text-sm font-medium text-neutral-600 transition hover:text-black whitespace-nowrap shrink-0"
                >
                  Citizen Account
                </Link>
              </>
            )}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton />
            {user ? (
              <button
                type="button"
                onClick={() =>
                  void navigate({
                    to: '/channels/$channelId',
                    params: {channelId: isJoined ? dept?.slug || 'general' : 'general'},
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-700 whitespace-nowrap shrink-0"
              >
                <span>Open Workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <Link
                to="/login"
                search={{mode: 'login', join: slug}}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-700 whitespace-nowrap shrink-0"
              >
                <span>Sign In</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10 lg:py-14">
        <div className="mb-6">
          <Link
            to="/info"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 transition hover:text-black"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>All Huduma Service Desks</span>
          </Link>
        </div>

        {isLoading ? (
          <div className="py-16 text-sm text-neutral-600">Loading department profile...</div>
        ) : error || !dept ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-8">
            <h1 className="font-display text-2xl font-bold text-black">
              Department Desk Not Found
            </h1>
            <p className="mt-2 text-sm text-neutral-600">
              The requested service department could not be located at this Huduma Centre.
            </p>
            <Link
              to="/info"
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700"
            >
              <span>Return to Centre Directory</span>
            </Link>
          </div>
        ) : (
          <motion.div
            initial={{opacity: 0, y: 8}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.18}}
            className="space-y-12"
          >
            {/* Hero Profile Header */}
            <section className="grid gap-8 border-b border-neutral-200 pb-10 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-8">
                <div className="flex items-start gap-5">
                  {dept.logoUrl ? (
                    <img
                      src={dept.logoUrl}
                      alt={dept.name}
                      referrerPolicy="no-referrer"
                      className="h-20 w-20 shrink-0 rounded-2xl border border-neutral-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-neutral-200 bg-neutral-50 text-black">
                      <Building2 className="h-8 w-8" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                      <span className="font-mono text-red-600">{dept.shortCode}</span>
                      {dept.registrationNumber && (
                        <>
                          <span className="text-neutral-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-neutral-600">{dept.registrationNumber}</span>
                        </>
                      )}
                      {dept.counterNumber && (
                        <>
                          <span className="text-neutral-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-red-600">
                            Counter {dept.counterNumber.replace(/^counter\s+/i, '')}
                          </span>
                        </>
                      )}
                    </div>

                    <h1
                      className="mt-2 font-display text-3xl font-bold tracking-tight text-black sm:text-4xl"
                      style={{textWrap: 'balance'}}
                    >
                      {dept.name}
                    </h1>
                    <p className="mt-3 max-w-2xl text-base leading-relaxed text-neutral-700">
                      {dept.description}
                    </p>
                  </div>
                </div>

                {actionMsg && (
                  <div className="mt-5 flex items-center gap-2 rounded-lg border border-neutral-300 bg-neutral-50 px-4 py-3 text-xs font-medium text-black">
                    <Check className="h-4 w-4 shrink-0 text-red-600" />
                    <span>{actionMsg}</span>
                  </div>
                )}
                {actionErr && (
                  <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                    {actionErr}
                  </div>
                )}
              </div>

              {/* Action Column */}
              <div className="lg:col-span-4 lg:border-l lg:border-neutral-200 lg:pl-8">
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-neutral-600">
                    <span className="inline-flex items-center gap-1.5 font-medium text-black">
                      <Users className="h-4 w-4 text-red-600" />
                      <span>Citizens Connected</span>
                    </span>
                    <span className="font-mono text-base font-bold text-black tabular-nums">
                      {data.joinedCount}
                    </span>
                  </div>

                  {!user ? (
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={() => void handleJoinUs()}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-red-700"
                      >
                        <span>Join Us — Start Personal Chat</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                      <p className="text-xs leading-relaxed text-neutral-600">
                        Create a citizen account or{' '}
                        <Link
                          to="/login"
                          search={{mode: 'login', join: dept.slug}}
                          className="font-semibold text-red-600 hover:underline"
                        >
                          sign in
                        </Link>{' '}
                        to add {dept.name} to your personal service chats.
                      </p>
                    </div>
                  ) : user.role === 'citizen' ? (
                    isJoined ? (
                      <div className="space-y-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            void navigate({
                              to: '/channels/$channelId',
                              params: {channelId: dept.slug},
                            })
                          }
                          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-red-700"
                        >
                          <MessageSquare className="h-4 w-4" />
                          <span>Open Personal Chat</span>
                        </button>
                        <button
                          type="button"
                          disabled={joining || !isOnline}
                          onClick={() => void handleLeave()}
                          className="w-full rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50 disabled:opacity-50"
                        >
                          Remove from My Chats
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={joining || !isOnline}
                        onClick={() => void handleJoinUs()}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                      >
                        <span>{joining ? 'Adding to Your Chats...' : 'Join Us'}</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    )
                  ) : (
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          void navigate({
                            to: '/channels/$channelId',
                            params: {
                              channelId:
                                user.role === 'admin' || user.departmentId === dept.id
                                  ? dept.slug
                                  : 'general',
                            },
                          })
                        }
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-red-700"
                      >
                        <span>Go to Desk Workspace</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                      {(user.role === 'admin' || user.departmentId === dept.id) && (
                        <Link
                          to="/poster"
                          search={{type: 'department', dept: dept.slug}}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2.5 text-xs font-semibold text-black transition hover:border-red-600 hover:text-red-600"
                        >
                          <QrCode className="h-3.5 w-3.5 text-red-600" />
                          <span>Request Counter QR Poster</span>
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* 01-03 Department Details */}
            <section className="grid gap-6 border-b border-neutral-200 pb-12 md:grid-cols-3">
              <div className="rounded-xl border border-neutral-200 bg-white p-6">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-red-600">01</span>
                  <MapPin className="h-4 w-4 text-red-600" />
                </div>
                <h2 className="mt-3 font-display text-lg font-bold text-black">
                  Counter & Location
                </h2>
                <dl className="mt-4 space-y-2.5 text-sm">
                  <div>
                    <dt className="text-xs text-neutral-500">Counter Number</dt>
                    <dd className="font-medium text-black">
                      {dept.counterNumber || 'Assigned at main reception'}
                    </dd>
                  </div>
                  {dept.floorWing && (
                    <div>
                      <dt className="text-xs text-neutral-500">Floor / Wing</dt>
                      <dd className="font-medium text-black">{dept.floorWing}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-xs text-neutral-500">Huduma Centre Branch</dt>
                    <dd className="font-medium text-black">
                      {dept.officeLocation || branding?.centerLocation || 'Main Centre'}
                    </dd>
                  </div>
                  {dept.serviceHours && (
                    <div>
                      <dt className="text-xs text-neutral-500">Service Hours</dt>
                      <dd className="inline-flex items-center gap-1.5 font-medium text-black">
                        <Clock className="h-3.5 w-3.5 text-red-600" />
                        <span>{dept.serviceHours}</span>
                      </dd>
                    </div>
                  )}
                </dl>
              </div>

              <div className="rounded-xl border border-neutral-200 bg-white p-6">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-red-600">02</span>
                  <Hash className="h-4 w-4 text-red-600" />
                </div>
                <h2 className="mt-3 font-display text-lg font-bold text-black">
                  Services Offered
                </h2>
                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-neutral-700">
                  {dept.servicesOffered || dept.description}
                </p>
              </div>

              <div className="rounded-xl border border-neutral-200 bg-white p-6">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-red-600">03</span>
                  <Phone className="h-4 w-4 text-red-600" />
                </div>
                <h2 className="mt-3 font-display text-lg font-bold text-black">
                  Official Desk Contacts
                </h2>
                <dl className="mt-4 space-y-3 text-sm">
                  {dept.companyEmail && (
                    <div>
                      <dt className="text-xs text-neutral-500">Official Email</dt>
                      <dd className="inline-flex items-center gap-1.5 font-medium text-black break-all">
                        <Mail className="h-3.5 w-3.5 shrink-0 text-red-600" />
                        <span>{dept.companyEmail}</span>
                      </dd>
                    </div>
                  )}
                  {dept.companyPhone && (
                    <div>
                      <dt className="text-xs text-neutral-500">Desk Phone Line</dt>
                      <dd className="inline-flex items-center gap-1.5 font-medium text-black">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-red-600" />
                        <span>{dept.companyPhone}</span>
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-xs text-neutral-500">Privacy Model</dt>
                    <dd className="text-xs leading-relaxed text-neutral-600">
                      Conversations started via Join Us open a personal 1-to-1 inquiry room with{' '}
                      {dept.name} officers.
                    </dd>
                  </div>
                </dl>
              </div>
            </section>

            {/* Other Service Desks */}
            {otherDepartments.length > 0 && (
              <section>
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl font-bold text-black">
                    Other Huduma Service Desks
                  </h2>
                  <Link
                    to="/info"
                    className="text-xs font-semibold text-red-600 hover:underline"
                  >
                    View full directory &rarr;
                  </Link>
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {otherDepartments.map((other) => (
                    <Link
                      key={other.id}
                      to="/departments/$slug"
                      params={{slug: other.slug}}
                      className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-4 transition hover:border-neutral-400"
                    >
                      {other.logoUrl ? (
                        <img
                          src={other.logoUrl}
                          alt={other.name}
                          className="h-10 w-10 shrink-0 rounded-lg border border-neutral-200 object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-black">
                          <Building2 className="h-4 w-4" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-black">
                            {other.name}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-red-600">
                            {other.shortCode}
                          </span>
                        </div>
                        <div className="truncate text-xs text-neutral-600">
                          {other.counterNumber
                            ? `Counter ${other.counterNumber.replace(/^counter\s+/i, '')}`
                            : other.officeLocation || 'Service Desk'}
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </motion.div>
        )}
      </main>
    </div>
  );
};
