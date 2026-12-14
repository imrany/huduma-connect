import {useQuery} from '@tanstack/react-query';
import {useNavigate, useSearch} from '@tanstack/react-router';
import {
  ArrowRight,
  Building2,
  FileText,
  Film,
  Hash,
  Image as ImageIcon,
  Loader2,
  Mic,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {DepartmentIcon} from '../components/DepartmentIcon.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {Select, Textarea} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {
  clearSharedTargetPayload,
  getLatestSharedTargetPayload,
  saveSharedTargetPayload,
  type CachedChannel,
  type SharedMediaFileEntry,
} from '../lib/offlineDb.ts';
import {hasAdminRight} from '../lib/permissions.ts';
import {useDocumentSeo} from '../lib/seo.ts';

interface PreviewEntry {
  id: string;
  entry: SharedMediaFileEntry;
  previewUrl: string | null;
  kind: 'image' | 'video' | 'audio' | 'document';
}

function inferKind(type: string, name: string): PreviewEntry['kind'] {
  const lowerType = type.toLowerCase();
  const lowerName = name.toLowerCase();
  if (lowerType.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif)$/i.test(lowerName)) {
    return 'image';
  }
  if (lowerType.startsWith('video/') || /\.(mp4|mov|m4v|mkv|avi|3gp|webm)$/i.test(lowerName)) {
    return 'video';
  }
  if (lowerType.startsWith('audio/') || /\.(mp3|wav|ogg|opus|m4a|aac)$/i.test(lowerName)) {
    return 'audio';
  }
  return 'document';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ShareTargetPage: React.FC = () => {
  const navigate = useNavigate();
  const searchParams = useSearch({strict: false}) as {swFallback?: string; error?: string};
  const {user, isAuthLoading, isOnline, maxMessageMediaMb} = useHuduma();
  const toast = useToast();

  useDocumentSeo(
    {
      title: 'Share to Chat — Huduma Hub',
      description: 'Choose a Huduma Hub room or service inquiry thread for your shared media.',
      path: '/share-target',
      noindex: true,
      siteName: 'Huduma Hub',
    },
    '/share-target',
  );

  const [loadingShare, setLoadingShare] = useState(true);
  const [previews, setPreviews] = useState<PreviewEntry[]>([]);
  const [sharedTitle, setSharedTitle] = useState('');
  const [sharedText, setSharedText] = useState('');
  const [sharedUrl, setSharedUrl] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [selectedSlug, setSelectedSlug] = useState('');
  const [selectedCitizenId, setSelectedCitizenId] = useState<string>('');
  const [openingChat, setOpeningChat] = useState(false);

  // Redirect unauthenticated users to sign-in while keeping the shared payload in IndexedDB
  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({
        to: '/login',
        search: {returnTo: 'share-target'},
        replace: true,
      });
    }
  }, [user, isAuthLoading, navigate]);

  // Load shared files & text from IndexedDB
  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];

    void getLatestSharedTargetPayload()
      .then((payload) => {
        if (cancelled) return;
        if (!payload) {
          setPreviews([]);
          setLoadingShare(false);
          return;
        }
        setSharedTitle(payload.title || '');
        setSharedText(payload.text || '');
        setSharedUrl(payload.url || '');
        const initialParts = [payload.title, payload.text, payload.url]
          .map((s) => s.trim())
          .filter(Boolean);
        // Deduplicate identical strings (some apps pass URL in both text and url)
        const uniqueParts = Array.from(new Set(initialParts));
        setNoteDraft(uniqueParts.join('\n'));

        const nextPreviews: PreviewEntry[] = payload.files.map((entry, idx) => {
          const kind = inferKind(entry.type, entry.name);
          let previewUrl: string | null = null;
          if (kind === 'image' || kind === 'video' || kind === 'audio') {
            previewUrl = URL.createObjectURL(entry.blob);
            objectUrls.push(previewUrl);
          }
          return {
            id: `${idx}-${entry.name}`,
            entry,
            previewUrl,
            kind,
          };
        });
        setPreviews(nextPreviews);
        setLoadingShare(false);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadingShare(false);
        }
      });

    return () => {
      cancelled = true;
      for (const u of objectUrls) {
        URL.revokeObjectURL(u);
      }
    };
  }, []);

  const canParticipateInChat = hasAdminRight(user, 'canParticipateInChat');

  const {data: channelsData, isLoading: loadingChannels} = useQuery({
    queryKey: ['channels', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getChannels(),
  });

  const postableChannels = useMemo<CachedChannel[]>(() => {
    const all = channelsData?.channels || [];
    return all.filter((c) => c.isGeneral || !c.isBlocked);
  }, [channelsData?.channels]);

  useEffect(() => {
    if (selectedSlug || postableChannels.length === 0) return;
    if (user?.role === 'department' && user.departmentId) {
      const ownDept = postableChannels.find((c) => c.id === user.departmentId);
      if (ownDept) {
        setSelectedSlug(ownDept.slug);
        return;
      }
    }
    setSelectedSlug(postableChannels[0].slug);
  }, [postableChannels, selectedSlug, user]);

  const activeTargetChannel = useMemo(
    () => postableChannels.find((c) => c.slug === selectedSlug) || null,
    [postableChannels, selectedSlug],
  );

  const isStaffDepartmentTarget = Boolean(
    user &&
      activeTargetChannel &&
      !activeTargetChannel.isGeneral &&
      activeTargetChannel.roomType !== 'custom' &&
      (user.role === 'admin' || user.role === 'manager' || user.role === 'department'),
  );

  const {data: inquiriesData, isLoading: loadingInquiries} = useQuery({
    queryKey: ['inquiries', activeTargetChannel?.slug, user?.id],
    enabled: Boolean(isStaffDepartmentTarget && activeTargetChannel && isOnline),
    queryFn: () => api.getInquiries(activeTargetChannel!.slug),
  });

  const inquiries = inquiriesData?.inquiries || [];

  useEffect(() => {
    if (!isStaffDepartmentTarget) {
      setSelectedCitizenId('');
      return;
    }
    if (inquiries.length > 0 && !inquiries.some((i) => String(i.citizenId) === selectedCitizenId)) {
      const firstOpen = inquiries.find((i) => i.status !== 'resolved') || inquiries[0];
      setSelectedCitizenId(firstOpen ? String(firstOpen.citizenId) : '');
    }
  }, [isStaffDepartmentTarget, inquiries, selectedCitizenId]);

  const handleRemoveFile = (id: string) => {
    setPreviews((prev) => {
      const removed = prev.find((p) => p.id === id);
      if (removed?.previewUrl) {
        URL.revokeObjectURL(removed.previewUrl);
      }
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleDiscard = async () => {
    await clearSharedTargetPayload();
    void navigate({
      to: '/channels/$channelId',
      params: {channelId: selectedSlug || 'general'},
      replace: true,
    });
  };

  const handleContinueToChat = async () => {
    if (!activeTargetChannel) return;
    if (!canParticipateInChat) {
      toast.warning('Your read-only manager account cannot post messages in chatrooms.');
      return;
    }
    if (isStaffDepartmentTarget && !selectedCitizenId) {
      toast.warning('Choose a citizen inquiry thread to share this media into.');
      return;
    }
    setOpeningChat(true);
    try {
      await saveSharedTargetPayload({
        title: '',
        text: noteDraft.trim(),
        url: '',
        files: previews.map((p) => p.entry),
      });
      const citizenNum =
        isStaffDepartmentTarget && selectedCitizenId ? Number(selectedCitizenId) : undefined;
      void navigate({
        to: '/channels/$channelId',
        params: {channelId: activeTargetChannel.slug},
        search: {
          shared: '1',
          ...(citizenNum && Number.isFinite(citizenNum) ? {citizenId: citizenNum} : {}),
        },
        replace: true,
      });
    } catch {
      toast.error('Could not prepare shared media for chat.');
      setOpeningChat(false);
    }
  };

  const hasContent =
    previews.length > 0 ||
    Boolean(noteDraft.trim()) ||
    Boolean(sharedTitle.trim()) ||
    Boolean(sharedText.trim()) ||
    Boolean(sharedUrl.trim());

  if (isAuthLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm font-medium text-neutral-600 dark:text-neutral-300">
          <Loader2 className="h-4 w-4 animate-spin text-red-600" />
          <span>Preparing shared content…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-black dark:text-neutral-100">
      <SiteHeader activeTab="none" />
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="rounded-2xl border border-neutral-200/80 bg-white/85 p-6 shadow-sm backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-950/80 sm:p-8">
          <div className="flex items-start justify-between gap-4 border-b border-neutral-200 pb-5 dark:border-neutral-800">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white">
                <Share2 className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-xl font-bold tracking-tight text-black dark:text-white">
                  Share to Huduma Hub
                </h1>
                <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                  Review media or text shared from another app and choose a room or inquiry thread.
                </p>
              </div>
            </div>
            {hasContent && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleDiscard()}
                className="text-neutral-500 hover:text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Discard</span>
              </Button>
            )}
          </div>

          {loadingShare ? (
            <div className="flex items-center justify-center py-14 text-sm text-neutral-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-red-600" />
              <span>Loading shared files…</span>
            </div>
          ) : !hasContent ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
                {searchParams?.swFallback === '1'
                  ? 'Install Huduma Hub or refresh once so the background worker can receive shared files.'
                  : searchParams?.error === '1'
                    ? 'The shared media could not be read. Try sharing again or upload directly inside a chatroom.'
                    : 'No pending shared media was found.'}
              </p>
              <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                When installed on Android, ChromeOS, or desktop, choose Huduma Hub from your device Share sheet (WhatsApp, Gallery, or Files).
              </p>
              <Button
                className="mt-6"
                onClick={() =>
                  void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
                }
              >
                <span>Open Chat Workspace</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <div className="mt-6 space-y-6">
              {!canParticipateInChat && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
                  Your manager account is read-only and does not have chat participation rights. Ask an administrator to grant chat permission before posting shared items.
                </div>
              )}

              {previews.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      Shared Media ({previews.length})
                    </span>
                    <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Up to {maxMessageMediaMb} MB per message
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {previews.map((item) => (
                      <div
                        key={item.id}
                        className="group relative flex items-center gap-3 overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50/80 p-2.5 dark:border-neutral-800 dark:bg-neutral-900/70"
                      >
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-950">
                          {item.kind === 'image' && item.previewUrl ? (
                            <img
                              src={item.previewUrl}
                              alt={item.entry.name}
                              className="h-full w-full object-cover"
                            />
                          ) : item.kind === 'video' ? (
                            <Film className="h-5 w-5 text-red-600" />
                          ) : item.kind === 'audio' ? (
                            <Mic className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
                          ) : item.kind === 'image' ? (
                            <ImageIcon className="h-5 w-5 text-neutral-500" />
                          ) : (
                            <FileText className="h-5 w-5 text-neutral-600 dark:text-neutral-300" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 pr-6">
                          <p className="truncate text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                            {item.entry.name}
                          </p>
                          <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                            {formatBytes(item.entry.blob.size)} · {item.kind}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(item.id)}
                          aria-label={`Remove ${item.entry.name}`}
                          className="absolute top-2 right-2 rounded-md p-1 text-neutral-400 transition hover:bg-neutral-200/70 hover:text-red-600 dark:hover:bg-neutral-800"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="share-note-draft"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
                >
                  Caption or Shared Text
                </label>
                <Textarea
                  id="share-note-draft"
                  rows={3}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Optional caption or note to include with your shared item…"
                />
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="share-channel-select"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
                  >
                    Destination Room or Service Desk
                  </label>
                  {loadingChannels ? (
                    <div className="flex items-center gap-2 text-xs text-neutral-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Loading your channels…</span>
                    </div>
                  ) : (
                    <div className="relative">
                      <Select
                        id="share-channel-select"
                        value={selectedSlug}
                        onChange={(e) => setSelectedSlug(e.target.value)}
                      >
                        {postableChannels.map((c) => (
                          <option key={c.id} value={c.slug}>
                            {c.isGeneral || c.roomType === 'custom'
                              ? `#${c.name}`
                              : `${c.name} (${c.shortCode})`}
                          </option>
                        ))}
                      </Select>
                      {activeTargetChannel && (
                        <div className="mt-2 flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                          {activeTargetChannel.isGeneral ||
                          activeTargetChannel.roomType === 'custom' ? (
                            <Hash className="h-3.5 w-3.5 text-red-600" />
                          ) : (
                            <DepartmentIcon
                              name={activeTargetChannel.iconName}
                              className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400"
                            />
                          )}
                          <span>
                            {activeTargetChannel.isGeneral
                              ? 'Public reception chatroom'
                              : activeTargetChannel.roomType === 'custom'
                                ? activeTargetChannel.isPublic
                                  ? 'Public centre room'
                                  : 'Private centre room'
                                : user.role === 'citizen'
                                  ? 'Your private inquiry thread with this department'
                                  : 'Department inquiry desk'}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {isStaffDepartmentTarget && (
                  <div>
                    <label
                      htmlFor="share-inquiry-select"
                      className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>Citizen Inquiry Thread</span>
                    </label>
                    {loadingInquiries ? (
                      <div className="flex items-center gap-2 text-xs text-neutral-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Loading inquiries…</span>
                      </div>
                    ) : inquiries.length === 0 ? (
                      <p className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                        No citizen inquiry threads exist in {activeTargetChannel?.name} yet. Choose #general or another room above.
                      </p>
                    ) : (
                      <Select
                        id="share-inquiry-select"
                        value={selectedCitizenId}
                        onChange={(e) => setSelectedCitizenId(e.target.value)}
                      >
                        {inquiries.map((inq) => (
                          <option key={inq.citizenId} value={String(inq.citizenId)}>
                            {inq.citizenName} ({inq.status})
                          </option>
                        ))}
                      </Select>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-col-reverse gap-2.5 border-t border-neutral-200 pt-5 dark:border-neutral-800 sm:flex-row sm:items-center sm:justify-between">
                <Button variant="outline" onClick={() => void handleDiscard()}>
                  <Building2 className="h-4 w-4" />
                  <span>Cancel</span>
                </Button>
                <Button
                  disabled={
                    openingChat ||
                    !activeTargetChannel ||
                    !canParticipateInChat ||
                    (isStaffDepartmentTarget && !selectedCitizenId)
                  }
                  onClick={() => void handleContinueToChat()}
                >
                  {openingChat ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Opening Chat…</span>
                    </>
                  ) : (
                    <>
                      <span>Open in Chat Composer</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
