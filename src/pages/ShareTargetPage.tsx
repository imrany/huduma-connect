import {useQuery} from '@tanstack/react-query';
import {useNavigate, useSearch} from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  FileText,
  Film,
  Hash,
  Image as ImageIcon,
  Lock,
  Music,
  Share2,
  Trash2,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {HudumaLogoMark, HudumaWordmark} from '../components/HudumaLogo.tsx';
import {Button} from '../components/ui/button.tsx';
import {Skeleton} from '../components/ui/skeleton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api} from '../lib/api.ts';
import {
  type CachedChannel,
  clearSharedTargetPayload,
  getLatestSharedTargetPayload,
  type SharedTargetPayload,
} from '../lib/offlineDb.ts';
import {hasAdminRight} from '../lib/permissions.ts';
import {useDocumentSeo} from '../lib/seo.ts';

interface FilePreviewItem {
  name: string;
  size: number;
  type: string;
  previewUrl: string | null;
}

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ShareTargetPage: React.FC = () => {
  const {user, isAuthLoading} = useHuduma();
  const navigate = useNavigate();
  const search = useSearch({from: '/share-target'});

  useDocumentSeo(
    {
      title: 'Share to Huduma Hub',
      description: 'Choose a room or department desk to forward your shared files or message.',
      path: '/share-target',
      noindex: true,
    },
    '/share-target',
  );

  const [payload, setPayload] = useState<SharedTargetPayload | null>(null);
  const [loadingPayload, setLoadingPayload] = useState(true);
  const [selectedSlug, setSelectedSlug] = useState<string>('general');
  const [discarding, setDiscarding] = useState(false);

  useEffect(() => {
    if (!isAuthLoading && !user) {
      void navigate({
        to: '/login',
        search: {returnTo: 'share-target'},
        replace: true,
      });
    }
  }, [isAuthLoading, user, navigate]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setLoadingPayload(true);
    void getLatestSharedTargetPayload()
      .then((item) => {
        if (!cancelled) {
          setPayload(item);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingPayload(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const {data: channelsData, isLoading: loadingChannels} = useQuery({
    queryKey: ['share-target-channels', user?.id],
    queryFn: () => api.getChannels(),
    enabled: Boolean(user),
    staleTime: 30_000,
  });

  const selectableChannels = useMemo(() => {
    const all = channelsData?.channels || [];
    return all.filter((ch) => !ch.isBlocked);
  }, [channelsData?.channels]);

  useEffect(() => {
    if (selectableChannels.length === 0) return;
    const stillValid = selectableChannels.some((ch) => ch.slug === selectedSlug);
    if (!stillValid) {
      const preferred =
        selectableChannels.find((ch) => ch.slug === 'general') || selectableChannels[0];
      if (preferred) setSelectedSlug(preferred.slug);
    }
  }, [selectableChannels, selectedSlug]);

  const filePreviews = useMemo<FilePreviewItem[]>(() => {
    if (!payload?.files.length) return [];
    return payload.files.map((entry) => {
      const mime = entry.type || entry.blob.type || 'application/octet-stream';
      const isImage = mime.startsWith('image/');
      return {
        name: entry.name,
        size: entry.blob.size,
        type: mime,
        previewUrl: isImage ? URL.createObjectURL(entry.blob) : null,
      };
    });
  }, [payload]);

  useEffect(() => {
    return () => {
      filePreviews.forEach((f) => {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
    };
  }, [filePreviews]);

  const sharedSummaryLines = useMemo(() => {
    if (!payload) return [];
    return Array.from(
      new Set(
        [payload.title, payload.text, payload.url]
          .map((value) => value.trim())
          .filter(Boolean),
      ),
    );
  }, [payload]);

  const handleContinue = () => {
    const targetSlug = selectedSlug || selectableChannels[0]?.slug || '';
    if (targetSlug && targetSlug !== 'general') {
      void navigate({
        to: '/departments/$slug',
        params: {slug: targetSlug},
      });
      return;
    }
    void navigate({to: '/centre'});
  };

  const handleDiscard = async () => {
    if (discarding) return;
    setDiscarding(true);
    try {
      await clearSharedTargetPayload();
    } finally {
      setDiscarding(false);
      void navigate({
        to: '/centre',
        replace: true,
      });
    }
  };

  const isReadOnlyManager =
    user?.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat');

  if (isAuthLoading || !user) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading shared items"
        className="flex min-h-screen items-center justify-center bg-neutral-50 px-4 py-8 dark:bg-neutral-950"
      >
        <span className="sr-only">Loading shared items</span>
        <div className="w-full max-w-xl space-y-5 rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex items-center justify-between gap-3 border-b border-neutral-200 pb-4 dark:border-neutral-800">
            <div className="flex items-center gap-3">
              <Skeleton className="h-9 w-9 rounded-lg" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-56 max-w-[60vw]" />
              </div>
            </div>
            <Skeleton className="h-9 w-9 rounded-lg" />
          </div>
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      </div>
    );
  }

  const hasSharedContent =
    Boolean(payload) && (sharedSummaryLines.length > 0 || filePreviews.length > 0);

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-neutral-50 px-4 py-8 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">

      <div className="relative z-10 w-full max-w-xl rounded-2xl border border-neutral-200 bg-white/95 p-6 shadow-xl backdrop-blur-sm dark:border-neutral-800 dark:bg-neutral-900/95">
        <div className="flex items-center justify-between gap-3 border-b border-neutral-200 pb-4 dark:border-neutral-800">
          <div className="flex items-center gap-3">
            <HudumaLogoMark className="h-9 w-9 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <HudumaWordmark className="text-base" />
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Forward shared text or media to a chatroom or department desk
              </p>
            </div>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
            <Share2 className="h-4 w-4" aria-hidden />
          </span>
        </div>

        <div className="mt-5 space-y-5">
          {(search.error === '1' || search.swFallback === '1') && !hasSharedContent && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div>
                <p className="font-semibold">Shared item unavailable</p>
                <p className="mt-0.5 text-amber-800/90 dark:text-amber-300/90">
                  {search.swFallback === '1'
                    ? 'The background share handler could not intercept this upload directly. Open a room below and attach the file manually.'
                    : 'We could not read the shared payload from your device.'}
                </p>
              </div>
            </div>
          )}

          {isReadOnlyManager && (
            <div className="rounded-lg border border-neutral-200 bg-neutral-100 px-3.5 py-2.5 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-800/70 dark:text-neutral-300">
              Centre Manager accounts have read-only access in chatrooms, so shared media cannot be posted from this account.
            </div>
          )}

          {loadingPayload ? (
            <div
              className="space-y-2.5 rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-950/60"
              role="status"
              aria-busy="true"
              aria-label="Loading shared content"
            >
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-full" />
            </div>
          ) : hasSharedContent ? (
            <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/90 p-4 dark:border-neutral-800 dark:bg-neutral-950/60">
              <p className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                Ready to attach
              </p>

              {sharedSummaryLines.length > 0 && (
                <div className="space-y-1 rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-sm whitespace-pre-wrap break-words text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200">
                  {sharedSummaryLines.join('\n')}
                </div>
              )}

              {filePreviews.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {filePreviews.map((file, idx) => {
                    const isVideo = file.type.startsWith('video/');
                    const isAudio = file.type.startsWith('audio/');
                    return (
                      <div
                        key={`${file.name}-${idx}`}
                        className="flex items-center gap-2.5 rounded-lg border border-neutral-200 bg-white p-2 dark:border-neutral-800 dark:bg-neutral-900"
                      >
                        {file.previewUrl ? (
                          <img
                            src={file.previewUrl}
                            alt={file.name}
                            className="h-10 w-10 shrink-0 rounded-md object-cover"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                            {isVideo ? (
                              <Film className="h-4 w-4" aria-hidden />
                            ) : isAudio ? (
                              <Music className="h-4 w-4" aria-hidden />
                            ) : file.type.startsWith('image/') ? (
                              <ImageIcon className="h-4 w-4" aria-hidden />
                            ) : (
                              <FileText className="h-4 w-4" aria-hidden />
                            )}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-neutral-900 dark:text-white">
                            {file.name}
                          </p>
                          <p className="font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                            {formatBytes(file.size)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-center dark:border-neutral-800 dark:bg-neutral-950/60">
              <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
                No pending shared items found
              </p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Pick a room below to return to your Huduma Hub workspace.
              </p>
            </div>
          )}

          <div>
            <p className="mb-2 text-[11px] font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
              Choose destination room
            </p>
            {loadingChannels ? (
              <div className="space-y-2" role="status" aria-busy="true" aria-label="Loading rooms">
                {[1, 2, 3].map((n) => (
                  <Skeleton key={n} className="h-11 rounded-lg" />
                ))}
              </div>
            ) : selectableChannels.length === 0 ? (
              <p className="rounded-lg border border-neutral-200 px-3 py-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                No active chatrooms or departments available for sharing.
              </p>
            ) : (
              <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {selectableChannels.map((ch: CachedChannel) => {
                  const active = selectedSlug === ch.slug;
                  const isDept = !ch.isGeneral && ch.roomType !== 'custom';
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setSelectedSlug(ch.slug)}
                      className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition ${
                        active
                          ? 'border-red-500 bg-red-50/70 text-neutral-950 dark:border-red-500/70 dark:bg-red-950/30 dark:text-white'
                          : 'border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950/70 dark:text-neutral-200 dark:hover:bg-neutral-800/60'
                      }`}
                    >
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                        style={
                          isDept && ch.accentColor
                            ? {color: ch.accentColor}
                            : undefined
                        }
                      >
                        {isDept ? (
                          <Building2 className="h-4 w-4" aria-hidden />
                        ) : (
                          <Hash className="h-4 w-4" aria-hidden />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-semibold">{ch.name}</span>
                          {ch.isPublic === false && (
                            <Lock className="h-3 w-3 shrink-0 text-neutral-400" aria-hidden />
                          )}
                        </div>
                        {ch.description && (
                          <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                            {ch.description}
                          </p>
                        )}
                      </div>
                      <span
                        className={`h-4 w-4 shrink-0 rounded-full border-2 ${
                          active
                            ? 'border-red-600 bg-red-600 ring-2 ring-red-600/20'
                            : 'border-neutral-300 dark:border-neutral-600'
                        }`}
                        aria-hidden
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={discarding}
            onClick={() => void handleDiscard()}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            <span>{discarding ? 'Discarding...' : 'Discard'}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={selectableChannels.length === 0}
            onClick={handleContinue}
          >
            <span>{hasSharedContent ? 'Continue to room' : 'Open room'}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );
};
