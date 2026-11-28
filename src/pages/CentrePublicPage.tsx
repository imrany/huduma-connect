import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  ArrowRight,
  Building2,
  Clock,
  Hash,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Printer,
  Search,
} from 'lucide-react';
import {motion} from 'motion/react';
import React, {useMemo, useState} from 'react';
import {HudumaLogo} from '../components/HudumaLogo.tsx';
import {QrCodeSvg} from '../components/QrCodeSvg.tsx';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {Card} from '../components/ui/card.tsx';
import {Input} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api} from '../lib/api.ts';

export const CentrePublicPage: React.FC = () => {
  const navigate = useNavigate();
  const {user} = useHuduma();
  const [searchQuery, setSearchQuery] = useState('');

  const {data: bootstrap, isLoading} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const branding = bootstrap?.branding;
  const centerName = branding?.centerName || 'Huduma Centre';
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);
  const deptSignupDisabled = bootstrap?.departmentSignupMode === 'disabled';
  const liveDepts = (bootstrap?.departments || []).filter((d) => !d.isGeneral);

  const filteredDepts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return liveDepts;
    return liveDepts.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.shortCode.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        (d.counterNumber && d.counterNumber.toLowerCase().includes(q)) ||
        (d.officeLocation && d.officeLocation.toLowerCase().includes(q)),
    );
  }, [liveDepts, searchQuery]);

  const centreJoinUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/register?mode=citizen`
      : 'https://huduma.hub/register?mode=citizen';

  return (
    <div className="flex min-h-screen flex-col bg-white text-black">
      <SiteHeader branding={branding} activeTab="centre" isFirstRunSetup={isFirstRunSetup} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12 lg:py-16">
        {/* Hero */}
        <motion.section
          initial={{opacity: 0, y: 8}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.2}}
          className="grid gap-10 border-b border-neutral-200 pb-12 lg:grid-cols-12 lg:items-end"
        >
          <div className="lg:col-span-8">
            <div className="font-mono text-xs font-semibold uppercase tracking-wider text-[#15803D]">
              Huduma Centre Public Directory · Hosted on Huduma Hub
            </div>

            <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-center">
              <HudumaLogo
                logoUrl={branding?.logoUrl}
                alt={centerName}
                size="xl"
                framed
              />
              <div>
                <h1
                  className="font-display text-3xl font-bold tracking-tight text-black sm:text-5xl"
                  style={{textWrap: 'balance'}}
                >
                  {centerName}
                </h1>
                {branding?.centerLocation && (
                  <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-neutral-700">
                    <MapPin className="h-4 w-4 shrink-0 text-red-600" />
                    <span>{branding.centerLocation}</span>
                  </p>
                )}
              </div>
            </div>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-neutral-700">
              {branding?.centerDescription ||
                `${centerName} uses Huduma Hub to connect citizens directly with counter officers across public agencies—combining a shared reception lobby with private 1-to-1 service desk rooms.`}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              {user ? (
                <Button
                  size="lg"
                  onClick={() =>
                    void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
                  }
                >
                  <span>Enter #general Reception</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : isFirstRunSetup ? (
                <Link to="/login">
                  <Button size="lg">
                    <span>Launch Centre Setup</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              ) : (
                <Link to="/register" search={{mode: 'citizen'}}>
                  <Button size="lg">
                    <span>Register &amp; Connect to Desks</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              )}

              {!user && !isFirstRunSetup && (
                <Link to="/login">
                  <Button variant="outline" size="lg">
                    <span>Sign In</span>
                  </Button>
                </Link>
              )}

              {user?.role === 'admin' && (
                <Link to="/poster" search={{type: 'centre'}}>
                  <Button variant="outline" size="lg">
                    <Printer className="h-4 w-4" />
                    <span>Centre QR Poster</span>
                  </Button>
                </Link>
              )}
            </div>
          </div>

          {/* Live Centre Profile & Activity */}
          <div className="space-y-5 lg:col-span-4 lg:border-l lg:border-neutral-200 lg:pl-8">
            <div>
              <div className="text-xs font-semibold text-black">Live Centre Metrics</div>
              {isLoading ? (
                <p className="mt-2 text-xs text-neutral-500">Loading centre status...</p>
              ) : bootstrap?.hasAdmin ? (
                <div className="mt-3 grid grid-cols-3 gap-4">
                  <div>
                    <div className="font-mono text-2xl font-bold text-black tabular-nums">
                      {bootstrap.stats.departmentCount}
                    </div>
                    <div className="mt-0.5 text-xs text-neutral-500">Desks</div>
                  </div>
                  <div>
                    <div className="font-mono text-2xl font-bold text-black tabular-nums">
                      {bootstrap.stats.citizenCount}
                    </div>
                    <div className="mt-0.5 text-xs text-neutral-500">Citizens</div>
                  </div>
                  <div>
                    <div className="font-mono text-2xl font-bold text-black tabular-nums">
                      {bootstrap.stats.messageCount}
                    </div>
                    <div className="mt-0.5 text-xs text-neutral-500">Messages</div>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-xs leading-relaxed text-neutral-600">
                  Initial centre setup has not been completed yet.
                </p>
              )}
            </div>

            <div className="space-y-2 border-t border-neutral-200 pt-4 text-xs text-neutral-700">
              {branding?.serviceHours && (
                <div className="flex items-start gap-2">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-500" />
                  <span>{branding.serviceHours}</span>
                </div>
              )}
              {branding?.supportEmail && (
                <div className="flex items-start gap-2">
                  <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-500" />
                  <span>{branding.supportEmail}</span>
                </div>
              )}
              {branding?.supportPhone && (
                <div className="flex items-start gap-2">
                  <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-500" />
                  <span className="font-mono tabular-nums">{branding.supportPhone}</span>
                </div>
              )}
            </div>
          </div>
        </motion.section>

        {/* Public Reception Lobby + Walk-In QR Check-In */}
        <section className="grid gap-8 border-b border-neutral-200 py-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-8">
            <div className="flex items-center gap-2 text-xs font-semibold text-red-600">
              <Hash className="h-4 w-4" />
              <span>01. Public Reception Room</span>
            </div>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-black">
              #general Reception Lobby for {centerName}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-700">
              Every citizen, agency desk officer, and centre administrator meets in{' '}
              <span className="font-semibold text-black">#general</span> for immediate counter
              directions, queue updates, required document checklists, and official centre-wide
              announcements.
            </p>
            <div className="mt-5">
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  user
                    ? void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
                    : void navigate({to: '/login', search: {mode: 'login'}})
                }
              >
                <span>{user ? 'Open #general Lobby' : 'Sign In to Join #general'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <div className="lg:col-span-4 lg:flex lg:justify-end">
            <div className="inline-flex items-center gap-4 rounded-xl border border-neutral-200 bg-white p-4">
              <QrCodeSvg value={centreJoinUrl} size={92} className="shrink-0" />
              <div className="text-xs">
                <div className="font-semibold text-black">Scan to Connect</div>
                <p className="mt-1 text-neutral-600">
                  Mobile check-in link for {centerName} on Huduma Hub.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Registered Service Desks Directory */}
        <section className="py-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-black">
                02. Service Desks &amp; Counters at {centerName}
              </h2>
              <p className="mt-1 text-sm text-neutral-600">
                Select any government service desk below to inspect requirements, operating hours,
                and open a private 1-to-1 chat.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {!isFirstRunSetup && !user && !deptSignupDisabled && (
                <Link
                  to="/register"
                  search={{mode: 'department'}}
                  className="text-sm font-semibold text-red-600 hover:underline whitespace-nowrap"
                >
                  Register a Department Desk &rarr;
                </Link>
              )}
              {liveDepts.length > 0 && (
                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                  <Input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search counters or desks..."
                    className="pl-9 text-xs"
                  />
                </div>
              )}
            </div>
          </div>

          {isLoading ? (
            <div className="mt-6 text-sm text-neutral-500">Loading service desks...</div>
          ) : liveDepts.length === 0 ? (
            <Card className="mt-6 rounded-xl p-6 text-sm text-neutral-600">
              {isFirstRunSetup
                ? 'Complete the first-time administrator setup to initialize the centre and begin registering government department desks.'
                : deptSignupDisabled
                  ? `No specialized agency counters are listed at ${centerName} yet. Visit #general for general assistance.`
                  : `No specialized agency counters have been registered at ${centerName} yet. Agency officers can register their counter or citizens can visit #general for assistance.`}
            </Card>
          ) : filteredDepts.length === 0 ? (
            <Card className="mt-6 rounded-xl p-6 text-sm text-neutral-600">
              No service desks match &ldquo;{searchQuery}&rdquo;.
            </Card>
          ) : (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {filteredDepts.map((dept) => (
                <Link
                  key={dept.id}
                  to="/departments/$slug"
                  params={{slug: dept.slug}}
                  className="group flex items-start gap-4 rounded-xl border border-neutral-200 bg-white p-5 transition hover:border-black"
                >
                  {dept.logoUrl ? (
                    <img
                      src={dept.logoUrl}
                      alt={dept.name}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 shrink-0 rounded-lg border border-neutral-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-black">
                      <Building2 className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate font-display text-base font-semibold text-black group-hover:underline">
                        {dept.name}
                      </h3>
                      <span className="font-mono text-xs font-semibold text-red-600 shrink-0">
                        {dept.shortCode}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-neutral-700">
                      {dept.description}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-neutral-600">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        {dept.counterNumber && (
                          <span className="inline-flex items-center gap-1 font-medium text-black">
                            <MessageSquare className="h-3.5 w-3.5 text-red-600" />
                            {dept.counterNumber}
                          </span>
                        )}
                        {(dept.floorWing || dept.officeLocation) && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-neutral-500" />
                            {[dept.floorWing, dept.officeLocation].filter(Boolean).join(' · ')}
                          </span>
                        )}
                        {dept.serviceHours && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-neutral-500" />
                            {dept.serviceHours}
                          </span>
                        )}
                      </div>
                      <span className="font-semibold text-red-600">
                        Open Desk &rarr;
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>

      <SiteFooter branding={branding} />
    </div>
  );
};
