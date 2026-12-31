import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Presentation,
  Printer,
  RotateCcw,
} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {HudumaCharterStandardsTable} from '../components/DepartmentCharterServices.tsx';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {KENYA_HUDUMA_CENTRES} from '../data/hudumaCentres.ts';
import {
  BETA_PROPOSAL_PILLARS,
  HUDUMA_CHARTER_DEPARTMENTS,
} from '../data/hudumaServiceCharter.ts';
import {api} from '../lib/api.ts';
import {useDocumentSeo} from '../lib/seo.ts';

interface ProposalState {
  centreName: string;
  presenterName: string;
  presenterRole: string;
  presentationDate: string;
  baselineWalkInInquiries: number;
  targetWalkInInquiries: number;
  baselineWaitMinutes: number;
  targetWaitMinutes: number;
  baselineRepeatTripsPct: number;
  targetRepeatTripsPct: number;
  initialSetupKes: number;
  postersPrintingKes: number;
  staffOnboardingKes: number;
  monthlyHostingKes: number;
  monthlyCommsKes: number;
  monthlyPartnerOffsetKes: number;
  avgMinutesSavedPerInquiry: number;
  workingDaysPerMonth: number;
}

const STORAGE_KEY = 'huduma-cm-proposal-draft-v1';

const DEFAULT_STATE: ProposalState = {
  centreName: 'GPO Nairobi Huduma Centre',
  presenterName: '',
  presenterRole: 'Project Lead',
  presentationDate: new Date().toISOString().slice(0, 10),
  baselineWalkInInquiries: 120,
  targetWalkInInquiries: 45,
  baselineWaitMinutes: 35,
  targetWaitMinutes: 5,
  baselineRepeatTripsPct: 28,
  targetRepeatTripsPct: 6,
  initialSetupKes: 15000,
  postersPrintingKes: 8000,
  staffOnboardingKes: 5000,
  monthlyHostingKes: 4500,
  monthlyCommsKes: 2000,
  monthlyPartnerOffsetKes: 12000,
  avgMinutesSavedPerInquiry: 4,
  workingDaysPerMonth: 22,
};

function readDraft(): Partial<ProposalState> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Partial<ProposalState>) : {};
  } catch {
    return {};
  }
}

function formatKes(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return `KES ${safe.toLocaleString('en-KE')}`;
}

const CHAPTER_INDEX = [
  {id: 'framing', num: '00', label: 'BETA & Mandate Framing'},
  {id: 'current-situation', num: '01', label: 'Current Situation'},
  {id: 'problem', num: '02', label: 'Problem Identified'},
  {id: 'solution', num: '03', label: 'How & Solutions'},
  {id: 'mechanisms', num: '04', label: 'Mechanisms'},
  {id: 'outcome', num: '05', label: 'Outcome'},
  {id: 'baseline', num: '06', label: 'Baseline & Compare'},
  {id: 'advantage', num: '07', label: 'Competitive Advantage'},
  {id: 'kpis', num: '08', label: 'Indicators (KPIs)'},
  {id: 'mandate', num: '09', label: 'Mandate & Presidency'},
  {id: 'charter', num: '10', label: 'Service Charter'},
  {id: 'cost-roi', num: '—', label: 'Cost, Running & ROI'},
  {id: 'tlc', num: '11', label: 'TLC: Think Like Customer'},
] as const;

type ViewMode = 'document' | 'slides';

export const PitchProposalPage: React.FC = () => {
  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const branding = bootstrap?.branding;
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);

  const [viewMode, setViewMode] = useState<ViewMode>('document');
  const [slideIndex, setSlideIndex] = useState(0);
  const [draft, setDraft] = useState<ProposalState>(() => ({
    ...DEFAULT_STATE,
    ...readDraft(),
  }));

  useEffect(() => {
    if (branding?.centerName && !readDraft().centreName) {
      setDraft((prev) => ({...prev, centreName: branding.centerName || prev.centreName}));
    }
  }, [branding?.centerName]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // ignore storage errors
    }
  }, [draft]);

  useDocumentSeo(
    {
      title: `Huduma Guide Pitch Proposal — ${draft.centreName}`,
      description:
        '11-point Bottom-Up (BETA) Huduma Centre pitch proposal covering current situation, solution, mechanisms, baseline comparison, KPIs, mandate, Service Charter, Cost/ROI, and Think Like Customer.',
      path: '/proposal',
      siteName: 'Huduma Guide',
    },
    '/proposal',
  );

  const updateField = <K extends keyof ProposalState>(key: K, value: ProposalState[K]) => {
    setDraft((prev) => ({...prev, [key]: value}));
  };

  const resetDraft = () => {
    setDraft({
      ...DEFAULT_STATE,
      centreName: branding?.centerName || DEFAULT_STATE.centreName,
    });
  };

  const metrics = useMemo(() => {
    const initialTotal =
      draft.initialSetupKes + draft.postersPrintingKes + draft.staffOnboardingKes;
    const monthlyRunning = draft.monthlyHostingKes + draft.monthlyCommsKes;
    const annualRunning = monthlyRunning * 12;
    const netMonthlyCost = monthlyRunning - draft.monthlyPartnerOffsetKes;
    const annualPartnerOffset = draft.monthlyPartnerOffsetKes * 12;
    const inquiriesShiftedDaily = Math.max(
      0,
      draft.baselineWalkInInquiries - draft.targetWalkInInquiries,
    );
    const monthlyHoursSaved = Math.round(
      (inquiriesShiftedDaily * draft.avgMinutesSavedPerInquiry * draft.workingDaysPerMonth) / 60,
    );
    const walkInReductionPct =
      draft.baselineWalkInInquiries > 0
        ? Math.round((inquiriesShiftedDaily / draft.baselineWalkInInquiries) * 100)
        : 0;
    return {
      initialTotal,
      monthlyRunning,
      annualRunning,
      netMonthlyCost,
      annualPartnerOffset,
      inquiriesShiftedDaily,
      monthlyHoursSaved,
      walkInReductionPct,
    };
  }, [draft]);

  const totalServicesCount = useMemo(
    () => HUDUMA_CHARTER_DEPARTMENTS.reduce((sum, d) => sum + d.services.length, 0),
    [],
  );

  const slides = useMemo(
    () => [
      {
        num: '00',
        kicker: 'BETA Pillars · Bottom-Up · Services',
        title: `Huduma Guide Proposal for ${draft.centreName}`,
        body: (
          <div className="space-y-6">
            <p className="max-w-2xl text-lg leading-relaxed text-neutral-700 dark:text-neutral-300">
              A bottom-up, offline-first digital citizen service hub that connects every physical
              Huduma Centre counter to citizens’ phones — delivering Service Charter requirements
              before they spend fare and morning hours queuing.
            </p>
            <div className="grid gap-6 border-t border-neutral-200 pt-6 dark:border-neutral-800 sm:grid-cols-2">
              {BETA_PROPOSAL_PILLARS.map((pillar) => (
                <div key={pillar.id}>
                  <div className="text-sm font-semibold text-black dark:text-white">
                    {pillar.title}
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                    {pillar.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ),
      },
      {
        num: '01',
        kicker: 'Context',
        title: 'Current Situation in Huduma',
        body: (
          <ul className="max-w-2xl space-y-4 text-base leading-relaxed text-neutral-700 dark:text-neutral-300">
            <li>
              Citizens frequently travel physically to the centre solely to ask basic questions:
              which counter to visit, which documents to bring, fees, or readiness status.
            </li>
            <li>
              Department updates, outreach clinics, and changed requirements rely largely on
              physical noticeboards, word of mouth, or busy reception desks.
            </li>
            <li>
              Every counter operates under published Huduma Kenya Service Delivery Charter
              standards, yet citizens rarely see exact requirements prior to arrival.
            </li>
          </ul>
        ),
      },
      {
        num: '02',
        kicker: 'Problem / Solution',
        title: 'Problem Identified',
        body: (
          <div className="grid max-w-3xl gap-6 sm:grid-cols-2">
            {[
              [
                'Avoidable queue congestion',
                'Information-only inquiries occupy the same desks and waiting area as document processing.',
              ],
              [
                'Wasted citizen trips',
                'Applicants arrive without a required document (abstract, birth certificate, eCitizen slip) and must return another day.',
              ],
              [
                'Limited manager visibility',
                'Centre Managers lack a live queue view of open vs. resolved citizen inquiries per agency desk.',
              ],
              [
                'Fragmented digital channels',
                'Informal groups lack privacy, official officer identities, audit trails, and charter tracking.',
              ],
            ].map(([head, copy]) => (
              <div key={head} className="border-t border-neutral-200 pt-4 dark:border-neutral-800">
                <h3 className="text-base font-semibold text-black dark:text-white">{head}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                  {copy}
                </p>
              </div>
            ))}
          </div>
        ),
      },
      {
        num: '03',
        kicker: 'Platform Capabilities',
        title: 'How & Solutions',
        body: (
          <div className="grid max-w-3xl gap-x-8 gap-y-5 sm:grid-cols-2 text-sm leading-relaxed">
            {[
              [
                'Searchable Service & Requirements Directory',
                'Citizens search by agency, counter number, or service keyword to see exactly what documents, fees, and turnaround times apply before leaving home.',
              ],
              [
                'Service Charter checklists built in',
                `${HUDUMA_CHARTER_DEPARTMENTS.length} agencies and ${totalServicesCount} services display exact requirements, fees, and turnaround times citizens can tick off before visiting.`,
              ],
              [
                'Printable counter QR posters',
                'Zero app-store barrier. Citizens scan an entrance or counter QR code to open the installable web app and counter checklist instantly.',
              ],
              [
                'Live guides, events & escalation',
                'Combines live official agency guides, outreach events with RSVPs, citizen feedback, and official 1919 / WhatsApp 0747 191919 escalation channels.',
              ],
            ].map(([head, copy]) => (
              <div key={head} className="border-t border-neutral-200 pt-3.5 dark:border-neutral-800">
                <div className="font-semibold text-black dark:text-white">{head}</div>
                <p className="mt-1 text-neutral-600 dark:text-neutral-400">{copy}</p>
              </div>
            ))}
          </div>
        ),
      },
      {
        num: '04',
        kicker: 'Operating Model',
        title: 'Mechanisms (Day-to-Day Execution)',
        body: (
          <ul className="max-w-2xl space-y-3.5 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
            <li>
              <strong className="text-black dark:text-white">Four-tier role governance:</strong>{' '}
              Citizen, Department Officer (dual official desk &amp; personal handles), delegated
              Centre Manager (granular rights), and Primary Administrator (Centre Manager).
            </li>
            <li>
              <strong className="text-black dark:text-white">Offline-first PWA:</strong> Local
              browser caching keeps saved checklists, requirements, and counter details readable on
              low-data or patchy mobile networks.
            </li>
            <li>
              <strong className="text-black dark:text-white">Verification &amp; audit trail:</strong>{' '}
              Encrypted storage, revocable sessions, optional National ID OCR and live face
              verification, plus full governance audit logs.
            </li>
            <li>
              <strong className="text-black dark:text-white">Timely announcements:</strong> Web Push
              and optional email notifications alert citizens about outreach events, holiday hours,
              and service updates.
            </li>
          </ul>
        ),
      },
      {
        num: '05',
        kicker: 'Expected Impact',
        title: 'Outcome',
        body: (
          <div className="grid max-w-3xl gap-6 border-t border-neutral-200 pt-6 dark:border-neutral-800 sm:grid-cols-2">
            <div>
              <div className="font-mono text-2xl font-bold text-red-600 tabular-nums dark:text-red-400">
                −{metrics.walkInReductionPct}%
              </div>
              <div className="mt-1 text-sm font-semibold text-black dark:text-white">
                Estimated drop in info-only walk-ins
              </div>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                Based on shifting {metrics.inquiriesShiftedDaily} daily inquiries to digital desk
                threads.
              </p>
            </div>
            <div>
              <div className="font-mono text-2xl font-bold text-black tabular-nums dark:text-white">
                ~{metrics.monthlyHoursSaved} hrs / mo
              </div>
              <div className="mt-1 text-sm font-semibold text-black dark:text-white">
                Officer desk time reclaimed
              </div>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                Reallocated from repeat requirement questions to faster physical processing.
              </p>
            </div>
            <div>
              <div className="text-sm font-semibold text-black dark:text-white">
                First-visit readiness
              </div>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                Citizens arrive carrying the exact Birth Certificate, Police Abstract, or eCitizen
                slip required.
              </p>
            </div>
            <div>
              <div className="text-sm font-semibold text-black dark:text-white">
                Live oversight for Centre Management
              </div>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                Single Admin Console tracking open inquiries, moderation, broadcasts, and desk
                responsiveness.
              </p>
            </div>
          </div>
        ),
      },
      {
        num: '06',
        kicker: 'Before vs. After',
        title: 'Baseline & Compare',
        body: (
          <div className="overflow-x-auto border-t border-b border-neutral-200 dark:border-neutral-800">
            <table className="w-full min-w-[500px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                  <th className="py-3 pr-4">Metric</th>
                  <th className="py-3 pr-4">Current baseline</th>
                  <th className="py-3">Target with Huduma Guide</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                <tr>
                  <td className="py-3 pr-4 font-medium text-black dark:text-white">
                    Daily info-only walk-in inquiries
                  </td>
                  <td className="py-3 pr-4 font-mono tabular-nums">
                    {draft.baselineWalkInInquiries}/day
                  </td>
                  <td className="py-3 font-mono font-semibold text-red-600 tabular-nums dark:text-red-400">
                    {draft.targetWalkInInquiries}/day
                  </td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-medium text-black dark:text-white">
                    Avg wait time for basic questions
                  </td>
                  <td className="py-3 pr-4 font-mono tabular-nums">
                    {draft.baselineWaitMinutes} mins
                  </td>
                  <td className="py-3 font-mono font-semibold text-red-600 tabular-nums dark:text-red-400">
                    {draft.targetWaitMinutes} mins
                  </td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-medium text-black dark:text-white">
                    Repeat trips (missing documents)
                  </td>
                  <td className="py-3 pr-4 font-mono tabular-nums">
                    {draft.baselineRepeatTripsPct}%
                  </td>
                  <td className="py-3 font-mono font-semibold text-red-600 tabular-nums dark:text-red-400">
                    {draft.targetRepeatTripsPct}%
                  </td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-medium text-black dark:text-white">
                    Notices &amp; outreach events
                  </td>
                  <td className="py-3 pr-4 text-neutral-600 dark:text-neutral-400">
                    Physical noticeboard only
                  </td>
                  <td className="py-3 font-medium text-black dark:text-white">
                    Push alerts, email &amp; RSVP cards
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ),
      },
      {
        num: '07',
        kicker: 'Differentiation',
        title: 'Competitive Advantage',
        body: (
          <div className="overflow-x-auto border-t border-b border-neutral-200 dark:border-neutral-800">
            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                  <th className="py-3 pr-4">Capability</th>
                  <th className="py-3 pr-4">Walk-in desk</th>
                  <th className="py-3 pr-4">WhatsApp groups</th>
                  <th className="py-3">Huduma Guide</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-xs sm:text-sm dark:divide-neutral-800">
                {[
                  ['Private 1-to-1 agency inquiries', 'In queue', 'No (public)', 'Yes'],
                  ['Built-in Service Charter requirements', 'Noticeboard', 'No', 'Yes, checkable'],
                  ['Open / resolved tracking & audit logs', 'Paper log', 'No', 'Yes'],
                  ['Offline-ready queued sending', 'N/A', 'Limited', 'Yes (PWA)'],
                  ['Partner cost-offset portal (/partner)', 'No', 'No', 'Yes'],
                ].map(([cap, a, b, c]) => (
                  <tr key={cap}>
                    <td className="py-2.5 pr-4 font-medium text-black dark:text-white">{cap}</td>
                    <td className="py-2.5 pr-4 text-neutral-500 dark:text-neutral-400">{a}</td>
                    <td className="py-2.5 pr-4 text-neutral-500 dark:text-neutral-400">{b}</td>
                    <td className="py-2.5 font-semibold text-black dark:text-white">{c}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      },
      {
        num: '08',
        kicker: 'Measurement',
        title: 'Indicators (KPIs)',
        body: (
          <ul className="grid max-w-3xl gap-x-8 gap-y-4 sm:grid-cols-2 text-sm text-neutral-700 dark:text-neutral-300">
            {[
              ['Pre-visit checklist adoption', '% of visitors reviewing counter requirements and ticking checklists before queuing.'],
              ['Charter turnaround tracking', 'Agency counter timelines benchmarked against published Huduma Kenya Service Charter standards.'],
              ['Citizens onboarded', 'Active monthly citizens opening the directory via entrance and counter QR posters.'],
              ['First-visit completion', 'Reduction in turned-away applicants missing mandatory documents.'],
              ['Outreach participation', 'Event RSVPs and citizen satisfaction ratings across Huduma desks.'],
              ['Cost sustainability', 'Partner portal campaign impressions and revenue offset vs. monthly hosting cost.'],
            ].map(([title, desc]) => (
              <li key={title} className="border-t border-neutral-200 pt-3 dark:border-neutral-800">
                <span className="font-semibold text-black dark:text-white">{title}</span>
                <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                  {desc}
                </p>
              </li>
            ))}
          </ul>
        ),
      },
      {
        num: '09',
        kicker: 'Policy Alignment',
        title: 'Mandate of Huduma & Presidential Directive',
        body: (
          <div className="max-w-2xl space-y-4 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
            <p>
              Directly advances the{' '}
              <strong className="text-black dark:text-white">
                Huduma Kenya Service Delivery Programme
              </strong>{' '}
              mandate: delivering efficient, citizen-centric, one-stop public services while
              upholding dignity, accessibility, and zero unauthorized fees.
            </p>
            <p>
              Reinforces the{' '}
              <strong className="text-black dark:text-white">
                Bottom-Up Economic Transformation Agenda (BETA)
              </strong>{' '}
              and the{' '}
              <strong className="text-black dark:text-white">
                Digital Superhighway &amp; e-Government directive
              </strong>{' '}
              by digitizing citizen-to-desk interactions, aligning cashless fee awareness with
              eCitizen, and eliminating brokers through direct transparent channels.
            </p>
          </div>
        ),
      },
      {
        num: '10',
        kicker: 'Accountability',
        title: 'Service Charter Alignment',
        body: <HudumaCharterStandardsTable />,
      },
      {
        num: 'Cost',
        kicker: 'Sustainability',
        title: 'Cost: Initial, Running & ROI',
        body: (
          <div className="grid max-w-3xl gap-6 border-t border-neutral-200 pt-6 dark:border-neutral-800 sm:grid-cols-3">
            <div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400">Initial setup</div>
              <div className="mt-1 font-mono text-2xl font-bold text-black tabular-nums dark:text-white">
                {formatKes(metrics.initialTotal)}
              </div>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                Setup, QR posters, and staff onboarding.
              </p>
            </div>
            <div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400">Annual running</div>
              <div className="mt-1 font-mono text-2xl font-bold text-black tabular-nums dark:text-white">
                {formatKes(metrics.annualRunning)}
              </div>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                {formatKes(metrics.monthlyRunning)}/mo hosting &amp; notifications.
              </p>
            </div>
            <div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400">
                Net monthly after partners
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                {metrics.netMonthlyCost <= 0
                  ? `+${formatKes(Math.abs(metrics.netMonthlyCost))}`
                  : formatKes(metrics.netMonthlyCost)}
              </div>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                Optional /partner campaign offset: {formatKes(draft.monthlyPartnerOffsetKes)}/mo.
              </p>
            </div>
          </div>
        ),
      },
      {
        num: '11',
        kicker: 'Closing Principle',
        title: 'TLC — Think Like Customer',
        body: (
          <div className="max-w-2xl space-y-5">
            <blockquote className="border-t border-b border-neutral-200 py-5 font-display text-xl font-semibold leading-snug text-black dark:border-neutral-800 dark:text-white sm:text-2xl">
              &ldquo;I should not have to spend fare and half my morning just to confirm which
              documents to carry for my ID, passport, or birth certificate.&rdquo;
            </blockquote>
            <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
              Every detail of Huduma Guide puts the Kenyan citizen first: scan-and-ask QR entry,
              private 1-on-1 desk threads, full requirements checklists with fees upfront, voice
              notes and direct calls, offline queuing for weak bundles, and one-tap event RSVPs.
            </p>
          </div>
        ),
      },
    ],
    [draft, metrics, totalServicesCount],
  );

  const goPrevSlide = useCallback(() => {
    setSlideIndex((i) => Math.max(0, i - 1));
  }, []);

  const goNextSlide = useCallback(() => {
    setSlideIndex((i) => Math.min(slides.length - 1, i + 1));
  }, [slides.length]);

  useEffect(() => {
    if (viewMode !== 'slides') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        goNextSlide();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrevSlide();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewMode, goNextSlide, goPrevSlide]);

  const currentSlide = slides[slideIndex] || slides[0];

  const numberInputClass =
    'h-9 w-full rounded-md border border-neutral-300 bg-white px-2.5 font-mono text-xs text-black tabular-nums focus:border-red-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100';

  return (
    <div className="flex min-h-screen flex-col bg-neutral-50/40 text-black dark:bg-neutral-950 dark:text-neutral-100">
      <div className="print:hidden">
        <SiteHeader branding={branding} activeTab="none" isFirstRunSetup={isFirstRunSetup} />
      </div>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
        {/* Top Utility Header */}
        <header className="space-y-6 border-b border-neutral-200 pb-8 dark:border-neutral-800">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
              <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                Huduma Centre Manager Pitch Proposal
              </span>
              <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                ·
              </span>
              <span>BETA Bottom-Up Framework</span>
              <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                ·
              </span>
              <span className="font-mono tabular-nums">{draft.presentationDate}</span>
            </div>

            <div className="print:hidden flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900">
                <button
                  type="button"
                  onClick={() => setViewMode('document')}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition whitespace-nowrap ${
                    viewMode === 'document'
                      ? 'bg-white text-black shadow-xs dark:bg-neutral-800 dark:text-white'
                      : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden />
                  <span>Concept note</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('slides')}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition whitespace-nowrap ${
                    viewMode === 'slides'
                      ? 'bg-white text-black shadow-xs dark:bg-neutral-800 dark:text-white'
                      : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  <Presentation className="h-3.5 w-3.5" aria-hidden />
                  <span>Slide deck</span>
                </button>
              </div>

              <button
                type="button"
                onClick={resetDraft}
                title="Reset editable numbers to defaults"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode('document');
                  window.setTimeout(() => window.print(), 80);
                }}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white transition hover:bg-red-700 whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden />
                <span>Print / Save PDF</span>
              </button>
            </div>
          </div>

          <div className="max-w-3xl space-y-3">
            <h1
              className="font-display text-3xl font-bold tracking-tight text-black dark:text-white sm:text-5xl"
              style={{textWrap: 'balance'}}
            >
              Huduma Guide: Digital Citizen Service &amp; Charter Companion
            </h1>
            <p className="text-base leading-relaxed text-neutral-600 dark:text-neutral-400">
              Prepared for <span className="font-semibold text-black dark:text-white">{draft.centreName}</span>
              {draft.presenterName ? ` by ${draft.presenterName}` : ''}
              {draft.presenterRole ? ` (${draft.presenterRole})` : ''}. Customize the centre,
              baseline metrics, and KES figures below before presenting or saving to PDF.
            </p>
          </div>

          {/* Editable Presentation Details */}
          <div className="print:hidden grid gap-3 border-t border-neutral-200 pt-5 dark:border-neutral-800 sm:grid-cols-4">
            <label className="space-y-1 text-xs">
              <span className="font-medium text-neutral-600 dark:text-neutral-400">
                Target Huduma Centre
              </span>
              <select
                value={draft.centreName}
                onChange={(e) => updateField('centreName', e.target.value)}
                className="h-9 w-full rounded-md border border-neutral-300 bg-white px-2.5 text-xs text-black focus:border-red-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
              >
                {!KENYA_HUDUMA_CENTRES.some((c) => c.name === draft.centreName) && (
                  <option value={draft.centreName}>{draft.centreName}</option>
                )}
                {KENYA_HUDUMA_CENTRES.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name} ({c.county})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-neutral-600 dark:text-neutral-400">
                Presenter name
              </span>
              <input
                type="text"
                value={draft.presenterName}
                placeholder="Your full name"
                onChange={(e) => updateField('presenterName', e.target.value)}
                className="h-9 w-full rounded-md border border-neutral-300 bg-white px-2.5 text-xs text-black focus:border-red-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-neutral-600 dark:text-neutral-400">
                Role / desk
              </span>
              <input
                type="text"
                value={draft.presenterRole}
                placeholder="e.g. ICT / Project Lead"
                onChange={(e) => updateField('presenterRole', e.target.value)}
                className="h-9 w-full rounded-md border border-neutral-300 bg-white px-2.5 text-xs text-black focus:border-red-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-neutral-600 dark:text-neutral-400">
                Presentation date
              </span>
              <input
                type="date"
                value={draft.presentationDate}
                onChange={(e) => updateField('presentationDate', e.target.value)}
                className="h-9 w-full rounded-md border border-neutral-300 bg-white px-2.5 font-mono text-xs text-black focus:border-red-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
              />
            </label>
          </div>
        </header>

        {viewMode === 'slides' ? (
          /* Slide Deck Mode */
          <section
            aria-label="Presentation slide deck"
            className="mt-8 space-y-6"
          >
            <div className="min-h-[420px] rounded-xl border border-neutral-200 bg-white p-8 dark:border-neutral-800 dark:bg-neutral-900 sm:p-12">
              <div className="flex items-center justify-between gap-4 border-b border-neutral-200 pb-4 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-red-600 tabular-nums dark:text-red-400">
                    {currentSlide.num}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{currentSlide.kicker}</span>
                </div>
                <span className="font-mono tabular-nums">
                  Slide {slideIndex + 1} / {slides.length}
                </span>
              </div>

              <h2
                className="mt-6 font-display text-2xl font-bold tracking-tight text-black dark:text-white sm:text-4xl"
                style={{textWrap: 'balance'}}
              >
                {currentSlide.title}
              </h2>

              <div className="mt-8">{currentSlide.body}</div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={goPrevSlide}
                disabled={slideIndex === 0}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 text-xs font-semibold text-black transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden />
                <span>Previous</span>
              </button>

              <div className="flex flex-wrap justify-center gap-1">
                {slides.map((s, idx) => (
                  <button
                    key={s.num}
                    type="button"
                    onClick={() => setSlideIndex(idx)}
                    aria-label={`Go to slide ${idx + 1}: ${s.title}`}
                    className={`h-8 min-w-[32px] rounded px-1.5 font-mono text-[11px] tabular-nums transition ${
                      idx === slideIndex
                        ? 'bg-red-600 font-semibold text-white'
                        : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800'
                    }`}
                  >
                    {s.num}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={goNextSlide}
                disabled={slideIndex === slides.length - 1}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-neutral-900 px-4 text-xs font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-neutral-950"
              >
                <span>Next</span>
                <ArrowRight className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </section>
        ) : (
          /* Editorial Concept Note Mode (Asymmetric 70 / 30 Reading Layout) */
          <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_16rem]">
            <article className="space-y-12">
              {/* 00 Framing */}
              <section id="framing" className="scroll-mt-24 space-y-5">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="font-mono font-semibold text-red-600 dark:text-red-400">00</span>
                  <span className="mx-2">·</span>
                  <span>Strategic Framing · BETA (Bottom-Up Economic Transformation Agenda)</span>
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                  Services &amp; Problem–Solution Alignment
                </h2>
                <div className="grid gap-6 border-t border-neutral-200 pt-5 dark:border-neutral-800 sm:grid-cols-2">
                  {BETA_PROPOSAL_PILLARS.map((pillar) => (
                    <div key={pillar.id}>
                      <h3 className="text-sm font-semibold text-black dark:text-white">
                        {pillar.title}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                        {pillar.description}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {/* 01 */}
              <section id="current-situation" className="scroll-mt-24 space-y-3 border-t border-neutral-200 pt-8 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="font-mono font-semibold text-red-600 dark:text-red-400">01</span>
                  <span className="mx-2">·</span>
                  <span>Current Situation in Huduma</span>
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                  Current Situation
                </h2>
                <p className="max-w-2xl text-[15px] leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Citizens routinely visit {draft.centreName} in person solely to confirm which
                  counter handles their service, what documents to carry, applicable statutory fees,
                  or whether a processed card/certificate is ready. Announcements and schedule
                  changes rely largely on physical noticeboards and reception queues.
                </p>
              </section>

              {/* 02 */}
              <section id="problem" className="scroll-mt-24 space-y-4 border-t border-neutral-200 pt-8 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="font-mono font-semibold text-red-600 dark:text-red-400">02</span>
                  <span className="mx-2">·</span>
                  <span>Problem Identified</span>
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                  Key Bottlenecks
                </h2>
                <ul className="grid gap-4 sm:grid-cols-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  <li>
                    <strong className="text-black dark:text-white">Queue congestion:</strong> Basic
                    information questions share the same physical counters as document processing.
                  </li>
                  <li>
                    <strong className="text-black dark:text-white">Wasted citizen trips:</strong>{' '}
                    Missing Birth Certificates, Police Abstracts, or eCitizen slips trigger return
                    visits and extra transport expense.
                  </li>
                  <li>
                    <strong className="text-black dark:text-white">Limited queue visibility:</strong>{' '}
                    Management cannot monitor open vs. resolved digital inquiries across desks in
                    real time.
                  </li>
                  <li>
                    <strong className="text-black dark:text-white">Informal channels:</strong>{' '}
                    Ad-hoc messaging groups expose citizen privacy and lack accountability or
                    Service Charter tracking.
                  </li>
                </ul>
              </section>

              {/* 03 */}
              <section id="solution" className="scroll-mt-24 space-y-4 border-t border-neutral-200 pt-8 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="font-mono font-semibold text-red-600 dark:text-red-400">03</span>
                  <span className="mx-2">·</span>
                  <span>How &amp; Solutions</span>
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                  How Huduma Guide Solves It
                </h2>
                <p className="max-w-2xl text-[15px] leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Huduma Guide delivers a fast, offline-ready <strong>Service &amp; Requirements Directory</strong>{' '}
                  tailored to Huduma Centres: searchable agency counters, interactive{' '}
                  <strong>Huduma Kenya Service Charter checklists</strong> with statutory fees and
                  timelines, printable entrance and counter QR posters, live official agency guides,
                  outreach events with RSVPs, and direct links to official escalation channels (1919
                  and WhatsApp 0747 191919).
                </p>
              </section>

              {/* 04 */}
              <section id="mechanisms" className="scroll-mt-24 space-y-4 border-t border-neutral-200 pt-8 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="font-mono font-semibold text-red-600 dark:text-red-400">04</span>
                  <span className="mx-2">·</span>
                  <span>Mechanisms</span>
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                  Operational &amp; Governance Mechanisms
                </h2>
                <dl className="divide-y divide-neutral-200 border-t border-b border-neutral-200 text-sm dark:divide-neutral-800 dark:border-neutral-800">
                  {[
                    ['Role-based access', 'Citizen, Department Officer (dual desk/personal identity), Manager (granular rights), and Primary Admin (CM).'],
                    ['Entry mechanism', 'Printed QR posters placed at the main entrance and individual counters open the installable PWA with zero app-store friction.'],
                    ['Offline resilience', 'Local caching keeps saved checklists, requirements, and counter details available on low-data or intermittent mobile networks.'],
                    ['Security & trust', 'Scrypt password hashing, revocable sessions, encrypted storage, optional National ID OCR / face verification, and compliance audit logs.'],
                    ['Notifications', 'Web Push and optional SMTP email alerts notify citizens about outreach events, holiday hours, and official notices.'],
                  ].map(([term, def]) => (
                    <div key={term} className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr] sm:gap-6">
                      <dt className="font-semibold text-black dark:text-white">{term}</dt>
                      <dd className="text-neutral-600 dark:text-neutral-400">{def}</dd>
                    </div>
                  ))}
                </dl>
              </section>

              {/* 05 */}
              <section id="outcome" className="scroll-mt-24 space-y-3 border-t border-neutral-200 pt-8 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="font-mono font-semibold text-red-600 dark:text-red-400">05</span>
                  <span className="mx-2">·</span>
                  <span>Outcome</span>
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                  Target Outcomes
                </h2>
                <p className="max-w-2xl text-[15px] leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Shorter physical queues, higher first-visit completion rates, measurable Service
                  Charter compliance per agency desk, inclusive voice/low-data citizen access, and
                  real-time executive oversight for the Centre Manager.
                </p>
              </section>

              {/* 06 Interactive Baseline & Compare */}
              <section id="baseline" className="scroll-mt-24 space-y-5 border-t border-neutral-200 pt-8 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="font-mono font-semibold text-red-600 dark:text-red-400">06</span>
                  <span className="mx-2">·</span>
                  <span>Baseline &amp; Compare</span>
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                  Current Baseline vs. Target with Huduma Guide
                </h2>
                <p className="print:hidden text-xs text-neutral-500 dark:text-neutral-400">
                  Enter your centre’s actual baseline figures below — changes update the outcome
                  calculations and printed PDF immediately.
                </p>

                <div className="overflow-x-auto border-t border-b border-neutral-200 dark:border-neutral-800">
                  <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-neutral-200 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                        <th className="py-3 pr-4">Service indicator</th>
                        <th className="py-3 pr-4 w-36">Current baseline</th>
                        <th className="py-3 pr-4 w-36">Target with Hub</th>
                        <th className="py-3">Projected shift</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                      <tr>
                        <td className="py-3 pr-4 font-medium text-black dark:text-white">
                          Info-only walk-in inquiries / day
                        </td>
                        <td className="py-3 pr-4">
                          <span className="hidden print:inline font-mono tabular-nums">
                            {draft.baselineWalkInInquiries}
                          </span>
                          <input
                            type="number"
                            min={0}
                            aria-label="Baseline walk-in inquiries per day"
                            value={draft.baselineWalkInInquiries}
                            onChange={(e) =>
                              updateField('baselineWalkInInquiries', Math.max(0, Number(e.target.value) || 0))
                            }
                            className={`print:hidden ${numberInputClass}`}
                          />
                        </td>
                        <td className="py-3 pr-4">
                          <span className="hidden print:inline font-mono tabular-nums">
                            {draft.targetWalkInInquiries}
                          </span>
                          <input
                            type="number"
                            min={0}
                            aria-label="Target walk-in inquiries per day"
                            value={draft.targetWalkInInquiries}
                            onChange={(e) =>
                              updateField('targetWalkInInquiries', Math.max(0, Number(e.target.value) || 0))
                            }
                            className={`print:hidden ${numberInputClass}`}
                          />
                        </td>
                        <td className="py-3 font-mono text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                          −{metrics.walkInReductionPct}% ({metrics.inquiriesShiftedDaily}/day)
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 pr-4 font-medium text-black dark:text-white">
                          Avg inquiry wait time (minutes)
                        </td>
                        <td className="py-3 pr-4">
                          <span className="hidden print:inline font-mono tabular-nums">
                            {draft.baselineWaitMinutes} min
                          </span>
                          <input
                            type="number"
                            min={0}
                            aria-label="Baseline average wait minutes"
                            value={draft.baselineWaitMinutes}
                            onChange={(e) =>
                              updateField('baselineWaitMinutes', Math.max(0, Number(e.target.value) || 0))
                            }
                            className={`print:hidden ${numberInputClass}`}
                          />
                        </td>
                        <td className="py-3 pr-4">
                          <span className="hidden print:inline font-mono tabular-nums">
                            {draft.targetWaitMinutes} min
                          </span>
                          <input
                            type="number"
                            min={0}
                            aria-label="Target average wait minutes"
                            value={draft.targetWaitMinutes}
                            onChange={(e) =>
                              updateField('targetWaitMinutes', Math.max(0, Number(e.target.value) || 0))
                            }
                            className={`print:hidden ${numberInputClass}`}
                          />
                        </td>
                        <td className="py-3 font-mono text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                          −{Math.max(0, draft.baselineWaitMinutes - draft.targetWaitMinutes)} mins
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 pr-4 font-medium text-black dark:text-white">
                          Repeat visits from missing docs (%)
                        </td>
                        <td className="py-3 pr-4">
                          <span className="hidden print:inline font-mono tabular-nums">
                            {draft.baselineRepeatTripsPct}%
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            aria-label="Baseline repeat visits percentage"
                            value={draft.baselineRepeatTripsPct}
                            onChange={(e) =>
                              updateField(
                                'baselineRepeatTripsPct',
                                Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                              )
                            }
                            className={`print:hidden ${numberInputClass}`}
                          />
                        </td>
                        <td className="py-3 pr-4">
                          <span className="hidden print:inline font-mono tabular-nums">
                            {draft.targetRepeatTripsPct}%
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            aria-label="Target repeat visits percentage"
                            value={draft.targetRepeatTripsPct}
                            onChange={(e) =>
                              updateField(
                                'targetRepeatTripsPct',
                                Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                              )
                            }
                            className={`print:hidden ${numberInputClass}`}
                          />
                        </td>
                        <td className="py-3 font-mono text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                          −{Math.max(0, draft.baselineRepeatTripsPct - draft.targetRepeatTripsPct)} pts
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              {/* 07 */}
              <section id="advantage" className="scroll-mt-24 space-y-4 border-t border-neutral-200 pt-8 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="font-mono font-semibold text-red-600 dark:text-red-400">07</span>
                  <span className="mx-2">·</span>
                  <span>Competitive Advantage</span>
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                  Why Purpose-Built Beats Generic Tools
                </h2>
                <div className="overflow-x-auto border-t border-b border-neutral-200 dark:border-neutral-800">
                  <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-neutral-200 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                        <th className="py-3 pr-4">Capability</th>
                        <th className="py-3 pr-4">Physical desk only</th>
                        <th className="py-3 pr-4">WhatsApp groups</th>
                        <th className="py-3">Huduma Guide</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                      {[
                        ['Private 1-to-1 agency inquiries', 'In queue', 'No (exposed)', 'Yes'],
                        ['Service Charter requirements checklist', 'Noticeboard', 'No', 'Interactive per service'],
                        ['Open / resolved tracking & audit logs', 'Paper log', 'No', 'Built-in'],
                        ['Zero app-store friction', 'N/A', 'Requires app', 'Installable PWA / QR'],
                        ['Built-in partner cost-offset portal', 'No', 'No', 'Yes (/partner)'],
                      ].map(([cap, a, b, c]) => (
                        <tr key={cap}>
                          <td className="py-2.5 pr-4 font-medium text-black dark:text-white">{cap}</td>
                          <td className="py-2.5 pr-4 text-neutral-500 dark:text-neutral-400">{a}</td>
                          <td className="py-2.5 pr-4 text-neutral-500 dark:text-neutral-400">{b}</td>
                          <td className="py-2.5 font-semibold text-black dark:text-white">{c}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* 08 */}
              <section id="kpis" className="scroll-mt-24 space-y-4 border-t border-neutral-200 pt-8 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="font-mono font-semibold text-red-600 dark:text-red-400">08</span>
                  <span className="mx-2">·</span>
                  <span>Indicators (KPIs)</span>
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                  Success Indicators
                </h2>
                <ul className="grid gap-4 sm:grid-cols-2 text-sm text-neutral-700 dark:text-neutral-300">
                  {[
                    ['Active citizen adoption', 'Monthly citizens joining via entrance and counter QR posters.'],
                    ['Median first-response time', 'Average reply time per desk against the 1-working-day digital charter target.'],
                    ['Digital resolution rate', 'Share of inquiries resolved online without requiring a desk queue.'],
                    ['Event & poll engagement', 'RSVP turnout for outreach clinics and citizen satisfaction poll ratings.'],
                    ['First-visit document readiness', 'Drop in repeat trips caused by missing statutory requirements.'],
                    ['Cost recovery ratio', 'Partner campaign offsets measured against monthly hosting costs.'],
                  ].map(([k, v]) => (
                    <li key={k} className="border-t border-neutral-200 pt-3 dark:border-neutral-800">
                      <span className="font-semibold text-black dark:text-white">{k}</span>
                      <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                        {v}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>

              {/* 09 */}
              <section id="mandate" className="scroll-mt-24 space-y-3 border-t border-neutral-200 pt-8 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="font-mono font-semibold text-red-600 dark:text-red-400">09</span>
                  <span className="mx-2">·</span>
                  <span>Mandate of Huduma &amp; Presidential Directive</span>
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                  Policy &amp; Mandate Alignment
                </h2>
                <p className="max-w-2xl text-[15px] leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Advances the <strong>Huduma Kenya Service Delivery Programme</strong> mandate to
                  provide accessible, transparent, one-stop government services while directly
                  supporting the <strong>BETA</strong> and{' '}
                  <strong>Digital Superhighway / e-Government</strong> presidential directives:
                  digitizing citizen touchpoints, reinforcing cashless eCitizen payments, and
                  eliminating middlemen through auditable direct communication.
                </p>
              </section>

              {/* 10 Service Charter */}
              <section id="charter" className="scroll-mt-24 space-y-5 border-t border-neutral-200 pt-8 dark:border-neutral-800">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">
                      <span className="font-mono font-semibold text-red-600 dark:text-red-400">10</span>
                      <span className="mx-2">·</span>
                      <span>Service Charter</span>
                    </div>
                    <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                      Huduma Kenya Service Charter Compliance
                    </h2>
                  </div>
                  <Link
                    to="/charter"
                    className="print:hidden inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                  >
                    <span>Open all {HUDUMA_CHARTER_DEPARTMENTS.length} agencies &amp; {totalServicesCount} services</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                </div>
                <HudumaCharterStandardsTable />
              </section>

              {/* Cost: Initial, Running & ROI */}
              <section id="cost-roi" className="scroll-mt-24 space-y-5 border-t border-neutral-200 pt-8 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  Cost · Initial, Running &amp; ROI
                </div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                  Cost &amp; Return on Investment (KES)
                </h2>

                <div className="grid gap-6 border-t border-b border-neutral-200 py-5 dark:border-neutral-800 sm:grid-cols-3">
                  <div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">Initial setup total</div>
                    <div className="mt-1 font-mono text-2xl font-bold text-black tabular-nums dark:text-white">
                      {formatKes(metrics.initialTotal)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">Annual running cost</div>
                    <div className="mt-1 font-mono text-2xl font-bold text-black tabular-nums dark:text-white">
                      {formatKes(metrics.annualRunning)}
                    </div>
                    <div className="text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                      {formatKes(metrics.monthlyRunning)} / month
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">
                      Monthly net (after partner offset)
                    </div>
                    <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                      {metrics.netMonthlyCost <= 0
                        ? `Surplus ${formatKes(Math.abs(metrics.netMonthlyCost))}`
                        : formatKes(metrics.netMonthlyCost)}
                    </div>
                    <div className="text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                      ~{metrics.monthlyHoursSaved} officer hrs saved / mo
                    </div>
                  </div>
                </div>

                <div className="print:hidden grid gap-3 sm:grid-cols-3">
                  {(
                    [
                      ['initialSetupKes', 'Cloud / server setup (KES)'],
                      ['postersPrintingKes', 'QR poster printing (KES)'],
                      ['staffOnboardingKes', 'Staff onboarding (KES)'],
                      ['monthlyHostingKes', 'Monthly hosting & domain (KES)'],
                      ['monthlyCommsKes', 'Monthly email / alerts (KES)'],
                      ['monthlyPartnerOffsetKes', 'Partner offset / month (KES)'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="space-y-1 text-xs">
                      <span className="font-medium text-neutral-600 dark:text-neutral-400">
                        {label}
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={draft[key]}
                        onChange={(e) =>
                          updateField(key, Math.max(0, Number(e.target.value) || 0))
                        }
                        className={numberInputClass}
                      />
                    </label>
                  ))}
                </div>
              </section>

              {/* 11 TLC */}
              <section id="tlc" className="scroll-mt-24 space-y-4 border-t border-neutral-200 pt-8 dark:border-neutral-800">
                <div className="text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="font-mono font-semibold text-red-600 dark:text-red-400">11</span>
                  <span className="mx-2">·</span>
                  <span>TLC (Think Like Customer)</span>
                </div>
                <blockquote className="border-t border-b border-neutral-200 py-5 font-display text-xl font-semibold leading-snug text-black dark:border-neutral-800 dark:text-white sm:text-2xl">
                  &ldquo;I should know every required document, fee, and counter before I leave home
                  — and talk directly to the right desk if I have a question.&rdquo;
                </blockquote>
                <p className="max-w-2xl text-[15px] leading-relaxed text-neutral-700 dark:text-neutral-300">
                  From a first-time 18-year-old checking Birth Certificate requirements for a National
                  ID, to a parent checking Police Clearance steps or an elderly citizen sending a
                  voice note instead of typing — Huduma Guide respects every citizen’s time, fare,
                  and dignity.
                </p>
              </section>
            </article>

            {/* Sticky Margin Chapter Index (Desktop Only) */}
            <aside className="print:hidden hidden lg:block">
              <nav
                aria-label="Proposal sections"
                className="sticky top-24 space-y-1 border-l border-neutral-200 pl-4 dark:border-neutral-800"
              >
                <div className="mb-3 text-xs font-semibold text-black dark:text-white">
                  Proposal sections
                </div>
                {CHAPTER_INDEX.map((item) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className="flex items-center gap-2 py-1 text-xs text-neutral-600 transition hover:text-black dark:text-neutral-400 dark:hover:text-white"
                  >
                    <span className="w-5 font-mono text-[11px] text-neutral-400 tabular-nums">
                      {item.num}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </a>
                ))}
                <div className="mt-6 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                  <Link
                    to="/charter"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                  >
                    <span>Browse Service Charter</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                </div>
              </nav>
            </aside>
          </div>
        )}
      </main>

      <div className="print:hidden">
        <SiteFooter branding={branding} />
      </div>
    </div>
  );
};
