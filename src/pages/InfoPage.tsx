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
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import {motion} from 'motion/react';
import React from 'react';
import {PWAInstallButton} from '../components/PWAInstallButton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api} from '../lib/api.ts';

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

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* 3-Zone Top Navigation Bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          {/* Zone 1: Brand Title */}
          <Link to="/info" className="flex items-center gap-3 shrink-0">
            {branding?.logoUrl ? (
              <img
                src={branding.logoUrl}
                alt={branding.appName}
                className="h-8 w-8 rounded-lg border border-slate-200 object-cover"
              />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <ShieldCheck className="h-4 w-4" />
              </div>
            )}
            <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              {branding?.appName || 'Huduma Connect'}
            </span>
          </Link>

          {/* Zone 2: Clean Single-Line Text Navigation */}
          <nav className="hidden items-center gap-6 md:flex">
            <span className="border-b-2 border-emerald-600 py-1 text-sm font-medium text-slate-900 whitespace-nowrap shrink-0">
              About System
            </span>
            {!isFirstRunSetup && (
              <>
                <Link
                  to="/login"
                  search={{mode: 'login'}}
                  className="border-b-2 border-transparent py-1 text-sm font-medium text-slate-500 transition hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  Sign In
                </Link>
                <Link
                  to="/login"
                  search={{mode: 'citizen'}}
                  className="border-b-2 border-transparent py-1 text-sm font-medium text-slate-500 transition hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  Citizen Account
                </Link>
                <Link
                  to="/login"
                  search={{mode: 'department'}}
                  className="border-b-2 border-transparent py-1 text-sm font-medium text-slate-500 transition hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  Department Registration
                </Link>
              </>
            )}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton />
            {user ? (
              <button
                type="button"
                onClick={() =>
                  void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 whitespace-nowrap shrink-0"
              >
                <span>Open Workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <Link
                to="/login"
                search={{mode: 'login'}}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <span>{isFirstRunSetup ? 'Start Setup' : 'Portal Sign In'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </div>

        {/* Mobile sub-nav */}
        {!isFirstRunSetup && (
          <div className="flex items-center gap-6 overflow-x-auto border-t border-slate-100 px-6 py-2.5 md:hidden">
            <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
              About System
            </span>
            <Link
              to="/login"
              search={{mode: 'login'}}
              className="text-xs font-semibold text-slate-500 whitespace-nowrap"
            >
              Sign In
            </Link>
            <Link
              to="/login"
              search={{mode: 'citizen'}}
              className="text-xs font-semibold text-slate-500 whitespace-nowrap"
            >
              Citizen Account
            </Link>
            <Link
              to="/login"
              search={{mode: 'department'}}
              className="text-xs font-semibold text-slate-500 whitespace-nowrap"
            >
              Department Registration
            </Link>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-6 py-12 lg:py-16">
        {/* Hero */}
        <motion.section
          initial={{opacity: 0, y: 8}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.2}}
          className="grid gap-10 border-b border-slate-200 pb-12 lg:grid-cols-12 lg:items-end"
        >
          <div className="lg:col-span-8">
            <div className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Public Service Communication Architecture
            </div>
            <h1
              className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl"
              style={{textWrap: 'balance'}}
            >
              One structured workspace for every Huduma Centre service inquiry.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600">
              {branding?.appName || 'Huduma Connect'} replaces crowded reception queues, lost ticket
              slips, and guesswork across agency counters with real-time Discord-inspired service
              rooms—combining a shared public lobby with private, verifiable department channels.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-4">
              {user ? (
                <button
                  type="button"
                  onClick={() =>
                    void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
                  }
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700"
                >
                  <span>Return to Channels</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <>
                  <Link
                    to="/login"
                    search={{mode: isFirstRunSetup ? 'login' : 'citizen'}}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700"
                  >
                    <span>
                      {isFirstRunSetup ? 'Launch First-Time Setup' : 'Create Citizen Account'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  {!isFirstRunSetup && (
                    <Link
                      to="/login"
                      search={{mode: 'department'}}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
                    >
                      <span>Register a Department Desk</span>
                    </Link>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Live Telemetry Summary */}
          <div className="lg:col-span-4 lg:border-l lg:border-slate-200 lg:pl-8">
            <div className="text-xs font-semibold text-slate-900">Live Centre Activity</div>
            {isLoading ? (
              <p className="mt-2 text-xs text-slate-500">Loading centre status...</p>
            ) : bootstrap?.hasAdmin ? (
              <div className="mt-4 grid grid-cols-3 gap-4">
                <div>
                  <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                    {bootstrap.stats.departmentCount}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">Departments</div>
                </div>
                <div>
                  <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                    {bootstrap.stats.citizenCount}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">Citizens</div>
                </div>
                <div>
                  <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                    {bootstrap.stats.messageCount}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">Messages</div>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Initial administrator setup has not been completed yet. Start setup to activate{' '}
                <span className="font-semibold text-slate-900">#general</span> and agency rooms.
              </p>
            )}
            {branding?.centerLocation && (
              <div className="mt-5 border-t border-slate-200 pt-4 text-xs text-slate-600">
                <span className="font-semibold text-slate-900">Branch: </span>
                {branding.centerLocation}
                {branding.supportPhone ? ` · ${branding.supportPhone}` : ''}
              </div>
            )}
          </div>
        </motion.section>

        {/* What the System Solves & How It Works */}
        <section className="border-b border-slate-200 py-12">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              What Huduma Connect does and what it solves
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Citizens visiting a multi-agency service centre often queue at the wrong counter, lack
              document checklists before arrival, or lose track of follow-ups. Huduma Connect
              organizes every service into clear channels with instant status feedback.
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-emerald-700">01</span>
                <Hash className="h-4 w-4 text-emerald-600" />
              </div>
              <h3 className="mt-3 font-display text-lg font-semibold text-slate-900">
                Shared #general Public Lobby
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                All citizens, department officers, and centre administrators share one real-time
                reception room for general guidance, branch advisories, document checklists, and
                broadcast notices.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-emerald-700">02</span>
                <Lock className="h-4 w-4 text-emerald-600" />
              </div>
              <h3 className="mt-3 font-display text-lg font-semibold text-slate-900">
                Isolated Private Department Desks
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Sensitive identity, tax, passport, or civil registration queries stay confidential.
                Citizens converse 1-to-1 with each department, while every department officer only
                sees <span className="font-medium text-slate-900">#general</span> and their own
                desk inquiries.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-emerald-700">03</span>
                <Wifi className="h-4 w-4 text-emerald-600" />
              </div>
              <h3 className="mt-3 font-display text-lg font-semibold text-slate-900">
                Offline-First PWA & Low-Bandwidth Sync
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Built as an installable Progressive Web App with IndexedDB caching and a resilient
                outbox. Citizens on slow or interrupted mobile networks can draft messages, attach
                documents or voice notes, and sync automatically on reconnection.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-emerald-700">04</span>
                <KeyRound className="h-4 w-4 text-emerald-600" />
              </div>
              <h3 className="mt-3 font-display text-lg font-semibold text-slate-900">
                Verified Identities, Quick Passcodes & Recovery Security
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Citizens verify with full name, phone number, National ID, and an optional quick
                login passcode for faster repeat visits. Administrators and department desks receive
                recovery email verification and single-use backup recovery codes.
              </p>
            </div>
          </div>
        </section>

        {/* Role Matrix */}
        <section className="border-b border-slate-200 py-12">
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Access Roles Across the Platform
          </h2>
          <div className="mt-6 grid gap-6 md:grid-cols-3">
            <div className="border-t-2 border-emerald-600 pt-4">
              <div className="text-sm font-semibold text-slate-900">Citizens & Clients</div>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Register with verified phone & ID, join #general, message any registered agency
                privately, share documents or voice notes, receive email/push updates, and sign in
                fast with password or quick passcode.
              </p>
            </div>
            <div className="border-t-2 border-slate-900 pt-4">
              <div className="text-sm font-semibold text-slate-900">Department Service Desks</div>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Create an agency room with official logo, counter number, wing, and service hours.
                Respond exclusively to inquiries directed to your desk, mark tickets open or
                resolved, and protect access with recovery codes.
              </p>
            </div>
            <div className="border-t-2 border-sky-600 pt-4">
              <div className="text-sm font-semibold text-slate-900">Centre Administrators</div>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                Configure branch branding during initial setup, monitor all communications across
                channels in real time, review Nodemailer & push delivery logs, manage users, and
                broadcast urgent advisories.
              </p>
            </div>
          </div>
        </section>

        {/* Live Registered Service Desks */}
        <section className="py-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                Registered Huduma Service Desks
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Live agency channels, counter numbers, and branch locations synced directly from
                this centre&apos;s database.
              </p>
            </div>
            {!isFirstRunSetup && !user && (
              <Link
                to="/login"
                search={{mode: 'department'}}
                className="text-sm font-semibold text-emerald-700 hover:underline"
              >
                Register another department &rarr;
              </Link>
            )}
          </div>

          {isLoading ? (
            <div className="mt-6 text-sm text-slate-500">Loading registered desks...</div>
          ) : liveDepts.length === 0 ? (
            <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
              {isFirstRunSetup
                ? 'Complete the first-time administrator setup to initialize the centre and begin registering government department desks.'
                : 'No specialized department desks have been registered yet. Agency officers can register their counter from the Department Registration screen.'}
            </div>
          ) : (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {liveDepts.map((dept) => (
                <div
                  key={dept.id}
                  className="flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-5"
                >
                  {dept.logoUrl ? (
                    <img
                      src={dept.logoUrl}
                      alt={dept.name}
                      className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600">
                      <Building2 className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate font-display text-base font-semibold text-slate-900">
                        {dept.name}
                      </h3>
                      <span className="font-mono text-xs font-semibold text-emerald-700">
                        {dept.shortCode}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                      {dept.description}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      {dept.counterNumber && (
                        <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                          <MessageSquare className="h-3.5 w-3.5 text-emerald-600" />
                          {dept.counterNumber}
                        </span>
                      )}
                      {(dept.floorWing || dept.officeLocation) && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" />
                          {[dept.floorWing, dept.officeLocation].filter(Boolean).join(' · ')}
                        </span>
                      )}
                      {dept.serviceHours && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          {dept.serviceHours}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
