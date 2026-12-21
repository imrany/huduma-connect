import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  ArrowRight,
  BarChart3,
  BellOff,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
  FileText,
  Globe,
  Handshake,
  Hash,
  KeyRound,
  Lock,
  MessageCircle,
  Mic,
  Palette,
  Pin,
  QrCode,
  RefreshCw,
  ScanFace,
  ScrollText,
  Share2,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {useState} from 'react';
import {HudumaLogoMark} from '../components/HudumaLogo.tsx';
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
import {resolveSeoUrl, useDocumentSeo} from '../lib/seo.ts';

type PreviewTab = 'lobby' | 'custom' | 'private' | 'dm';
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
    headline: 'Direct counter guidance, private 1-to-1 chats, and self-managed account security.',
    summary:
      'Register once with email, Kenyan phone, and National ID, join public #chatrooms and desks, browse local partner offers, message people privately, and manage verification on one active device.',
    steps: [
      {
        num: '01',
        title: 'Identity & Account Security',
        detail:
          'Verify your account details, set an optional quick passcode, and enable extra sign-in protection such as face verification or email codes. You can manage or remove enrolled security options anytime from Account Settings.',
      },
      {
        num: '02',
        title: 'Rooms, Events & Partner Offers',
        detail:
          'Browse #chatrooms, vote in polls, RSVP to centre events, read official department guides, and discover timely local partner offers.',
      },
      {
        num: '03',
        title: 'Rich Media & Touch Gestures',
        detail:
          'Share files, voice notes, and quoted messages. Expanded media auto-hides controls (hover the top edge on desktop, tap on touch) with swipe, pinch-zoom, and double-tap zoom.',
      },
    ],
    highlights: [
      'Offline message queue, browser push alerts, per-chat mute, and quick app sharing',
      'Relevant local partner messages without sharing your personal details',
      'Per-user private chat clear and delete plus personal data export in Account Settings',
    ],
  },
  department: {
    label: 'Department Desks',
    headline: 'Dedicated counter inbox with live public guidance and dual handle replies.',
    summary:
      'Operate an official agency counter with custom description, service hours, numbered room rules, live official guidance for citizens, inquiry tracking, and Public or Unlisted (QR/link) visibility.',
    steps: [
      {
        num: '01',
        title: 'Desk Setup & Co-Managers',
        detail:
          'Create an officer account or link an existing Huduma Hub account to register your agency desk for admin approval, then add co-managers when needed.',
      },
      {
        num: '02',
        title: 'Public Guide & QR Posters',
        detail:
          'Department public pages automatically pull fresh official guidance to orient visitors before they queue. Print or export A4 counter QR posters directly from Poster Studio.',
      },
      {
        num: '03',
        title: 'Triage, Dual Handle & DMs',
        detail:
          'Reply to citizens under your official department handle, toggle between department and personal handles in #chatrooms, triage inquiries with handoff notes, and message directly in 1-to-1 DMs.',
      },
    ],
    highlights: [
      'Public directory listing or Unlisted mode reachable strictly via direct link and QR poster',
      'Live Official Guide section helps citizens prepare required documents before starting a chat',
      'Strictly isolated 1-to-1 citizen inquiry threads unaffected by inline sponsored ad cards',
    ],
  },
  admin: {
    label: 'Centre Administrators',
    headline: 'Full oversight over rooms, events, partners, delivery, and security.',
    summary:
      'Manage #chatrooms, #general, service desks, events with linked partners, local sponsorships, sign-in policies, alerts, and workspace settings from the Admin Console.',
    steps: [
      {
        num: '01',
        title: 'Rooms, Events & Partners',
        detail:
          'Create #general and topic #chatrooms, run polls, publish events with selected partners, and manage local partner profiles and scheduled promotions.',
      },
      {
        num: '02',
        title: 'Security & Notifications',
        detail:
          'Configure account verification options, email delivery, browser push alerts, and file upload policies.',
      },
      {
        num: '03',
        title: 'Desks, Roles & Oversight',
        detail:
          'Approve or restrict department desks, assign manager permissions, customize centre branding and QR posters, and review activity records.',
      },
    ],
    highlights: [
      'Flexible partner promotion scheduling tied to time, holidays, audiences, and events',
      'Event partner picker linking sponsors straight to centre events',
      'Role-based permissions, activity logs, and unsaved-changes protection',
    ],
  },
};

const SYSTEM_FAQS = [
  {
    q: 'How do local partner promotions stay relevant?',
    a: 'Partner messages are matched automatically based on East Africa Time, Kenyan public holidays and seasonal moments, active centre events, room context, and general audience preferences — without sharing your personal details with sponsors.',
  },
  {
    q: 'How do event partners work?',
    a: 'Event creators can link approved Huduma partners when creating or editing a centre event. Partner logos appear alongside the event and link directly to each partner’s public page.',
  },
  {
    q: 'Where do Huduma partners and sponsored messages appear?',
    a: 'Active partners appear in the logo carousel on the public Huduma Centre page and on events they support. Sponsored messages appear only in eligible public chatrooms, while private 1-to-1 chats and department desk threads stay ad-free.',
  },
  {
    q: 'Can users manage or remove their Face Verification anytime?',
    a: 'Yes. Users can remove their enrolled face reference at any time from Account Settings after confirming their password, and status indicators update right away.',
  },
  {
    q: 'How does the Live Official Guide on department public pages work?',
    a: 'Department public pages fetch and display fresh official guidance and key service details so citizens can prepare before opening a conversation with a desk officer.',
  },
  {
    q: 'How do the expanded media viewer controls and gestures work?',
    a: 'Across chatrooms, DMs, and event galleries, the overlay toolbar starts hidden for distraction-free viewing. On desktop it appears when moving the cursor to the top edge; on touch devices it toggles by tapping the media or the corner button. Touch gestures include swipe to dismiss or navigate, pinch-zoom, double-tap zoom, and pan while zoomed.',
  },
  {
    q: 'How do Public, Private, and Unlisted room settings work?',
    a: 'Administrators set #general and custom #chatrooms to Public (open to centre users) or Private (invited members only). Department service desks can be listed publicly or kept Unlisted, accessible via direct link or printed QR poster.',
  },
  {
    q: 'How do private 1-to-1 chats differ from department desk threads?',
    a: 'Department desk threads connect an individual citizen privately with an agency’s official desk team with inquiry tracking. Private chats are direct 1-to-1 conversations between two accounts with replies, reactions, voice notes, attachments, pin, mute, and per-user clear or delete.',
  },
  {
    q: 'What happens if my phone loses internet — and can I share files from other apps?',
    a: 'Recent rooms and messages stay cached on your device, and anything sent offline queues safely to send once you reconnect. When installed as an app, you can forward photos, documents, or links straight into a room or desk.',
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

  useDocumentSeo(
    {
      title: `About Huduma Hub — ${centreDisplayName} Citizen Service & Department Hub`,
      description:
        'See how Huduma Hub connects Kenyan citizens, reception #chatrooms, polls, centre events, local partners, live department guides, and private 1-to-1 chats.',
      path: '/info',
      image: branding?.heroImageUrl || '/og-image.png',
      imageAlt: 'Huduma Hub — Real-Time Citizen Service & Department Hub',
      siteName: 'Huduma Hub',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'Huduma Hub',
        applicationCategory: 'GovernmentService',
        operatingSystem: 'All',
        description:
          'Real-time citizen service rooms, polls, centre events, local partners, live department guides, private 1-to-1 chats, and offline-friendly app support.',
        url: resolveSeoUrl('/info', '/info'),
      },
    },
    '/info',
  );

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
    <div className="flex min-h-screen flex-col text-black dark:text-neutral-100">
      <SiteHeader
        branding={branding}
        activeTab="info"
        isFirstRunSetup={isFirstRunSetup}
        floating
        hideExplore
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 pt-20 pb-10 lg:pt-24 lg:pb-14">
        {/* Hero Split with Interactive Channel Preview */}
        <motion.section
          initial={prefersReducedMotion ? false : {opacity: 0, y: 10}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.22, ease: EASE_OUT_EXPO}}
          className="grid gap-10 border-b border-neutral-200 pb-12 dark:border-neutral-800 lg:grid-cols-12 lg:items-center"
        >
          <div className="lg:col-span-7">
            <div className="text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
              Huduma Hub · Citizen Service Workspace
            </div>
            <h1
              className="mt-3 font-display text-3xl font-bold tracking-tight text-black dark:text-white sm:text-5xl"
              style={{textWrap: 'balance'}}
            >
              Every Huduma desk, one verified conversation away.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-neutral-700 dark:text-neutral-300">
              Huduma Hub streamlines reception queues with organized service spaces—combining{' '}
              <span className="font-mono font-semibold">#chatrooms</span>, polls, centre events with
              supporting partners, private 1-to-1 department desks, live official guides, timely
              partner updates, direct private chats, and optional two-factor sign-in.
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
              {user?.role === 'admin' && (
                <Link to="/admin/sponsors">
                  <Button variant="outline" size="lg">
                    <Handshake className="h-4 w-4" />
                    <span>Sponsors &amp; ads</span>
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
                  className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-neutral-200/70 p-1 dark:bg-neutral-800"
                >
                  {(
                    [
                      {id: 'lobby', label: '#general'},
                      {id: 'custom', label: '#custom'},
                      {id: 'private', label: 'Desk'},
                      {id: 'dm', label: 'Private'},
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
                        className={`relative shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition ${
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
                          <span>general</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-[#15803D] dark:text-emerald-400" />
                          <span>Context-aware partner ads</span>
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-[11px] dark:border-emerald-900/60 dark:bg-emerald-950/30">
                        <span className="truncate font-semibold text-emerald-900 dark:text-emerald-200">
                          Sponsored · Jamhuri Day · Lunch EAT
                        </span>
                        <span className="shrink-0 font-medium text-emerald-700 dark:text-emerald-400">
                          Partner page
                        </span>
                      </div>

                      <div className="rounded-xl border border-neutral-200 bg-white p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                        <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
                          <span className="font-semibold text-black dark:text-white">Amina Wanjiku</span>
                          <span className="font-mono tabular-nums">12:14</span>
                        </div>
                        <p className="mt-1 leading-relaxed text-neutral-700 dark:text-neutral-300">
                          Which counter handles NSSF member card updates today, and do I need a
                          photocopy of my National ID?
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
                          <Hash className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />
                          <span>huduma-outreach</span>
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
                          Access &amp; Visibility and required documents inside Edit chatroom or Rules.
                        </p>
                      </div>

                      <div className="flex items-center justify-between px-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5">
                          <ScrollText className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                          <span>Edit name, description &amp; rules with Live Viewer Preview</span>
                        </span>
                      </div>
                    </motion.div>
                  ) : previewTab === 'private' ? (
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
                        <span>1-to-1 · Live Official Guide</span>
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
                  ) : (
                    <motion.div
                      key="preview-dm"
                      initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
                      animate={{opacity: 1, y: 0}}
                      exit={prefersReducedMotion ? undefined : {opacity: 0, y: -6}}
                      transition={FAST_TRANSITION}
                      className="space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-black dark:text-white">
                          <HudumaLogoMark variant="monochrome" className="h-4.5 w-4.5 rounded" />
                          <span>Grace Otieno</span>
                          <ChevronDown className="h-3 w-3 text-neutral-400" aria-hidden />
                        </span>
                        <span>Ad-free · Private 1-on-1 chat</span>
                      </div>

                      <div className="rounded-xl border border-neutral-200 bg-white p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                        <div className="mb-2 rounded-lg border border-neutral-200/80 bg-neutral-50 px-2.5 py-2 text-[11px] text-neutral-500 dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-400">
                          <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                            #general · Amina Wanjiku
                          </span>
                          <p className="truncate">Which counter handles NSSF member card updates?</p>
                        </div>
                        <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
                          <span className="font-semibold text-black dark:text-white">Grace Otieno</span>
                          <span className="font-mono tabular-nums">09:20</span>
                        </div>
                        <p className="mt-1 leading-relaxed text-neutral-700 dark:text-neutral-300">
                          Following up here—bring the slip from last week and we will verify your
                          record right away.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1">
                          <Pin className="h-3 w-3 text-neutral-500 dark:text-neutral-400" />
                          <span>Pin or mute</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <BellOff className="h-3 w-3 text-neutral-500 dark:text-neutral-400" />
                          <span>Clear or delete for your view</span>
                        </span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Bento Architecture Grid (01 - 08) */}
        <motion.section {...sectionReveal} className="py-12">
          <div className="max-w-2xl">
            <h2
              className="font-display text-2xl font-bold tracking-tight text-black dark:text-white"
              style={{textWrap: 'balance'}}
            >
              How Huduma Hub spaces, partners, and security work
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
              Every chatroom, event, service desk, partner sponsorship, and private conversation
              enforces clear rules—backed by offline syncing, real-time alerts, and self-managed
              security.
            </p>
          </div>

          <div className="mt-8 grid gap-5 lg:grid-cols-12">
            {/* 01 Chatrooms, Polls & Events */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900 lg:col-span-7"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400">
                    01. Chatrooms, Polls &amp; Events
                  </span>
                  <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
                    <Hash className="h-4 w-4" />
                    <BarChart3 className="h-4 w-4" />
                    <CalendarDays className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Admin-Created <span className="text-[#15803D] dark:text-emerald-400">#general</span>, Polls &amp; Centre Rooms
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Administrators create <span className="font-mono">#general</span> and topic rooms
                  with Public or Private member lists, pinned messages, interactive polls, event
                  RSVPs with selected event partners/sponsors, galleries, and editable room rules
                  with a live viewer preview.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-neutral-100 pt-4 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                <span>#room Format</span>
                <span aria-hidden="true">·</span>
                <span>Polls &amp; Pins</span>
                <span aria-hidden="true">·</span>
                <span>Events &amp; Event Sponsors</span>
              </div>
            </motion.div>

            {/* 02 Thread Isolation */}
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
                  poster. Citizen inquiries stay strictly 1-to-1 with open/resolved tracking,
                  handoff notes, and official department handles.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-200 pt-4 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                <span>1-to-1 Isolation</span>
                <span aria-hidden="true">·</span>
                <span>Public or Unlisted</span>
              </div>
            </motion.div>

            {/* 03 Sponsors & Time-Aware Ads Engine */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-emerald-200 bg-emerald-50/50 p-6 dark:border-emerald-900/60 dark:bg-emerald-950/20 lg:col-span-7"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-emerald-800 tabular-nums dark:text-emerald-300">
                    03. Community Partners &amp; Timely Offers
                  </span>
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                    <Handshake className="h-4 w-4" />
                    <Clock className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Local Sponsors, Event Partners &amp; Relevant Updates
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Local partners support the centre through logo carousels, dedicated partner pages,
                  and linked event sponsorships. Promotions in public chatrooms adapt naturally to
                  the time of day, Kenyan public holidays, seasons, and active centre events—while
                  keeping private chats and desk threads ad-free.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-emerald-200/70 pt-4 text-xs font-medium text-emerald-900 dark:border-emerald-900/50 dark:text-emerald-300">
                <span>Time &amp; Holiday Aware</span>
                <span aria-hidden="true">·</span>
                <span>Event Partners</span>
                <span aria-hidden="true">·</span>
                <span>Ad-Free Private Chats</span>
              </div>
            </motion.div>

            {/* 04 Live Official Guides & Media Gestures */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900 lg:col-span-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400">
                    04. Live Guides &amp; Media UX
                  </span>
                  <BookOpen className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden />
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Real-Time Desk Guides &amp; Touch Gestures
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Department public pages pull fresh official guidance to orient citizens. Expanded
                  media viewers start with hidden toolbars (desktop top-edge hover reveal, tap
                  toggle on touch) plus swipe-dismiss, swipe navigation, pinch-zoom, and double-tap
                  zoom.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-100 pt-4 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                <span>Live Official Guide</span>
                <span aria-hidden="true">·</span>
                <span>Swipe &amp; Pinch Zoom</span>
              </div>
            </motion.div>

            {/* 05 Private Direct Chats */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-neutral-50/70 p-6 dark:border-neutral-800 dark:bg-neutral-900/70 lg:col-span-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-neutral-700 tabular-nums dark:text-neutral-300">
                    05. Private Direct Chats
                  </span>
                  <MessageCircle className="h-4 w-4 text-neutral-700 dark:text-neutral-300" />
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  1-to-1 Messaging &amp; Chat Controls
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Direct chats between accounts stay ad-free and support quoted room messages,
                  reactions, voice notes, up to 10 attachments, pin, mute, mark unread, and
                  per-user clear or delete.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-200 pt-4 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                <span>Quote Room Messages</span>
                <span aria-hidden="true">·</span>
                <span>Pin &amp; Mute</span>
              </div>
            </motion.div>

            {/* 06 Offline Sync, Alerts & Sharing */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900 lg:col-span-7"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400">
                    06. Offline Sync, Alerts &amp; Sharing
                  </span>
                  <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
                    <Wifi className="h-4 w-4" />
                    <Share2 className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Offline Outbox, Push Alerts &amp; Share to Hub
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Write messages even when your signal drops—they sync automatically once you
                  reconnect. Browser push alerts keep you updated, and installing the app lets you
                  share photos, files, or links straight from other apps into any room.
                </p>
              </div>

              <div className="mt-5 space-y-2.5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={triggerOutboxSimulation}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-black transition hover:border-black dark:border-neutral-700 dark:bg-neutral-800 dark:text-white dark:hover:border-neutral-500"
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

                  <span className="font-mono text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                    {outboxStep === 'idle' && 'Ready offline or online'}
                    {outboxStep === 'queued' && '1. Saved on this device'}
                    {outboxStep === 'syncing' && '2. Reconnecting...'}
                    {outboxStep === 'synced' && '3. Delivered & synced'}
                  </span>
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

            {/* 07 Verification & Self-Managed Face 2FA */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900 lg:col-span-7"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-black tabular-nums dark:text-white">
                    07. Verification, 2FA &amp; Device Security
                  </span>
                  <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
                    <ScanFace className="h-4 w-4" />
                    <KeyRound className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Extra Sign-In Protection &amp; Account Control
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Choose optional face verification or email codes for added security, keep backup
                  recovery options handy, and manage active sessions or enrolled verification data
                  directly from Account Settings.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-neutral-100 pt-4 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                <span>Optional 2FA</span>
                <span aria-hidden="true">·</span>
                <span>Self-Managed Data</span>
                <span aria-hidden="true">·</span>
                <span>Session Control</span>
              </div>
            </motion.div>

            {/* 08 Media, Posters & Themes */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-neutral-50/70 p-6 dark:border-neutral-800 dark:bg-neutral-900/70 lg:col-span-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[#15803D] tabular-nums dark:text-emerald-400">
                    08. Media, Posters &amp; Themes
                  </span>
                  <div className="flex items-center gap-2 text-[#15803D] dark:text-emerald-400">
                    <QrCode className="h-4 w-4" />
                    <Palette className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Rich Attachments, QR Posters &amp; Themes
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Send up to 10 files per message with voice notes and link previews. Print A4 QR
                  posters for counters and switch between Classic, Paper, Civic Sage, Cool Slate,
                  and Warm Sand in light or dark mode.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-200 pt-4 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                <span>A4 QR Poster Studio</span>
                <span aria-hidden="true">·</span>
                <span>5 Visual Themes</span>
              </div>
            </motion.div>
          </div>
        </motion.section>

        {/* Interactive Access Role Explorer */}
        <motion.section {...sectionReveal}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2
                className="font-display text-2xl font-bold tracking-tight text-black dark:text-white"
                style={{textWrap: 'balance'}}
              >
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
                    className={`relative shrink-0 whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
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
                  <div className="text-xs font-semibold text-red-600 dark:text-red-400">
                    {activeRole.label}
                  </div>
                  <h3 className="font-display text-2xl font-bold text-black dark:text-white">
                    {activeRole.headline}
                  </h3>
                  <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                    {activeRole.summary}
                  </p>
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

        {/* System FAQs Accordion */}
        <motion.section {...sectionReveal} className="py-12">
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <h2
                className="font-display text-2xl font-bold tracking-tight text-black dark:text-white"
                style={{textWrap: 'balance'}}
              >
                Common Platform Questions
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                Quick answers about <span className="font-mono font-semibold">#chatrooms</span>,
                local partners, department guides, account protection, media viewing, and offline
                use.
              </p>
            </div>

            <div className="divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800 lg:col-span-8">
              {SYSTEM_FAQS.map((faq, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={faq.q}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 py-4 text-left text-sm font-semibold text-black transition hover:text-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 [@media(pointer:coarse)]:min-h-[48px] dark:text-white dark:hover:text-red-400"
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

        {/* Bottom CTA */}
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
                    Set up your branch identity, emblem, and primary administrator account to
                    configure security settings and launch rooms, events, desks, and partners.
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
                    Looking for public #chatrooms, events, partners, or service desks?
                  </h2>
                  <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                    Visit the Huduma Centre directory to browse public #chatrooms, upcoming events,
                    local partners, branch hours, and registered counters.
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
