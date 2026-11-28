import {useQuery, useQueryClient} from '@tanstack/react-query';
import {useNavigate, useParams} from '@tanstack/react-router';
import {
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  Hash,
  Lock,
  LogOut,
  MapPin,
  Menu,
  Mic,
  Paperclip,
  RotateCcw,
  Search,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  Smile,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {DepartmentIcon} from '../components/DepartmentIcon.tsx';
import {EmojiPicker, QUICK_REACTIONS} from '../components/EmojiPicker.tsx';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {PWAInstallButton} from '../components/PWAInstallButton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api, type AppBranding} from '../lib/api.ts';
import {
  cacheChannelMessages,
  cacheChannels,
  enqueueOutboxMessage,
  getCachedChannelMessages,
  getCachedChannels,
  getOutboxMessages,
  type CachedChannel,
  type ChatMessage,
} from '../lib/offlineDb.ts';
import {isPushSubscribed, subscribeToWebPush} from '../lib/pushClient.ts';

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
}

function roleLabel(role: string): string {
  if (role === 'admin') return 'Admin';
  if (role === 'department') return 'Dept Officer';
  return 'Citizen';
}

export const ChatWorkspacePage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {channelId: routeSlug} = useParams({from: '/channels/$channelId'});
  const {
    user,
    isOnline,
    wsConnected,
    onlineUserIds,
    typingUsers,
    logout,
    sendTyping,
    stopTyping,
    refreshOutboxCount,
  } = useHuduma();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [selectedCitizenId, setSelectedCitizenId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [showComposerEmoji, setShowComposerEmoji] = useState(false);
  const [reactionTargetMsgId, setReactionTargetMsgId] = useState<number | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{url: string; name: string} | null>(
    null,
  );
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [pushActive, setPushActive] = useState(false);

  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    void isPushSubscribed().then(setPushActive);
  }, [user, navigate]);

  useEffect(() => {
    setSelectedCitizenId(null);
    setSearchQuery('');
    setSendError(null);
    setMobileDrawerOpen(false);
  }, [routeSlug]);

  const {data: channelsData} = useQuery({
    queryKey: ['channels', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      if (!user) {
        return {
          channels: [] as CachedChannel[],
          branding: undefined as AppBranding | undefined,
          onlineUserIds: [] as number[],
        };
      }
      try {
        const res = await api.getChannels();
        await cacheChannels(user.id, res.channels);
        return res;
      } catch (err) {
        const cached = await getCachedChannels(user.id);
        if (cached.length > 0) {
          return {channels: cached, branding: undefined, onlineUserIds: []};
        }
        throw err;
      }
    },
  });

  const channels = channelsData?.channels || [];
  const branding = channelsData?.branding;
  const activeChannel = useMemo(
    () => channels.find((c) => c.slug === routeSlug) || channels[0] || null,
    [channels, routeSlug],
  );

  const canManageInquiries = Boolean(
    user &&
      activeChannel &&
      !activeChannel.isGeneral &&
      (user.role === 'admin' || user.role === 'department'),
  );

  const {data: inquiriesData} = useQuery({
    queryKey: ['inquiries', activeChannel?.slug, user?.id],
    enabled: Boolean(canManageInquiries && activeChannel && isOnline),
    queryFn: async () => {
      if (!activeChannel) return {inquiries: []};
      return api.getInquiries(activeChannel.slug);
    },
  });

  const inquiries = inquiriesData?.inquiries || [];

  const {data: messagesData, isLoading: loadingMessages} = useQuery({
    queryKey: ['messages', activeChannel?.slug, selectedCitizenId, user?.id],
    enabled: Boolean(user && activeChannel),
    queryFn: async () => {
      if (!user || !activeChannel) {
        return {channel: activeChannel, messages: [] as ChatMessage[]};
      }
      const targetCitizenFilter =
        user.role === 'citizen' ? user.id : selectedCitizenId;

      let fetched: ChatMessage[] = [];
      try {
        const res = await api.getMessages(activeChannel.slug, selectedCitizenId);
        fetched = res.messages;
        await cacheChannelMessages(
          user.id,
          activeChannel.slug,
          targetCitizenFilter,
          fetched,
        );
      } catch {
        fetched = await getCachedChannelMessages(
          user.id,
          activeChannel.slug,
          targetCitizenFilter,
        );
      }

      const outbox = await getOutboxMessages(user.id);
      const pendingForChannel: ChatMessage[] = outbox
        .filter(
          (item) =>
            item.channelSlug === activeChannel.slug &&
            (selectedCitizenId === null || item.citizenId === selectedCitizenId) &&
            !fetched.some((m) => m.clientTempId === item.clientTempId),
        )
        .map((item, idx) => ({
          id: -(idx + 1),
          channelId: item.channelId,
          channelSlug: item.channelSlug,
          senderId: item.senderId,
          senderName: item.senderName,
          senderRole: item.senderRole,
          senderAvatarColor: item.senderAvatarColor,
          citizenId: item.citizenId,
          content: item.content,
          attachmentUrl: null,
          attachmentName: item.fileName || null,
          attachmentType: item.fileType?.startsWith('image/')
            ? 'image'
            : item.fileType?.startsWith('audio/')
              ? 'audio'
              : item.fileName
                ? 'document'
                : null,
          attachmentSize: item.fileBlob?.size || null,
          clientTempId: item.clientTempId,
          status: 'open',
          createdAt: item.createdAt,
          reactions: [],
          pendingOffline: true,
        }));

      return {
        channel: activeChannel,
        messages: [...fetched, ...pendingForChannel],
      };
    },
  });

  const allMessages = messagesData?.messages || [];

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allMessages;
    return allMessages.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q) ||
        (m.citizenName && m.citizenName.toLowerCase().includes(q)) ||
        (m.attachmentName && m.attachmentName.toLowerCase().includes(q)),
    );
  }, [allMessages, searchQuery]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [filteredMessages.length, activeChannel?.slug]);

  if (!user) return null;

  const typingInChannel = typingUsers.filter(
    (t) => activeChannel && t.channelId === activeChannel.id && t.userId !== user.id,
  );

  const activeTyping = typingInChannel.filter(
    (t) =>
      activeChannel &&
      (activeChannel.isGeneral ||
        user.role === 'citizen' ||
        selectedCitizenId === null ||
        t.citizenId === selectedCitizenId),
  );

  const typingCitizenIds = new Set(
    typingInChannel
      .filter((t) => t.userRole === 'citizen' && typeof t.citizenId === 'number')
      .map((t) => t.citizenId!),
  );

  const generalChannel = channels.find((c) => c.isGeneral);
  const departmentChannels = channels.filter((c) => !c.isGeneral);

  const handleEnablePushQuick = async () => {
    try {
      await subscribeToWebPush();
      setPushActive(true);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Unable to enable push notifications');
    }
  };

  const handleToggleVoiceRecord = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {type: 'audio/webm'});
        const file = new File([blob], `voice-note-${Date.now()}.webm`, {
          type: 'audio/webm',
        });
        setAttachedFile(file);
        setRecordingSeconds(0);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordingSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setSendError('Microphone permission is needed to record voice notes.');
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeChannel) return;

    const text = draft.trim();
    if (!text && !attachedFile) return;

    if (
      !activeChannel.isGeneral &&
      (user.role === 'department' || user.role === 'admin') &&
      !selectedCitizenId
    ) {
      setSendError('Select a citizen inquiry thread above before sending a private reply.');
      return;
    }

    setSendError(null);
    setSending(true);
    const clientTempId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const targetCitizenId = activeChannel.isGeneral
      ? null
      : user.role === 'citizen'
        ? user.id
        : selectedCitizenId;

    const fileToSend = attachedFile;
    setDraft('');
    setAttachedFile(null);
    setShowComposerEmoji(false);
    stopTyping(activeChannel.id, activeChannel.isGeneral, targetCitizenId);

    const queueOffline = async () => {
      await enqueueOutboxMessage({
        clientTempId,
        channelSlug: activeChannel.slug,
        channelId: activeChannel.id,
        citizenId: targetCitizenId,
        content: text,
        fileBlob: fileToSend || undefined,
        fileName: fileToSend?.name,
        fileType: fileToSend?.type,
        senderId: user.id,
        senderName: user.name,
        senderRole: user.role,
        senderAvatarColor: user.avatarColor,
        createdAt: new Date().toISOString(),
      });
      await refreshOutboxCount();
      await queryClient.invalidateQueries({queryKey: ['messages']});
    };

    try {
      if (!isOnline) {
        await queueOffline();
      } else {
        const res = await api.sendMessage({
          slug: activeChannel.slug,
          content: text,
          citizenId: targetCitizenId,
          clientTempId,
          file: fileToSend || undefined,
          fileName: fileToSend?.name,
        });

        queryClient.setQueryData<{channel: CachedChannel; messages: ChatMessage[]}>(
          ['messages', activeChannel.slug, selectedCitizenId, user.id],
          (old) => {
            if (!old) return old;
            if (old.messages.some((m) => m.id === res.message.id)) return old;
            return {...old, messages: [...old.messages, res.message]};
          },
        );
        void queryClient.invalidateQueries({queryKey: ['channels']});
        void queryClient.invalidateQueries({queryKey: ['inquiries']});
      }
    } catch {
      await queueOffline();
    } finally {
      setSending(false);
    }
  };

  const handleToggleReaction = async (messageId: number, emoji: string) => {
    setReactionTargetMsgId(null);
    if (messageId < 0 || !isOnline) return;
    try {
      const res = await api.toggleReaction(messageId, emoji);
      queryClient.setQueryData<{channel: CachedChannel; messages: ChatMessage[]}>(
        ['messages', activeChannel?.slug, selectedCitizenId, user.id],
        (old) => {
          if (!old) return old;
          return {
            ...old,
            messages: old.messages.map((m) =>
              m.id === messageId ? {...m, reactions: res.reactions} : m,
            ),
          };
        },
      );
    } catch {
      // ignore
    }
  };

  const handleUpdateInquiryStatus = async (status: 'open' | 'resolved') => {
    if (!activeChannel || !selectedCitizenId) return;
    try {
      await api.updateInquiryStatus(activeChannel.slug, selectedCitizenId, status);
      await queryClient.invalidateQueries({queryKey: ['inquiries']});
      await queryClient.invalidateQueries({queryKey: ['messages']});
      await queryClient.invalidateQueries({queryKey: ['channels']});
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Unable to update inquiry status');
    }
  };

  const selectedInquiry = inquiries.find((i) => i.citizenId === selectedCitizenId);

  const sidebarContent = (
    <div className="flex h-full bg-[#F8FAFC]">
      {/* Discord-Inspired Server / Department Rail */}
      <div className="flex w-[68px] shrink-0 flex-col items-center border-r border-slate-200 bg-[#F1F5F9] py-3">
        <button
          type="button"
          onClick={() =>
            void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
          }
          title={branding?.appName || 'General Lobby'}
          className="mb-3 flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-emerald-500"
        >
          {branding?.logoUrl ? (
            <img
              src={branding.logoUrl}
              alt={branding.appName}
              className="h-full w-full object-cover"
            />
          ) : (
            <ShieldCheck className="h-5 w-5 text-emerald-700" />
          )}
        </button>

        <div className="mb-3 h-px w-8 bg-slate-200" />

        <div className="flex flex-1 flex-col items-center gap-2.5 overflow-y-auto px-2 py-1">
          {channels.map((ch) => {
            const isActive = activeChannel?.slug === ch.slug;
            return (
              <button
                key={ch.id}
                type="button"
                title={ch.name}
                onClick={() =>
                  void navigate({to: '/channels/$channelId', params: {channelId: ch.slug}})
                }
                className={`relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border text-[11px] font-bold transition ${
                  isActive
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 shadow-xs'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {ch.logoUrl && !ch.isGeneral ? (
                  <img
                    src={ch.logoUrl}
                    alt={ch.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  ch.shortCode
                )}
                {ch.openInquiries > 0 && user.role !== 'citizen' && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 font-mono text-[10px] font-bold text-white">
                    {ch.openInquiries}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-2 flex flex-col items-center gap-2 border-t border-slate-200 pt-3">
          {user.role === 'admin' && (
            <button
              type="button"
              title="Admin Communications Monitor"
              onClick={() => void navigate({to: '/admin'})}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 transition hover:bg-emerald-100"
            >
              <Shield className="h-4 w-4" />
            </button>
          )}
          {(user.role === 'department' || user.role === 'admin') && (
            <button
              type="button"
              title="Department Desk Settings"
              onClick={() =>
                void navigate({
                  to: '/department-settings',
                  search:
                    activeChannel && !activeChannel.isGeneral
                      ? {dept: activeChannel.slug}
                      : undefined,
                })
              }
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
            >
              <Building2 className="h-4 w-4" />
            </button>
          )}
          <PWAInstallButton compact />
          <button
            type="button"
            title="Account & Notification Settings"
            onClick={() => void navigate({to: '/settings'})}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Sign Out"
            onClick={() => {
              logout();
              void navigate({to: '/login'});
            }}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Channel List Sidebar */}
      <div className="flex w-64 flex-1 flex-col border-r border-slate-200 bg-[#F8FAFC]">
        <div className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4">
          <div className="min-w-0">
            <div className="truncate font-display text-sm font-bold text-slate-900">
              {branding?.appName || 'Huduma Centre'}
            </div>
            <div className="truncate text-[11px] text-slate-500">
              {user.role === 'admin'
                ? 'Administrator'
                : user.role === 'department'
                  ? 'Department Officer'
                  : 'Citizen Account'}
            </div>
          </div>
          {user.role === 'admin' && (
            <button
              type="button"
              onClick={() => void navigate({to: '/admin'})}
              className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap shrink-0"
            >
              Monitor
            </button>
          )}
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4">
          {generalChannel && (
            <div>
              <div className="mb-1.5 px-2 text-[11px] font-semibold text-slate-500">
                Public Reception
              </div>
              <button
                type="button"
                onClick={() =>
                  void navigate({
                    to: '/channels/$channelId',
                    params: {channelId: generalChannel.slug},
                  })
                }
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm transition ${
                  activeChannel?.slug === generalChannel.slug
                    ? 'bg-white font-semibold text-slate-900 shadow-xs ring-1 ring-slate-200'
                    : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Hash className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span className="truncate">general</span>
                </span>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {generalChannel.messageCount}
                </span>
              </button>
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between px-2 text-[11px] font-semibold text-slate-500">
              <span>
                {user.role === 'department'
                  ? 'Assigned Department'
                  : 'Department Rooms'}
              </span>
              <Lock className="h-3 w-3 text-slate-400" />
            </div>

            {departmentChannels.length === 0 ? (
              <p className="px-2 text-xs text-slate-500">
                No department rooms registered yet.
              </p>
            ) : (
              <div className="space-y-0.5">
                {departmentChannels.map((ch) => {
                  const isActive = activeChannel?.slug === ch.slug;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() =>
                        void navigate({
                          to: '/channels/$channelId',
                          params: {channelId: ch.slug},
                        })
                      }
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm transition ${
                        isActive
                          ? 'bg-white font-semibold text-slate-900 shadow-xs ring-1 ring-slate-200'
                          : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {ch.logoUrl ? (
                          <img
                            src={ch.logoUrl}
                            alt={ch.name}
                            className="h-5 w-5 rounded border border-slate-200 object-cover shrink-0"
                          />
                        ) : (
                          <span style={{color: ch.accentColor}} className="shrink-0">
                            <DepartmentIcon name={ch.iconName} className="h-4 w-4" />
                          </span>
                        )}
                        <span className="truncate">{ch.name}</span>
                      </span>
                      {user.role !== 'citizen' && ch.openInquiries > 0 ? (
                        <span className="ml-2 font-mono text-[11px] font-semibold text-emerald-700 tabular-nums">
                          {ch.openInquiries}
                        </span>
                      ) : ch.messageCount > 0 ? (
                        <span className="ml-2 font-mono text-[11px] text-slate-400 tabular-nums">
                          {ch.messageCount}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}

            {user.role === 'department' && (
              <p className="mt-3 px-2 text-[11px] leading-relaxed text-slate-500">
                Your view is scoped to General Lobby and your department desk.
              </p>
            )}
          </div>
        </div>

        {/* User Footer Dock */}
        <div className="border-t border-slate-200 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                style={{backgroundColor: user.avatarColor}}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
              >
                {user.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-slate-900">
                  {user.name}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      wsConnected ? 'bg-emerald-600' : 'bg-slate-400'
                    }`}
                  />
                  <span className="truncate">
                    {wsConnected ? 'Connected' : isOnline ? 'Connecting' : 'Offline'}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                pushActive
                  ? void navigate({to: '/settings'})
                  : void handleEnablePushQuick()
              }
              title={
                pushActive ? 'Push notifications active' : 'Enable Web Push notifications'
              }
              className={`rounded-lg p-2 transition ${
                pushActive
                  ? 'text-emerald-700 hover:bg-slate-100'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-amber-600'
              }`}
            >
              <Bell className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#F8FAFC] text-slate-900">
      <OfflineBanner />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Sidebar */}
        <aside className="hidden h-full shrink-0 lg:flex">{sidebarContent}</aside>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileDrawerOpen && (
            <div className="fixed inset-0 z-40 flex lg:hidden">
              <motion.div
                initial={{opacity: 0}}
                animate={{opacity: 1}}
                exit={{opacity: 0}}
                onClick={() => setMobileDrawerOpen(false)}
                className="fixed inset-0 bg-slate-900/35 backdrop-blur-xs"
              />
              <motion.aside
                initial={{x: -320}}
                animate={{x: 0}}
                exit={{x: -320}}
                transition={{type: 'spring', damping: 28, stiffness: 280}}
                className="relative z-10 flex h-full max-w-[88vw]"
              >
                {sidebarContent}
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main Chat Viewport */}
        <main className="flex min-w-0 flex-1 flex-col bg-white">
          <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden"
                aria-label="Open channels"
              >
                <Menu className="h-5 w-5" />
              </button>

              {activeChannel && (
                <div className="flex min-w-0 items-center gap-2.5">
                  {activeChannel.logoUrl && !activeChannel.isGeneral ? (
                    <img
                      src={activeChannel.logoUrl}
                      alt={activeChannel.name}
                      className="h-7 w-7 rounded-md border border-slate-200 object-cover shrink-0"
                    />
                  ) : (
                    <span style={{color: activeChannel.accentColor}} className="shrink-0">
                      <DepartmentIcon name={activeChannel.iconName} className="h-5 w-5" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h1 className="truncate font-display text-sm font-bold text-slate-900 sm:text-base">
                        {activeChannel.name}
                      </h1>
                      {!activeChannel.isGeneral && (
                        <span className="hidden text-xs text-slate-500 sm:inline">
                          · Private Desk
                          {activeChannel.counterNumber
                            ? ` · Counter ${activeChannel.counterNumber.replace(/^counter\s+/i, '')}`
                            : ''}
                          {activeChannel.floorWing ? ` · ${activeChannel.floorWing}` : ''}
                          {activeChannel.officeLocation
                            ? ` · ${activeChannel.officeLocation}`
                            : ''}
                        </span>
                      )}
                    </div>
                    <p className="hidden truncate text-xs text-slate-500 md:block">
                      {activeChannel.description}
                      {activeChannel.serviceHours ? ` · Hours: ${activeChannel.serviceHours}` : ''}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {!activeChannel?.isGeneral &&
                activeChannel &&
                (user.role === 'admin' ||
                  (user.role === 'department' && user.departmentId === activeChannel.id)) && (
                  <button
                    type="button"
                    onClick={() =>
                      void navigate({
                        to: '/department-settings',
                        search: {dept: activeChannel.slug},
                      })
                    }
                    className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 md:inline-flex whitespace-nowrap shrink-0"
                  >
                    <Building2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Desk Settings</span>
                  </button>
                )}

              <div className="relative hidden sm:block">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search messages..."
                  className="w-44 rounded-lg border border-slate-200 bg-[#F8FAFC] py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none md:w-52"
                />
              </div>

              <div className="flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap">
                <Users className="h-3.5 w-3.5 text-emerald-600" />
                <span className="font-mono tabular-nums">
                  {onlineUserIds.length || (wsConnected ? 1 : 0)}
                </span>
                <span className="hidden md:inline">online</span>
              </div>
            </div>
          </header>

          {/* Inquiry Thread Switcher for Department Officers / Admins */}
          {canManageInquiries && activeChannel && (
            <div className="border-b border-slate-200 bg-[#F8FAFC] px-4 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedCitizenId(null)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition whitespace-nowrap ${
                      selectedCitizenId === null
                        ? 'bg-emerald-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    All Inquiries ({inquiries.length})
                  </button>
                  {inquiries.map((inq) => {
                    const citizenTyping = typingCitizenIds.has(inq.citizenId);
                    return (
                      <button
                        key={inq.citizenId}
                        type="button"
                        onClick={() => setSelectedCitizenId(inq.citizenId)}
                        className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition whitespace-nowrap ${
                          selectedCitizenId === inq.citizenId
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span>{inq.citizenName}</span>
                        <span className="opacity-80">
                          {citizenTyping
                            ? '· typing...'
                            : `· ${inq.status === 'resolved' ? 'Resolved' : 'Open'}`}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedInquiry && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleUpdateInquiryStatus(
                        selectedInquiry.status === 'resolved' ? 'open' : 'resolved',
                      )
                    }
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                      selectedInquiry.status === 'resolved'
                        ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                  >
                    {selectedInquiry.status === 'resolved' ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Reopen Inquiry</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Mark Resolved</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {selectedInquiry && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  <span className="font-semibold text-slate-900">
                    {selectedInquiry.citizenName}
                  </span>
                  {selectedInquiry.citizenPhone && (
                    <span>Phone: {selectedInquiry.citizenPhone}</span>
                  )}
                  {selectedInquiry.citizenNationalId && (
                    <span>· ID: {selectedInquiry.citizenNationalId}</span>
                  )}
                  {selectedInquiry.citizenLocation && (
                    <span>· {selectedInquiry.citizenLocation}</span>
                  )}
                  {selectedInquiry.citizenEmail && (
                    <span>· {selectedInquiry.citizenEmail}</span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Message Feed */}
          <div className="flex-1 space-y-1 overflow-y-auto px-4 py-5 sm:px-6">
            {loadingMessages ? (
              <div className="space-y-4 py-4">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="flex animate-pulse gap-3">
                    <div className="h-10 w-10 rounded-full bg-slate-200" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-40 rounded bg-slate-200" />
                      <div className="h-4 w-3/4 rounded bg-slate-100" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredMessages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-[#F8FAFC] text-emerald-600">
                  {activeChannel?.logoUrl && !activeChannel.isGeneral ? (
                    <img
                      src={activeChannel.logoUrl}
                      alt={activeChannel.name}
                      className="h-full w-full rounded-2xl object-cover"
                    />
                  ) : activeChannel ? (
                    <DepartmentIcon name={activeChannel.iconName} className="h-7 w-7" />
                  ) : (
                    <Hash className="h-7 w-7" />
                  )}
                </div>
                <h2 className="mt-4 font-display text-lg font-bold text-slate-900">
                  {activeChannel?.isGeneral
                    ? 'General Lobby'
                    : `Private Desk: ${activeChannel?.name}`}
                </h2>
                <p className="mt-1.5 max-w-md text-sm text-slate-500">
                  {activeChannel?.isGeneral
                    ? 'Messages posted in #general are visible to all registered citizens, department officers, and administrators.'
                    : user.role === 'citizen'
                      ? 'Your messages here are private between you and this department. Attach documents, images, or voice notes anytime.'
                      : 'No citizen inquiries in this room yet.'}
                </p>
                {activeChannel &&
                  !activeChannel.isGeneral &&
                  (activeChannel.counterNumber ||
                    activeChannel.officeLocation ||
                    activeChannel.serviceHours) && (
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                      {(activeChannel.counterNumber || activeChannel.officeLocation) && (
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                          <span>
                            {activeChannel.counterNumber
                              ? `Counter ${activeChannel.counterNumber.replace(/^counter\s+/i, '')}`
                              : ''}
                            {activeChannel.floorWing ? ` · ${activeChannel.floorWing}` : ''}
                            {activeChannel.officeLocation
                              ? ` · ${activeChannel.officeLocation}`
                              : ''}
                          </span>
                        </span>
                      )}
                      {activeChannel.serviceHours && (
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-emerald-600" />
                          <span>{activeChannel.serviceHours}</span>
                        </span>
                      )}
                    </div>
                  )}
              </div>
            ) : (
              filteredMessages.map((msg) => {
                const isOwn = msg.senderId === user.id;
                return (
                  <motion.div
                    key={msg.clientTempId || msg.id}
                    initial={{opacity: 0, y: 6}}
                    animate={{opacity: 1, y: 0}}
                    transition={{duration: 0.16}}
                    className="group relative flex gap-3.5 rounded-xl px-2.5 py-2 transition hover:bg-slate-50"
                  >
                    <div
                      style={{backgroundColor: msg.senderAvatarColor}}
                      className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                    >
                      {msg.senderName.slice(0, 2).toUpperCase()}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-slate-900">
                          {msg.senderName}
                        </span>
                        <span className="text-xs text-slate-500">
                          {roleLabel(msg.senderRole)}
                        </span>
                        {msg.citizenName && !activeChannel?.isGeneral && user.role !== 'citizen' && (
                          <span className="text-xs font-medium text-emerald-700">
                            · Inquiry: {msg.citizenName}
                          </span>
                        )}
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {formatTime(msg.createdAt)}
                        </span>
                        {msg.pendingOffline && (
                          <span className="text-xs font-medium text-amber-700">
                            · Queued offline
                          </span>
                        )}
                        {msg.status === 'resolved' && !activeChannel?.isGeneral && (
                          <span className="text-xs font-medium text-emerald-700">
                            · Resolved
                          </span>
                        )}
                      </div>

                      {msg.content && (
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">
                          {msg.content}
                        </p>
                      )}

                      {msg.attachmentUrl && msg.attachmentType === 'image' && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: msg.attachmentUrl!,
                              name: msg.attachmentName || 'Attachment',
                            })
                          }
                          className="mt-2 block overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                        >
                          <img
                            src={msg.attachmentUrl}
                            alt={msg.attachmentName || 'Image attachment'}
                            referrerPolicy="no-referrer"
                            className="max-h-72 max-w-full object-contain"
                          />
                        </button>
                      )}

                      {msg.attachmentUrl && msg.attachmentType === 'audio' && (
                        <div className="mt-2 max-w-sm rounded-xl border border-slate-200 bg-[#F8FAFC] p-2.5">
                          <div className="mb-1 text-xs text-slate-500">
                            Voice / Audio · {msg.attachmentName}
                          </div>
                          <audio controls src={msg.attachmentUrl} className="h-9 w-full" />
                        </div>
                      )}

                      {msg.attachmentUrl && msg.attachmentType === 'document' && (
                        <a
                          href={msg.attachmentUrl}
                          download={msg.attachmentName || 'document'}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-slate-800 transition hover:border-emerald-400"
                        >
                          <FileText className="h-5 w-5 shrink-0 text-emerald-600" />
                          <div className="min-w-0">
                            <div className="truncate font-medium">
                              {msg.attachmentName || 'Document'}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                              {formatBytes(msg.attachmentSize)} · Click to open
                            </div>
                          </div>
                        </a>
                      )}

                      {!msg.attachmentUrl && msg.attachmentName && (
                        <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
                          <Paperclip className="h-3.5 w-3.5" />
                          <span>{msg.attachmentName} (pending upload)</span>
                        </div>
                      )}

                      {msg.reactions.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {msg.reactions.map((rx) => {
                            const reacted = rx.userIds.includes(user.id);
                            return (
                              <button
                                key={rx.emoji}
                                type="button"
                                onClick={() => void handleToggleReaction(msg.id, rx.emoji)}
                                className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition ${
                                  reacted
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                                }`}
                              >
                                <span>{rx.emoji}</span>
                                <span className="font-mono text-[11px] tabular-nums">
                                  {rx.count}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {msg.id > 0 && (
                      <div className="absolute -top-3 right-3 hidden items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-1 shadow-sm group-hover:flex">
                        {QUICK_REACTIONS.slice(0, 3).map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => void handleToggleReaction(msg.id, em)}
                            className="rounded px-1.5 py-0.5 text-sm hover:bg-slate-100"
                          >
                            {em}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            setReactionTargetMsgId(
                              reactionTargetMsgId === msg.id ? null : msg.id,
                            )
                          }
                          title="Add reaction"
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Smile className="h-3.5 w-3.5" />
                        </button>
                        {canManageInquiries &&
                          msg.citizenId &&
                          selectedCitizenId !== msg.citizenId && (
                            <button
                              type="button"
                              onClick={() => setSelectedCitizenId(msg.citizenId)}
                              className="rounded px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50"
                            >
                              Reply
                            </button>
                          )}
                        {(user.role === 'admin' || isOwn) && user.role === 'admin' && (
                          <button
                            type="button"
                            title="Delete message"
                            onClick={async () => {
                              await api.deleteMessage(msg.id);
                              await queryClient.invalidateQueries({queryKey: ['messages']});
                            }}
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}

                    {reactionTargetMsgId === msg.id && (
                      <div className="absolute right-4 top-6 z-30">
                        <EmojiPicker
                          onSelect={(em) => void handleToggleReaction(msg.id, em)}
                          onClose={() => setReactionTargetMsgId(null)}
                        />
                      </div>
                    )}
                  </motion.div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="flex h-7 items-center px-6">
            <AnimatePresence mode="wait">
              {activeTyping.length > 0 && (
                <motion.div
                  key={activeTyping.map((t) => t.userId).join('-')}
                  initial={{opacity: 0, y: 3}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -3}}
                  transition={{duration: 0.14}}
                  className="flex items-center gap-2 text-xs text-slate-600"
                >
                  <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                    {[0, 1, 2].map((dot) => (
                      <motion.span
                        key={dot}
                        animate={{y: [0, -3, 0], opacity: [0.45, 1, 0.45]}}
                        transition={{
                          duration: 0.9,
                          repeat: Infinity,
                          delay: dot * 0.16,
                        }}
                        className="h-1.5 w-1.5 rounded-full bg-emerald-600"
                      />
                    ))}
                  </span>
                  <span className="truncate">
                    {activeTyping
                      .map((t) => {
                        const rLabel =
                          t.userRole === 'department'
                            ? 'Department Agent'
                            : t.userRole === 'admin'
                              ? 'Administrator'
                              : 'Citizen';
                        return `${t.userName} (${rLabel})`;
                      })
                      .join(', ')}{' '}
                    {activeTyping.length === 1 ? 'is' : 'are'} typing...
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Message Composer */}
          <div className="shrink-0 px-4 pb-4 pt-1 sm:px-6">
            {sendError && (
              <div className="mb-2 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                <span>{sendError}</span>
                <button
                  type="button"
                  onClick={() => setSendError(null)}
                  className="text-red-600 hover:text-red-900"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {attachedFile && (
              <div className="mb-2 flex items-center justify-between rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs text-slate-700">
                <div className="flex items-center gap-2 truncate">
                  <Paperclip className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span className="truncate font-medium">{attachedFile.name}</span>
                  <span className="font-mono text-slate-500 tabular-nums">
                    ({formatBytes(attachedFile.size)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedFile(null)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="relative flex items-end gap-2 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-2 focus-within:border-emerald-500 focus-within:bg-white">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,audio/*,.pdf,.doc,.docx,.txt,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setAttachedFile(f);
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Attach image, PDF, audio, or document"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-200/70 hover:text-emerald-700"
              >
                <Paperclip className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={() => void handleToggleVoiceRecord()}
                title={recording ? 'Stop recording voice note' : 'Record voice note'}
                className={`flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2.5 transition ${
                  recording
                    ? 'bg-red-100 text-red-700'
                    : 'text-slate-500 hover:bg-slate-200/70 hover:text-emerald-700'
                }`}
              >
                {recording ? (
                  <>
                    <Square className="h-4 w-4 fill-current" />
                    <span className="font-mono text-xs tabular-nums">{recordingSeconds}s</span>
                  </>
                ) : (
                  <Mic className="h-5 w-5" />
                )}
              </button>

              <textarea
                rows={1}
                value={draft}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraft(val);
                  if (activeChannel) {
                    const targetCid =
                      user.role === 'citizen' ? user.id : selectedCitizenId;
                    if (val.trim().length > 0) {
                      sendTyping(activeChannel.id, activeChannel.isGeneral, targetCid);
                    } else {
                      stopTyping(activeChannel.id, activeChannel.isGeneral, targetCid);
                    }
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendMessage();
                  }
                }}
                placeholder={
                  activeChannel?.isGeneral
                    ? 'Message #general...'
                    : canManageInquiries && !selectedCitizenId
                      ? 'Select a citizen inquiry above to reply privately...'
                      : `Message ${activeChannel?.name || 'department'} privately...`
                }
                className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent py-2 text-sm text-slate-900 placeholder-slate-400 focus:outline-none"
              />

              <button
                type="button"
                onClick={() => setShowComposerEmoji((v) => !v)}
                title="Insert emoji"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-200/70 hover:text-amber-600"
              >
                <Smile className="h-5 w-5" />
              </button>

              <button
                type="button"
                disabled={sending || (!draft.trim() && !attachedFile)}
                onClick={() => void handleSendMessage()}
                title="Send message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>

              <AnimatePresence>
                {showComposerEmoji && (
                  <div className="absolute right-0 bottom-14 z-30">
                    <EmojiPicker
                      onSelect={(em) => setDraft((prev) => `${prev}${em}`)}
                      onClose={() => setShowComposerEmoji(false)}
                    />
                  </div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </main>
      </div>

      {/* Lightbox Modal for Image Attachments */}
      <AnimatePresence>
        {lightboxImage && (
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl"
            >
              <div className="mb-2 flex items-center justify-between px-2">
                <span className="truncate text-xs font-medium text-slate-700">
                  {lightboxImage.name}
                </span>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <img
                src={lightboxImage.url}
                alt={lightboxImage.name}
                referrerPolicy="no-referrer"
                className="max-h-[78vh] w-auto rounded-lg object-contain"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
