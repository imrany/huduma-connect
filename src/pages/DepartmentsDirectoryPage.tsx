import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  ArrowLeft,
  Building2,
  MessageSquare,
  Plus,
  ScanFace,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {SaveItemButton, SavedItemsStrip} from '../components/SavedItemsStrip.tsx';
import {Button} from '../components/ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {Input} from '../components/ui/input.tsx';
import {Skeleton} from '../components/ui/skeleton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, type AvailableDepartment} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {useDocumentSeo} from '../lib/seo.ts';

type DirectoryFilter = 'all' | 'joined' | 'available';

export const DepartmentsDirectoryPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {user, isAuthLoading, isOnline} = useHuduma();
  const toast = useToast();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<DirectoryFilter>('all');
  const [togglingSlug, setTogglingSlug] = useState<string | null>(null);
  const [leaveConfirmDept, setLeaveConfirmDept] = useState<AvailableDepartment | null>(null);
  const [leavingBusy, setLeavingBusy] = useState(false);

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
  });

  const centreName = bootstrap?.branding?.centerName || 'Huduma Hub';

  const backNav = useGoBack('/channels/general', 'Chat', {
    isAuthenticated: Boolean(user),
    centreName,
  });

  useDocumentSeo(
    {
      title: `Department Desks Directory — ${centreName} | Huduma Hub`,
      description: `Browse and join active Huduma Centre department service desks at ${centreName}.`,
      path: '/departments',
      noindex: true,
      siteName: 'Huduma Hub',
    },
    '/departments',
  );

  useEffect(() => {
    if (!isAuthLoading && !user) {
      void navigate({to: '/login'});
    }
  }, [isAuthLoading, user, navigate]);

  const {
    data: channelsData,
    isLoading,
    isError: channelsError,
    refetch: refetchChannels,
  } = useQuery({
    queryKey: ['channels', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getChannels(),
  });

  const availableDepartments = channelsData?.availableDepartments || [];

  const joinedCount = useMemo(
    () => availableDepartments.filter((d) => d.isJoined).length,
    [availableDepartments],
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return availableDepartments.filter((dept) => {
      if (filter === 'joined' && !dept.isJoined) return false;
      if (filter === 'available' && dept.isJoined) return false;
      if (!q) return true;
      return (
        dept.name.toLowerCase().includes(q) ||
        dept.shortCode.toLowerCase().includes(q) ||
        dept.description.toLowerCase().includes(q) ||
        (dept.counterNumber || '').toLowerCase().includes(q) ||
        (dept.officeLocation || '').toLowerCase().includes(q)
      );
    });
  }, [availableDepartments, filter, query]);

  if (isAuthLoading || !user) return null;

  const handleJoin = async (dept: AvailableDepartment) => {
    if (!isOnline || togglingSlug) return;
    setTogglingSlug(dept.slug);
    try {
      await api.joinDepartment(dept.slug);
      fireCelebrationConfetti();
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['channels']}),
        queryClient.invalidateQueries({queryKey: ['public-department']}),
      ]);
      toast.success(`Added ${dept.name} to your chat list.`);
      void navigate({to: '/channels/$channelId', params: {channelId: dept.slug}});
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to add department.');
    } finally {
      setTogglingSlug(null);
    }
  };

  const handleConfirmLeave = async () => {
    if (!leaveConfirmDept || !isOnline || leavingBusy) return;
    setLeavingBusy(true);
    try {
      await api.leaveDepartment(leaveConfirmDept.slug);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['channels']}),
        queryClient.invalidateQueries({queryKey: ['public-department']}),
        queryClient.invalidateQueries({queryKey: ['messages']}),
      ]);
      toast.info(`Removed ${leaveConfirmDept.name} and cleared personal messages.`);
      setLeaveConfirmDept(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to remove department.');
    } finally {
      setLeavingBusy(false);
    }
  };

  return (
    <div className="min-h-screen text-black dark:text-neutral-100">
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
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
                className="font-display text-2xl font-bold tracking-tight text-black dark:text-white"
                style={{textWrap: 'balance'}}
              >
                Huduma service departments
              </h1>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                Browse counter requirements and service desks, or add a desk for optional follow-up
                support.
              </p>
            </div>
            <p className="font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
              {availableDepartments.length} desks · {joinedCount} in your chats ·{' '}
              <Link
                to="/charter"
                className="font-sans font-semibold text-red-600 hover:underline dark:text-red-400"
              >
                Service Charter
              </Link>
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name, code, counter or service"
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

            <div className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 p-1 text-xs dark:bg-neutral-900">
              {(
                [
                  {id: 'all', label: 'All'},
                  {id: 'joined', label: 'In chats'},
                  {id: 'available', label: 'Not added'},
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`rounded-md px-3 py-1.5 font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 [@media(pointer:coarse)]:min-h-[36px] ${
                      active
                        ? 'bg-white text-black shadow-2xs dark:bg-neutral-800 dark:text-white'
                        : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        <SavedItemsStrip kindFilter="department" />

        {isLoading ? (
          <div
            className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 p-4 space-y-3 dark:divide-neutral-800 dark:border-neutral-800"
            role="status"
            aria-busy="true"
            aria-label="Loading service desks"
          >
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-20 rounded-lg" />
            ))}
          </div>
        ) : channelsError ? (
          <div className="rounded-xl border border-neutral-200 p-10 text-center dark:border-neutral-800">
            <Building2 className="mx-auto h-8 w-8 text-neutral-300 dark:text-neutral-700" aria-hidden />
            <p className="mt-2 text-sm font-semibold text-black dark:text-white">
              Unable to load service desks
            </p>
            <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
              Please check your connection and try again.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="mt-4"
              onClick={() => void refetchChannels()}
            >
              Try again
            </Button>
          </div>
        ) : availableDepartments.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 p-10 text-center text-sm text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
            No department desks have been registered at {centreName} yet.
          </div>
        ) : results.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 p-10 text-center text-sm text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
            No departments match your current search or filter.
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 overflow-hidden rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {results.map((dept) => (
              <div
                key={dept.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition hover:bg-neutral-50 dark:hover:bg-neutral-900/60"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3.5">
                  {dept.logoUrl ? (
                    <MediaImage
                      src={dept.logoUrl}
                      alt=""
                      wrapperClassName="h-11 w-11 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-700"
                      fallback={
                        <div
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-black dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                          style={dept.accentColor ? {borderColor: dept.accentColor} : undefined}
                        >
                          <Building2
                            className="h-4 w-4"
                            style={dept.accentColor ? {color: dept.accentColor} : undefined}
                          />
                        </div>
                      }
                      className="h-full w-full bg-white object-contain p-1 dark:bg-neutral-950"
                    />
                  ) : (
                    <div
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-black dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                      style={dept.accentColor ? {borderColor: dept.accentColor} : undefined}
                    >
                      <Building2
                        className="h-4 w-4"
                        style={dept.accentColor ? {color: dept.accentColor} : undefined}
                      />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-black dark:text-white">
                        {dept.name}
                      </span>
                      <span
                        className="font-mono text-[11px] font-semibold"
                        style={{color: dept.accentColor || '#DC2626'}}
                      >
                        {dept.shortCode}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-neutral-600 dark:text-neutral-400">
                      {dept.description}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                      {dept.counterNumber && (
                        <span>Counter {dept.counterNumber.replace(/^counter\s+/i, '')}</span>
                      )}
                      {dept.officeLocation && <span>{dept.officeLocation}</span>}
                      {dept.requiresFaceVerification && (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                          <ScanFace className="h-3 w-3" aria-hidden />
                          <span>Face ID required</span>
                        </span>
                      )}
                      <Link
                        to="/departments/$slug"
                        params={{slug: dept.slug}}
                        style={dept.accentColor ? {color: dept.accentColor} : undefined}
                        className={`font-semibold hover:underline ${
                          dept.accentColor ? '' : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        Public desk page &rarr;
                      </Link>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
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
                    accentColor={dept.accentColor || undefined}
                  />
                  {dept.isJoined ? (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        style={
                          dept.accentColor
                            ? {borderColor: dept.accentColor, color: dept.accentColor}
                            : undefined
                        }
                        onClick={() =>
                          void navigate({
                            to: '/channels/$channelId',
                            params: {channelId: dept.slug},
                          })
                        }
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Open chat</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!isOnline}
                        onClick={() => setLeaveConfirmDept(dept)}
                      >
                        <X className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                        <span>Remove</span>
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      style={
                        dept.accentColor
                          ? {backgroundColor: dept.accentColor, borderColor: dept.accentColor}
                          : undefined
                      }
                      disabled={togglingSlug === dept.slug || !isOnline}
                      onClick={() => void handleJoin(dept)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{togglingSlug === dept.slug ? 'Adding…' : 'Add to chats'}</span>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <Dialog
        open={Boolean(leaveConfirmDept)}
        onOpenChange={(open) => {
          if (!open && !leavingBusy) setLeaveConfirmDept(null);
        }}
        maxWidthClassName="max-w-md"
      >
        {leaveConfirmDept && (
          <>
            <DialogHeader onClose={() => !leavingBusy && setLeaveConfirmDept(null)}>
              <DialogTitle>Remove yourself from {leaveConfirmDept.name}?</DialogTitle>
              <DialogDescription>
                This removes the department from your chat list and permanently deletes all your personal messages and uploaded files in this room.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                This action cannot be undone.
              </p>
            </DialogBody>
            <DialogFooter>
              <Button
                variant="outline"
                size="sm"
                disabled={leavingBusy}
                onClick={() => setLeaveConfirmDept(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={leavingBusy || !isOnline}
                onClick={() => void handleConfirmLeave()}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{leavingBusy ? 'Removing…' : 'Remove & Delete Chats'}</span>
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </div>
  );
};
