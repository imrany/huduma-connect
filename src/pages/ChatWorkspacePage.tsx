import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useParams} from '@tanstack/react-router';
import {
  ArrowLeft,
  AtSign,
  Bell,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  CornerUpLeft,
  ExternalLink,
  FileText,
  Film,
  Hash,
  Image as ImageIcon,
  Info,
  Lock,
  LogOut,
  MapPin,
  Menu,
  Mic,
  MoreHorizontal,
  Paperclip,
  Plus,
  QrCode,
  Reply,
  RotateCcw,
  Search,
  Send,
  Settings,
  Shield,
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
import {HudumaLogo, HudumaWordmark} from '../components/HudumaLogo.tsx';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {PWAInstallButton} from '../components/PWAInstallButton.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '../components/ui/dropdown-menu.tsx';
import {Input} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  type AppBranding,
  type AvailableDepartment,
  type ChatParticipant,
} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';
import {FAST_TRANSITION, SPRING_SNAPPY} from '../lib/motion.ts';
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
  if (role === 'manager') return 'Manager (Read-Only)';
  if (role === 'department') return 'Dept Officer';
  return 'Citizen';
}

function attachmentSummaryLabel(
  attachmentType?: string | null,
  attachmentName?: string | null,
): string {
  if (attachmentType === 'image') return `Photo: ${attachmentName || 'image'}`;
  if (attachmentType === 'video') return `Video: ${attachmentName || 'video'}`;
  if (attachmentType === 'audio') return `Voice note: ${attachmentName || 'audio'}`;
  return `Attachment: ${attachmentName || 'file'}`;
}

function renderMessageTextWithMentions(
  text: string,
  participantNames: string[],
): React.ReactNode {
  if (!text) return null;
  const escapedNames = participantNames
    .map((n) => n.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  const pattern =
    escapedNames.length > 0
      ? new RegExp(`(@(?:${escapedNames.join('|')}|[A-Za-z0-9_.-]+))`, 'g')
      : /(@[A-Za-z0-9_.-]+)/g;

  const parts = text.split(pattern);
  return parts.map((part, idx) => {
    // split() with a capture group puts matches at odd positions. A match that directly
    // follows a letter or digit is part of something else, such as an email address.
    if (idx % 2 === 1 && !/[A-Za-z0-9_]$/.test(parts[idx - 1] || '')) {
      return (
        <span
          key={`${idx}-${part}`}
          className="rounded bg-red-50 px-1 py-0.5 font-semibold text-red-600"
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

/** True when a send failed because the server couldn't be reached, so retrying makes sense. */
function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  return err instanceof Error && /network|failed to fetch|load failed|timed? ?out/i.test(err.message);
}

export const ChatWorkspacePage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {channelId: routeSlug} = useParams({from: '/channels/$channelId'});
  const {
    user,
    isAuthLoading,
    isOnline,
    wsConnected,
    onlineUserIds,
    typingUsers,
    logout,
    sendTyping,
    stopTyping,
    refreshOutboxCount,
  } = useHuduma();
  const toast = useToast();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [selectedCitizenId, setSelectedCitizenId] = useState<number | null>(null);
  const [clientListSearch, setClientListSearch] = useState('');
  const [clientStatusFilter, setClientStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [showDiscoverDepts, setShowDiscoverDepts] = useState(false);
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [togglingDeptSlug, setTogglingDeptSlug] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [showComposerEmoji, setShowComposerEmoji] = useState(false);
  const [reactionTargetMsgId, setReactionTargetMsgId] = useState<number | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{url: string; name: string} | null>(
    null,
  );
  const [replyToMessage, setReplyToMessage] = useState<ChatMessage | null>(null);
  const [selectedRecipient, setSelectedRecipient] = useState<ChatParticipant | null>(null);
  const [mentionTrigger, setMentionTrigger] = useState<{
    startIndex: number;
    endIndex: number;
    query: string;
  } | null>(null);
  const [mentionHighlightIdx, setMentionHighlightIdx] = useState(0);
  const [highlightedMsgId, setHighlightedMsgId] = useState<number | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    msg: ChatMessage;
    mode: 'media' | 'message' | 'moderate';
  } | null>(null);
  const [actionsMsgId, setActionsMsgId] = useState<number | null>(null);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [deletingTarget, setDeletingTarget] = useState(false);

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [pushActive, setPushActive] = useState(false);

  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const recordStartingRef = useRef(false);

  // Lets async work check that the user is still in the conversation it started in.
  const conversationKey = `${routeSlug}:${selectedCitizenId}`;
  const conversationKeyRef = useRef(conversationKey);
  conversationKeyRef.current = conversationKey;

  const clearRecordTimer = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  };

  /** Stops the microphone and throws the audio away. */
  const cancelRecording = () => {
    clearRecordTimer();
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = () => recorder.stream.getTracks().forEach((t) => t.stop());
      recorder.stop();
    }
    setRecording(false);
    setRecordingSeconds(0);
  };

  /** Anything half-written belongs to one conversation and must not follow the user. */
  const resetComposer = () => {
    setDraft('');
    setAttachedFile(null);
    cancelRecording();
    setShowComposerEmoji(false);
  };

  const resetConversationUi = () => {
    setSearchQuery('');
    setSendError(null);
    setReplyToMessage(null);
    setSelectedRecipient(null);
    setMentionTrigger(null);
    setReactionTargetMsgId(null);
    setActionsMsgId(null);
  };

  const selectCitizen = (citizenId: number | null) => {
    if (citizenId === selectedCitizenId) return;
    // Text typed in the overview has no recipient yet, so it can carry into a thread.
    if (selectedCitizenId !== null) resetComposer();
    resetConversationUi();
    setSelectedCitizenId(citizenId);
  };

  const openChannel = (slug: string) => {
    setMobileDrawerOpen(false);
    void navigate({to: '/channels/$channelId', params: {channelId: slug}});
  };

  const openDiscover = () => {
    setMobileDrawerOpen(false);
    setDiscoverQuery('');
    setShowDiscoverDepts(true);
  };

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    void isPushSubscribed().then(setPushActive);
  }, [user, isAuthLoading, navigate]);

  useEffect(() => {
    resetComposer();
    resetConversationUi();
    setSelectedCitizenId(null);
    setClientListSearch('');
    setMobileDrawerOpen(false);
    setMobileSearchOpen(false);
  }, [routeSlug]);

  // Never leave the microphone running after the page closes.
  useEffect(() => cancelRecording, []);

  const {data: channelsData} = useQuery({
    queryKey: ['channels', user?.id],
    enabled: Boolean(user),
    networkMode: 'always', // falls back to the local cache when offline
    queryFn: async () => {
      if (!user) {
        return {
          channels: [] as CachedChannel[],
          availableDepartments: [] as AvailableDepartment[],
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
          return {
            channels: cached,
            availableDepartments: [] as AvailableDepartment[],
            branding: undefined,
            onlineUserIds: [],
          };
        }
        throw err;
      }
    },
  });

  const channels = channelsData?.channels || [];
  const availableDepartments = channelsData?.availableDepartments || [];
  const branding = channelsData?.branding;
  const activeChannel = useMemo(
    () => channels.find((c) => c.slug === routeSlug) || channels[0] || null,
    [channels, routeSlug],
  );

  const isReadOnlyManager = user?.role === 'manager';
  const isAdminOrManager = user?.role === 'admin' || user?.role === 'manager';
  const isDeptBlocked = Boolean(activeChannel && !activeChannel.isGeneral && activeChannel.isBlocked);

  const canManageInquiries = Boolean(
    user &&
      activeChannel &&
      !activeChannel.isGeneral &&
      (user.role === 'admin' || user.role === 'manager' || user.role === 'department'),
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

  const filteredInquiries = useMemo(() => {
    const q = clientListSearch.trim().toLowerCase();
    return inquiries.filter((inq) => {
      if (clientStatusFilter !== 'all' && inq.status !== clientStatusFilter) {
        return false;
      }
      if (!q) return true;
      return [
        inq.citizenName,
        inq.citizenPhone,
        inq.citizenNationalId,
        inq.citizenEmail,
        inq.lastMessage,
      ].some((value) => value?.toLowerCase().includes(q));
    });
  }, [inquiries, clientListSearch, clientStatusFilter]);

  const {data: participantsData} = useQuery({
    queryKey: ['participants', activeChannel?.slug, selectedCitizenId, user?.id],
    enabled: Boolean(user && activeChannel && isOnline),
    queryFn: async () => {
      if (!activeChannel) return {participants: [] as ChatParticipant[]};
      return api.getChannelParticipants(activeChannel.slug, selectedCitizenId);
    },
  });

  const channelParticipants = participantsData?.participants || [];
  const participantNames = useMemo(
    () => channelParticipants.map((p) => p.name),
    [channelParticipants],
  );

  const filteredMentions = useMemo(() => {
    if (!mentionTrigger) return [];
    const q = mentionTrigger.query.trim().toLowerCase();
    return channelParticipants.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        roleLabel(p.role).toLowerCase().includes(q)
      );
    });
  }, [mentionTrigger, channelParticipants]);

  useEffect(() => {
    setMentionHighlightIdx(0);
  }, [mentionTrigger?.query]);

  const {data: messagesData, isLoading: loadingMessages} = useQuery({
    queryKey: ['messages', activeChannel?.slug, selectedCitizenId, user?.id],
    enabled: Boolean(user && activeChannel),
    networkMode: 'always', // shows cached and queued messages when offline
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
          recipientId: item.recipientId ?? null,
          citizenId: item.citizenId,
          replyToMessageId: item.replyToMessageId ?? null,
          replyTo: item.replyToPreview ?? null,
          content: item.content,
          attachmentUrl: null,
          attachmentName: item.fileName || null,
          attachmentType: item.fileType?.startsWith('image/')
            ? 'image'
            : item.fileType?.startsWith('video/')
              ? 'video'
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

  const lastMessage = allMessages[allMessages.length - 1];
  const lastMessageKey = lastMessage?.clientTempId || lastMessage?.id;

  useEffect(() => {
    stickToBottomRef.current = true;
  }, [activeChannel?.slug, selectedCitizenId]);

  // Follow new messages, but don't pull someone away from older ones they are reading.
  useEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    if (!stickToBottomRef.current && lastMessage?.senderId !== user?.id) return;
    feed.scrollTo({top: feed.scrollHeight, behavior: 'smooth'});
  }, [lastMessageKey, loadingMessages, activeChannel?.slug, selectedCitizenId]);

  // Grow the composer with its text.
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    // An empty box stays one line; a long placeholder must not stretch it.
    el.style.height = '';
    if (draft) el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [draft]);

  if (isAuthLoading || !user) return null;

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
      toast.success('Web Push alerts enabled on this device.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to enable push notifications';
      setSendError(msg);
      toast.error(msg);
    }
  };

  const handleToggleVoiceRecord = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      clearRecordTimer();
      return;
    }
    if (recordStartingRef.current) return;
    recordStartingRef.current = true;
    const startedIn = conversationKeyRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      if (conversationKeyRef.current !== startedIn) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime =
        typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
          ? preferredTypes.find((t) => MediaRecorder.isTypeSupported(t))
          : undefined;
      const recorder = chosenMime
        ? new MediaRecorder(stream, {mimeType: chosenMime})
        : new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = recorder.mimeType || chosenMime || 'audio/webm';
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(audioChunksRef.current, {type: mime});
        const file = new File([blob], `voice-note-${Date.now()}.${ext}`, {
          type: mime,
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
      const msg = 'Microphone permission is needed to record voice notes.';
      setSendError(msg);
      toast.error(msg);
    } finally {
      recordStartingRef.current = false;
    }
  };

  const detectMentionTrigger = (text: string, caretIndex: number | null) => {
    const pos = typeof caretIndex === 'number' ? caretIndex : text.length;
    const beforeCaret = text.slice(0, pos);
    const match = beforeCaret.match(/(?:^|\s)@([^\s@]*)$/);
    if (!match) {
      setMentionTrigger(null);
      return;
    }
    const atOffset = beforeCaret.lastIndexOf('@');
    setMentionTrigger({
      startIndex: atOffset,
      endIndex: pos,
      query: match[1] || '',
    });
  };

  const handleSelectMention = (participant: ChatParticipant) => {
    const insertText = `@${participant.name} `;
    let nextDraft = draft;
    if (mentionTrigger) {
      nextDraft =
        draft.slice(0, mentionTrigger.startIndex) +
        insertText +
        draft.slice(mentionTrigger.endIndex);
    } else {
      const spacer = draft && !draft.endsWith(' ') ? ' ' : '';
      nextDraft = `${draft}${spacer}${insertText}`;
    }

    setDraft(nextDraft);
    setSelectedRecipient(participant);
    setMentionTrigger(null);

    if (
      canManageInquiries &&
      selectedCitizenId === null &&
      participant.role === 'citizen'
    ) {
      setSelectedCitizenId(participant.id);
    }

    window.setTimeout(() => {
      composerRef.current?.focus();
    }, 0);
  };

  const handleStartReply = (msg: ChatMessage) => {
    if (isReadOnlyManager || isDeptBlocked) return;
    setReplyToMessage(msg);
    if (
      canManageInquiries &&
      msg.citizenId &&
      selectedCitizenId !== msg.citizenId
    ) {
      setSelectedCitizenId(msg.citizenId);
    }
    window.setTimeout(() => {
      composerRef.current?.focus();
    }, 0);
  };

  const scrollToMessage = (messageId: number) => {
    const el = document.getElementById(`msg-${messageId}`);
    if (!el) return;
    el.scrollIntoView({behavior: 'smooth', block: 'center'});
    setHighlightedMsgId(messageId);
    window.setTimeout(() => {
      setHighlightedMsgId((cur) => (cur === messageId ? null : cur));
    }, 1800);
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm || deletingTarget) return;
    setDeletingTarget(true);
    setSendError(null);
    try {
      if (deleteConfirm.mode === 'media') {
        await api.deleteMessageMedia(deleteConfirm.msg.id);
        toast.info('Uploaded media deleted.');
      } else if (deleteConfirm.mode === 'moderate') {
        await api.deleteMessage(deleteConfirm.msg.id);
        toast.info('Message removed.');
      } else {
        await api.deleteMyMessage(deleteConfirm.msg.id);
        toast.info('Message deleted.');
      }
      await queryClient.invalidateQueries({queryKey: ['messages']});
      await queryClient.invalidateQueries({queryKey: ['channels']});
      setDeleteConfirm(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to delete item';
      setSendError(msg);
      toast.error(msg);
    } finally {
      setDeletingTarget(false);
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeChannel || isReadOnlyManager || isDeptBlocked) return;

    const text = draft.trim();
    if (!text && !attachedFile) return;

    if (
      !activeChannel.isGeneral &&
      (user.role === 'department' || user.role === 'admin') &&
      !selectedCitizenId
    ) {
      const msg =
        'Select a citizen inquiry thread on the left or @mention a citizen before sending a private reply.';
      setSendError(msg);
      toast.warning(msg);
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

    const replyIdToSend =
      replyToMessage && replyToMessage.id > 0 ? replyToMessage.id : null;
    const replyPreviewToSave = replyToMessage
      ? {
          id: replyToMessage.id,
          senderId: replyToMessage.senderId,
          senderName: replyToMessage.senderName,
          senderRole: replyToMessage.senderRole,
          content: replyToMessage.content,
          attachmentName: replyToMessage.attachmentName,
          attachmentType: replyToMessage.attachmentType,
        }
      : null;

    // A mention only counts if it is still in the text.
    const mentionedRecipient =
      selectedRecipient && text.includes(`@${selectedRecipient.name}`) ? selectedRecipient : null;
    const recipientIdToSend =
      mentionedRecipient?.id ??
      (replyToMessage && replyToMessage.senderId !== user.id
        ? replyToMessage.senderId
        : null);

    const fileToSend = attachedFile;
    const replyToRestore = replyToMessage;
    const recipientToRestore = selectedRecipient;
    const sentFrom = conversationKeyRef.current;
    setDraft('');
    setAttachedFile(null);
    setReplyToMessage(null);
    setSelectedRecipient(null);
    setMentionTrigger(null);
    setShowComposerEmoji(false);
    stopTyping(activeChannel.id, activeChannel.isGeneral, targetCitizenId);

    const queueOffline = async () => {
      await enqueueOutboxMessage({
        clientTempId,
        channelSlug: activeChannel.slug,
        channelId: activeChannel.id,
        citizenId: targetCitizenId,
        recipientId: recipientIdToSend,
        replyToMessageId: replyIdToSend,
        replyToPreview: replyPreviewToSave,
        content: text,
        fileBlob: fileToSend || undefined,
        fileName: fileToSend?.name,
        fileType: fileToSend?.type,
        senderId: user.id,
        senderName: user.name,
        senderRole: user.role,
        senderAvatarColor: user.avatarColor,
        senderAvatarUrl: user.avatarUrl || null,
        createdAt: new Date().toISOString(),
      });
      // The message is saved at this point, so a failed refresh must not count as a failed save.
      await Promise.allSettled([
        refreshOutboxCount(),
        queryClient.invalidateQueries({queryKey: ['messages']}),
      ]);
    };

    // Put everything back so a message that couldn't be sent or saved isn't lost.
    const restoreUnsent = (reason: string) => {
      if (conversationKeyRef.current === sentFrom) {
        setDraft((current) => current || text);
        setAttachedFile((current) => current || fileToSend);
        setReplyToMessage((current) => current || replyToRestore);
        setSelectedRecipient((current) => current || recipientToRestore);
        setSendError(reason);
        toast.error(reason, {title: 'Message not sent'});
      } else {
        toast.error(`${reason} Your message to the previous chat was not sent.`, {
          title: 'Message not sent',
        });
      }
    };

    const saveForLater = async (notify: () => void) => {
      try {
        await queueOffline();
        notify();
      } catch {
        restoreUnsent('Could not save the message on this device.');
      }
    };

    try {
      if (!isOnline) {
        await saveForLater(() =>
          toast.info('Message queued offline and will sync automatically.', {
            title: 'Queued Offline',
          }),
        );
        return;
      }

      let res: Awaited<ReturnType<typeof api.sendMessage>>;
      try {
        res = await api.sendMessage({
          slug: activeChannel.slug,
          content: text,
          citizenId: targetCitizenId,
          recipientId: recipientIdToSend,
          replyToMessageId: replyIdToSend,
          clientTempId,
          file: fileToSend || undefined,
          fileName: fileToSend?.name,
        });
      } catch (err) {
        if (isNetworkError(err)) {
          await saveForLater(() =>
            toast.warning('Connection interrupted — message saved offline for auto-sync.'),
          );
        } else {
          restoreUnsent(err instanceof Error ? err.message : 'The server rejected the message.');
        }
        return;
      }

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
    } finally {
      setSending(false);
    }
  };

  const handleToggleReaction = async (messageId: number, emoji: string) => {
    setReactionTargetMsgId(null);
    if (isReadOnlyManager || isDeptBlocked || messageId < 0) return;
    if (!isOnline) {
      toast.info('Reconnect to add reactions.');
      return;
    }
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
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update the reaction');
    }
  };

  const handleUpdateInquiryStatus = async (status: 'open' | 'resolved') => {
    if (!activeChannel || !selectedCitizenId || isReadOnlyManager) return;
    try {
      await api.updateInquiryStatus(activeChannel.slug, selectedCitizenId, status);
      await queryClient.invalidateQueries({queryKey: ['inquiries']});
      await queryClient.invalidateQueries({queryKey: ['messages']});
      await queryClient.invalidateQueries({queryKey: ['channels']});
      toast.success(
        status === 'resolved'
          ? 'Inquiry marked as resolved.'
          : 'Inquiry reopened.',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update inquiry status';
      setSendError(msg);
      toast.error(msg);
    }
  };

  const handleToggleDepartmentMembership = async (dept: AvailableDepartment) => {
    if (!isOnline) return;
    setTogglingDeptSlug(dept.slug);
    try {
      if (dept.isJoined) {
        await api.leaveDepartment(dept.slug);
        toast.info(`Removed ${dept.name} from your chats.`);
      } else {
        await api.joinDepartment(dept.slug);
        fireCelebrationConfetti();
        toast.success(`Added ${dept.name} to your chats.`);
      }
      await queryClient.invalidateQueries({queryKey: ['channels']});
      if (!dept.isJoined) {
        setShowDiscoverDepts(false);
        void navigate({to: '/channels/$channelId', params: {channelId: dept.slug}});
      } else if (routeSlug === dept.slug) {
        void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update department list';
      setSendError(msg);
      toast.error(msg);
    } finally {
      setTogglingDeptSlug(null);
    }
  };

  const selectedInquiry = inquiries.find((i) => i.citizenId === selectedCitizenId);

  const discoverTerm = discoverQuery.trim().toLowerCase();
  const discoverResults = availableDepartments.filter(
    (d) =>
      !discoverTerm ||
      [d.name, d.shortCode, d.description, d.counterNumber, d.officeLocation].some((value) =>
        value?.toLowerCase().includes(discoverTerm),
      ),
  );

  const sidebarContent = (
    <div className="flex h-full bg-white">
      {/* Discord-Inspired Server / Department Rail */}
      <div className="flex w-[68px] shrink-0 flex-col items-center border-r border-neutral-200 bg-neutral-100 py-3">
        <button
          type="button"
          onClick={() => openChannel('general')}
          title={branding?.centerName ? `${branding.centerName} · Huduma Hub` : 'Huduma Hub'}
          className="mb-3 flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-neutral-200 bg-white transition hover:border-red-600"
        >
          <HudumaLogo
            alt="Huduma Hub"
            size="md"
            framed={false}
            className="h-full w-full p-1"
          />
        </button>

        <div className="mb-3 h-px w-8 bg-slate-200" />

        <div className="flex flex-1 flex-col items-center gap-2.5 overflow-y-auto px-2 py-1">
          {channels.map((ch) => {
            const isActive = activeChannel?.slug === ch.slug;
            return (
              <div key={ch.id} className="relative flex items-center justify-center">
                {isActive && (
                  <motion.span
                    layoutId="rail-active-indicator"
                    transition={SPRING_SNAPPY}
                    className="absolute -left-2 h-6 w-1 rounded-r-full bg-red-600"
                  />
                )}
                <motion.button
                  type="button"
                  whileHover={{scale: 1.05}}
                  whileTap={{scale: 0.94}}
                  transition={FAST_TRANSITION}
                  title={ch.name}
                  onClick={() => openChannel(ch.slug)}
                  className={`relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border text-[11px] font-bold transition ${
                    isActive
                      ? 'border-red-600 bg-white text-black ring-1 ring-red-600'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:border-black hover:text-black'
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
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                      {ch.openInquiries}
                    </span>
                  )}
                </motion.button>
              </div>
            );
          })}

          {user.role === 'citizen' && (
            <button
              type="button"
              title="Browse & Add Huduma Departments"
              onClick={openDiscover}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-dashed border-neutral-300 bg-white text-red-600 transition hover:border-red-600 hover:bg-red-50"
            >
              <Plus className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="mt-2 flex flex-col items-center gap-2 border-t border-neutral-200 pt-3">
          {isAdminOrManager && (
            <button
              type="button"
              title={
                isReadOnlyManager
                  ? 'Manager Read-Only Monitor'
                  : 'Admin Communications Monitor'
              }
              onClick={() => void navigate({to: '/admin'})}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100"
            >
              <Shield className="h-4 w-4" />
            </button>
          )}
          {(user.role === 'department' || user.role === 'admin' || user.role === 'manager') && (
            <button
              type="button"
              title="Request Printable QR Poster"
              onClick={() =>
                void navigate({
                  to: '/poster',
                  search:
                    user.role === 'department'
                      ? {
                          type: 'department',
                          dept:
                            activeChannel && !activeChannel.isGeneral
                              ? activeChannel.slug
                              : departmentChannels[0]?.slug,
                        }
                      : activeChannel && !activeChannel.isGeneral
                        ? {type: 'department', dept: activeChannel.slug}
                        : {type: 'centre'},
                })
              }
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-200 bg-white text-black transition hover:border-red-600 hover:text-red-600"
            >
              <QrCode className="h-4 w-4" />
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
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-200 bg-white text-black transition hover:border-red-600 hover:text-red-600"
            >
              <Building2 className="h-4 w-4" />
            </button>
          )}
          <PWAInstallButton compact />
          <button
            type="button"
            title="Account & Notification Settings"
            onClick={() => void navigate({to: '/settings'})}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-200 bg-white text-black transition hover:bg-neutral-100"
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
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-200 bg-white text-black transition hover:border-red-300 hover:bg-red-50 hover:text-red-600"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Channel List Sidebar */}
      <div className="flex w-64 flex-1 flex-col border-r border-neutral-200 bg-neutral-50">
        <div className="flex h-14 items-center justify-between border-b border-neutral-200 bg-white px-4">
          <div className="min-w-0">
            <div className="truncate text-sm">
              <HudumaWordmark />
            </div>
            <div className="truncate text-[11px] font-medium text-red-600">
              {user.role === 'admin'
                ? 'Administrator'
                : user.role === 'manager'
                  ? 'Manager (Read-Only)'
                  : user.role === 'department'
                    ? 'Department Officer'
                    : 'Citizen Account'}
            </div>
          </div>
          {isAdminOrManager && (
            <button
              type="button"
              onClick={() => void navigate({to: '/admin'})}
              className="rounded-md bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 whitespace-nowrap shrink-0"
            >
              Monitor
            </button>
          )}
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4">
          {generalChannel && (
            <div>
              <div className="mb-1.5 px-2 text-[11px] font-semibold text-neutral-500">
                Public Reception
              </div>
              <button
                type="button"
                onClick={() => openChannel(generalChannel.slug)}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm transition ${
                  activeChannel?.slug === generalChannel.slug
                    ? 'border-l-2 border-red-600 bg-white font-semibold text-black shadow-xs ring-1 ring-neutral-200'
                    : 'text-neutral-700 hover:bg-neutral-200/60 hover:text-black'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Hash className="h-4 w-4 shrink-0 text-red-600" />
                  <span className="truncate">general</span>
                </span>
                <span className="font-mono text-[11px] text-neutral-500 tabular-nums">
                  {generalChannel.messageCount}
                </span>
              </button>
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between px-2 text-[11px] font-semibold text-neutral-500">
              <span>
                {user.role === 'citizen'
                  ? 'Personal Dept Chats'
                  : user.role === 'department'
                    ? 'My Client Inbox'
                    : 'Department Rooms'}
              </span>
              {user.role === 'citizen' ? (
                <button
                  type="button"
                  onClick={openDiscover}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:underline"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add</span>
                </button>
              ) : (
                <Lock className="h-3 w-3 text-red-600" />
              )}
            </div>

            {departmentChannels.length === 0 ? (
              <div className="px-2">
                <p className="text-xs leading-relaxed text-neutral-600">
                  {user.role === 'citizen'
                    ? 'No departments added to your personal chats yet.'
                    : 'No department rooms registered yet.'}
                </p>
                {user.role === 'citizen' && (
                  <button
                    type="button"
                    onClick={openDiscover}
                    className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-red-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Browse Departments</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-1">
                {departmentChannels.map((ch) => {
                  const isActive = activeChannel?.slug === ch.slug;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => openChannel(ch.slug)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm transition ${
                        isActive
                          ? 'border-l-2 border-red-600 bg-white font-semibold text-black shadow-xs ring-1 ring-neutral-200'
                          : 'text-neutral-700 hover:bg-neutral-200/60 hover:text-black'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {ch.logoUrl ? (
                          <img
                            src={ch.logoUrl}
                            alt={ch.name}
                            className="h-5 w-5 rounded border border-neutral-200 object-cover shrink-0"
                          />
                        ) : (
                          <span className="shrink-0 text-red-600">
                            <DepartmentIcon name={ch.iconName} className="h-4 w-4" />
                          </span>
                        )}
                        <span className="truncate">{ch.name}</span>
                        {ch.isBlocked && (
                          <span className="shrink-0 font-mono text-[10px] font-semibold text-red-600">
                            · Blocked
                          </span>
                        )}
                      </span>
                      {user.role !== 'citizen' && ch.openInquiries > 0 ? (
                        <span className="ml-2 font-mono text-[11px] font-bold text-red-600 tabular-nums">
                          {ch.openInquiries}
                        </span>
                      ) : ch.messageCount > 0 ? (
                        <span className="ml-2 font-mono text-[11px] text-neutral-500 tabular-nums">
                          {ch.messageCount}
                        </span>
                      ) : null}
                    </button>
                  );
                })}

                {user.role === 'citizen' && (
                  <button
                    type="button"
                    onClick={openDiscover}
                    className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 transition hover:border-red-600 hover:bg-red-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add More Departments</span>
                  </button>
                )}
              </div>
            )}

            {user.role === 'department' && (
              <p className="mt-3 px-2 text-[11px] leading-relaxed text-neutral-600">
                Scoped to #general and your personal client inquiry inbox.
              </p>
            )}
            {isReadOnlyManager && (
              <p className="mt-3 px-2 text-[11px] leading-relaxed text-neutral-600">
                Read-only monitoring access across #general and all department client rooms.
              </p>
            )}
          </div>
        </div>

        {/* User Footer Dock */}
        <div className="border-t border-neutral-200 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <UserAvatar
                name={user.name}
                color={user.avatarColor}
                src={user.avatarUrl}
                size="md"
              />
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-black">{user.name}</div>
                <div className="flex items-center gap-1.5 text-[11px] text-neutral-600">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      wsConnected ? 'bg-emerald-600' : 'bg-red-600'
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
                  ? 'text-red-600 hover:bg-neutral-100'
                  : 'text-neutral-600 hover:bg-neutral-100 hover:text-red-600'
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
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-white text-black">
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
                className="fixed inset-0 bg-black/40 backdrop-blur-xs"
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
          <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-neutral-200 bg-white px-4">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-black hover:bg-neutral-100 lg:hidden"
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
                      className="h-7 w-7 rounded-md border border-neutral-200 object-cover shrink-0"
                    />
                  ) : (
                    <span className="shrink-0 text-red-600">
                      <DepartmentIcon name={activeChannel.iconName} className="h-5 w-5" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h1 className="truncate font-display text-sm font-bold text-black sm:text-base">
                        {activeChannel.name}
                      </h1>
                      {isDeptBlocked && (
                        <span className="font-mono text-xs font-semibold text-red-600">
                          · Blocked
                        </span>
                      )}
                      {!activeChannel.isGeneral && (
                        <span className="hidden text-xs text-neutral-600 sm:inline">
                          <span className="font-semibold text-red-600">
                            ·{' '}
                            {user.role === 'citizen'
                              ? 'Personal Chat'
                              : isReadOnlyManager
                                ? 'Read-Only Monitor'
                                : 'Client Inbox'}
                          </span>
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
                    <p className="hidden truncate text-xs text-neutral-600 md:block">
                      {user.role === 'citizen' && !activeChannel.isGeneral
                        ? `Private 1-to-1 personal inquiry between you and ${activeChannel.name} officers.`
                        : activeChannel.description}
                      {activeChannel.serviceHours ? ` · Hours: ${activeChannel.serviceHours}` : ''}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="relative hidden sm:block">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search messages..."
                  className="w-44 rounded-lg border border-neutral-300 bg-white py-1.5 pr-3 pl-8 text-xs text-black placeholder-neutral-400 focus:border-red-600 focus:outline-none md:w-52"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  if (mobileSearchOpen) setSearchQuery('');
                  setMobileSearchOpen((open) => !open);
                }}
                aria-expanded={mobileSearchOpen}
                aria-label={mobileSearchOpen ? 'Close message search' : 'Search messages'}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 text-neutral-700 sm:hidden"
              >
                {mobileSearchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
              </button>

              <div className="flex items-center gap-1.5 text-xs text-neutral-700 whitespace-nowrap">
                <Users className="h-3.5 w-3.5 text-red-600" />
                <span className="font-mono font-semibold tabular-nums">
                  {onlineUserIds.length || (wsConnected ? 1 : 0)}
                </span>
                <span className="hidden md:inline">online</span>
              </div>

              <DropdownMenu
                align="right"
                label="Room & workspace options"
                menuClassName="w-60"
                trigger={({open, toggle}) => (
                  <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={open}
                    aria-haspopup="menu"
                    aria-label="Room tools"
                    className="flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-800 transition hover:border-neutral-400 hover:text-black focus:outline-none whitespace-nowrap shrink-0"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5 text-neutral-600" />
                    <span className="hidden sm:inline">Tools</span>
                    <ChevronDown
                      className={`h-3 w-3 text-neutral-400 transition-transform ${
                        open ? 'rotate-180 text-red-600' : ''
                      }`}
                    />
                  </button>
                )}
              >
                {({close}) => {
                  const canEditActiveDesk =
                    !activeChannel?.isGeneral &&
                    activeChannel &&
                    (user.role === 'admin' ||
                      (user.role === 'department' && user.departmentId === activeChannel.id));
                  const canRequestPoster =
                    user.role === 'admin' ||
                    (user.role === 'department' &&
                      activeChannel &&
                      !activeChannel.isGeneral &&
                      user.departmentId === activeChannel.id);

                  const showRoomTools = Boolean((activeChannel && !activeChannel.isGeneral) || canRequestPoster);

                  return (
                    <>
                      {showRoomTools && <DropdownMenuLabel>Room Tools</DropdownMenuLabel>}
                      {activeChannel && !activeChannel.isGeneral && (
                        <>
                          <DropdownMenuItem
                            icon={<ExternalLink className="h-3.5 w-3.5 text-red-600" />}
                            onClick={() => {
                              close();
                              void navigate({
                                to: '/departments/$slug',
                                params: {slug: activeChannel.slug},
                              });
                            }}
                          >
                            Public Desk Profile
                          </DropdownMenuItem>
                          {canEditActiveDesk && (
                            <DropdownMenuItem
                              icon={<Building2 className="h-3.5 w-3.5 text-red-600" />}
                              onClick={() => {
                                close();
                                void navigate({
                                  to: '/department-settings',
                                  search: {dept: activeChannel.slug},
                                });
                              }}
                            >
                              Department Desk Settings
                            </DropdownMenuItem>
                          )}
                        </>
                      )}

                      {canRequestPoster && (
                        <DropdownMenuItem
                          icon={<QrCode className="h-3.5 w-3.5 text-red-600" />}
                          onClick={() => {
                            close();
                            void navigate({
                              to: '/poster',
                              search:
                                activeChannel && !activeChannel.isGeneral
                                  ? {type: 'department', dept: activeChannel.slug}
                                  : {type: 'centre'},
                            });
                          }}
                        >
                          Request QR Poster
                        </DropdownMenuItem>
                      )}

                      {showRoomTools && <DropdownMenuSeparator />}

                      <DropdownMenuLabel>Workspace</DropdownMenuLabel>
                      {isAdminOrManager && (
                        <DropdownMenuItem
                          icon={<Shield className="h-3.5 w-3.5 text-red-600" />}
                          onClick={() => {
                            close();
                            void navigate({to: '/admin'});
                          }}
                        >
                          Admin Console
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem
                        icon={<Building2 className="h-3.5 w-3.5 text-emerald-700" />}
                        onClick={() => {
                          close();
                          void navigate({to: '/centre'});
                        }}
                      >
                        Huduma Centre Directory
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        icon={<Info className="h-3.5 w-3.5 text-neutral-600" />}
                        onClick={() => {
                          close();
                          void navigate({to: '/info'});
                        }}
                      >
                        System Info
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        icon={<Settings className="h-3.5 w-3.5 text-neutral-600" />}
                        onClick={() => {
                          close();
                          void navigate({to: '/settings'});
                        }}
                      >
                        Account Settings
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        danger
                        icon={<LogOut className="h-3.5 w-3.5 text-red-600" />}
                        onClick={() => {
                          close();
                          logout();
                          void navigate({to: '/login'});
                        }}
                      >
                        Sign Out
                      </DropdownMenuItem>
                    </>
                  );
                }}
              </DropdownMenu>
            </div>
          </header>

          {mobileSearchOpen && (
            <div className="border-b border-neutral-200 px-4 py-2 sm:hidden">
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search messages"
                placeholder="Search messages..."
                className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base text-black focus:border-red-600 focus:outline-none"
              />
            </div>
          )}

          {/* Split Body: For Department/Admin in dept rooms, show Client Chats Inbox + Personal Conversation */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {canManageInquiries && activeChannel && (
              <aside
                className={`${
                  selectedCitizenId !== null ? 'hidden md:flex' : 'flex'
                } w-full shrink-0 flex-col border-r border-neutral-200 bg-white md:w-80`}
              >
                <div className="space-y-3 border-b border-neutral-200 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-black">Client Chats Inbox</span>
                    <span className="font-mono text-xs font-semibold text-red-600 tabular-nums">
                      {inquiries.length} {inquiries.length === 1 ? 'client' : 'clients'}
                    </span>
                  </div>

                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                    <input
                      type="search"
                      value={clientListSearch}
                      onChange={(e) => setClientListSearch(e.target.value)}
                      placeholder="Filter client name, phone, ID..."
                      className="w-full rounded-lg border border-neutral-300 bg-white py-1.5 pr-3 pl-8 text-xs text-black placeholder-neutral-400 focus:border-red-600 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-1 rounded-lg border border-neutral-200 bg-neutral-50 p-1">
                    {(['all', 'open', 'resolved'] as const).map((statusTab) => {
                      const active = clientStatusFilter === statusTab;
                      return (
                        <button
                          key={statusTab}
                          type="button"
                          onClick={() => setClientStatusFilter(statusTab)}
                          className={`relative rounded-md py-1 text-[11px] font-semibold capitalize transition ${
                            active ? 'text-white' : 'text-neutral-600 hover:text-black'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="client-status-pill"
                              transition={SPRING_SNAPPY}
                              className={`absolute inset-0 rounded-md ${
                                statusTab === 'open'
                                  ? 'bg-red-600'
                                  : statusTab === 'resolved'
                                    ? 'bg-neutral-800'
                                    : 'bg-black'
                              }`}
                            />
                          )}
                          <span className="relative z-10">{statusTab}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex-1 divide-y divide-neutral-200 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => selectCitizen(null)}
                    className={`flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs transition ${
                      selectedCitizenId === null
                        ? 'border-l-2 border-red-600 bg-neutral-100 font-bold text-black'
                        : 'bg-white font-medium text-neutral-700 hover:bg-neutral-50'
                    }`}
                  >
                    <span>All Department Chats</span>
                    <span className="font-mono text-[11px] text-neutral-500 tabular-nums">
                      {activeChannel.messageCount}
                    </span>
                  </button>
                  {filteredInquiries.length === 0 ? (
                    <div className="p-6 text-center text-xs text-neutral-500">
                      {inquiries.length === 0
                        ? 'No client chats received for this department yet.'
                        : 'No client conversations match your filter.'}
                    </div>
                  ) : (
                    filteredInquiries.map((inq) => {
                      const isSelected = selectedCitizenId === inq.citizenId;
                      const citizenTyping = typingCitizenIds.has(inq.citizenId);
                      return (
                        <button
                          key={inq.citizenId}
                          type="button"
                          onClick={() => selectCitizen(inq.citizenId)}
                          className={`flex w-full items-start gap-3 px-3.5 py-3 text-left transition ${
                            isSelected
                              ? 'border-l-2 border-red-600 bg-neutral-100'
                              : 'bg-white hover:bg-neutral-50'
                          }`}
                        >
                          <UserAvatar
                            name={inq.citizenName}
                            color={inq.avatarColor}
                            src={inq.avatarUrl}
                            size="md"
                            className="mt-0.5"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-bold text-black">
                                {inq.citizenName}
                                {inq.citizenBlocked && (
                                  <span className="ml-1 font-mono text-[10px] font-semibold text-red-600">
                                    · Blocked
                                  </span>
                                )}
                              </span>
                              <span className="font-mono text-[10px] text-neutral-500 tabular-nums shrink-0">
                                {formatTime(inq.lastMessageAt)}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-[11px]">
                              <span
                                className={`font-semibold ${
                                  citizenTyping
                                    ? 'text-red-600'
                                    : inq.status === 'resolved'
                                      ? 'text-emerald-700'
                                      : 'text-red-600'
                                }`}
                              >
                                {citizenTyping
                                  ? 'typing...'
                                  : inq.status === 'resolved'
                                    ? 'Resolved'
                                    : 'Open'}
                              </span>
                              <span className="text-neutral-300" aria-hidden="true">
                                ·
                              </span>
                              <span className="truncate font-mono text-neutral-600 tabular-nums">
                                {inq.citizenPhone || inq.citizenNationalId || inq.citizenEmail}
                              </span>
                            </div>
                            <p className="mt-1 line-clamp-1 text-xs text-neutral-600">
                              {inq.lastMessage}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </aside>
            )}

            <div
              className={`min-w-0 flex-1 flex-col bg-white ${
                canManageInquiries && selectedCitizenId === null ? 'hidden md:flex' : 'flex'
              }`}
            >
              {/* All Chats Overview Header Bar (Department/Admin/Manager side) */}
              {canManageInquiries && selectedCitizenId === null && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 bg-neutral-50 px-4 py-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-black">
                      All Department Chats &amp; Clients ({inquiries.length})
                    </div>
                    <div className="text-[11px] text-neutral-600">
                      {isReadOnlyManager
                        ? 'Viewing all client conversations across this department in read-only monitoring mode.'
                        : 'Viewing all department activity. Select any client on the left or click Reply to respond privately.'}
                    </div>
                  </div>
                </div>
              )}

              {/* Active Personal Client Header Bar (Department/Admin/Manager side) */}
              {canManageInquiries && selectedInquiry && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 bg-neutral-50 px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={() => selectCitizen(null)}
                      className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2 py-1 text-xs font-semibold text-black hover:bg-neutral-100"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>All Chats</span>
                    </button>
                    <UserAvatar
                      name={selectedInquiry.citizenName}
                      color={selectedInquiry.avatarColor}
                      src={selectedInquiry.avatarUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs">
                        <span className="font-bold text-black">{selectedInquiry.citizenName}</span>
                        <span
                          className={`font-semibold ${
                            selectedInquiry.status === 'resolved'
                              ? 'text-emerald-700'
                              : 'text-red-600'
                          }`}
                        >
                          · {selectedInquiry.status === 'resolved' ? 'Resolved' : 'Open Inquiry'}
                        </span>
                        {selectedInquiry.citizenBlocked && (
                          <span className="font-semibold text-red-600">· Blocked User</span>
                        )}
                      </div>
                      <div className="truncate text-[11px] text-neutral-600">
                        {selectedInquiry.citizenEmail && `${selectedInquiry.citizenEmail}`}
                        {selectedInquiry.citizenPhone && ` · ${selectedInquiry.citizenPhone}`}
                        {selectedInquiry.citizenNationalId &&
                          ` · ID: ${selectedInquiry.citizenNationalId}`}
                        {selectedInquiry.citizenLocation &&
                          ` · ${selectedInquiry.citizenLocation}`}
                      </div>
                    </div>
                  </div>

                  {isReadOnlyManager ? (
                    <span className="font-mono text-[11px] font-semibold text-neutral-500 whitespace-nowrap shrink-0">
                      Read-Only View
                    </span>
                  ) : (
                    <motion.button
                      type="button"
                      whileTap={{scale: 0.96}}
                      onClick={() =>
                        void handleUpdateInquiryStatus(
                          selectedInquiry.status === 'resolved' ? 'open' : 'resolved',
                        )
                      }
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                        selectedInquiry.status === 'resolved'
                          ? 'border border-neutral-300 bg-white text-black hover:bg-neutral-100'
                          : 'bg-black text-white hover:bg-neutral-800'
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
                    </motion.button>
                  )}
                </div>
              )}

              {canManageInquiries && selectedCitizenId !== null && !selectedInquiry && (
                <div className="border-b border-neutral-200 bg-neutral-50 px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => selectCitizen(null)}
                    className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2 py-1 text-xs font-semibold text-black hover:bg-neutral-100"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>All Chats</span>
                  </button>
                </div>
              )}

              {/* Message Feed */}
              <div
                ref={feedRef}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  stickToBottomRef.current =
                    el.scrollHeight - el.scrollTop - el.clientHeight < 120;
                }}
                className="flex-1 space-y-1 overflow-y-auto px-4 py-5 sm:px-6"
              >
                {loadingMessages ? (
                  <div className="space-y-4 py-4">
                    {[1, 2, 3].map((n) => (
                      <div key={n} className="flex animate-pulse gap-3">
                        <div className="h-10 w-10 rounded-full bg-neutral-200" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3.5 w-40 rounded bg-neutral-200" />
                          <div className="h-4 w-3/4 rounded bg-neutral-100" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : filteredMessages.length === 0 && searchQuery.trim() ? (
                  <div className="py-12 text-center text-sm text-neutral-600">
                    <p>No messages match “{searchQuery.trim()}”.</p>
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="mt-2 font-semibold text-red-600 hover:underline"
                    >
                      Clear search
                    </button>
                  </div>
                ) : filteredMessages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-neutral-200 bg-neutral-50 text-red-600">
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
                    <h2 className="mt-4 font-display text-lg font-bold text-black">
                      {activeChannel?.isGeneral
                        ? 'General Lobby'
                        : `Personal Inquiry: ${activeChannel?.name}`}
                    </h2>
                    <p className="mt-1.5 max-w-md text-sm text-neutral-600">
                      {activeChannel?.isGeneral
                        ? 'Messages posted in #general are visible to all registered citizens, department officers, and administrators.'
                        : user.role === 'citizen'
                          ? 'Your chat here is strictly personal between you and this department. Attach documents, images, or voice notes anytime.'
                          : 'No messages in this conversation yet.'}
                    </p>
                    {activeChannel &&
                      !activeChannel.isGeneral &&
                      (activeChannel.counterNumber ||
                        activeChannel.officeLocation ||
                        activeChannel.serviceHours) && (
                        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-neutral-700">
                          {(activeChannel.counterNumber || activeChannel.officeLocation) && (
                            <span className="inline-flex items-center gap-1.5">
                              <MapPin className="h-3.5 w-3.5 text-red-600" />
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
                              <Clock className="h-3.5 w-3.5 text-red-600" />
                              <span>{activeChannel.serviceHours}</span>
                            </span>
                          )}
                        </div>
                      )}
                  </div>
            ) : (
              filteredMessages.map((msg) => {
                const isOwn = msg.senderId === user.id;
                const isHighlighted = highlightedMsgId === msg.id;
                return (
                  <motion.div
                    id={msg.id > 0 ? `msg-${msg.id}` : undefined}
                    key={msg.clientTempId || msg.id}
                    initial={{opacity: 0, y: 6}}
                    animate={{opacity: 1, y: 0}}
                    transition={{duration: 0.16}}
                    className={`group relative flex gap-3.5 rounded-xl px-2.5 py-2 transition ${
                      isHighlighted
                        ? 'bg-red-50/90 ring-1 ring-red-300'
                        : 'hover:bg-neutral-50'
                    }`}
                  >
                    <UserAvatar
                      name={msg.senderName}
                      color={msg.senderAvatarColor}
                      src={msg.senderAvatarUrl}
                      size="md"
                      className="mt-0.5"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-black">
                          {msg.senderName}
                        </span>
                        <span
                          className={`text-xs font-medium ${
                            msg.senderRole === 'department' || msg.senderRole === 'admin'
                              ? 'text-red-600'
                              : 'text-neutral-600'
                          }`}
                        >
                          {roleLabel(msg.senderRole)}
                        </span>
                        {msg.citizenName && !activeChannel?.isGeneral && user.role !== 'citizen' && (
                          <span className="text-xs font-medium text-neutral-600">
                            · {msg.citizenName}
                          </span>
                        )}
                        <span className="font-mono text-[11px] text-neutral-400 tabular-nums">
                          {formatTime(msg.createdAt)}
                        </span>
                        {msg.pendingOffline && (
                          <span className="text-xs font-medium text-red-600">
                            · Queued offline
                          </span>
                        )}
                        {msg.status === 'resolved' && !activeChannel?.isGeneral && (
                          <span className="text-xs font-medium text-emerald-700">
                            · Resolved
                          </span>
                        )}
                      </div>

                      {msg.replyTo && (
                        <button
                          type="button"
                          onClick={() => scrollToMessage(msg.replyTo!.id)}
                          className="mt-1.5 flex w-full max-w-xl items-start gap-2 rounded-r-lg border-l-2 border-red-600 bg-neutral-100/80 px-2.5 py-1.5 text-left transition hover:bg-neutral-100"
                        >
                          <CornerUpLeft className="mt-0.5 h-3 w-3 shrink-0 text-red-600" />
                          <div className="min-w-0 flex-1">
                            <span className="text-[11px] font-semibold text-black">
                              {msg.replyTo.senderName}
                            </span>
                            <p className="truncate text-xs text-neutral-600">
                              {msg.replyTo.content ||
                                attachmentSummaryLabel(
                                  msg.replyTo.attachmentType,
                                  msg.replyTo.attachmentName,
                                )}
                            </p>
                          </div>
                        </button>
                      )}

                      {msg.content && (
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-black">
                          {renderMessageTextWithMentions(msg.content, participantNames)}
                        </p>
                      )}

                      {msg.attachmentUrl && msg.attachmentType === 'image' && (
                        <div className="mt-2 inline-block max-w-md overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50">
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({
                                url: msg.attachmentUrl!,
                                name: msg.attachmentName || 'Photo attachment',
                              })
                            }
                            className="block"
                          >
                            <img
                              src={msg.attachmentUrl}
                              alt={msg.attachmentName || 'Image attachment'}
                              referrerPolicy="no-referrer"
                              className="max-h-72 max-w-full object-contain"
                            />
                          </button>
                          {isOwn && msg.id > 0 && (
                            <div className="flex items-center justify-between gap-2 border-t border-neutral-200 bg-white px-2.5 py-1 text-[11px] text-neutral-600">
                              <span className="truncate">{msg.attachmentName || 'Photo'}</span>
                              <button
                                type="button"
                                onClick={() => setDeleteConfirm({msg, mode: 'media'})}
                                className="inline-flex items-center gap-1 font-semibold text-red-600 hover:underline shrink-0"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Delete media</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {msg.attachmentUrl && msg.attachmentType === 'video' && (
                        <div className="mt-2 max-w-md overflow-hidden rounded-xl border border-neutral-200 bg-black">
                          <video
                            controls
                            preload="metadata"
                            playsInline
                            src={msg.attachmentUrl}
                            className="max-h-80 w-full"
                          />
                          <div className="flex items-center justify-between gap-2 border-t border-neutral-200 bg-neutral-50 px-3 py-1.5 text-[11px] text-neutral-600">
                            <span className="truncate font-medium text-black">
                              {msg.attachmentName || 'Video clip'}{' '}
                              {msg.attachmentSize ? `· ${formatBytes(msg.attachmentSize)}` : ''}
                            </span>
                            {isOwn && msg.id > 0 && (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirm({msg, mode: 'media'})}
                                className="inline-flex items-center gap-1 font-semibold text-red-600 hover:underline shrink-0"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Delete media</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {msg.attachmentUrl && msg.attachmentType === 'audio' && (
                        <div className="mt-2 max-w-sm rounded-xl border border-neutral-200 bg-neutral-50 p-2.5">
                          <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-neutral-600">
                            <span className="truncate font-medium">
                              Voice Note · {msg.attachmentName}
                            </span>
                            {isOwn && msg.id > 0 && (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirm({msg, mode: 'media'})}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:underline shrink-0"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                          <audio controls src={msg.attachmentUrl} className="h-9 w-full" />
                        </div>
                      )}

                      {msg.attachmentUrl && msg.attachmentType === 'document' && (
                        <div className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm text-black">
                          <a
                            href={msg.attachmentUrl}
                            download={msg.attachmentName || 'document'}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-3 hover:text-red-600"
                          >
                            <FileText className="h-5 w-5 shrink-0 text-red-600" />
                            <div className="min-w-0">
                              <div className="truncate font-medium">
                                {msg.attachmentName || 'Document'}
                              </div>
                              <div className="font-mono text-[11px] text-neutral-500 tabular-nums">
                                {formatBytes(msg.attachmentSize)} · Click to open
                              </div>
                            </div>
                          </a>
                          {isOwn && msg.id > 0 && (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirm({msg, mode: 'media'})}
                              title="Delete attachment"
                              className="ml-2 rounded p-1 text-neutral-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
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
                                disabled={isReadOnlyManager || isDeptBlocked}
                                onClick={() => void handleToggleReaction(msg.id, rx.emoji)}
                                className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition disabled:cursor-default ${
                                  reacted
                                    ? 'border-red-300 bg-red-50 text-red-700'
                                    : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300'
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

                    {msg.id > 0 &&
                      (!isReadOnlyManager ||
                        (canManageInquiries &&
                          msg.citizenId &&
                          selectedCitizenId !== msg.citizenId)) && (
                        <>
                        <button
                          type="button"
                          onClick={() =>
                            setActionsMsgId((current) => (current === msg.id ? null : msg.id))
                          }
                          aria-expanded={actionsMsgId === msg.id}
                          aria-label={`Actions for message from ${msg.senderName}`}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 [@media(hover:hover)]:sr-only"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                        <div
                          className={`absolute -top-3 right-3 z-10 items-center gap-0.5 rounded-lg border border-neutral-200 bg-white p-1 shadow-sm group-hover:flex [@media(hover:hover)]:group-focus-within:flex ${
                            actionsMsgId === msg.id ? 'flex' : 'hidden'
                          }`}
                        >
                          {!isReadOnlyManager && !isDeptBlocked && (
                            <>
                              {QUICK_REACTIONS.slice(0, 3).map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => void handleToggleReaction(msg.id, em)}
                                  className="rounded px-1.5 py-0.5 text-sm hover:bg-neutral-100"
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
                                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-black"
                              >
                                <Smile className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartReply(msg)}
                                title="Reply to message"
                                className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-100 hover:text-red-600"
                              >
                                <Reply className="h-3.5 w-3.5" />
                                <span>Reply</span>
                              </button>
                            </>
                          )}
                          {canManageInquiries &&
                            isReadOnlyManager &&
                            msg.citizenId &&
                            selectedCitizenId !== msg.citizenId && (
                              <button
                                type="button"
                                onClick={() => selectCitizen(msg.citizenId ?? null)}
                                className="rounded px-2 py-0.5 text-[11px] font-medium text-red-600 hover:bg-red-50"
                              >
                                View Thread
                              </button>
                            )}
                          {isOwn && !isReadOnlyManager && (
                            <button
                              type="button"
                              title={
                                msg.attachmentUrl
                                  ? 'Delete your message & uploaded media'
                                  : 'Delete your message'
                              }
                              onClick={() => setDeleteConfirm({msg, mode: 'message'})}
                              className="rounded p-1 text-neutral-400 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {!isOwn && user.role === 'admin' && !msg.attachmentUrl && (
                            <button
                              type="button"
                              title="Remove text message"
                              onClick={() => setDeleteConfirm({msg, mode: 'moderate'})}
                              className="rounded p-1 text-neutral-400 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        </>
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
                  className="flex items-center gap-2 text-xs text-red-600 font-medium"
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
                        className="h-1.5 w-1.5 rounded-full bg-red-600"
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
            {isReadOnlyManager ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs text-neutral-700">
                <div className="flex items-center gap-2">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-red-600" />
                  <span>
                    <strong className="font-semibold text-black">Read-Only Manager Mode:</strong>{' '}
                    You are monitoring this room in read-only view and cannot send messages or
                    modify chats.
                  </span>
                </div>
              </div>
            ) : isDeptBlocked ? (
              <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                <Lock className="h-3.5 w-3.5 shrink-0 text-red-600" />
                <span>
                  This department room is currently blocked by the centre administrator. New
                  messages are disabled.
                </span>
              </div>
            ) : (
              <>
                {sendError && (
                  <div className="mb-2 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    <span>{sendError}</span>
                    <button
                      type="button"
                      onClick={() => setSendError(null)}
                      aria-label="Dismiss error"
                      className="text-red-600 hover:text-red-900"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {replyToMessage && (
                  <div className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-neutral-200 border-l-4 border-l-red-600 bg-neutral-50 px-3 py-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 font-semibold text-black">
                        <Reply className="h-3.5 w-3.5 text-red-600" />
                        <span>Replying to {replyToMessage.senderName}</span>
                      </div>
                      <p className="mt-0.5 truncate text-neutral-600">
                        {replyToMessage.content ||
                          attachmentSummaryLabel(
                            replyToMessage.attachmentType,
                            replyToMessage.attachmentName,
                          )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyToMessage(null)}
                      aria-label="Cancel reply"
                      className="rounded p-1 text-neutral-500 hover:bg-neutral-200 hover:text-black"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {attachedFile && (
                  <div className="mb-2 flex items-center justify-between rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-700">
                    <div className="flex items-center gap-2 truncate">
                      {attachedFile.type.startsWith('image/') ? (
                        <ImageIcon className="h-3.5 w-3.5 shrink-0 text-red-600" />
                      ) : attachedFile.type.startsWith('video/') ? (
                        <Film className="h-3.5 w-3.5 shrink-0 text-red-600" />
                      ) : attachedFile.type.startsWith('audio/') ? (
                        <Mic className="h-3.5 w-3.5 shrink-0 text-red-600" />
                      ) : (
                        <Paperclip className="h-3.5 w-3.5 shrink-0 text-red-600" />
                      )}
                      <span className="truncate font-medium text-black">{attachedFile.name}</span>
                      <span className="font-mono text-neutral-500 tabular-nums">
                        ({formatBytes(attachedFile.size)})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachedFile(null)}
                      aria-label="Remove attachment"
                      className="rounded p-1 text-neutral-500 hover:bg-neutral-200 hover:text-black"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <div className="relative flex items-end gap-2 rounded-2xl border border-neutral-200 bg-neutral-50 p-2 focus-within:border-red-600 focus-within:bg-white">
                  <AnimatePresence>
                    {mentionTrigger && (
                      <motion.div
                        initial={{opacity: 0, y: 6}}
                        animate={{opacity: 1, y: 0}}
                        exit={{opacity: 0, y: 4}}
                        transition={FAST_TRANSITION}
                        className="absolute right-0 bottom-16 left-0 z-30 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xl"
                      >
                        <div className="flex items-center justify-between border-b border-neutral-100 bg-neutral-50 px-3.5 py-2 text-[11px] font-semibold text-neutral-600">
                          <span>
                            Users in {activeChannel?.isGeneral ? '#general' : activeChannel?.name}
                          </span>
                          <span className="font-mono text-[10px] text-neutral-400">
                            ↑↓ to navigate · Enter to select
                          </span>
                        </div>
                        <div className="max-h-56 divide-y divide-neutral-100 overflow-y-auto">
                          {filteredMentions.length === 0 ? (
                            <div className="px-4 py-3 text-xs text-neutral-500">
                              No matching users in this chatroom.
                            </div>
                          ) : (
                            filteredMentions.map((participant, idx) => (
                              <button
                                key={participant.id}
                                type="button"
                                onMouseDown={(ev) => {
                                  ev.preventDefault();
                                  handleSelectMention(participant);
                                }}
                                className={`flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left transition ${
                                  idx === mentionHighlightIdx
                                    ? 'bg-red-50'
                                    : 'hover:bg-neutral-50'
                                }`}
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <UserAvatar
                                    name={participant.name}
                                    color={participant.avatarColor}
                                    src={participant.avatarUrl}
                                    size="xs"
                                    online={participant.isOnline}
                                  />
                                  <div className="min-w-0">
                                    <div className="truncate text-xs font-semibold text-black">
                                      {participant.name}
                                      {participant.id === user.id ? ' (You)' : ''}
                                    </div>
                                    <div className="text-[11px] text-neutral-500">
                                      {roleLabel(participant.role)}
                                    </div>
                                  </div>
                                </div>
                                <span
                                  className={`font-mono text-[10px] font-semibold ${
                                    participant.isOnline ? 'text-emerald-700' : 'text-neutral-400'
                                  }`}
                                >
                                  {participant.isOnline ? 'Online' : 'Offline'}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt,.csv"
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
                    title="Attach photo, video, audio, or document"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-neutral-500 transition hover:bg-neutral-200/70 hover:text-red-600"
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
                        : 'text-neutral-500 hover:bg-neutral-200/70 hover:text-red-600'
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

                  <button
                    type="button"
                    onClick={() => {
                      const spacer = draft && !draft.endsWith(' ') ? ' ' : '';
                      const next = `${draft}${spacer}@`;
                      setDraft(next);
                      setMentionTrigger({
                        startIndex: next.length - 1,
                        endIndex: next.length,
                        query: '',
                      });
                      window.setTimeout(() => {
                        composerRef.current?.focus();
                      }, 0);
                    }}
                    title="Mention a user (@)"
                    className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl text-neutral-500 transition hover:bg-neutral-200/70 hover:text-red-600 sm:flex"
                  >
                    <AtSign className="h-4 w-4" />
                  </button>

                  <textarea
                    ref={composerRef}
                    rows={1}
                    value={draft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft(val);
                      detectMentionTrigger(val, e.target.selectionStart);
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
                      // Enter confirms text in input-method editors; it isn't "send".
                      if (e.nativeEvent.isComposing) return;
                      if (mentionTrigger && filteredMentions.length > 0) {
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setMentionHighlightIdx((idx) => (idx + 1) % filteredMentions.length);
                          return;
                        }
                        if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setMentionHighlightIdx(
                            (idx) =>
                              (idx - 1 + filteredMentions.length) % filteredMentions.length,
                          );
                          return;
                        }
                        if (e.key === 'Enter' || e.key === 'Tab') {
                          e.preventDefault();
                          // The list can shrink while open, so keep the index in range.
                          handleSelectMention(
                            filteredMentions[
                              Math.min(mentionHighlightIdx, filteredMentions.length - 1)
                            ],
                          );
                          return;
                        }
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          setMentionTrigger(null);
                          return;
                        }
                      }

                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendMessage();
                      }
                    }}
                    placeholder={
                      activeChannel?.isGeneral
                        ? 'Message #general'
                        : canManageInquiries && selectedInquiry
                          ? `Reply to ${selectedInquiry.citizenName}`
                          : canManageInquiries && !selectedCitizenId
                            ? 'Choose a client, or type @'
                            : 'Message privately'
                    }
                    className="max-h-32 min-h-[40px] min-w-0 flex-1 resize-none bg-transparent py-2 text-sm text-black placeholder-neutral-400 focus:outline-none"
                  />

                  <button
                    type="button"
                    onClick={() => setShowComposerEmoji((v) => !v)}
                    title="Insert emoji"
                    className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl text-neutral-600 transition hover:bg-neutral-200/70 hover:text-black sm:flex"
                  >
                    <Smile className="h-5 w-5" />
                  </button>

                  <Button
                    size="icon"
                    disabled={
                      sending ||
                      (!draft.trim() && !attachedFile) ||
                      Boolean(canManageInquiries && !selectedCitizenId)
                    }
                    onClick={() => void handleSendMessage()}
                    title="Send message"
                    className="h-10 w-10 rounded-xl"
                  >
                    <Send className="h-4 w-4" />
                  </Button>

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
              </>
            )}
          </div>
            </div>
          </div>
        </main>
      </div>

      {/* Discover & Add Huduma Departments Modal (Reusable Dialog) */}
      <Dialog
        open={showDiscoverDepts}
        onOpenChange={setShowDiscoverDepts}
        maxWidthClassName="max-w-2xl"
      >
        <DialogHeader onClose={() => setShowDiscoverDepts(false)}>
          <DialogTitle>Huduma Service Departments</DialogTitle>
          <DialogDescription>
            Add departments to start private personal chats or view their public desk page.
          </DialogDescription>
        </DialogHeader>

        <div className="border-b border-neutral-200 px-6 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <Input
              type="search"
              value={discoverQuery}
              onChange={(e) => setDiscoverQuery(e.target.value)}
              placeholder="Search departments by name, code, counter, or service..."
              className="py-2 pl-9"
            />
          </div>
        </div>

        <DialogBody className="divide-y divide-neutral-200 p-0">
          {discoverResults.map((dept) => (
              <div
                key={dept.id}
                className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 transition hover:bg-neutral-50"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  {dept.logoUrl ? (
                    <img
                      src={dept.logoUrl}
                      alt={dept.name}
                      className="h-10 w-10 shrink-0 rounded-lg border border-neutral-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-black">
                      <Building2 className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-black">
                        {dept.name}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-red-600">
                        {dept.shortCode}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-neutral-600">
                      {dept.description}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[11px] text-neutral-500">
                      {dept.counterNumber && (
                        <span>
                          Counter {dept.counterNumber.replace(/^counter\s+/i, '')}
                        </span>
                      )}
                      {dept.officeLocation && <span>{dept.officeLocation}</span>}
                      <Link
                        to="/departments/$slug"
                        params={{slug: dept.slug}}
                        onClick={() => setShowDiscoverDepts(false)}
                        className="font-semibold text-red-600 hover:underline"
                      >
                        Public Desk Page &rarr;
                      </Link>
                    </div>
                  </div>
                </div>

                <Button
                  size="sm"
                  variant={dept.isJoined ? 'outline' : 'primary'}
                  disabled={togglingDeptSlug === dept.slug || !isOnline}
                  onClick={() => void handleToggleDepartmentMembership(dept)}
                >
                  {dept.isJoined ? (
                    <>
                      <X className="h-3.5 w-3.5 text-red-600" />
                      <span>Remove</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add to Chats</span>
                    </>
                  )}
                </Button>
              </div>
            ))}
          {availableDepartments.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-600">
              No department desks have been registered at this Huduma Centre yet.
            </div>
          ) : discoverResults.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-600">
              No departments match your search.
            </div>
          ) : null}
        </DialogBody>
      </Dialog>

      {/* Image Lightbox Modal */}
      <Dialog
        open={Boolean(lightboxImage)}
        onOpenChange={(open) => {
          if (!open) setLightboxImage(null);
        }}
        maxWidthClassName="max-w-4xl"
      >
        {lightboxImage && (
          <>
            <DialogHeader onClose={() => setLightboxImage(null)}>
              <DialogTitle className="truncate text-sm">{lightboxImage.name}</DialogTitle>
            </DialogHeader>
            <DialogBody className="flex items-center justify-center bg-neutral-50 p-4">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.name}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] w-auto rounded-lg object-contain"
              />
            </DialogBody>
          </>
        )}
      </Dialog>

      {/* Sender-Only Media / Message Delete Confirmation Modal */}
      <Dialog
        open={Boolean(deleteConfirm)}
        onOpenChange={(open) => {
          if (!open && !deletingTarget) setDeleteConfirm(null);
        }}
        maxWidthClassName="max-w-md"
      >
        {deleteConfirm && (
          <>
            <DialogHeader onClose={() => !deletingTarget && setDeleteConfirm(null)}>
              <DialogTitle>
                {deleteConfirm.mode === 'media'
                  ? 'Delete Uploaded Media?'
                  : deleteConfirm.mode === 'moderate'
                    ? `Remove message from ${deleteConfirm.msg.senderName}?`
                    : 'Delete Your Message?'}
              </DialogTitle>
              <DialogDescription>
                {deleteConfirm.mode === 'media'
                  ? 'This permanently deletes the uploaded file from backend storage. Only you as the sender can perform this action.'
                  : deleteConfirm.mode === 'moderate'
                    ? 'This permanently removes the message from the chatroom for everyone.'
                    : 'This permanently deletes your message and any attached media file from the chatroom and backend storage.'}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="outline"
                size="sm"
                disabled={deletingTarget}
                onClick={() => setDeleteConfirm(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={deletingTarget}
                onClick={() => void handleConfirmDelete()}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{deletingTarget ? 'Deleting...' : 'Confirm Delete'}</span>
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </div>
  );
};