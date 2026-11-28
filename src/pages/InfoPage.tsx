import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  ArrowRight,
  Building2,
  Hash,
  KeyRound,
  Lock,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import {motion} from 'motion/react';
import React from 'react';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api} from '../lib/api.ts';
import {FAST_TRANSITION, staggerContainer, staggerItem} from '../lib/motion.ts';

export const InfoPage: React.FC = () => {
  const navigate = useNavigate();
  const {user} = useHuduma();

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const branding = bootstrap?.branding;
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
              System Architecture &amp; Overview
            </div>
            <h1
              className="mt-3 font-display text-3xl font-bold tracking-tight text-black sm:text-5xl"
              style={{textWrap: 'balance'}}
            >
              One structured workspace for every public service inquiry.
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
                  {isFirstRunSetup ? (
                    <Link to="/login">
                      <Button size="lg">
                        <span>Launch First-Time Setup</span>
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </Link>
                  ) : (
                    <>
                      <Link to="/register" search={{mode: 'citizen'}}>
                        <Button size="lg">
                          <span>Create Citizen Account</span>
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                      </Link>
                      {!deptSignupDisabled && (
                        <Link to="/register" search={{mode: 'department'}}>
                          <Button variant="outline" size="lg">
                            <span>Register a Department Desk</span>
                          </Button>
                        </Link>
                      )}
                    </>
                  )}
                </>
              )}
              {!isFirstRunSetup && bootstrap?.hasAdmin && (
                <Link to="/centre">
                  <Button variant="outline" size="lg">
                    <span>Open Huduma Centre Page</span>
                  </Button>
                </Link>
              )}
            </div>
          </div>

          {/* System Capabilities Summary */}
          <div className="lg:col-span-4 lg:border-l lg:border-neutral-200 lg:pl-8">
            <div className="flex items-center gap-2 text-xs font-semibold text-black">
              <ShieldCheck className="h-4 w-4 text-red-600" />
              <span>Platform Capabilities</span>
            </div>
            <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-neutral-700">
              <li className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-600" />
                <span>Real-time WebSocket chat rooms with multimedia, voice notes, and replies.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                <span>Strictly isolated 1-to-1 citizen conversations per department desk.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-black" />
                <span>Offline-first PWA with IndexedDB caching, outbox sync, and Web Push.</span>
              </li>
            </ul>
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
                Citizens select the departments they need during onboarding or from public desk
                pages and converse 1-to-1 personally with each department, while officers manage all
                their incoming client chats in one inbox.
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
                Offline-First PWA &amp; Low-Bandwidth Sync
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
                Verified Identities, Quick Passcodes &amp; Recovery Security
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
              <div className="text-sm font-semibold text-black">Citizens &amp; Clients</div>
              <p className="mt-1.5 text-sm leading-relaxed text-neutral-700">
                Register with verified phone &amp; ID, pick the departments to add to your chats,
                converse 1-to-1 personally with officers, attach documents or voice notes, and sign
                in fast with password or quick passcode.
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
                channels in real time, review email &amp; push delivery logs, manage users, and
                broadcast urgent advisories.
              </p>
            </motion.div>
          </motion.div>
        </section>

        {/* Link to Dedicated Huduma Centre Directory */}
        <section className="py-12">
          <div className="flex flex-wrap items-center justify-between gap-6 rounded-xl border border-neutral-200 bg-neutral-50/70 p-6 sm:p-8">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#15803D]">
                <Building2 className="h-4 w-4" />
                <span>Active Huduma Centre Directory</span>
              </div>
              <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-black">
                Looking for branch hours, live counters, or specific service desks?
              </h2>
              <p className="mt-1 text-sm text-neutral-600">
                Visit the dedicated Huduma Centre page to view branch contact details, live desk
                metrics, walk-in QR check-in, and the full list of registered counters.
              </p>
            </div>
            <Link to="/centre">
              <Button variant="outline" size="lg">
                <span>View Huduma Centre</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter branding={branding} />
    </div>
  );
};
