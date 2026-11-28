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
  Users,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useState} from 'react';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {Card} from '../components/ui/card.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';
import {
  bannerReveal,
  FAST_TRANSITION,
  staggerContainer,
  staggerItem,
} from '../lib/motion.ts';

export const DepartmentPublicPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {slug} = useParams({from: '/departments/$slug'});
  const {user, isOnline} = useHuduma();
  const toast = useToast();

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
        to: '/register',
        search: {mode: 'citizen', join: dept.slug},
      });
      return;
    }

    if (dept.isBlocked) {
      const msg = 'This department desk is currently blocked by centre administration.';
      setActionErr(msg);
      toast.warning(msg);
      return;
    }

    if (user.role !== 'citizen') {
      if (
        user.role === 'admin' ||
        user.role === 'manager' ||
        user.departmentId === dept.id
      ) {
        void navigate({to: '/channels/$channelId', params: {channelId: dept.slug}});
      } else {
        const msg = 'Only citizen accounts join department service rooms for personal inquiries.';
        setActionErr(msg);
        toast.info(msg);
      }
      return;
    }

    setJoining(true);
    try {
      await api.joinDepartment(dept.slug);
      fireCelebrationConfetti();
      await queryClient.invalidateQueries({queryKey: ['public-department', slug]});
      await queryClient.invalidateQueries({queryKey: ['channels']});
      const msg = `${dept.name} has been added to your personal chats.`;
      setActionMsg(msg);
      toast.success(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to join department';
      setActionErr(msg);
      toast.error(msg);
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
      const msg = `${dept.name} removed from your chat list.`;
      setActionMsg(msg);
      toast.info(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update membership';
      setActionErr(msg);
      toast.error(msg);
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-white text-black">
      <SiteHeader branding={branding} activeTab="none" joinSlug={slug} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10 lg:py-14">
        <div className="mb-6">
          <Link
            to="/centre"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 transition hover:text-black"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to {branding?.centerName || 'Huduma Centre'}</span>
          </Link>
        </div>

        {isLoading ? (
          <div className="py-16 text-sm text-neutral-600">Loading department profile...</div>
        ) : error || !dept ? (
          <Card className="rounded-xl p-8">
            <h1 className="font-display text-2xl font-bold text-black">
              Department Desk Not Found
            </h1>
            <p className="mt-2 text-sm text-neutral-600">
              The requested service department could not be located at this Huduma Centre.
            </p>
            <Link to="/info" className="mt-5 inline-block">
              <Button>Return to Centre Directory</Button>
            </Link>
          </Card>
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

                <AnimatePresence>
                  {actionMsg && (
                    <motion.div
                      key="dept-action-msg"
                      {...bannerReveal}
                      className="mt-5 flex items-center gap-2 rounded-lg border border-neutral-300 bg-neutral-50 px-4 py-3 text-xs font-medium text-black"
                    >
                      <Check className="h-4 w-4 shrink-0 text-red-600" />
                      <span>{actionMsg}</span>
                    </motion.div>
                  )}
                  {actionErr && (
                    <motion.div
                      key="dept-action-err"
                      {...bannerReveal}
                      className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
                    >
                      {actionErr}
                    </motion.div>
                  )}
                </AnimatePresence>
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

                  {dept.isBlocked && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
                      This department room is currently blocked by the centre administrator and is
                      not accepting new citizen inquiries.
                    </div>
                  )}

                  {!user ? (
                    dept.isBlocked ? null : (
                      <div className="space-y-3">
                        <Button
                          size="lg"
                          className="w-full"
                          onClick={() => void handleJoinUs()}
                        >
                          <span>Join Us — Start Personal Chat</span>
                          <ArrowRight className="h-4 w-4" />
                        </Button>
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
                    )
                  ) : user.role === 'citizen' ? (
                    isJoined ? (
                      <div className="space-y-2.5">
                        <Button
                          size="lg"
                          className="w-full"
                          onClick={() =>
                            void navigate({
                              to: '/channels/$channelId',
                              params: {channelId: dept.slug},
                            })
                          }
                        >
                          <MessageSquare className="h-4 w-4" />
                          <span>Open Personal Chat</span>
                        </Button>
                        <Button
                          variant="outline"
                          className="w-full"
                          disabled={joining || !isOnline}
                          onClick={() => void handleLeave()}
                        >
                          Remove from My Chats
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="lg"
                        className="w-full"
                        disabled={joining || !isOnline || Boolean(dept.isBlocked)}
                        onClick={() => void handleJoinUs()}
                      >
                        <span>
                          {dept.isBlocked
                            ? 'Department Currently Blocked'
                            : joining
                              ? 'Adding to Your Chats...'
                              : 'Join Us'}
                        </span>
                        {!dept.isBlocked && <ArrowRight className="h-4 w-4" />}
                      </Button>
                    )
                  ) : (
                    <div className="space-y-2.5">
                      <Button
                        size="lg"
                        className="w-full"
                        onClick={() =>
                          void navigate({
                            to: '/channels/$channelId',
                            params: {
                              channelId:
                                user.role === 'admin' ||
                                user.role === 'manager' ||
                                user.departmentId === dept.id
                                  ? dept.slug
                                  : 'general',
                            },
                          })
                        }
                      >
                        <span>
                          {user.role === 'manager' ? 'Inspect Desk Chats' : 'Go to Desk Workspace'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                      {(user.role === 'admin' ||
                        user.role === 'manager' ||
                        user.departmentId === dept.id) && (
                        <Link
                          to="/poster"
                          search={{type: 'department', dept: dept.slug}}
                          className="block"
                        >
                          <Button variant="subtle" className="w-full">
                            <QrCode className="h-3.5 w-3.5 text-red-600" />
                            <span>Request Counter QR Poster</span>
                          </Button>
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* 01-03 Department Details */}
            <motion.section
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
              className="grid gap-6 border-b border-neutral-200 pb-12 md:grid-cols-3"
            >
              <motion.div
                variants={staggerItem}
                whileHover={{y: -2}}
                transition={FAST_TRANSITION}
                className="rounded-xl border border-neutral-200 bg-white p-6"
              >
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
              </motion.div>

              <motion.div
                variants={staggerItem}
                whileHover={{y: -2}}
                transition={FAST_TRANSITION}
                className="rounded-xl border border-neutral-200 bg-white p-6"
              >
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
              </motion.div>

              <motion.div
                variants={staggerItem}
                whileHover={{y: -2}}
                transition={FAST_TRANSITION}
                className="rounded-xl border border-neutral-200 bg-white p-6"
              >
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
              </motion.div>
            </motion.section>

            {/* Other Service Desks */}
            {otherDepartments.length > 0 && (
              <section>
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl font-bold text-black">
                    Other Huduma Service Desks
                  </h2>
                  <Link
                    to="/centre"
                    className="text-xs font-semibold text-red-600 hover:underline"
                  >
                    View full centre directory &rarr;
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

      <SiteFooter branding={branding} />
    </div>
  );
};
