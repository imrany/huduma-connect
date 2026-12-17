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
  FileText,
  Globe,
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
    headline: 'Direct counter guidance, private 1-to-1 chats, and verified account protection.',
    summary:
      'Register once with your email, Kenyan phone number, and National ID, join public #chatrooms and service desks, message people privately, and protect your account on one active device.',
    steps: [
      {
        num: '01',
        title: 'Identity & 2FA Setup',
        detail:
          'Sign up with your full name, email, Kenyan phone (+254), and National ID. Verify your email or National ID, set an optional Quick Passcode, and enable either Face Verification or Email OTP two-factor authentication.',
      },
      {
        num: '02',
        title: 'Rooms, Events & Private Chats',
        detail:
          'Browse public or invited #chatrooms, vote in polls, RSVP to centre events, open listed or QR-linked department desks, and start direct 1-to-1 private chats right alongside your rooms.',
      },
      {
        num: '03',
        title: 'Chat & Manage Your View',
        detail:
          'Share up to 10 attachments, voice notes, or quoted room messages. Tap a person’s name to view their profile, and use the chevron button, right-click, or press-and-hold to pin, mute, mark unread, clear, or delete a private chat.',
      },
    ],
    highlights: [
      'Works offline with automatic outbox syncing, browser alerts, per-chat mute, and sharing files from other apps',
      'Single-device session protection with optional Face or Email OTP 2FA and HC-XXXX-XXXX backup codes',
      'Private chat clear and delete apply only to your own view, plus one-time personal data export in Settings',
    ],
  },
  department: {
    label: 'Department Desks',
    headline: 'A dedicated counter inbox with flexible visibility and dual identity.',
    summary:
      'Operate an official agency counter with custom description, service hours, numbered room rules, live viewer preview, inquiry tracking, and Public directory or Unlisted (link & QR only) visibility.',
    steps: [
      {
        num: '01',
        title: 'Desk Setup & Co-Managers',
        detail:
          'Create a new officer account or link an existing Huduma Hub account to register your agency desk for administrator approval, then add co-managers when needed.',
      },
      {
        num: '02',
        title: 'Edit Chatroom & QR Posters',
        detail:
          'Use Edit chatroom to update room name, description, Access & Visibility, and rules with a Live Viewer Preview, plus print or export A4 counter QR posters.',
      },
      {
        num: '03',
        title: 'Triage, Dual Handle & DMs',
        detail:
          'Reply to citizens under your official department handle, toggle between department and personal handles in #chatrooms, manage open/resolved inquiries with handoff notes, and message directly in private 1-to-1 chats.',
      },
    ],
    highlights: [
      'Public directory listing or Unlisted mode reachable strictly via direct link and printed QR poster',
      'Edit chatroom includes a live preview of how citizens see Rules & Description',
      'Strictly isolated 1-to-1 citizen inquiry threads with face verification review and handoff notes',
    ],
  },
  admin: {
    label: 'Centre Administrators',
    headline: 'Dedicated pages and full governance over rooms, events, delivery, and security.',
    summary:
      'Manage custom #chatrooms and #general visibility on standalone pages, run polls and schedule events, approve department desks, and configure verification, alerts, and upload limits.',
    steps: [
      {
        num: '01',
        title: 'Rooms, Polls & Events',
        detail:
          'Create #general and topic #chatrooms on the Chatrooms page (Public or Private with Manage Members), pin important notices, run interactive polls, and organize events with RSVP tracking.',
      },
      {
        num: '02',
        title: 'Security, Email & Push Alerts',
        detail:
          'Configure Face Verification, SMTP email delivery (for verification, alerts, and Email OTP 2FA), automatic browser push alerts with test sends, and attachment limits from 1 MB to 100 MB.',
      },
      {
        num: '03',
        title: 'Desks, Managers & Branding',
        detail:
          'Approve or restrict department desks, delegate granular Manager permissions (or read-only monitor mode), customize centre branding and QR posters, and rely on unsaved-changes prompts in Admin Settings.',
      },
    ],
    highlights: [
      'Standalone Chatrooms & Events pages with chevron/context menus and Manage Members controls',
      'Automatic browser notification setup plus optional SMTP email delivery and test alerts',
      'Single-device session tracking, audit logs, and admin settings unsaved-changes navigation guard',
    ],
  },
};

const SYSTEM_FAQS = [
  {
    q: 'How are #general and custom chatrooms created and organized?',
    a: 'Administrators and authorized managers create #general and topic chatrooms from the dedicated Chatrooms page rather than seeding rooms automatically. Rooms display cleanly under the Huduma Centre using a # prefix, support pinned messages that stay reachable regardless of scroll depth, and include interactive polls and event cards.',
  },
  {
    q: 'How do private 1-to-1 chats differ from department desk threads?',
    a: 'Department desk threads connect an individual citizen privately with an agency’s official desk team, complete with open/resolved inquiry tracking and handoff notes. Private chats are direct 1-to-1 conversations between two individual accounts (citizens, officers, or administrators) listed right alongside your rooms in the sidebar—supporting replies, emoji reactions, editing or deleting your own messages, voice notes, up to 10 attachments, and quoting messages straight from chatrooms. Read-only managers cannot start or send private chats.',
  },
  {
    q: 'How do I mute, pin, clear, or delete a private chat?',
    a: 'Click the chevron-down button on a private chat row in the sidebar, the active private chats list, or right beside the person’s name in the chat header (you can also right-click on desktop or press and hold on touch screens). Tap the person’s name in the header anytime to view or hide their profile. From the menu you can mark the chat as read or unread, pin it to the top, mute notifications (which stops push alerts, in-app pop-ups, and the unread badge count for that chat), copy the chat link, clear messages, or delete the chat after confirmation. Clearing or deleting only affects your own view—the other person keeps their copy, and a deleted chat reappears automatically if a new message arrives while previously cleared messages stay hidden.',
  },
  {
    q: 'How do Public, Private, and Unlisted room Access & Visibility settings work?',
    a: 'Administrators set #general and custom #chatrooms to Public (open to all centre users) or Private (restricted to users added via Manage Members). Department service desks can be Public in the Huduma Centre directory or Unlisted, reachable strictly by direct link or printed QR poster.',
  },
  {
    q: 'How do Two-Factor Authentication and Single-Device session limits work?',
    a: 'In Settings you can enroll a face reference for Face Verification 2FA or enable Email OTP 2FA (when SMTP email delivery is configured by the administrator)—only one two-factor method is active at a time. Face verification can also assist with sign-in, unlocking locked accounts, recovery, and verifying a new device alongside quick passcodes and single-use HC-XXXX-XXXX backup codes. Each account stays active on one device at a time and tracks login sessions.',
  },
  {
    q: 'Where can I check or edit a chatroom’s rules, name, and visibility?',
    a: 'Open the Room Information / Rules & Description panel inside any chatroom (or from the centre directory) to see the room’s Access & Visibility status, description, and numbered guidelines. Authorized admins and officers can click Edit chatroom to update the room name, description, access level, and rules alongside a Live Viewer Preview.',
  },
  {
    q: 'How do browser push alerts and email notifications work?',
    a: 'In Admin Settings, turning on browser alerts and saving an admin contact email or website link sets up push delivery securely on the server right away, and users can send themselves a test alert from Settings. Administrators can also configure SMTP for email verification, email alerts, and Email OTP 2FA. You can silence individual private chats anytime by muting them.',
  },
  {
    q: 'What happens if my phone loses internet—and can I share files from other apps?',
    a: 'Your recent rooms and messages stay saved on your device. Any messages or files you send while offline wait safely in the outbox and go out automatically once your connection returns. When installed as an app (PWA), Huduma Hub also appears in your device’s share sheet so you can forward photos, documents, or links straight into a room or department desk.',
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
        'Explore how Huduma Hub connects Kenyan citizens, reception #chatrooms, polls, events, direct private 1-to-1 chats, and government department desks with offline-first PWA access.',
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
          'Real-time citizen service rooms, polls, centre events, direct private 1-to-1 chats, isolated Huduma Centre department desks, and offline-first PWA support.',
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
              Huduma Hub replaces crowded reception queues with governed service spaces—combining
              admin-created <span className="font-mono font-semibold">#chatrooms</span> and{' '}
              <span className="font-mono font-semibold">#general</span> lobbies, polls and centre
              events, isolated 1-to-1 department desks, direct private chats with per-chat controls,
              and single-device protection with optional Face or Email OTP two-factor sign-in.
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
                          <span>general</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Globe className="h-3 w-3 text-[#15803D] dark:text-emerald-400" />
                          <span>Admin-created · Public or Private</span>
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
                        <span>Online · Private 1-on-1 chat</span>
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

        {/* Asymmetric Bento Architecture Grid (01 - 06) */}
        <motion.section {...sectionReveal} className="py-12">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
              How Huduma Hub spaces and security work
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
              Every chatroom, event, service desk, and private conversation enforces clear Access
              &amp; Visibility rules—backed by offline syncing, browser and email alerts, and
              verified single-device sessions.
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
                  from dedicated Chatrooms &amp; Events pages—choosing Public access or Private
                  member lists, pinning key messages, running interactive polls, tracking event
                  RSVPs, and editing guidelines with a Live Viewer Preview.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-neutral-100 pt-4 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                <span>#room Format</span>
                <span aria-hidden="true">·</span>
                <span>Pinned Messages &amp; Polls</span>
                <span aria-hidden="true">·</span>
                <span>Events &amp; RSVPs</span>
                <span aria-hidden="true">·</span>
                <span>Manage Members</span>
              </div>
            </motion.div>

            {/* 02 Compact Desk Privacy Bento Card */}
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
                  handoff notes, and officers replying under their official department handle.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-200 pt-4 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                <span>1-to-1 Isolation</span>
                <span aria-hidden="true">·</span>
                <span>Public or Unlisted</span>
                <span aria-hidden="true">·</span>
                <span>Inquiry Triage</span>
              </div>
            </motion.div>

            {/* 03 Private Direct Chats Bento Card */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-neutral-50/70 p-6 dark:border-neutral-800 dark:bg-neutral-900/70 lg:col-span-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-neutral-700 tabular-nums dark:text-neutral-300">
                    03. Private Direct Chats
                  </span>
                  <MessageCircle className="h-4 w-4 text-neutral-700 dark:text-neutral-300" />
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  1-to-1 Messaging &amp; Chat Controls
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Start direct chats with citizens, officers, or admins right from the workspace
                  sidebar. Quote room messages, share files and voice notes, tap a name to view
                  their profile, or open the chevron options menu to pin, mute, mark unread, clear
                  messages, or delete a chat for your view only.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-200 pt-4 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                <span>Quote Room Messages</span>
                <span aria-hidden="true">·</span>
                <span>Pin &amp; Mute</span>
                <span aria-hidden="true">·</span>
                <span>Per-User Clear &amp; Delete</span>
              </div>
            </motion.div>

            {/* 04 Interactive Offline Outbox, Push & Share Target Bento Card */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900 lg:col-span-7"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400">
                    04. Offline Sync, Alerts &amp; Sharing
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
                  reconnect. Browser push alerts (with test notifications and per-chat mute) keep
                  you updated right away after setup with an admin contact, and installing the app
                  lets you share photos, files, or links directly from other apps into any room.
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
                      {outboxStep === 'queued' && '1. Saved on this device'}
                      {outboxStep === 'syncing' && '2. Reconnecting...'}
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

            {/* 05 Wide Identity, 2FA & Single-Device Bento Card */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900 lg:col-span-7"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-black tabular-nums dark:text-white">
                    05. Verification, 2FA &amp; Device Security
                  </span>
                  <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
                    <ScanFace className="h-4 w-4" />
                    <KeyRound className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Face or Email OTP 2FA &amp; Single-Device Sessions
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Accounts track login sessions and permit one active device at a time—switching to a
                  new device requires verifying yourself first. Choose either live Face Verification
                  or Email OTP two-factor authentication (one active at a time), backed by email and
                  National ID checks, quick passcodes, and single-use{' '}
                  <span className="font-mono">HC-XXXX-XXXX</span> recovery codes.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-neutral-100 pt-4 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                <span>Face or Email OTP 2FA</span>
                <span aria-hidden="true">·</span>
                <span>Single Active Device</span>
                <span aria-hidden="true">·</span>
                <span>National ID &amp; Email Checks</span>
                <span aria-hidden="true">·</span>
                <span>Recovery Codes</span>
              </div>
            </motion.div>

            {/* 06 Compact Media, QR Posters & Themes Bento Card */}
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-neutral-50/70 p-6 dark:border-neutral-800 dark:bg-neutral-900/70 lg:col-span-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[#15803D] tabular-nums dark:text-emerald-400">
                    06. Media, Posters &amp; Themes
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
                  Send up to 10 files per message with bundled image galleries, lightbox viewing,
                  voice notes, and link previews. Print or export customized A4 QR posters for
                  entrances and counters, and switch between Classic, Paper, Civic Sage, Cool Slate,
                  and Warm Sand in light or dark mode.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-200 pt-4 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                <span>Up to 10 Files &amp; Voice</span>
                <span aria-hidden="true">·</span>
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
                How <span className="font-mono font-semibold">#chatrooms</span>, private 1-to-1
                chats, Access &amp; Visibility, two-factor sign-in, alerts, offline sync, and file
                sharing work across the hub.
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
                    configure security settings and create #general, topic #chatrooms, events, and service desks.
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
                    Looking for public #chatrooms, upcoming events, branch hours, or service desks?
                  </h2>
                  <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                    Visit the Huduma Centre directory to browse public #chatrooms, view upcoming
                    centre events, review room Access &amp; Visibility rules, check branch hours,
                    and connect with registered counters.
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
