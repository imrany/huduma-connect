import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  FileCheck2,
  Handshake,
  MessageCircle,
  Phone,
  QrCode,
  ScrollText,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {useMemo, useState} from 'react';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {
  HUDUMA_CONTACT_CHANNELS,
  HUDUMA_CHARTER_DEPARTMENTS,
  HUDUMA_CHARTER_STANDARDS,
} from '../data/hudumaServiceCharter.ts';
import {api} from '../lib/api.ts';
import {
  EASE_OUT_EXPO,
  FAST_TRANSITION,
  heroContainer,
  heroItem,
  SPRING_SNAPPY,
  VIEWPORT_ONCE,
} from '../lib/motion.ts';
import {resolveSeoUrl, useDocumentSeo} from '../lib/seo.ts';

type RoleTab = 'citizen' | 'officer' | 'leadership';

const PREVIEW_CODES = ['NRB', 'KRA', 'NTSA'] as const;

const ROLE_DATA: Record<
  RoleTab,
  {
    label: string;
    headline: string;
    summary: string;
    steps: Array<{num: string; title: string; detail: string}>;
  }
> = {
  citizen: {
    label: 'Citizens',
    headline: 'Know every requirement, fee, and timeline before you visit.',
    summary:
      'No account or app-store download is required to browse the directory. Search any agency counter, tick off your document checklist, and print or save it on your phone.',
    steps: [
      {
        num: '01',
        title: 'Search your service or counter',
        detail:
          'Look up National ID, KRA PIN, NTSA driving licence, NHIF/SHA, NSSF, HELB, Business Registration, and more.',
      },
      {
        num: '02',
        title: 'Tick your document checklist',
        detail:
          'Interactive checklists save progress locally on your device so you never arrive missing a photocopy or payment receipt.',
      },
      {
        num: '03',
        title: 'Pay cashless & escalate cleanly',
        detail:
          'Follow eCitizen cashless payment guidance and reach official support via toll-free 1919 or WhatsApp 0747 191919.',
      },
    ],
  },
  officer: {
    label: 'Department Officers',
    headline: 'Keep counter requirements accurate in seconds.',
    summary:
      'Authorized officers can load official Huduma Kenya Service Charter templates directly into their desk settings, update service hours, and print counter QR posters.',
    steps: [
      {
        num: '01',
        title: 'One-click charter templates',
        detail:
          'Populate pre-verified services, document requirements, turnaround times, and statutory fees for your agency.',
      },
      {
        num: '02',
        title: 'Accurate counter & wing info',
        detail:
          'Update counter numbers, floor/wing directions, official contacts, and operating hours displayed to citizens.',
      },
      {
        num: '03',
        title: 'Counter QR signage',
        detail:
          'Generate A4 printable QR posters linking straight to your desk checklist so waiting citizens can self-verify documents.',
      },
    ],
  },
  leadership: {
    label: 'Centre Leadership',
    headline: 'Full visibility over desks, events, partners, and governance.',
    summary:
      'Centre Managers and Administrators oversee agency desk listings, publish outreach events, manage local partner sponsors, issue QR posters, and review audit logs.',
    steps: [
      {
        num: '01',
        title: 'Approve & govern service desks',
        detail:
          'Review new desk registrations, keep listings public or unlisted (QR-only), and delegate granular manager rights.',
      },
      {
        num: '02',
        title: 'Events & local partners',
        detail:
          'Publish mobile outreach clinics with RSVPs and showcase supporting local partners on centre and event pages.',
      },
      {
        num: '03',
        title: 'Compliance & resilience',
        detail:
          'Manage user verifications, SMTP/Web Push notices, backups, and security audit trails from one Admin Console.',
      },
    ],
  },
};

const FAQS = [
  {
    q: 'Do I need to create an account to browse services and requirements?',
    a: 'No. Every public service desk, document checklist, Service Charter standard, and centre event is open to browse without signing in.',
  },
  {
    q: 'How are official fees paid at Huduma Centres?',
    a: 'All statutory government fees are paid cashlessly through eCitizen / official PayBill channels. No officer may request cash or informal payments.',
  },
  {
    q: 'What if I have a complaint or need urgent escalation?',
    a: 'Use the official Huduma Kenya channels listed on every directory page: call toll-free 1919, message WhatsApp 0747 191919, or visit the Centre Manager desk on site.',
  },
  {
    q: 'Does my ticked document checklist work on slow or offline connections?',
    a: 'Yes. Your checklist progress is saved locally in your browser so you can review it right at the counter even with weak mobile signal.',
  },
  {
    q: 'How do QR posters help at the entrance and counters?',
    a: 'Scanning a printed A4 poster opens the exact centre directory or agency checklist instantly in a phone browser with zero app-store install required.',
  },
  {
    q: 'How do department officers update their requirements?',
    a: 'Signed-in department officers and centre administrators can load official Service Charter templates or customize service lists inside Desk Settings.',
  },
];

export const InfoPage: React.FC = () => {
  const prefersReducedMotion = useReducedMotion();
  const [previewCode, setPreviewCode] = useState<(typeof PREVIEW_CODES)[number]>('NRB');
  const [roleTab, setRoleTab] = useState<RoleTab>('citizen');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const branding = bootstrap?.branding;
  const centreDisplayName = branding?.centerName?.trim() || 'Huduma Centre';
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);

  const totalServices = useMemo(
    () => HUDUMA_CHARTER_DEPARTMENTS.reduce((sum, d) => sum + d.services.length, 0),
    [],
  );

  const previewDept = useMemo(
    () =>
      HUDUMA_CHARTER_DEPARTMENTS.find((d) => d.code === previewCode) ||
      HUDUMA_CHARTER_DEPARTMENTS[0],
    [previewCode],
  );

  const activeRole = ROLE_DATA[roleTab];

  useDocumentSeo(
    {
      title: `About Huduma Guide — ${centreDisplayName} Service & Requirements Directory`,
      description:
        'See how Huduma Guide helps Kenyan citizens check required documents, turnaround times, statutory fees, counter locations, and outreach events before visiting a Huduma Centre.',
      path: '/info',
      image: branding?.heroImageUrl || '/og-image.png',
      imageAlt: 'Huduma Guide — Service & Requirements Directory',
      siteName: 'Huduma Guide',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'Huduma Guide',
        applicationCategory: 'GovernmentService',
        operatingSystem: 'All',
        description:
          'Digital Service & Requirements Directory aligned with the Huduma Kenya Service Delivery Charter.',
        url: resolveSeoUrl('/info', '/info'),
      },
    },
    '/info',
  );

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip text-black dark:text-neutral-100">
      <SiteHeader
        branding={branding}
        activeTab="info"
        isFirstRunSetup={isFirstRunSetup}
        floating
        hideExplore
      />

      {/* Subtle hairline grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] opacity-[0.04] [background-image:linear-gradient(to_right,currentColor_1px,transparent_1px),linear-gradient(to_bottom,currentColor_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_75%_80%_at_50%_15%,black,transparent)] dark:opacity-[0.06]"
      />

      <main className="relative mx-auto w-full max-w-6xl flex-1 px-6 pt-22 pb-14 lg:pt-28 lg:pb-18">
        {/* Hero Split */}
        <section className="grid gap-10 border-b border-neutral-200 pb-14 dark:border-neutral-800 lg:grid-cols-12 lg:items-center">
          <motion.div
            variants={heroContainer}
            initial={prefersReducedMotion ? false : 'hidden'}
            animate="visible"
            className="lg:col-span-7"
          >
            <motion.div variants={heroItem} className="text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
              Huduma Guide · Service &amp; Requirements Directory
            </motion.div>

            <motion.h1
              variants={heroItem}
              className="mt-3 font-display text-3xl font-bold tracking-tight text-black dark:text-white sm:text-5xl sm:leading-[1.08]"
              style={{textWrap: 'balance'}}
            >
              Every Huduma counter, requirements ready before you queue.
            </motion.h1>

            <motion.p
              variants={heroItem}
              className="mt-4 max-w-2xl text-base leading-relaxed text-neutral-700 dark:text-neutral-300"
            >
              Huduma Guide turns the Huduma Kenya Service Delivery Charter into a fast, searchable
              directory covering <span className="font-mono font-semibold tabular-nums">{HUDUMA_CHARTER_DEPARTMENTS.length}</span>{' '}
              partner agencies and <span className="font-mono font-semibold tabular-nums">{totalServices}</span>{' '}
              services—listing exact required documents, turnaround times, statutory fees, and
              counter locations with zero app-store barrier.
            </motion.p>

            <motion.div variants={heroItem} className="mt-7 flex flex-wrap items-center gap-3">
              {isFirstRunSetup ? (
                <Link to="/login">
                  <Button size="lg" className="group">
                    <span>Launch First-Time Setup</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </Button>
                </Link>
              ) : (
                <Link to="/centre">
                  <Button size="lg" className="group">
                    <span>Browse Service Directory</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </Button>
                </Link>
              )}
              <Link to="/charter">
                <Button variant="outline" size="lg">
                  <ScrollText className="h-4 w-4 text-red-600 dark:text-red-400" />
                  <span>Service Charter</span>
                </Button>
              </Link>
              <Link to="/proposal">
                <Button variant="ghost" size="lg">
                  <span>BETA Pitch Proposal</span>
                </Button>
              </Link>
            </motion.div>

            <motion.div
              variants={heroItem}
              className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-neutral-200/80 pt-5 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400"
            >
              <span className="inline-flex items-center gap-1.5 font-medium text-neutral-800 dark:text-neutral-200">
                <ShieldCheck className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" aria-hidden />
                <span>No login required to browse</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-neutral-800 dark:text-neutral-200">
                <Wifi className="h-3.5 w-3.5 text-red-600 dark:text-red-400" aria-hidden />
                <span>Offline-saved checklists</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-neutral-800 dark:text-neutral-200">
                <QrCode className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" aria-hidden />
                <span>Printable counter QR posters</span>
              </span>
            </motion.div>
          </motion.div>

          {/* Interactive Service Charter Checklist Preview */}
          <motion.div
            initial={prefersReducedMotion ? false : {opacity: 0, y: 16}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.36, delay: 0.08, ease: EASE_OUT_EXPO}}
            className="lg:col-span-5"
          >
            <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-[0_20px_50px_-24px_rgba(0,0,0,0.14)] dark:border-neutral-800 dark:bg-neutral-900 dark:shadow-[0_20px_50px_-24px_rgba(0,0,0,0.7)]">
              <div
                aria-hidden="true"
                className="h-0.5 w-full bg-gradient-to-r from-red-600 via-neutral-900 to-[#15803D] dark:via-neutral-400"
              />
              <div className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3 dark:border-neutral-800">
                  <span className="text-xs font-semibold text-black dark:text-white">
                    Charter Checklist Preview
                  </span>
                  <div
                    role="tablist"
                    aria-label="Preview agency checklist"
                    className="inline-flex items-center gap-0.5 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-800"
                  >
                    {PREVIEW_CODES.map((code) => {
                      const active = previewCode === code;
                      return (
                        <button
                          key={code}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setPreviewCode(code)}
                          className={`relative rounded-md px-2.5 py-1 font-mono text-xs font-semibold transition ${
                            active
                              ? 'text-black dark:text-white'
                              : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="info-charter-preview-tab"
                              transition={SPRING_SNAPPY}
                              className="absolute inset-0 rounded-md bg-white shadow-2xs dark:bg-neutral-700"
                            />
                          )}
                          <span className="relative z-10">{code}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-4 min-h-[250px]">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={previewDept.code}
                      initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
                      animate={{opacity: 1, y: 0}}
                      exit={prefersReducedMotion ? undefined : {opacity: 0, y: -6}}
                      transition={FAST_TRANSITION}
                      className="space-y-3"
                    >
                      <div>
                        <div className="text-sm font-bold text-black dark:text-white">
                          {previewDept.name}
                        </div>
                        <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                          {previewDept.services[0]?.name}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-y border-neutral-100 py-2 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-red-600 dark:text-red-400" aria-hidden />
                          <span className="font-medium text-neutral-900 dark:text-neutral-100">
                            {previewDept.services[0]?.timeline}
                          </span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                          {previewDept.services[0]?.fee}
                        </span>
                      </div>

                      <ul className="space-y-2 text-xs text-neutral-700 dark:text-neutral-300">
                        {(previewDept.services[0]?.requirements || []).slice(0, 4).map((req) => (
                          <li key={req} className="flex items-start gap-2">
                            <CheckCircle2
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#15803D] dark:text-emerald-400"
                              aria-hidden
                            />
                            <span className="leading-snug">{req}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="pt-2">
                        <Link
                          to="/charter"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                        >
                          <span>View all {previewDept.services.length} {previewDept.code} services</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        {/* Core Pillars */}
        <motion.section
          initial={prefersReducedMotion ? false : {opacity: 0, y: 12}}
          whileInView={{opacity: 1, y: 0}}
          viewport={VIEWPORT_ONCE}
          transition={{duration: 0.24, ease: EASE_OUT_EXPO}}
          className="border-b border-neutral-200 py-14 dark:border-neutral-800"
        >
          <div className="max-w-2xl">
            <div className="text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
              How It Works
            </div>
            <h2
              className="mt-1 font-display text-2xl font-bold tracking-tight text-black dark:text-white sm:text-3xl"
              style={{textWrap: 'balance'}}
            >
              Built to eliminate repeat visits and wrong-counter queues
            </h2>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {[
              {
                num: '01',
                icon: FileCheck2,
                title: 'Requirements Checklists',
                body: 'Every service desk lists required originals, photocopies, target turnaround timelines, and statutory eCitizen fees.',
              },
              {
                num: '02',
                icon: QrCode,
                title: 'Entrance & Counter QR Posters',
                body: 'Printable A4 posters let citizens scan at reception or outside each counter to verify documents right on their phone.',
              },
              {
                num: '03',
                icon: CalendarDays,
                title: 'Events, Partners & Notices',
                body: 'Promote mobile registration clinics with RSVPs, showcase local Huduma partners, and keep holiday hours up to date.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.num}
                  className="rounded-xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400">
                      {item.num}
                    </span>
                    <Icon className="h-4 w-4 text-neutral-500 dark:text-neutral-400" aria-hidden />
                  </div>
                  <h3 className="mt-3 font-display text-lg font-bold text-black dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                    {item.body}
                  </p>
                </div>
              );
            })}
          </div>
        </motion.section>

        {/* Role Switcher */}
        <section className="border-b border-neutral-200 py-14 dark:border-neutral-800">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-xl">
              <div className="text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
                Who It Serves
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-black dark:text-white sm:text-3xl">
                Designed for citizens, counters, and centre managers
              </h2>
            </div>

            <div
              role="tablist"
              aria-label="Select user role"
              className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900"
            >
              {(Object.keys(ROLE_DATA) as RoleTab[]).map((tab) => {
                const active = roleTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setRoleTab(tab)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-white text-black shadow-2xs dark:bg-neutral-800 dark:text-white'
                        : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    {ROLE_DATA[tab].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-8 grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h3 className="font-display text-xl font-bold text-black dark:text-white">
                {activeRole.headline}
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                {activeRole.summary}
              </p>
            </div>
            <div className="divide-y divide-neutral-200 border-t border-b border-neutral-200 lg:col-span-7 dark:divide-neutral-800 dark:border-neutral-800">
              {activeRole.steps.map((step) => (
                <div key={step.num} className="grid gap-1 py-4 sm:grid-cols-[3rem_1fr] sm:gap-4">
                  <span className="font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400">
                    {step.num}
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-black dark:text-white">
                      {step.title}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                      {step.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Huduma Service Standards & Official Escalation */}
        <section className="grid gap-8 border-b border-neutral-200 py-14 dark:border-neutral-800 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
              Service Charter Standards
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-black dark:text-white">
              Aligned with Huduma Kenya commitments
            </h2>
            <dl className="mt-5 divide-y divide-neutral-200 border-t border-b border-neutral-200 text-sm dark:divide-neutral-800 dark:border-neutral-800">
              {HUDUMA_CHARTER_STANDARDS.slice(0, 4).map((std) => (
                <div
                  key={std.id}
                  className="grid gap-1 py-3 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4"
                >
                  <div>
                    <dt className="font-semibold text-black dark:text-white">{std.category}</dt>
                    <dd className="text-xs text-neutral-600 dark:text-neutral-400">{std.channel}</dd>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#15803D] tabular-nums dark:text-emerald-400">
                    {std.timeline}
                  </span>
                </div>
              ))}
            </dl>
          </div>

          <div className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-6 lg:col-span-5 dark:border-neutral-800 dark:bg-neutral-900/70">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
              <Handshake className="h-4 w-4" aria-hidden />
              <span>Official Escalation Channels</span>
            </div>
            <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
              Huduma Guide does not replace official complaints or enquiry hotlines. Reach Huduma
              Kenya directly through these verified channels:
            </p>
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden />
                <span className="font-semibold text-black dark:text-white">
                  Toll-free: {HUDUMA_CONTACT_CHANNELS.helpline}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <MessageCircle className="h-4 w-4 text-[#15803D] dark:text-emerald-400" aria-hidden />
                <span className="font-semibold text-black dark:text-white">
                  WhatsApp: {HUDUMA_CONTACT_CHANNELS.whatsapp}
                </span>
              </div>
              <a
                href={HUDUMA_CONTACT_CHANNELS.website}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
              >
                <Building2 className="h-3.5 w-3.5" aria-hidden />
                <span>hudumakenya.go.ke</span>
                <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            </div>
          </div>
        </section>

        {/* FAQs */}
        <section className="py-14">
          <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
            Frequently asked questions
          </h2>
          <div className="mt-6 divide-y divide-neutral-200 border-t border-b border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {FAQS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 text-left text-sm font-semibold text-black dark:text-white"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-neutral-400 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2 max-w-3xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <SiteFooter branding={branding} />
    </div>
  );
};
