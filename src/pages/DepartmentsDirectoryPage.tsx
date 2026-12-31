import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Clock,
  FileCheck2,
  Search,
  X,
} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {SaveItemButton, SavedItemsStrip} from '../components/SavedItemsStrip.tsx';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input} from '../components/ui/input.tsx';
import {Skeleton} from '../components/ui/skeleton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {resolveDepartmentServiceRequirements} from '../data/hudumaServiceCharter.ts';
import {parseServicesList} from '../components/DepartmentServicesEditor.tsx';
import {api} from '../lib/api.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {useDocumentSeo} from '../lib/seo.ts';

export const DepartmentsDirectoryPage: React.FC = () => {
  const {user} = useHuduma();
  const [query, setQuery] = useState('');

  const {
    data: bootstrap,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
  });

  const branding = bootstrap?.branding;
  const centreName = branding?.centerName || 'Huduma Guide';
  const departments = useMemo(
    () => (bootstrap?.departments || []).filter((d) => !d.isBlocked),
    [bootstrap?.departments],
  );

  const backNav = useGoBack('/centre', centreName, {
    isAuthenticated: Boolean(user),
    centreName,
  });

  useDocumentSeo(
    {
      title: `Service Desks Directory — ${centreName} | Huduma Guide`,
      description: `Browse every active Huduma Centre agency counter, required documents, turnaround times, and Service Charter standards at ${centreName}.`,
      path: '/departments',
      siteName: 'Huduma Guide',
    },
    '/departments',
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter((dept) => {
      return (
        dept.name.toLowerCase().includes(q) ||
        (dept.shortCode || '').toLowerCase().includes(q) ||
        (dept.description || '').toLowerCase().includes(q) ||
        (dept.servicesOffered || '').toLowerCase().includes(q) ||
        (dept.counterNumber || '').toLowerCase().includes(q) ||
        (dept.officeLocation || '').toLowerCase().includes(q)
      );
    });
  }, [departments, query]);

  return (
    <div className="flex min-h-screen flex-col text-black dark:text-neutral-100">
      <SiteHeader branding={branding} activeTab="centre" floating hideExplore />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 pt-22 pb-12 sm:px-6 lg:pt-26">
        <div>
          <Button variant="ghost" size="sm" onClick={backNav.goBack}>
            <ArrowLeft className="h-4 w-4" />
            <span>{backNav.label}</span>
          </Button>
        </div>

        <header className="space-y-4 border-b border-neutral-200 pb-6 dark:border-neutral-800">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1
                className="font-display text-2xl font-bold tracking-tight text-black dark:text-white sm:text-3xl"
                style={{textWrap: 'balance'}}
              >
                Huduma service desks
              </h1>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                Select any agency counter to view its full list of services, required documents,
                turnaround timelines, and statutory fees.
              </p>
            </div>
            <p className="font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
              {departments.length} {departments.length === 1 ? 'desk' : 'desks'} ·{' '}
              <Link
                to="/charter"
                className="font-sans font-semibold text-red-600 hover:underline dark:text-red-400"
              >
                Service Charter
              </Link>
            </p>
          </div>

          <div className="relative sm:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search agency, code, counter, or service"
              aria-label="Search departments"
              className="py-2 pl-9 pr-8"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-black dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </header>

        <SavedItemsStrip kindFilter="department" />

        {isLoading ? (
          <div
            className="space-y-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800"
            role="status"
            aria-busy="true"
            aria-label="Loading service desks"
          >
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-20 rounded-lg" />
            ))}
          </div>
        ) : isError ? (
          <div className="rounded-xl border border-neutral-200 p-10 text-center dark:border-neutral-800">
            <Building2 className="mx-auto h-8 w-8 text-neutral-300 dark:text-neutral-700" aria-hidden />
            <p className="mt-2 text-sm font-semibold text-black dark:text-white">
              Unable to load service desks
            </p>
            <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
              Please check your connection and try again.
            </p>
            <Button size="sm" variant="outline" className="mt-4" onClick={() => void refetch()}>
              Try again
            </Button>
          </div>
        ) : departments.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 p-10 text-center text-sm text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
            No department desks have been published at {centreName} yet.
          </div>
        ) : results.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 p-10 text-center text-sm text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
            No departments match your search.
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 overflow-hidden rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
            {results.map((dept) => {
              const serviceItems = parseServicesList(dept.servicesOffered);
              const {entries} = resolveDepartmentServiceRequirements(
                {
                  name: dept.name,
                  shortCode: dept.shortCode,
                  slug: dept.slug,
                  description: dept.description,
                },
                serviceItems,
              );
              const accent = dept.accentColor || '#DC2626';
              return (
                <div
                  key={dept.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
                >
                  <Link
                    to="/departments/$slug"
                    params={{slug: dept.slug}}
                    className="flex min-w-0 flex-1 items-start gap-3.5"
                  >
                    {dept.logoUrl ? (
                      <MediaImage
                        src={dept.logoUrl}
                        alt=""
                        wrapperClassName="h-11 w-11 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-700"
                        fallback={
                          <div
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-black dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                            style={{borderColor: accent}}
                          >
                            <Building2 className="h-4 w-4" style={{color: accent}} />
                          </div>
                        }
                        className="h-full w-full bg-white object-contain p-1 dark:bg-neutral-950"
                      />
                    ) : (
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-black dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                        style={{borderColor: accent}}
                      >
                        <Building2 className="h-4 w-4" style={{color: accent}} />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-black dark:text-white">
                          {dept.name}
                        </span>
                        {dept.shortCode && (
                          <span className="font-mono text-[11px] font-semibold" style={{color: accent}}>
                            {dept.shortCode}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-neutral-600 dark:text-neutral-400">
                        {dept.description}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                        {dept.counterNumber && (
                          <span>Counter {dept.counterNumber.replace(/^counter\s+/i, '')}</span>
                        )}
                        {dept.officeLocation && <span>{dept.officeLocation}</span>}
                        {dept.serviceHours && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" aria-hidden />
                            <span>{dept.serviceHours}</span>
                          </span>
                        )}
                        {entries.length > 0 && (
                          <span className="inline-flex items-center gap-1 font-medium text-neutral-700 tabular-nums dark:text-neutral-300">
                            <FileCheck2 className="h-3 w-3" style={{color: accent}} aria-hidden />
                            <span>
                              {entries.length} {entries.length === 1 ? 'service' : 'services'} with checklists
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>

                  <div className="flex shrink-0 items-center gap-2">
                    <SaveItemButton
                      kind="department"
                      id={dept.slug}
                      title={dept.name}
                      subtitle={
                        dept.counterNumber
                          ? `Counter ${dept.counterNumber.replace(/^counter\s+/i, '')}`
                          : dept.shortCode || 'Service desk'
                      }
                      href={`/departments/${dept.slug}`}
                      accentColor={accent}
                    />
                    <Link to="/departments/$slug" params={{slug: dept.slug}}>
                      <Button size="sm" variant="outline">
                        <span>Requirements</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <SiteFooter branding={branding} />
    </div>
  );
};
