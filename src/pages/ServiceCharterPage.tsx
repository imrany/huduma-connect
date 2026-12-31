import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {ArrowRight, Printer, Search, X} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {
  DepartmentCharterServices,
  HudumaCharterStandardsTable,
} from '../components/DepartmentCharterServices.tsx';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {
  HUDUMA_CHARTER_DEPARTMENTS,
  HUDUMA_CONTACT_CHANNELS,
  matchCharterDepartment,
} from '../data/hudumaServiceCharter.ts';
import {api} from '../lib/api.ts';
import {useDocumentSeo} from '../lib/seo.ts';

export const ServiceCharterPage: React.FC = () => {
  const [selectedDeptId, setSelectedDeptId] = useState<string>('all');
  const [query, setQuery] = useState('');

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const branding = bootstrap?.branding;
  const centreName = branding?.centerName || 'Huduma Centre';
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);

  useDocumentSeo(
    {
      title: `Huduma Kenya Service Charter — ${centreName} | Huduma Guide`,
      description:
        'Official Huduma Kenya Service Delivery Charter standards, department-by-department services, required documents, turnaround timelines, and statutory fees.',
      path: '/charter',
      siteName: 'Huduma Guide',
    },
    '/charter',
  );

  // Map charter agency id -> live local department slug when available
  const liveDeptSlugByCharterId = useMemo(() => {
    const map = new Map<string, {slug: string; counterNumber?: string | null}>();
    const list = bootstrap?.departments ?? [];
    for (const d of list) {
      const matched = matchCharterDepartment({
        name: d.name,
        shortCode: d.shortCode,
        slug: d.slug,
        description: d.description,
      });
      if (matched && !map.has(matched.id)) {
        map.set(matched.id, {slug: d.slug, counterNumber: d.counterNumber});
      }
    }
    return map;
  }, [bootstrap?.departments]);

  const totalServices = useMemo(
    () => HUDUMA_CHARTER_DEPARTMENTS.reduce((sum, d) => sum + d.services.length, 0),
    [],
  );

  const visibleDepartments = useMemo(() => {
    const q = query.trim().toLowerCase();
    return HUDUMA_CHARTER_DEPARTMENTS.filter((dept) => {
      if (selectedDeptId !== 'all' && dept.id !== selectedDeptId) return false;
      if (!q) return true;
      return (
        dept.name.toLowerCase().includes(q) ||
        dept.code.toLowerCase().includes(q) ||
        dept.agency.toLowerCase().includes(q) ||
        dept.services.some(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            s.summary.toLowerCase().includes(q) ||
            s.requirements.some((r) => r.toLowerCase().includes(q)),
        )
      );
    }).map((dept) => {
      if (!q) return dept;
      const matchesHeader =
        dept.name.toLowerCase().includes(q) || dept.code.toLowerCase().includes(q);
      const matchingServices = matchesHeader
        ? dept.services
        : dept.services.filter(
            (s) =>
              s.name.toLowerCase().includes(q) ||
              s.summary.toLowerCase().includes(q) ||
              s.requirements.some((r) => r.toLowerCase().includes(q)),
          );
      return {...dept, services: matchingServices};
    });
  }, [selectedDeptId, query]);

  return (
    <div className="flex min-h-screen flex-col bg-neutral-50/40 text-black dark:bg-neutral-950 dark:text-neutral-100">
      <div className="print:hidden">
        <SiteHeader branding={branding} activeTab="charter" isFirstRunSetup={isFirstRunSetup} />
      </div>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-12 px-4 py-10 sm:px-6 sm:py-14">
        {/* Institutional Hero */}
        <header className="space-y-6 border-b border-neutral-200 pb-10 dark:border-neutral-800">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-600 dark:text-neutral-400">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                Huduma Kenya Service Delivery Charter
              </span>
              <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                ·
              </span>
              <span className="font-mono tabular-nums">
                {HUDUMA_CHARTER_DEPARTMENTS.length} departments · {totalServices} services
              </span>
            </div>
            <div className="print:hidden flex items-center gap-3">
              <Link
                to="/proposal"
                className="font-semibold text-neutral-700 hover:text-black hover:underline dark:text-neutral-300 dark:hover:text-white whitespace-nowrap shrink-0"
              >
                Pitch proposal
              </Link>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 text-xs font-semibold text-neutral-900 transition hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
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
              Every service, requirement, fee, and timeline in one charter.
            </h1>
            <p className="text-base leading-relaxed text-neutral-600 dark:text-neutral-400">
              Prepare complete documents before traveling to {centreName}. All statutory payments
              at Huduma Centres are strictly cashless via eCitizen. Check off each requirement as
              you pack it — your ticks save automatically in this browser.
            </p>
          </div>

          {/* Operational Utility Strip */}
          <dl className="grid gap-4 border-t border-neutral-200 pt-6 text-sm dark:border-neutral-800 sm:grid-cols-4">
            <div>
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">Standard hours</dt>
              <dd className="mt-1 font-medium text-black dark:text-white">
                Mon – Fri, 8:00 AM – 5:00 PM
              </dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">Contact centre</dt>
              <dd className="mt-1 font-mono font-medium text-black tabular-nums dark:text-white">
                Call {HUDUMA_CONTACT_CHANNELS.helpline}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">WhatsApp desk</dt>
              <dd className="mt-1 font-mono font-medium text-black tabular-nums dark:text-white">
                {HUDUMA_CONTACT_CHANNELS.whatsapp}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500 dark:text-neutral-400">Statutory payments</dt>
              <dd className="mt-1 font-medium text-black dark:text-white">
                Cashless via eCitizen
              </dd>
            </div>
          </dl>
        </header>

        {/* General Service Standards */}
        <section id="standards" className="scroll-mt-24">
          <HudumaCharterStandardsTable />
        </section>

        {/* Department / Counter Requirements Directory */}
        <section id="departments" className="scroll-mt-24 space-y-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                Services &amp; requirements by department
              </h2>
              <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">
                Select a ministry, department, or agency to inspect every counter service, required
                documents checklist, turnaround time, and official charge.
              </p>
            </div>

            <div className="print:hidden relative w-full md:max-w-xs">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search ID, passport, PIN, police..."
                aria-label="Search Huduma Charter services and requirements"
                className="h-10 w-full rounded-lg border border-neutral-300 bg-white pl-9 pr-9 text-sm text-black placeholder-neutral-400 focus:border-red-600 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder-neutral-500 dark:focus:border-red-500"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-neutral-400 hover:text-black dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Interactive Department Filter Bar */}
          <div
            role="tablist"
            aria-label="Filter by Huduma department"
            className="print:hidden flex flex-wrap gap-1.5 border-b border-neutral-200 pb-4 dark:border-neutral-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedDeptId === 'all'}
              onClick={() => setSelectedDeptId('all')}
              className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                selectedDeptId === 'all'
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                  : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
              }`}
            >
              All desks
            </button>
            {HUDUMA_CHARTER_DEPARTMENTS.map((dept) => {
              const active = selectedDeptId === dept.id;
              return (
                <button
                  key={dept.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedDeptId(dept.id)}
                  className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-red-600 text-white'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                  }`}
                >
                  {dept.code}
                </button>
              );
            })}
          </div>

          {/* Charter Departments List */}
          {visibleDepartments.length === 0 ? (
            <div className="border-t border-b border-neutral-200 py-14 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
              No Huduma departments or services match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <div className="space-y-12">
              {visibleDepartments.map((dept, index) => {
                const liveMatch = liveDeptSlugByCharterId.get(dept.id);
                const resolvedEntries = dept.services.map((s) => ({
                  serviceName: s.name,
                  requirements: s.requirements,
                  timeline: s.timeline,
                  fee: s.fee,
                  paymentChannel: s.paymentChannel,
                  summary: s.summary,
                  notes: s.notes,
                  matchedFromCharter: true,
                  agencyCode: dept.code,
                  agencyName: dept.name,
                }));

                return (
                  <article
                    key={dept.id}
                    id={`dept-${dept.id}`}
                    className="scroll-mt-24 space-y-4"
                  >
                    <div className="flex flex-wrap items-end justify-between gap-4">
                      <div className="max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                          <span className="font-mono tabular-nums">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{dept.code}</span>
                          <span aria-hidden="true">·</span>
                          <span>{dept.agency}</span>
                        </div>
                        <h3 className="mt-1 font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                          {dept.name}
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                          {dept.summary}
                        </p>
                      </div>

                      {liveMatch && (
                        <Link
                          to="/departments/$slug"
                          params={{slug: liveMatch.slug}}
                          className="print:hidden inline-flex h-10 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-4 text-xs font-semibold text-neutral-900 transition hover:border-black hover:bg-black hover:text-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:border-white dark:hover:bg-white dark:hover:text-black whitespace-nowrap shrink-0"
                        >
                          <span>
                            {liveMatch.counterNumber
                              ? `Open Counter ${liveMatch.counterNumber.replace(/^counter\s+/i, '')}`
                              : 'Open live desk'}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                      )}
                    </div>

                    <DepartmentCharterServices
                      scopeKey={`charter-page-${dept.id}`}
                      entries={resolvedEntries}
                      compact={false}
                      defaultExpandAll={selectedDeptId !== 'all' || Boolean(query.trim())}
                      showSearch={false}
                      showCharterLink={false}
                      heading=""
                      subheading=""
                    />
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Complaints & Integrity Notice */}
        <section className="grid gap-6 border-t border-neutral-200 pt-10 dark:border-neutral-800 md:grid-cols-12">
          <div className="md:col-span-5">
            <h2 className="font-display text-xl font-bold text-black dark:text-white">
              Escalation &amp; cashless integrity
            </h2>
          </div>
          <div className="space-y-3 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400 md:col-span-7">
            <p>
              Huduma Kenya services do not accept unauthorized cash payments. Statutory fees are
              billed and paid exclusively via official government digital channels including{' '}
              <a
                href={HUDUMA_CONTACT_CHANNELS.portal}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-black underline underline-offset-2 dark:text-white"
              >
                eCitizen
              </a>
              .
            </p>
            <p>
              If a service exceeds its published charter timeline or an officer requests an
              unofficial fee, call{' '}
              <span className="font-mono font-semibold text-black tabular-nums dark:text-white">
                {HUDUMA_CONTACT_CHANNELS.helpline}
              </span>
              , message WhatsApp{' '}
              <span className="font-mono font-semibold text-black tabular-nums dark:text-white">
                {HUDUMA_CONTACT_CHANNELS.whatsapp}
              </span>
              , use the physical feedback box at your Huduma Centre, or message the reception team
              in Huduma Guide.
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-500">
              Note: Specific MDA statutory fees and processing durations may be updated by the
              relevant agency via eCitizen or Kenya Gazette notice. Always confirm any recent
              revision with the counter officer directly in chat before visiting.
            </p>
          </div>
        </section>
      </main>

      <div className="print:hidden">
        <SiteFooter branding={branding} />
      </div>
    </div>
  );
};
