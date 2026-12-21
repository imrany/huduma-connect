import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  ArrowRight,
  BarChart3,
  BellOff,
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
  Sparkles,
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
        title: 'Identity & Self-Managed 2FA',
        detail:
          'Verify your email or National ID, set an optional Quick Passcode, and enable Face Verification or Email OTP 2FA. Enrolled face data can be removed anytime even when all 6 angles are set up.',
      },
      {
        num: '02',
        title: 'Rooms, Events & Partner Offers',
        detail:
          'Browse #chatrooms, vote in polls, RSVP to events (with their linked event sponsors), explore official department guides, discover local Huduma partners on the centre page, and view timely holiday, event, and daypart partner offers in chatrooms.',
      },
      {
        num: '03',
        title: 'Rich Media & Touch Gestures',
        detail:
          'Share up to 10 attachments, voice notes, or quoted messages. Expanded media auto-hides controls (hover top edge on desktop, tap on touch) with swipe, pinch-zoom, and double-tap gestures.',
      },
    ],
    highlights: [
      'Offline outbox syncing, browser push alerts, per-chat mute, and PWA share-sheet support',
      'Privacy-safe ad relevance (EAT time, Kenyan holidays, events, and county hints without exposing PII)',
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
    headline: 'Full governance over rooms, event sponsors, context-aware ads, delivery, and security.',
    summary:
      'Manage #chatrooms, #general, service desks, events with selected partners, funding sponsors, context-aware ad schedules (time, Kenyan holidays, audiences, events), verification policies, alerts, and upload limits from dedicated Admin Console pages.',
    steps: [
      {
        num: '01',
        title: 'Rooms, Events & Sponsors',
        detail:
          'Create #general and topic #chatrooms, run polls, create events and select their official partners/sponsors, and manage local funders in Sponsors & ads with carousel visibility and targeted campaigns.',
      },
      {
        num: '02',
        title: 'Security, Email & Push Alerts',
        detail:
          'Configure Face Verification, SMTP email delivery (verification, alerts, and Email OTP 2FA), automatic browser push alerts with test sends, and attachment limits (1 MB–100 MB).',
      },
      {
        num: '03',
        title: 'Desks, Managers & Ads Simulator',
        detail:
          'Approve or restrict department desks, delegate granular Manager permissions, customize centre branding and QR posters, review audit logs, and test any date, Kenyan holiday, audience, county, device, or event inside the live Ads Simulator.',
      },
    ],
    highlights: [
      'Context-aware Sponsors & ads engine: EAT dayparts, Kenyan holidays, seasonal moments, audiences, events & pacing caps',
      'Event partner picker links sponsors straight to event cards, detail pages, and automatic ad boosts',
      'Single-device session tracking, audit logs, and admin settings unsaved-changes guard',
    ],
  },
};

const SYSTEM_FAQS = [
  {
    q: 'How does the context-aware Sponsors & Ads Engine work?',
    a: 'Every request is scored server-side across multiple live signals in East Africa Time (Africa/Nairobi): time & dayparts (All day, Breakfast, Lunch, Afternoon, Evening, Night, or Custom HH:MM–HH:MM windows), official Kenyan public holidays (under Cap 110 including Sunday-to-Monday observed dates, Easter, Eid lunar estimates, holiday eves, and pre-holiday windows), civic/seasonal moments (month-end payday, early-month bills, KRA tax season, back-to-school, December festive season), audience context (guest/citizen/staff, verified ID status, county hint, and mobile/desktop device — without exposing personal data), room types, and centre events. Campaigns also support daily impression caps, end-date urgency boosts, rotation weights (1–10), custom context badges, and transparent scoring in the Admin Ads Simulator.',
  },
  {
    q: 'How do event partners and automatic event boosts work?',
    a: 'Event creators can select registered Huduma partners and sponsors directly when creating or editing a centre event. Linked partner logos appear on event cards and detail pages (linking to /partners/:slug). In the ads engine, campaigns can target same-day events, event partners only, specific events, or event categories, and sponsors automatically receive a scoring boost whenever they partner with an event happening today or within the next 7 days.',
  },
  {
    q: 'Where do Huduma partners and sponsored ads appear?',
    a: 'Active partners appear in the logo carousel on the public Huduma Centre page and on linked event pages, and every logo opens its dedicated partner profile page (/partners/:slug). Context-aware banners run in eligible chatrooms and inline cards run inside public chatrooms, while private 1-to-1 DMs and staff inquiry threads remain ad-free.',
  },
  {
    q: 'Can users remove their Face Verification even after setting up all 6 angles?',
    a: 'Yes. Users can remove their enrolled face reference at any time from Account Settings by confirming their current password, even when all 6 angles are configured. All face verification status cards update in real time across the workspace.',
  },
  {
    q: 'How does the Live Official Guide on department public pages work?',
    a: 'Department public pages fetch and cache fresh official guidance and key public service info automatically so citizens see up-to-date requirements, links, and orientation details before opening a conversation with a desk officer.',
  },
  {
    q: 'How do the expanded media viewer controls and gestures work?',
    a: 'Across chatrooms, DMs, event galleries, and videos, the top overlay toolbar starts hidden for distraction-free viewing. On desktop and laptops it reveals when moving the cursor to the top edge; on touch devices it toggles by tapping the media or the small corner button. Touch gestures include swipe down to dismiss, swipe up to reveal controls, swipe left/right to navigate images, pinch-to-zoom, double-tap/double-click zoom, and pan while zoomed.',
  },
  {
    q: 'How do Public, Private, and Unlisted room Access & Visibility settings work?',
    a: 'Administrators set #general and custom #chatrooms to Public (open to all centre users) or Private (restricted to users added via Manage Members). Department service desks can be Public in the Huduma Centre directory or Unlisted, reachable strictly by direct link or printed QR poster.',
  },
  {
    q: 'How do private 1-to-1 chats differ from department desk threads?',
    a: 'Department desk threads connect an individual citizen privately with an agency’s official desk team, complete with open/resolved inquiry tracking and handoff notes. Private chats are direct 1-to-1 conversations between two individual accounts supporting replies, reactions, voice notes, up to 10 attachments, pin, mute, mark unread, and per-user clear or delete.',
  },
  {
    q: 'What happens if my phone loses internet — and can I share files from other apps?',
    a: 'Recent rooms and messages stay saved on your device, and any messages or files sent while offline wait safely in the outbox to send automatically on reconnect. When installed as an app (PWA), Huduma Hub appears in your device’s share sheet so you can forward photos, documents, or links straight into a room or department desk.',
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
        'Explore how Huduma Hub connects Kenyan citizens, reception #chatrooms, polls, events with linked sponsors, context-aware ads (EAT time, Kenyan public holidays, audiences & events), live department guides, and private 1-to-1 chats.',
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
          'Real-time citizen service rooms, polls, centre events with sponsors, context-aware ads (time, Kenyan holidays, seasonal moments, audiences & events), live department guides, direct private 1-to-1 chats, and offline-first PWA support.',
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
              Huduma Hub Architecture · Governed Citizen Service Workspace
            </div>
            <h1
              className="mt-3 font-display text-3xl font-bold tracking-tight text-black dark:text-white sm:text-5xl"
              style={{textWrap: 'balance'}}
            >
              Every Huduma desk, one verified conversation away.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-neutral-700 dark:text-neutral-300">
              Huduma Hub replaces crowded reception queues with governed service spaces—combining{' '}
              <span className="font-mono font-semibold">#chatrooms</span>, polls and centre events
              with linked sponsors, isolated 1-to-1 department desks with live official guides, a
              context-aware ads engine (EAT time, Kenyan public holidays, audiences, and events),
              direct private chats, self-managed Face or Email OTP two-factor sign-in, and
              gesture-driven media viewers.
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
                        <div className="mb-2 border-l-2 border-neutral-300 pl-2.5 text-[11px] text-neutral-500 dark:border-neutral-700 dark:text-neutral-400">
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
            <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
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
                    03. Context-Aware Sponsors &amp; Ads Engine
                  </span>
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                    <Handshake className="h-4 w-4" />
                    <Clock className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Kenyan Holidays, Audiences, Events &amp; Partner Carousels
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Partners fund Huduma via <span className="font-mono">/centre</span> logo carousels
                  and event sponsorships (linking to <span className="font-mono">/partners/:slug</span>
                  ). Chatroom ads evaluate EAT dayparts, official Kenyan public holidays &amp;
                  observed Mondays, holiday eves, seasonal moments (payday, tax season, back to
                  school, festive), privacy-safe audience hints (role, verified ID, county, device),
                  and upcoming events with auto partner boosts, daily caps, weighted rotation, and a
                  live Ads Simulator.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-emerald-200/70 pt-4 text-xs font-medium text-emerald-900 dark:border-emerald-900/50 dark:text-emerald-300">
                <span>EAT &amp; Kenyan Holidays</span>
                <span aria-hidden="true">·</span>
                <span>Audience &amp; Event Boosts</span>
                <span aria-hidden="true">·</span>
                <span>Caps &amp; Simulator</span>
                <span aria-hidden="true">·</span>
                <span>Ad-Free DMs</span>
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
                  <Sparkles className="h-4 w-4 text-red-600 dark:text-red-400" />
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
                  Self-Managed Face or Email OTP 2FA &amp; Single-Device Sessions
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Accounts stay active on one device at a time with login session tracking. Users
                  choose Face Verification or Email OTP 2FA, backed by recovery codes, and can remove
                  their enrolled face reference anytime (even with all 6 angles enrolled) with
                  real-time updates across every status card.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-neutral-100 pt-4 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                <span>Face Removal Allowed</span>
                <span aria-hidden="true">·</span>
                <span>Live Card Sync</span>
                <span aria-hidden="true">·</span>
                <span>Single Active Device</span>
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
              <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                Common Platform Questions
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                How <span className="font-mono font-semibold">#chatrooms</span>, context-aware ads
                (EAT time, Kenyan holidays, audiences &amp; events), event sponsors, department
                guides, face verification, media gestures, and offline sync work across the hub.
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
