import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  FileText,
  Hash,
  KeyRound,
  Lock,
  Mic,
  RefreshCw,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {useState} from 'react';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api} from '../lib/api.ts';
import {
  EASE_OUT_EXPO,
  FAST_TRANSITION,
  sectionReveal,
  SPRING_SNAPPY,
} from '../lib/motion.ts';

type PreviewTab = 'lobby' | 'private';
type RoleTab = 'citizen' | 'department' | 'admin';
type OutboxStep = 'idle' | 'queued' | 'syncing' | 'synced';

const ROLE_DATA: Record<
  RoleTab,
  {
    label: string;
    headline: string;
    summary: string;
    steps: Array<{num: string; title: string; detail: string}>;
    highlights: string[];
  }
> = {
  citizen: {
    label: 'Citizens & Clients',
    headline: 'Skip guesswork at reception and keep every inquiry organized.',
    summary:
      'Verify once with your Kenyan phone number and National ID, choose the government departments you need, and chat directly with counter officers from anywhere.',
    steps: [
      {
        num: '01',
        title: 'Quick Onboarding',
        detail:
          'Register with your full legal name, verified Kenyan phone (+254), and National ID, plus an optional 4–12 character Quick Passcode.',
      },
      {
        num: '02',
        title: 'Pick Your Counters',
        detail:
          'Select specific government departments during signup or scan a counter QR poster at any time.',
      },
      {
        num: '03',
        title: 'Private 1-to-1 Threads',
        detail:
          'Share PDFs, document scans, or voice notes directly with counter officers in isolated rooms.',
      },
    ],
    highlights: [
      'Works offline with automatic outbox queuing and Web Push alerts',
      'Passcode login for rapid repeat visits on shared or personal mobile devices',
      'Shared #general lobby for branch announcements and document checklists',
    ],
  },
  department: {
    label: 'Department Desks',
    headline: 'A dedicated counter inbox for every citizen inquiry.',
    summary:
      'Government agency desks operate an official room with logo, counter number, floor wing, service hours, and a public Join Us page—without mixing client conversations.',
    steps: [
      {
        num: '01',
        title: 'Desk Verification',
        detail:
          'Register your agency desk locked to the active Huduma Centre location and await administrator approval.',
      },
      {
        num: '02',
        title: 'Publish Counter Profile & QR',
        detail:
          'Generate printable counter QR posters and share required document checklists directly on your desk page.',
      },
      {
        num: '03',
        title: 'Triage Citizen Chats',
        detail:
          'Respond to incoming personal citizen threads from one unified inbox while broadcasting public guidance in #general.',
      },
    ],
    highlights: [
      'Printable A4 counter QR posters ready for physical counter display',
      'Emergency backup recovery codes and recovery email verification',
      'Strictly separated 1-to-1 citizen inquiries per counter officer inbox',
    ],
  },
  admin: {
    label: 'Centre Administrators',
    headline: 'Full operational oversight across rooms, approvals, and broadcasts.',
    summary:
      'Configure Huduma Centre identity, approve or restrict department desk signups, monitor live service rooms, and dispatch urgent advisories across every channel.',
    steps: [
      {
        num: '01',
        title: 'Configure Branch Identity',
        detail:
          'Select your official branch from all 61 Huduma Centres in Kenya and set official contact hours.',
      },
      {
        num: '02',
        title: 'Govern Desk Approvals',
        detail:
          'Approve, deny, block, or restrict department desk registrations with authorization codes.',
      },
      {
        num: '03',
        title: 'Monitor & Broadcast',
        detail:
          'Inspect live channel communications, delivery logs for email/push notifications, and issue centre-wide advisories.',
      },
    ],
    highlights: [
      'Real-time admin communications monitor and audit logs',
      'Department signup modes: Open, Restricted (Access Code), or Disabled',
      'Delegated Manager accounts for day-to-day oversight without destructive permissions',
    ],
  },
};

const SYSTEM_FAQS = [
  {
    q: 'Are personal department conversations hidden from other citizens?',
    a: 'Yes. While #general is a shared public reception lobby for checklists and branch advisories, every department room enforces strict 1-to-1 isolation—citizens only see their own messages and replies from that department counter.',
  },
  {
    q: 'What happens if my phone loses internet inside the Huduma hall?',
    a: 'Huduma Hub caches your recent messages and channels in IndexedDB. Messages or document drafts sent offline sit safely in an outbox queue and sync automatically over WebSocket the moment connectivity returns.',
  },
  {
    q: 'How are new government department desks verified?',
    a: 'Self-registered Department Desks enter a pending approval queue tied to the active Huduma Centre location. They only become visible to citizens once reviewed and approved by the centre Administrator or Manager.',
  },
  {
    q: 'Can citizens sign in quickly without retyping a long password every visit?',
    a: 'Yes. Citizens can optionally set a 4–12 character Quick Login Passcode during registration or in Account Settings and sign in with their phone number, National ID, or email.',
  },
];

export const InfoPage: React.FC = () => {
  const navigate = useNavigate();
  const {user} = useHuduma();
  const prefersReducedMotion = useReducedMotion();

  const [previewTab, setPreviewTab] = useState<PreviewTab>('lobby');
  const [roleTab, setRoleTab] = useState<RoleTab>('citizen');
  const [outboxStep, setOutboxStep] = useState<OutboxStep>('idle');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const branding = bootstrap?.branding;
  const centreDisplayName = branding?.centerName?.trim() || 'Huduma Centre';
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);

  const triggerOutboxSimulation = () => {
    if (outboxStep === 'syncing') return;
    setOutboxStep('queued');
    window.setTimeout(() => {
      setOutboxStep('syncing');
      window.setTimeout(() => {
        setOutboxStep('synced');
      }, 450);
    }, 450);
  };

  const activeRole = ROLE_DATA[roleTab];

  return (
    <div className="flex min-h-screen flex-col bg-white text-black dark:bg-neutral-950 dark:text-neutral-100">
      <SiteHeader branding={branding} activeTab="info" isFirstRunSetup={isFirstRunSetup} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 pt-4 pb-10 lg:pt-6 lg:pb-14">
        {/* Hero Split with Interactive Channel Preview */}
        <motion.section
          initial={prefersReducedMotion ? false : {opacity: 0, y: 10}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.22, ease: EASE_OUT_EXPO}}
          className="grid gap-10 border-b border-neutral-200 pb-12 dark:border-neutral-800 lg:grid-cols-12 lg:items-center"
        >
          <div className="lg:col-span-7">
            <div className="text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
              Huduma Hub Architecture · Citizen Service Workspace
            </div>
            <h1
              className="mt-3 font-display text-3xl font-bold tracking-tight text-black dark:text-white sm:text-5xl"
              style={{textWrap: 'balance'}}
            >
              One structured workspace for every public service inquiry.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-neutral-700 dark:text-neutral-300">
              Huduma Hub replaces crowded reception queues, lost ticket slips, and guesswork across
              agency counters with real-time service rooms—combining a shared public lobby with
              personal, private department chats.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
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
              ) : isFirstRunSetup ? (
                <Link to="/login">
                  <Button size="lg">
                    <span>Launch First-Time Setup</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              ) : null}
              {!isFirstRunSetup && bootstrap?.hasAdmin && (
                <Link to="/centre">
                  <Button variant={user ? 'outline' : 'default'} size="lg">
                    <span>Visit {centreDisplayName}</span>
                    {!user && <ArrowRight className="h-4 w-4" />}
                  </Button>
                </Link>
              )}
            </div>
          </div>

          {/* Interactive Workspace Channel Switcher Preview */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/70 sm:p-5">
              <div className="flex items-center justify-between gap-2 border-b border-neutral-200 pb-3 dark:border-neutral-800">
                <span className="text-xs font-semibold text-black dark:text-white">
                  Interactive Room Preview
                </span>
                <div
                  role="tablist"
                  aria-label="Preview room type"
                  className="inline-flex items-center gap-1 rounded-lg bg-neutral-200/70 p-1 dark:bg-neutral-800"
                >
                  {(
                    [
                      {id: 'lobby', label: '#general Lobby'},
                      {id: 'private', label: '1-to-1 Desk'},
                    ] as const
                  ).map((tab) => {
                    const active = previewTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setPreviewTab(tab.id)}
                        className={`relative rounded-md px-2.5 py-1 text-xs font-semibold transition whitespace-nowrap ${
                          active
                            ? 'text-black dark:text-white'
                            : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="info-preview-tab"
                            transition={SPRING_SNAPPY}
                            className="absolute inset-0 rounded-md bg-white shadow-2xs dark:bg-neutral-700"
                          />
                        )}
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 min-h-[218px]">
                <AnimatePresence mode="wait">
                  {previewTab === 'lobby' ? (
                    <motion.div
                      key="preview-lobby"
                      initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
                      animate={{opacity: 1, y: 0}}
                      exit={prefersReducedMotion ? undefined : {opacity: 0, y: -6}}
                      transition={FAST_TRANSITION}
                      className="space-y-3"
                    >
                      <div className="flex items-center justify-between text-xs text-neutral-600 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-black dark:text-white">
                          <Hash className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                          <span>#general</span>
                        </span>
                        <span>Public Reception · All Users</span>
                      </div>

                      <div className="rounded-xl border border-neutral-200 bg-white p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                        <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
                          <span className="font-semibold text-black dark:text-white">Amina Wanjiku</span>
                          <span className="font-mono tabular-nums">09:14</span>
                        </div>
                        <p className="mt-1 leading-relaxed text-neutral-700 dark:text-neutral-300">
                          Which counter handles NSSF member card updates today, and do I need a
                          photocopy of my National ID?
                        </p>
                      </div>

                      <div className="rounded-xl border border-neutral-200 bg-white p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                        <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
                          <span className="font-semibold text-[#15803D] dark:text-emerald-400">
                            Reception Desk · Counter Officer
                          </span>
                          <span className="font-mono tabular-nums">09:15</span>
                        </div>
                        <p className="mt-1 leading-relaxed text-neutral-700 dark:text-neutral-300">
                          Visit Counter 07 (East Wing) with your original National ID. You can also
                          join the NSSF private desk directly to verify details beforehand.
                        </p>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="preview-private"
                      initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
                      animate={{opacity: 1, y: 0}}
                      exit={prefersReducedMotion ? undefined : {opacity: 0, y: -6}}
                      transition={FAST_TRANSITION}
                      className="space-y-3"
                    >
                      <div className="flex items-center justify-between text-xs text-neutral-600 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-black dark:text-white">
                          <Lock className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" />
                          <span>KRA Desk · Private Thread</span>
                        </span>
                        <span>Isolated 1-to-1</span>
                      </div>

                      <div className="rounded-xl border border-neutral-200 bg-white p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                        <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
                          <span className="font-semibold text-black dark:text-white">You (Citizen)</span>
                          <span className="font-mono tabular-nums">09:18</span>
                        </div>
                        <p className="mt-1 leading-relaxed text-neutral-700 dark:text-neutral-300">
                          Attached my signed PIN amendment letter and ID scan for Counter 04 review.
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-3 border-t border-neutral-100 pt-2 text-[11px] font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                          <span className="inline-flex items-center gap-1">
                            <FileText className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                            <span>national-id-scan.pdf</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Mic className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" />
                            <span className="font-mono tabular-nums">0:14 voice note</span>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between px-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5">
                          <ShieldCheck className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" />
                          <span>Only visible to you and KRA Desk Officers</span>
                        </span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Asymmetric Bento Architecture Grid (01 - 04) */}
        <motion.section {...sectionReveal} className="py-12">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
              What Huduma Hub does and what it solves
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
              Citizens visiting a multi-agency service centre often queue at the wrong counter, lack
              document checklists before arrival, or lose track of follow-ups. Huduma Hub
              organizes every service into clear channels with instant status feedback.
            </p>
          </div>

          <div className="mt-8 grid gap-5 lg:grid-cols-12">
            {/* 01 Wide Bento Card */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900 lg:col-span-7"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400">
                    01. Public Reception
                  </span>
                  <Hash className="h-4 w-4 text-red-600 dark:text-red-400" />
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Shared <span className="text-[#15803D] dark:text-emerald-400">#general</span> Public Lobby
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  All citizens, department officers, and centre administrators share one real-time
                  reception room for general guidance, branch advisories, document checklists, and
                  broadcast notices.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-neutral-100 pt-4 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                <span>Counter Directions</span>
                <span aria-hidden="true">·</span>
                <span>Document Checklists</span>
                <span aria-hidden="true">·</span>
                <span>Admin Broadcast Advisories</span>
              </div>
            </motion.div>

            {/* 02 Compact Privacy Bento Card */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-neutral-50/70 p-6 dark:border-neutral-800 dark:bg-neutral-900/70 lg:col-span-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[#15803D] tabular-nums dark:text-emerald-400">
                    02. Thread Isolation
                  </span>
                  <Lock className="h-4 w-4 text-[#15803D] dark:text-emerald-400" />
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Personal 1-to-1 Department Chats
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Citizens pick the departments they need during onboarding or from public desk
                  pages and converse privately 1-to-1 with each counter—never exposing personal
                  documents to other citizens.
                </p>
              </div>
              <div className="mt-5 border-t border-neutral-200 pt-4 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                Citizen A ↔ Desk Inbox ∥ Citizen B ↔ Desk Inbox
              </div>
            </motion.div>

            {/* 03 Interactive Offline Outbox Bento Card */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-neutral-50/70 p-6 dark:border-neutral-800 dark:bg-neutral-900/70 lg:col-span-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400">
                    03. Resilient Sync
                  </span>
                  <Wifi className="h-4 w-4 text-red-600 dark:text-red-400" />
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Offline-First PWA &amp; Outbox
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Installable Progressive Web App with IndexedDB caching. Draft messages or attach
                  files on unstable mobile networks and let the outbox sync on reconnection.
                </p>
              </div>

              <div className="mt-5 space-y-2.5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={triggerOutboxSimulation}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-black transition hover:border-black whitespace-nowrap shrink-0 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white dark:hover:border-neutral-500"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 text-red-600 dark:text-red-400 ${
                        outboxStep === 'syncing' ? 'animate-spin' : ''
                      }`}
                    />
                    <span>
                      {outboxStep === 'idle'
                        ? 'Preview Outbox Sync'
                        : outboxStep === 'synced'
                          ? 'Replay Sync Flow'
                          : 'Syncing...'}
                    </span>
                  </button>

                  <AnimatePresence mode="wait">
                    <motion.span
                      key={outboxStep}
                      initial={prefersReducedMotion ? false : {opacity: 0, y: 4}}
                      animate={{opacity: 1, y: 0}}
                      exit={prefersReducedMotion ? undefined : {opacity: 0, y: -4}}
                      transition={FAST_TRANSITION}
                      className="font-mono text-[11px] font-semibold text-neutral-700 dark:text-neutral-300"
                    >
                      {outboxStep === 'idle' && 'Ready offline or online'}
                      {outboxStep === 'queued' && '1. Saved to IndexedDB outbox'}
                      {outboxStep === 'syncing' && '2. Reconnecting WebSocket...'}
                      {outboxStep === 'synced' && '3. Delivered & synced'}
                    </motion.span>
                  </AnimatePresence>
                </div>

                <div className="h-1 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                  <motion.div
                    className="h-full origin-left bg-[#15803D]"
                    initial={false}
                    animate={{
                      scaleX:
                        outboxStep === 'idle'
                          ? 0
                          : outboxStep === 'queued'
                            ? 0.35
                            : outboxStep === 'syncing'
                              ? 0.72
                              : 1,
                    }}
                    transition={{duration: 0.25, ease: EASE_OUT_EXPO}}
                  />
                </div>
              </div>
            </motion.div>

            {/* 04 Wide Security & Identity Bento Card */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900 lg:col-span-7"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-black tabular-nums dark:text-white">
                    04. Identity &amp; Recovery
                  </span>
                  <KeyRound className="h-4 w-4 text-red-600 dark:text-red-400" />
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Verified Kenyan Identities, Quick Passcodes &amp; Backup Codes
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Every citizen registers with validated Kenyan phone numbers (+254), full legal
                  name, and National ID, plus an optional 4–12 character Quick Passcode.
                  Administrators and department desks receive recovery email codes and 6 single-use
                  backup recovery codes.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-neutral-100 pt-4 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                <span>Kenyan Phone Verification</span>
                <span aria-hidden="true">·</span>
                <span>Strong Password Policy</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">HC-XXXX-XXXX Recovery</span>
              </div>
            </motion.div>
          </div>
        </motion.section>

        {/* Interactive Access Role Explorer */}
        <motion.section {...sectionReveal}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                Access Roles Across the Platform
              </h2>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                Switch perspectives to inspect how each role uses Huduma Hub.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Platform user roles"
              className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900"
            >
              {(['citizen', 'department', 'admin'] as const).map((tabId) => {
                const active = roleTab === tabId;
                return (
                  <button
                    key={tabId}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setRoleTab(tabId)}
                    className={`relative rounded-md px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                      active
                        ? 'text-black dark:text-white'
                        : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="info-role-tab"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-md bg-white shadow-2xs dark:bg-neutral-800"
                      />
                    )}
                    <span className="relative z-10">{ROLE_DATA[tabId].label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-7 rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900 sm:p-8">
            <AnimatePresence mode="wait">
              <motion.div
                key={roleTab}
                initial={prefersReducedMotion ? false : {opacity: 0, y: 8}}
                animate={{opacity: 1, y: 0}}
                exit={prefersReducedMotion ? undefined : {opacity: 0, y: -8}}
                transition={FAST_TRANSITION}
                className="grid gap-8 lg:grid-cols-12"
              >
                <div className="space-y-4 lg:col-span-5">
                  <div className="text-xs font-semibold text-red-600 dark:text-red-400">{activeRole.label}</div>
                  <h3 className="font-display text-2xl font-bold text-black dark:text-white">
                    {activeRole.headline}
                  </h3>
                  <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">{activeRole.summary}</p>
                  <ul className="space-y-2 border-t border-neutral-200 pt-4 text-xs text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                    {activeRole.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#15803D] dark:text-emerald-400" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="grid gap-4 sm:grid-cols-3 lg:col-span-7">
                  {activeRole.steps.map((step) => (
                    <div
                      key={step.num}
                      className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-950/60"
                    >
                      <div>
                        <span className="font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400">
                          {step.num}
                        </span>
                        <div className="mt-2 font-display text-sm font-bold text-black dark:text-white">
                          {step.title}
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                          {step.detail}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.section>

        {/* Frequently Asked System Questions Accordion */}
        <motion.section {...sectionReveal} className="py-12">
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                Common Platform Questions
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                How privacy, offline queuing, and desk approvals operate under the hood.
              </p>
            </div>

            <div className="divide-y divide-neutral-200 border-t border-b border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800 lg:col-span-8">
              {SYSTEM_FAQS.map((faq, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={faq.q}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 py-4 text-left text-sm font-semibold text-black transition hover:text-red-600 dark:text-white dark:hover:text-red-400"
                    >
                      <span>{faq.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-neutral-500 transition-transform duration-200 dark:text-neutral-400 ${
                          isOpen ? 'rotate-180 text-red-600 dark:text-red-400' : ''
                        }`}
                      />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={prefersReducedMotion ? false : {opacity: 0, y: -4}}
                          animate={{opacity: 1, y: 0}}
                          exit={prefersReducedMotion ? undefined : {opacity: 0, y: -4}}
                          transition={FAST_TRANSITION}
                          className="pb-4 pr-8 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300"
                        >
                          {faq.a}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </motion.section>

        {/* Dedicated Huduma Centre Directory or First-Time Setup Launch */}
        {bootstrap && (
          <motion.section {...sectionReveal}>
            {isFirstRunSetup ? (
              <div className="flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-6 dark:border-neutral-800 dark:bg-neutral-900 sm:p-8">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2 text-xs font-semibold text-red-600 dark:text-red-400">
                    <ShieldCheck className="h-4 w-4" />
                    <span>First-Time Hub Configuration</span>
                  </div>
                  <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-black dark:text-white">
                    Ready to launch your Huduma Centre service hub?
                  </h2>
                  <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                    Set up your branch identity, Huduma Centre emblem, and primary administrator account to
                    activate the public directory, #general lobby, and department desks.
                  </p>
                </div>
                <Link to="/login">
                  <Button size="lg">
                    <span>Launch First-Time Setup</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-6 dark:border-neutral-800 dark:bg-neutral-900 sm:p-8">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#15803D] dark:text-emerald-400">
                    <Building2 className="h-4 w-4" />
                    <span>Active Huduma Centre Directory</span>
                  </div>
                  <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-black dark:text-white">
                    Looking for branch hours, live counters, or specific service desks?
                  </h2>
                  <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                    Visit the dedicated Huduma Centre page to view branch contact details, live desk
                    metrics, walk-in QR check-in, and the full list of registered counters.
                  </p>
                </div>
                <Link to="/centre">
                  <Button variant="outline" size="lg">
                    <span>Visit {centreDisplayName}</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </div>
            )}
          </motion.section>
        )}
      </main>

      <SiteFooter branding={branding} />
    </div>
  );
};
