import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  FileText,
  Globe,
  Hash,
  KeyRound,
  Lock,
  Mic,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Users,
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

type PreviewTab = 'lobby' | 'custom' | 'private';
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
      'Verify once with your Kenyan phone number and National ID, browse public centre chatrooms and listed department desks, and open private 1-to-1 counter chats from anywhere.',
    steps: [
      {
        num: '01',
        title: 'Quick Onboarding',
        detail:
          'Register with your full legal name, verified Kenyan phone (+254), and National ID, plus an optional 4–12 character Quick Passcode.',
      },
      {
        num: '02',
        title: 'Join Public Rooms & Desks',
        detail:
          'Participate in #general and public centre chatrooms, or connect to listed and QR-linked department desks anytime.',
      },
      {
        num: '03',
        title: 'Review Rules & Chat 1-to-1',
        detail:
          'Inspect any room’s description, access level, and rules side panel, then share PDFs, photos, or voice notes privately with desk officers.',
      },
    ],
    highlights: [
      'Works offline with automatic outbox queuing and Web Push alerts',
      'Passcode login for rapid repeat visits on shared or personal mobile devices',
      'Live Rules & Description panel showing room guidelines and access visibility',
    ],
  },
  department: {
    label: 'Department Desks',
    headline: 'A dedicated counter inbox with flexible directory visibility.',
    summary:
      'Operate an official agency room with logo, counter number, floor wing, service hours, room rules, and Public directory or Unlisted (link & QR only) visibility.',
    steps: [
      {
        num: '01',
        title: 'Desk Setup & Approval',
        detail:
          'Create a new officer account or link an existing Huduma Hub account to register your agency desk for administrator review.',
      },
      {
        num: '02',
        title: 'Configure Chatroom & QR',
        detail:
          'Set room description, numbered guidelines, and Public or Unlisted directory visibility via Edit chatroom, plus printable A4 counter QR posters.',
      },
      {
        num: '03',
        title: 'Reply Under Your Desk Handle',
        detail:
          'Private citizen threads always send as your official department handle, while desk managers can toggle between department and personal handles in #general.',
      },
    ],
    highlights: [
      'Public directory listing or Unlisted mode reachable strictly via link & QR',
      'Printable A4 counter QR posters ready for physical counter display',
      'Strictly isolated 1-to-1 citizen inquiry threads per department counter',
    ],
  },
  admin: {
    label: 'Centre Administrators',
    headline: 'Complete governance across chatrooms, visibility, and desk approvals.',
    summary:
      'Configure Huduma Centre identity, create public or private custom chatrooms, set #general access rules, approve department desks, and monitor live rooms.',
    steps: [
      {
        num: '01',
        title: 'Configure Branch Identity',
        detail:
          'Select your official branch from all 61 Huduma Centres in Kenya and set official emblem, hero image, and service hours.',
      },
      {
        num: '02',
        title: 'Manage Chatrooms & Access',
        detail:
          'Create custom centre chatrooms, set #general or custom rooms as Public or Private (invited members only), and edit room rules and descriptions.',
      },
      {
        num: '03',
        title: 'Approve Desks & Monitor',
        detail:
          'Approve, restrict, or block department desks, inspect live channel communications, and dispatch centre-wide advisories.',
      },
    ],
    highlights: [
      'Full Edit chatroom editor with live Rules & Description side-panel preview',
      'Per-room member management for Private #general and custom chatrooms',
      'Delegated Manager accounts for day-to-day oversight without destructive permissions',
    ],
  },
};

const SYSTEM_FAQS = [
  {
    q: 'What are the three types of chatrooms in Huduma Hub?',
    a: 'Huduma Hub organizes communication into (1) #general, the centre-wide reception lobby; (2) Custom Centre Chatrooms created by administrators for specific clinics, outreaches, or working groups; and (3) Department Service Desks for private 1-to-1 citizen inquiries.',
  },
  {
    q: 'How do Public, Private, and Unlisted room visibility modes work?',
    a: 'Centre administrators can set #general and custom chatrooms to Public (open to all users) or Private (invited members only). Department desks can be set to Public directory (listed on the Huduma Centre directory) or Unlisted (hidden from public browsing and reachable only via direct link or QR poster).',
  },
  {
    q: 'Are personal department conversations hidden from other citizens?',
    a: 'Yes. Every department service desk enforces strict 1-to-1 isolation—citizens only view their own thread and replies from that department counter, regardless of whether the desk is Public or Unlisted.',
  },
  {
    q: 'Where can users check a chatroom’s rules, description, and access rules?',
    a: 'Open the Room Information drawer in any chatroom (or click Rules & details in the Huduma Public Directory) to inspect the room description, Access & Visibility status, and numbered guidelines before messaging.',
  },
  {
    q: 'What happens if my phone loses internet inside the Huduma hall?',
    a: 'Huduma Hub caches your recent messages and channels in IndexedDB. Messages or document drafts sent offline sit safely in an outbox queue and sync automatically over WebSocket the moment connectivity returns.',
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
              Structured chatrooms for every public service inquiry.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-neutral-700 dark:text-neutral-300">
              Huduma Hub replaces crowded reception queues and lost ticket slips with governed
              service chatrooms—combining the #general reception lobby, public or private topic
              rooms, and isolated 1-to-1 department counter desks.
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
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3 dark:border-neutral-800">
                <span className="text-xs font-semibold text-black dark:text-white">
                  Room Preview
                </span>
                <div
                  role="tablist"
                  aria-label="Preview room type"
                  className="inline-flex items-center gap-1 rounded-lg bg-neutral-200/70 p-1 dark:bg-neutral-800"
                >
                  {(
                    [
                      {id: 'lobby', label: '#general'},
                      {id: 'custom', label: 'Centre Rooms'},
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
                        className={`relative rounded-md px-2.5 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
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

              <div className="mt-4 min-h-[228px]">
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
                      <div className="flex items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-black dark:text-white">
                          <Hash className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                          <span>#general</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Globe className="h-3 w-3 text-[#15803D] dark:text-emerald-400" />
                          <span>Public or Private · Rules</span>
                        </span>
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
                            NSSF Desk · Official Handle
                          </span>
                          <span className="font-mono tabular-nums">09:15</span>
                        </div>
                        <p className="mt-1 leading-relaxed text-neutral-700 dark:text-neutral-300">
                          Visit Counter 07 (East Wing) with your original National ID. Open our
                          1-to-1 desk chat anytime to confirm details before queuing.
                        </p>
                      </div>
                    </motion.div>
                  ) : previewTab === 'custom' ? (
                    <motion.div
                      key="preview-custom"
                      initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
                      animate={{opacity: 1, y: 0}}
                      exit={prefersReducedMotion ? undefined : {opacity: 0, y: -6}}
                      transition={FAST_TRANSITION}
                      className="space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-black dark:text-white">
                          <Users className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                          <span>#huduma-outreach</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Lock className="h-3 w-3 text-neutral-500 dark:text-neutral-400" />
                          <span>Public or Invited Members</span>
                        </span>
                      </div>

                      <div className="rounded-xl border border-neutral-200 bg-white p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                        <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
                          <span className="font-semibold text-red-600 dark:text-red-400">
                            Centre Administrator
                          </span>
                          <span className="font-mono tabular-nums">08:45</span>
                        </div>
                        <p className="mt-1 leading-relaxed text-neutral-700 dark:text-neutral-300">
                          Saturday mobile registration clinic starts at 09:00 in Courtyard B. Check
                          the room Rules &amp; Description panel for required documents.
                        </p>
                      </div>

                      <div className="flex items-center justify-between px-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5">
                          <ScrollText className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                          <span>Admins toggle Public vs. Private &amp; manage room members</span>
                        </span>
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
                      <div className="flex items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-black dark:text-white">
                          <Lock className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" />
                          <span>KRA Desk · Private Thread</span>
                        </span>
                        <span>1-to-1 · Public or Unlisted</span>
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
              How Huduma Hub chatrooms are structured
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
              Every room has clear rules, descriptions, and access controls—separating open
              reception guidance and topic rooms from strictly private citizen desk threads.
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
                    01. Centre Chatrooms
                  </span>
                  <Hash className="h-4 w-4 text-red-600 dark:text-red-400" />
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Shared <span className="text-[#15803D] dark:text-emerald-400">#general</span> Lobby &amp; Custom Rooms
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Citizens, desk officers, and administrators coordinate in #general alongside
                  admin-created custom chatrooms. Each room publishes a live Rules &amp; Description
                  panel and can be set to Public for all users or Private for selected members only.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-neutral-100 pt-4 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                <span>Public or Private Access</span>
                <span aria-hidden="true">·</span>
                <span>Rules &amp; Description Panel</span>
                <span aria-hidden="true">·</span>
                <span>Invited Member Lists</span>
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
                  Personal 1-to-1 Department Desks
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Desks appear in the Public directory or operate Unlisted via direct link &amp; QR
                  poster. Citizen inquiries remain strictly 1-to-1 with assigned desk officers
                  replying under their official department handle.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-200 pt-4 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                <span>1-to-1 Isolation</span>
                <span aria-hidden="true">·</span>
                <span>Public or Unlisted</span>
                <span aria-hidden="true">·</span>
                <span>Desk Handle Replies</span>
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
                Switch perspectives to inspect how each role uses Huduma Hub chatrooms.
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
                    className={`relative rounded-md px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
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
                How chatroom access, thread isolation, rules, and offline queuing work across the hub.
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
                    activate the public directory, #general lobby, custom rooms, and department desks.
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
                    Looking for public chatrooms, branch hours, or specific service desks?
                  </h2>
                  <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                    Visit the Huduma Centre directory to browse public chatrooms, read room rules and
                    descriptions, view branch hours, and connect with registered counters.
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
