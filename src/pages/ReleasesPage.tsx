import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  ExternalLink,
  GitBranch,
  History,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Wrench,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  isCrossOriginApi,
  resolveApiUrl,
  type ReleaseEntry,
  type ReleasesResponse,
  type UpdateKind,
} from '../lib/api.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {hasAdminRight} from '../lib/permissions.ts';

type ReleaseFilter = 'all' | 'major' | 'minor' | 'patch';

const UPDATE_KIND_META: Record<
  UpdateKind,
  {label: string; badgeClass: string; hairlineClass: string}
> = {
  major: {
    label: 'Major update',
    badgeClass:
      'bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-900',
    hairlineClass: 'border-l-2 border-red-600',
  },
  minor: {
    label: 'Minor update',
    badgeClass:
      'bg-neutral-100 text-neutral-900 border border-neutral-300 dark:bg-neutral-800 dark:text-neutral-100 dark:border-neutral-700',
    hairlineClass: 'border-l-2 border-neutral-900 dark:border-neutral-200',
  },
  patch: {
    label: 'Patch fix',
    badgeClass:
      'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900',
    hairlineClass: 'border-l-2 border-emerald-600',
  },
  current: {
    label: 'Installed',
    badgeClass:
      'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900',
    hairlineClass: 'border-l-2 border-emerald-600',
  },
  older: {
    label: 'Previous release',
    badgeClass:
      'bg-neutral-100 text-neutral-600 border border-neutral-200 dark:bg-neutral-900 dark:text-neutral-400 dark:border-neutral-800',
    hairlineClass: 'border-l-2 border-neutral-300 dark:border-neutral-700',
  },
};

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function renderInlineMarkdownText(text: string): React.ReactNode {
  const tokens: React.ReactNode[] = [];
  const pattern = /\[([^\]]{1,120})\]\((https?:\/\/[^\s)]+)\)|`([^`]{1,120})`/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    if (match[1] && match[2] && isSafeHttpUrl(match[2])) {
      tokens.push(
        <a
          key={`${match.index}-link`}
          href={match[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-red-600 underline hover:text-red-700 dark:text-red-400"
        >
          {match[1]}
        </a>,
      );
    } else if (match[3]) {
      tokens.push(
        <code
          key={`${match.index}-code`}
          className="rounded bg-neutral-100 px-1 py-0.5 font-mono text-[11px] dark:bg-neutral-800"
        >
          {match[3]}
        </code>,
      );
    } else {
      tokens.push(match[0]);
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens.length > 0 ? tokens : text;
}

const SafeReleaseMarkdown: React.FC<{body: string}> = ({body}) => {
  const lines = body.split(/\r?\n/);
  return (
    <div className="space-y-2 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return null;
        if (/^#{1,6}\s+/.test(line)) {
          const text = line.replace(/^#{1,6}\s+/, '');
          return (
            <h4
              key={idx}
              className="pt-2 text-xs font-bold tracking-tight text-black first:pt-0 dark:text-white"
            >
              {renderInlineMarkdownText(text)}
            </h4>
          );
        }
        if (/^(?:[-*+•]|\d+[.)])\s+/.test(line)) {
          const text = line.replace(/^(?:[-*+•]|\d+[.)])\s+/, '');
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-neutral-400 dark:bg-neutral-500" />
              <span>{renderInlineMarkdownText(text)}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineMarkdownText(line)}</p>;
      })}
    </div>
  );
};

function formatReleaseDate(iso: string | null): string {
  if (!iso) return 'Date unavailable';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Date unavailable';
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const ReleasesPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const {user, isOnline, appVersion} = useHuduma();
  const backNav = useGoBack('/info', 'info', {isAuthenticated: Boolean(user)});

  const [filter, setFilter] = useState<ReleaseFilter>('all');
  const [expandedNotes, setExpandedNotes] = useState<Set<string>>(() => new Set());
  const [confirmRelease, setConfirmRelease] = useState<ReleaseEntry | null>(null);
  const [majorAcknowledged, setMajorAcknowledged] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const canManage = Boolean(user && hasAdminRight(user, 'canManageSettings'));

  const releasesQuery = useQuery({
    queryKey: ['releases', Boolean(user)],
    queryFn: () => api.getReleases(),
    refetchInterval: (query) => {
      const status = query.state.data?.job?.status;
      const active =
        status === 'backing_up' ||
        status === 'downloading' ||
        status === 'extracting' ||
        status === 'verifying' ||
        status === 'building' ||
        status === 'swapping' ||
        status === 'restarting';
      return active ? 1200 : false;
    },
  });

  const data = releasesQuery.data;
  const activeJob = data?.job;
  const isJobRunning = Boolean(
    activeJob &&
      ['backing_up', 'downloading', 'extracting', 'verifying', 'building', 'swapping', 'restarting'].includes(
        activeJob.status,
      ),
  );

  // If the server entered restarting state, poll /api/health until the updated instance is back up
  useEffect(() => {
    if (activeJob?.status !== 'restarting') return;
    let cancelled = false;
    const expectedVersion = activeJob.targetVersion;
    const timer = window.setInterval(() => {
      void fetch(resolveApiUrl('/api/health'), {
        cache: 'no-store',
        credentials: isCrossOriginApi() ? 'include' : 'same-origin',
      })
        .then(async (r) => {
          if (!r.ok || cancelled) return;
          const body = (await r.json().catch(() => null)) as {ok?: boolean; version?: string} | null;
          if (body?.ok && (!expectedVersion || body.version === expectedVersion)) {
            cancelled = true;
            window.clearInterval(timer);
            toast.success(`Huduma Hub updated to v${body.version || expectedVersion}.`, {
              title: 'Update Complete',
            });
            window.location.reload();
          }
        })
        .catch(() => {
          // still restarting; continue waiting silently
        });
    }, 1200);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeJob?.status, activeJob?.targetVersion, toast]);

  const releases = data?.releases || [];
  const counts = useMemo(() => {
    let major = 0;
    let minor = 0;
    let patch = 0;
    for (const r of releases) {
      if (r.updateKind === 'major') major += 1;
      else if (r.updateKind === 'minor') minor += 1;
      else if (r.updateKind === 'patch') patch += 1;
    }
    return {all: releases.length, major, minor, patch};
  }, [releases]);

  const filteredReleases = useMemo(() => {
    if (filter === 'all') return releases;
    return releases.filter((r) => r.updateKind === filter);
  }, [releases, filter]);

  const toggleExpanded = (tag: string) => {
    setExpandedNotes((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  };

  const updateQueryCache = (nextPayload: ReleasesResponse) => {
    queryClient.setQueryData(['releases', Boolean(user)], nextPayload);
    void queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
    void queryClient.invalidateQueries({queryKey: ['admin-config']});
  };

  const handleCheckUpdates = async () => {
    if (!canManage || !isOnline || busyAction) return;
    setBusyAction('check');
    try {
      const updated = await api.checkUpdates();
      updateQueryCache(updated);
      if (updated.lastCheckError) {
        toast.warning(updated.lastCheckError);
      } else if (updated.latestRelease) {
        toast.info(
          `v${updated.latestRelease.version} (${UPDATE_KIND_META[updated.latestRelease.updateKind].label}) is available.`,
          {title: 'Release Found'},
        );
      } else {
        toast.success(`Huduma Hub v${updated.currentVersion} is up to date.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to check for updates.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleStopUpdates = async () => {
    if (!canManage || !isOnline || busyAction) return;
    setBusyAction('stop');
    try {
      const updated = await api.stopUpdates();
      updateQueryCache(updated);
      toast.warning(
        'Updates stopped cleanly. Active downloads were cancelled and future automatic updates are paused.',
        {title: 'Updates Stopped'},
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to stop updates.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResumeUpdates = async () => {
    if (!canManage || !isOnline || busyAction) return;
    setBusyAction('resume');
    try {
      const updated = await api.resumeUpdates();
      updateQueryCache(updated);
      toast.success('Updates resumed. You can check and pull GitHub releases again.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to resume updates.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmPull = async () => {
    if (!confirmRelease || !canManage || !isOnline || busyAction) return;
    const isMajor = confirmRelease.updateKind === 'major';
    if (isMajor && !majorAcknowledged) return;
    setBusyAction('pull');
    try {
      const updated = await api.pullUpdate(confirmRelease.tagName, isMajor);
      updateQueryCache(updated);
      setConfirmRelease(null);
      setMajorAcknowledged(false);
      toast.info(
        `Starting smooth update to v${confirmRelease.version}. Database backup runs first while live desks remain online.`,
        {title: 'Pull Started'},
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not start release pull.');
    } finally {
      setBusyAction(null);
    }
  };

  const displayVersion = data?.currentVersion || appVersion || '0.1.0';
  const latestAvailable = data?.latestRelease || null;
  const runtime = data?.runtime;

  return (
    <div className="flex min-h-screen flex-col bg-white text-black dark:bg-neutral-950 dark:text-neutral-100">
      <SiteHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8 sm:py-10">
        <OfflineBanner />

        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => backNav.goBack()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 transition hover:text-black dark:text-neutral-400 dark:hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          {canManage && (
            <Link
              to="/admin"
              search={{tab: 'settings'}}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 transition hover:text-black dark:text-neutral-400 dark:hover:text-white"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Admin Update Settings</span>
            </Link>
          )}
        </div>

        {/* Version Header */}
        <section className="border-b border-neutral-200 pb-8 dark:border-neutral-800">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center rounded-md border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-black dark:border-neutral-800 dark:bg-neutral-900 dark:text-white">
                  v{displayVersion}
                </span>
                {data?.updatesPaused ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    <PauseCircle className="h-3 w-3" />
                    <span>Updates stopped</span>
                  </span>
                ) : latestAvailable ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${UPDATE_KIND_META[latestAvailable.updateKind].badgeClass}`}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>
                      v{latestAvailable.version} available (
                      {UPDATE_KIND_META[latestAvailable.updateKind].label})
                    </span>
                  </span>
                ) : data?.repository ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    <span>Up to date</span>
                  </span>
                ) : null}
              </div>

              <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-black dark:text-white">
                System Releases &amp; Updates
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                Review new features, minor improvements, and major upgrades before applying updates.
                Every pull backs up the database online and prepares the release in staging while active desks stay uninterrupted.
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <GitBranch className="h-3.5 w-3.5" />
                  <span>{data?.repository || 'No GitHub repository configured'}</span>
                </span>
                <span aria-hidden>·</span>
                <span>
                  Last checked:{' '}
                  {data?.lastCheckedAt
                    ? new Date(data.lastCheckedAt).toLocaleString(undefined, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })
                    : 'Not yet checked'}
                </span>
                {runtime && (
                  <>
                    <span aria-hidden>·</span>
                    <span className="capitalize">
                      Database: {runtime.dbDriver} · Restart: {runtime.restartMode}
                    </span>
                  </>
                )}
              </div>
            </div>

            {canManage && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!isOnline || !data?.repository || busyAction !== null || isJobRunning}
                  onClick={() => void handleCheckUpdates()}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'check' ? 'animate-spin' : ''}`} />
                  <span>{busyAction === 'check' ? 'Checking…' : 'Check for updates'}</span>
                </Button>

                {latestAvailable && !data?.updatesPaused && !isJobRunning && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={!isOnline || busyAction !== null || runtime?.writableWorkspace === false}
                    onClick={() => {
                      setMajorAcknowledged(false);
                      setConfirmRelease(latestAvailable);
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Pull v{latestAvailable.version}</span>
                  </Button>
                )}

                {data?.updatesPaused ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!isOnline || busyAction !== null}
                    onClick={() => void handleResumeUpdates()}
                  >
                    <PlayCircle className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Resume updates</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!isOnline || busyAction !== null}
                    onClick={() => void handleStopUpdates()}
                    className="border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/50"
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>Stop updates</span>
                  </Button>
                )}
              </div>
            )}
          </div>

          {canManage && runtime && !runtime.writableWorkspace && (
            <div className="mt-5 flex items-start gap-2.5 border-l-2 border-amber-500 pl-4 text-xs text-neutral-700 dark:text-neutral-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold text-black dark:text-white">
                  Read-only container or immutable runtime detected
                </p>
                <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">
                  Release inspection and changelogs remain active, while in-place file pulls require running directly on a writable host filesystem (`npm run start:prod`, systemd, or PM2) or pulling the updated container image with your persistent data directory mounted.
                </p>
              </div>
            </div>
          )}

          {canManage && !data?.repository && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-l-2 border-red-600 pl-4 text-xs text-neutral-700 dark:text-neutral-300">
              <p>
                Connect your GitHub repository (<code className="font-mono">owner/repo</code>) in Admin Console Settings to automatically track releases and pull updates.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void navigate({to: '/admin', search: {tab: 'settings'}})}
              >
                Configure repository
              </Button>
            </div>
          )}

          {data?.lastCheckError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 border-l-2 border-red-600 pl-4 text-xs text-red-700 dark:text-red-400"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{data.lastCheckError}</span>
            </div>
          )}
        </section>

        {/* Active Update Progress / Completed Status */}
        {activeJob && activeJob.status !== 'idle' && (
          <section className="border-b border-neutral-200 py-6 dark:border-neutral-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                  Update Pipeline · {activeJob.stage}
                </div>
                <p className="mt-1 text-sm font-medium text-black dark:text-white">
                  {activeJob.message}
                </p>
                {data?.backupFileName && (
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                    <Database className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Database snapshot created: {data.backupFileName}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3">
                <span className="font-mono text-sm font-bold tabular-nums text-black dark:text-white">
                  {activeJob.progressPercent}%
                </span>
                {canManage && activeJob.canStop && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={busyAction !== null}
                    onClick={() => void handleStopUpdates()}
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>Stop update</span>
                  </Button>
                )}
              </div>
            </div>

            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
              <div
                className={`h-full transition-all duration-300 ${
                  activeJob.status === 'failed'
                    ? 'bg-red-600'
                    : activeJob.status === 'stopped'
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'
                }`}
                style={{width: `${Math.min(100, Math.max(4, activeJob.progressPercent))}%`}}
              />
            </div>

            {activeJob.error && (
              <p className="mt-2 text-xs font-medium text-red-700 dark:text-red-400">
                {activeJob.error}
              </p>
            )}
          </section>
        )}

        {/* Release Category Filter Tabs */}
        <section className="py-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-4 dark:border-neutral-800">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter releases by update type">
              {(
                [
                  {id: 'all', label: 'All releases', count: counts.all},
                  {id: 'major', label: 'Major updates', count: counts.major},
                  {id: 'minor', label: 'Minor updates', count: counts.minor},
                  {id: 'patch', label: 'Patch fixes', count: counts.patch},
                ] as const
              ).map((tabItem) => {
                const active = filter === tabItem.id;
                return (
                  <button
                    key={tabItem.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tabItem.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition tabular-nums ${
                      active
                        ? 'bg-black text-white dark:bg-white dark:text-black'
                        : 'text-neutral-600 hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    {tabItem.label} ({tabItem.count})
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>Automatic DB backup &amp; preserved user data on every pull</span>
            </div>
          </div>

          {releasesQuery.isLoading ? (
            <div className="space-y-4 py-8">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-32 animate-pulse rounded-xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/50"
                />
              ))}
            </div>
          ) : filteredReleases.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-semibold text-black dark:text-white">
                {data?.repository
                  ? filter === 'all'
                    ? 'No published GitHub releases found yet.'
                    : `No ${filter} updates found in recent GitHub releases.`
                  : 'No GitHub release repository connected yet.'}
              </p>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                {data?.repository
                  ? `Running Huduma Hub v${displayVersion}. Push a release tag (e.g. v0.2.0) to ${data.repository} on GitHub to see changelog notes here.`
                  : 'An administrator or authorised centre manager can set the GitHub repository in Admin Console Settings.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {filteredReleases.map((rel) => {
                const meta = UPDATE_KIND_META[rel.updateKind];
                const isExpanded = expandedNotes.has(rel.tagName);
                const hasStructuredNotes =
                  rel.parsedNotes.majorChanges.length > 0 ||
                  rel.parsedNotes.features.length > 0 ||
                  rel.parsedNotes.improvements.length > 0 ||
                  rel.parsedNotes.fixes.length > 0;

                return (
                  <article key={rel.tagName} className="py-7">
                    <div className={`pl-4 ${meta.hairlineClass}`}>
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold tabular-nums text-black dark:text-white">
                              v{rel.version}
                            </span>
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            {rel.prerelease && (
                              <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                Pre-release
                              </span>
                            )}
                            {rel.isCurrent && (
                              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                Currently running
                              </span>
                            )}
                          </div>

                          <h2 className="mt-1.5 font-display text-lg font-bold tracking-tight text-black dark:text-white">
                            {rel.name}
                          </h2>

                          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                            <span>Tag: {rel.tagName}</span>
                            <span aria-hidden>·</span>
                            <span>Published {formatReleaseDate(rel.publishedAt)}</span>
                            {rel.authorLogin && (
                              <>
                                <span aria-hidden>·</span>
                                <span>By {rel.authorLogin}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {rel.htmlUrl && (
                            <a
                              href={rel.htmlUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 px-3 text-xs font-semibold text-neutral-700 transition hover:border-neutral-400 hover:text-black dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-500 dark:hover:text-white"
                            >
                              <span>GitHub</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          {canManage && rel.isNewer && !data?.updatesPaused && (
                            <Button
                              type="button"
                              size="sm"
                              variant={rel.updateKind === 'major' ? 'destructive' : 'default'}
                              disabled={
                                !isOnline ||
                                isJobRunning ||
                                busyAction !== null ||
                                runtime?.writableWorkspace === false
                              }
                              onClick={() => {
                                setMajorAcknowledged(false);
                                setConfirmRelease(rel);
                              }}
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>Pull update</span>
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Categorized Changelog Highlights BEFORE Updating */}
                      {hasStructuredNotes && (
                        <div className="mt-5 grid gap-4 sm:grid-cols-2">
                          {rel.parsedNotes.majorChanges.length > 0 && (
                            <div className="rounded-lg border border-red-200 bg-red-50/40 p-3.5 dark:border-red-900/70 dark:bg-red-950/20 sm:col-span-2">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-red-700 dark:text-red-300">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                <span>Major &amp; Breaking Changes</span>
                              </div>
                              <ul className="mt-2 space-y-1 text-xs text-neutral-800 dark:text-neutral-200">
                                {rel.parsedNotes.majorChanges.map((item, i) => (
                                  <li key={i} className="flex items-start gap-2">
                                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-red-600" />
                                    <span>{item}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {rel.parsedNotes.features.length > 0 && (
                            <div className="rounded-lg border border-neutral-200 bg-neutral-50/60 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/40">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-black dark:text-white">
                                <Sparkles className="h-3.5 w-3.5 text-red-600" />
                                <span>New Features</span>
                              </div>
                              <ul className="mt-2 space-y-1 text-xs text-neutral-700 dark:text-neutral-300">
                                {rel.parsedNotes.features.map((item, i) => (
                                  <li key={i} className="flex items-start gap-2">
                                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-red-600" />
                                    <span>{item}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {(rel.parsedNotes.improvements.length > 0 || rel.parsedNotes.fixes.length > 0) && (
                            <div className="rounded-lg border border-neutral-200 bg-neutral-50/60 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/40">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-black dark:text-white">
                                <Wrench className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-400" />
                                <span>Minor Improvements &amp; Fixes</span>
                              </div>
                              <ul className="mt-2 space-y-1 text-xs text-neutral-700 dark:text-neutral-300">
                                {[...rel.parsedNotes.improvements, ...rel.parsedNotes.fixes].map((item, i) => (
                                  <li key={i} className="flex items-start gap-2">
                                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-neutral-400" />
                                    <span>{item}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}

                      {rel.body.trim() && (
                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={() => toggleExpanded(rel.tagName)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="h-3.5 w-3.5" />
                                <span>Hide full release notes</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="h-3.5 w-3.5" />
                                <span>Read full release notes</span>
                              </>
                            )}
                          </button>

                          {(isExpanded || !hasStructuredNotes) && (
                            <div className="mt-3 rounded-lg border border-neutral-200 bg-neutral-50/50 p-4 dark:border-neutral-800 dark:bg-neutral-900/40">
                              <SafeReleaseMarkdown body={rel.body} />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Update History (Admin/Manager) */}
        {canManage && data?.history && data.history.length > 0 && (
          <section className="border-t border-neutral-200 pt-8 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-neutral-500" />
              <h2 className="font-display text-lg font-bold tracking-tight text-black dark:text-white">
                Update History
              </h2>
            </div>
            <div className="mt-4 divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
              {data.history.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 font-semibold text-black dark:text-white">
                      <span className="font-mono tabular-nums">
                        v{item.fromVersion} → v{item.toVersion}
                      </span>
                      <span className="text-neutral-500 dark:text-neutral-400">
                        · {item.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="mt-0.5 text-neutral-600 dark:text-neutral-400">{item.note}</p>
                    {item.backupFileName && (
                      <p className="mt-0.5 font-mono text-[11px] text-neutral-500">
                        DB backup: {item.backupFileName}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right text-neutral-500 dark:text-neutral-400 tabular-nums">
                    <div>{item.actorName}</div>
                    <div>
                      {new Date(item.timestamp).toLocaleString(undefined, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      <SiteFooter />

      {/* Pre-Update Review & Confirmation Dialog */}
      <Dialog
        open={Boolean(confirmRelease)}
        onOpenChange={(open) => {
          if (!open && busyAction !== 'pull') {
            setConfirmRelease(null);
            setMajorAcknowledged(false);
          }
        }}
        maxWidthClassName="max-w-lg"
      >
        <DialogHeader
          onClose={() => {
            if (busyAction !== 'pull') {
              setConfirmRelease(null);
              setMajorAcknowledged(false);
            }
          }}
        >
          <DialogTitle>
            Pull &amp; install v{confirmRelease?.version} ({confirmRelease ? UPDATE_KIND_META[confirmRelease.updateKind].label : ''})
          </DialogTitle>
          <DialogDescription>
            Review what changes in this release and how Huduma Hub protects active chats and your database during the update.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {confirmRelease && (
            <>
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                <div className="flex items-center justify-between font-semibold text-black dark:text-white tabular-nums">
                  <span>Upgrade path</span>
                  <span className="font-mono">
                    v{displayVersion} → v{confirmRelease.version}
                  </span>
                </div>
                <p className="mt-1.5 text-neutral-600 dark:text-neutral-400">
                  {confirmRelease.parsedNotes.summary}
                </p>
              </div>

              {confirmRelease.parsedNotes.features.length > 0 && (
                <div className="text-xs">
                  <div className="font-semibold text-black dark:text-white">New features included:</div>
                  <ul className="mt-1.5 space-y-1 text-neutral-700 dark:text-neutral-300">
                    {confirmRelease.parsedNotes.features.slice(0, 5).map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-red-600" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-1.5 border-l-2 border-emerald-600 pl-3 text-xs text-neutral-700 dark:text-neutral-300">
                <div className="font-semibold text-black dark:text-white">
                  Non-disruptive update safeguards
                </div>
                <p>1. Creates a live online database snapshot before touching any file.</p>
                <p>2. Downloads, verifies, and compiles assets in staging while live desks keep running.</p>
                <p>3. Preserves your database, uploads, <code className="font-mono">.env</code> configuration, and user records.</p>
                <p>4. Can be stopped anytime before final swap via <strong>Stop update</strong>.</p>
              </div>

              {confirmRelease.updateKind === 'major' && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/60 p-3 text-xs dark:border-red-900 dark:bg-red-950/30">
                  <input
                    type="checkbox"
                    checked={majorAcknowledged}
                    onChange={(e) => setMajorAcknowledged(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-red-300 accent-red-600"
                  />
                  <span className="text-red-900 dark:text-red-200">
                    <strong>Major release confirmation:</strong> I have reviewed the major &amp; breaking changes above and want to pull v{confirmRelease.version}.
                  </span>
                </label>
              )}
            </>
          )}
        </DialogBody>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busyAction === 'pull'}
            onClick={() => {
              setConfirmRelease(null);
              setMajorAcknowledged(false);
            }}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            variant={confirmRelease?.updateKind === 'major' ? 'destructive' : 'default'}
            disabled={
              busyAction === 'pull' ||
              !confirmRelease ||
              (confirmRelease.updateKind === 'major' && !majorAcknowledged)
            }
            onClick={() => void handleConfirmPull()}
          >
            <Download className="h-3.5 w-3.5" />
            <span>
              {busyAction === 'pull'
                ? 'Starting pull…'
                : `Pull & install v${confirmRelease?.version || ''}`}
            </span>
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
};
