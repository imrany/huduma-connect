import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  ArrowRight,
  Building2,
  Clock,
  Hash,
  KeyRound,
  Lock,
  MapPin,
  MessageSquare,
  Wifi,
} from 'lucide-react';
import {motion} from 'motion/react';
import React from 'react';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {Card} from '../components/ui/card.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api} from '../lib/api.ts';
import {FAST_TRANSITION, staggerContainer, staggerItem} from '../lib/motion.ts';

export const InfoPage: React.FC = () => {
  const navigate = useNavigate();
  const {user} = useHuduma();

  const {data: bootstrap, isLoading} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const branding = bootstrap?.branding;
  const liveDepts = (bootstrap?.departments || []).filter((d) => !d.isGeneral);
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);
  const deptSignupDisabled = bootstrap?.departmentSignupMode === 'disabled';

  return (
    <div className="flex min-h-screen flex-col bg-white text-black">
      <SiteHeader
        branding={branding}
        activeTab="info"
        isFirstRunSetup={isFirstRunSetup}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12 lg:py-16">
        {/* Hero */}
        <motion.section
          initial={{opacity: 0, y: 8}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.2}}
          className="grid gap-10 border-b border-neutral-200 pb-12 lg:grid-cols-12 lg:items-end"
        >
          <div className="lg:col-span-8">
            <div className="font-mono text-xs font-semibold uppercase tracking-wider text-red-600">
              Public Service Communication Architecture
            </div>
            <h1
              className="mt-3 font-display text-3xl font-bold tracking-tight text-black sm:text-5xl"
              style={{textWrap: 'balance'}}
            >
              One structured workspace for every Huduma Centre service inquiry.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-neutral-700">
              Huduma Hub replaces crowded reception queues, lost ticket slips, and guesswork across
              agency counters with real-time service rooms—combining a shared public lobby with
              personal, private department chats.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-4">
              {user ? (
                <Button
                  size="lg"
                  onClick={() =>
                    void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
                  }
                >
                  <span>Return to Channels</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <>
                  <Link
                    to="/login"
                    search={{mode: isFirstRunSetup ? 'login' : 'citizen'}}
                  >
                    <Button size="lg">
                      <span>
                        {isFirstRunSetup ? 'Launch First-Time Setup' : 'Create Citizen Account'}
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                  {!isFirstRunSetup && !deptSignupDisabled && (
                    <Link
                      to="/login"
                      search={{mode: 'department'}}
                    >
                      <Button variant="outline" size="lg">
                        <span>Register a Department Desk</span>
                      </Button>
                    </Link>
                  )}
                </>
              )}
              {!isFirstRunSetup && bootstrap?.hasAdmin && (
                <Link to="/centre">
                  <Button variant="outline" size="lg">
                    <span>Visit {branding?.centerName || 'Huduma Centre'}</span>
                  </Button>
                </Link>
              )}
            </div>
          </div>

          {/* Live Telemetry Summary */}
          <div className="lg:col-span-4 lg:border-l lg:border-neutral-200 lg:pl-8">
            <div className="text-xs font-semibold text-black">Live Centre Activity</div>
            {isLoading ? (
              <p className="mt-2 text-xs text-neutral-500">Loading centre status...</p>
            ) : bootstrap?.hasAdmin ? (
              <div className="mt-4 grid grid-cols-3 gap-4">
                <div>
                  <div className="font-mono text-2xl font-bold text-black tabular-nums">
                    {bootstrap.stats.departmentCount}
                  </div>
                  <div className="mt-0.5 text-xs text-neutral-500">Departments</div>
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
                Initial administrator setup has not been completed yet. Start setup to activate{' '}
                <span className="font-semibold text-black">#general</span> and agency rooms.
              </p>
            )}
            {branding?.centerLocation && (
              <div className="mt-5 border-t border-neutral-200 pt-4 text-xs text-neutral-600">
                <span className="font-semibold text-black">Branch: </span>
                {branding.centerLocation}
                {branding.supportPhone ? ` · ${branding.supportPhone}` : ''}
              </div>
            )}
          </div>
        </motion.section>

        {/* What the System Solves & How It Works */}
        <section className="border-b border-neutral-200 py-12">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold tracking-tight text-black">
              What Huduma Hub does and what it solves
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-neutral-700">
              Citizens visiting a multi-agency service centre often queue at the wrong counter, lack
              document checklists before arrival, or lose track of follow-ups. Huduma Hub
              organizes every service into clear channels with instant status feedback.
            </p>
          </div>

          <motion.div
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
            className="mt-8 grid gap-6 md:grid-cols-2"
          >
            <motion.div
              variants={staggerItem}
              whileHover={{y: -2}}
              transition={FAST_TRANSITION}
              className="rounded-xl border border-neutral-200 bg-white p-6"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-red-600">01</span>
                <Hash className="h-4 w-4 text-red-600" />
              </div>
              <h3 className="mt-3 font-display text-lg font-semibold text-black">
                Shared #general Public Lobby
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-neutral-700">
                All citizens, department officers, and centre administrators share one real-time
                reception room for general guidance, branch advisories, document checklists, and
                broadcast notices.
              </p>
            </motion.div>

            <motion.div
              variants={staggerItem}
              whileHover={{y: -2}}
              transition={FAST_TRANSITION}
              className="rounded-xl border border-neutral-200 bg-white p-6"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-red-600">02</span>
                <Lock className="h-4 w-4 text-red-600" />
              </div>
              <h3 className="mt-3 font-display text-lg font-semibold text-black">
                Personal Department Chats
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-neutral-700">
                Citizens select the Huduma departments they need during onboarding or from public
                desk pages and converse 1-to-1 personally with each department, while department
                officers manage all their incoming client chats in one inbox.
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
                <Wifi className="h-4 w-4 text-red-600" />
              </div>
              <h3 className="mt-3 font-display text-lg font-semibold text-black">
                Offline-First PWA & Low-Bandwidth Sync
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-neutral-700">
                Built as an installable Progressive Web App with IndexedDB caching and a resilient
                outbox. Citizens on slow or interrupted mobile networks can draft messages, attach
                documents or voice notes, and sync automatically on reconnection.
              </p>
            </motion.div>

            <motion.div
              variants={staggerItem}
              whileHover={{y: -2}}
              transition={FAST_TRANSITION}
              className="rounded-xl border border-neutral-200 bg-white p-6"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-red-600">04</span>
                <KeyRound className="h-4 w-4 text-red-600" />
              </div>
              <h3 className="mt-3 font-display text-lg font-semibold text-black">
                Verified Identities, Quick Passcodes & Recovery Security
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-neutral-700">
                Citizens verify with full name, phone number, National ID, and an optional quick
                login passcode for faster repeat visits. Administrators and department desks receive
                recovery email verification and single-use backup recovery codes.
              </p>
            </motion.div>
          </motion.div>
        </section>

        {/* Role Matrix */}
        <section className="border-b border-neutral-200 py-12">
          <h2 className="font-display text-2xl font-bold tracking-tight text-black">
            Access Roles Across the Platform
          </h2>
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
            className="mt-6 grid gap-6 md:grid-cols-3"
          >
            <motion.div variants={staggerItem} className="border-t-2 border-neutral-300 pt-4">
              <div className="text-sm font-semibold text-black">Citizens & Clients</div>
              <p className="mt-1.5 text-sm leading-relaxed text-neutral-700">
                Register with verified phone & ID, pick the Huduma departments to add to your
                chats, converse 1-to-1 personally with officers, attach documents or voice notes,
                and sign in fast with password or quick passcode.
              </p>
            </motion.div>
            <motion.div variants={staggerItem} className="border-t-2 border-red-600 pt-4">
              <div className="text-sm font-semibold text-black">Department Service Desks</div>
              <p className="mt-1.5 text-sm leading-relaxed text-neutral-700">
                Create an agency room with official logo, counter number, wing, service hours, and a
                shareable public Join Us page. View all client chats in one inbox and reply
                personally.
              </p>
            </motion.div>
            <motion.div variants={staggerItem} className="border-t-2 border-black pt-4">
              <div className="text-sm font-semibold text-black">Centre Administrators</div>
              <p className="mt-1.5 text-sm leading-relaxed text-neutral-700">
                Configure branch branding during initial setup, monitor all communications across
                channels in real time, review Nodemailer & push delivery logs, manage users, and
                broadcast urgent advisories.
              </p>
            </motion.div>
          </motion.div>
        </section>

        {/* Live Registered Service Desks */}
        <section className="py-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-black">
                Registered Huduma Service Desks
              </h2>
              <p className="mt-1 text-sm text-neutral-600">
                Open any department&apos;s public desk page to view counter details, service hours,
                and click Join Us to add it to your personal chats.
              </p>
            </div>
            {!isFirstRunSetup && !user && !deptSignupDisabled && (
              <Link
                to="/login"
                search={{mode: 'department'}}
                className="text-sm font-semibold text-red-600 hover:underline"
              >
                Register another department &rarr;
              </Link>
            )}
          </div>

          {isLoading ? (
            <div className="mt-6 text-sm text-neutral-500">Loading registered desks...</div>
          ) : liveDepts.length === 0 ? (
            <Card className="mt-6 rounded-xl p-6 text-sm text-neutral-600">
              {isFirstRunSetup
                ? 'Complete the first-time administrator setup to initialize the centre and begin registering government department desks.'
                : deptSignupDisabled
                  ? 'No specialized department desks are listed yet. Centre administrators manage desk creation from the administration console.'
                  : 'No specialized department desks have been registered yet. Agency officers can register their counter from the Department Desk sign-up tab.'}
            </Card>
          ) : (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {liveDepts.map((dept) => (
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
                      <span className="font-mono text-xs font-semibold text-red-600">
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
                        Public Page &amp; Join Us &rarr;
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
