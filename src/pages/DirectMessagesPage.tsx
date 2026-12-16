import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useRouterState, useSearch} from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  CornerUpLeft,
  Download,
  ExternalLink,
  FileText,
  Film,
  Hash,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  Mic,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Plus,
  Reply,
  Search,
  Send,
  Settings,
  Smile,
  Square,
  SquarePen,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {ChatDoodleBackdrop} from '../components/chat/ChatDoodleBackdrop.tsx';
import {IconButton} from '../components/chat/IconButton.tsx';
import {LightboxStageImage} from '../components/chat/LightboxStageImage.tsx';
import {ComposerLinkPreviewCard, LinkPreviewCard} from '../components/chat/LinkPreviewCards.tsx';
import {MessageContextMenu, type MenuEntry} from '../components/chat/MessageContextMenu.tsx';
import {RailButton} from '../components/chat/RailButton.tsx';
import {VoiceNotePlayer} from '../components/chat/VoiceNotePlayer.tsx';
import {EmojiPicker, QUICK_REACTIONS} from '../components/EmojiPicker.tsx';
import {CentreLogo} from '../components/HudumaLogo.tsx';
import {MediaImage, MediaVideo} from '../components/MediaPlaceholder.tsx';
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
import {Input, Textarea} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  getAuthToken,
  isCrossOriginApi,
  resolveApiUrl,
  type AppBranding,
} from '../lib/api.ts';
import {FAST_TRANSITION} from '../lib/motion.ts';
import {
  type CachedChannel,
  type DirectConversation,
  type DirectMessage,
  type DirectQuotedRoomPreview,
  type MessageAttachment,
} from '../lib/offlineDb.ts';
import {hasAdminRight} from '../lib/permissions.ts';
import {checkTextAppropriateness, checkUrlSafety} from '../lib/profanityFilter.ts';
import {useDocumentSeo} from '../lib/seo.ts';
import {useTouchLongPress} from '../lib/touchGestures.ts';
import {usePersistedInput} from '../lib/usePersistedInput.ts';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

const MAX_MESSAGE_MEDIA_COUNT = 10;
const TRUSTED_HOSTS_KEY = 'huduma-trusted-link-hosts';
export const DM_QUOTE_DRAFT_STORAGE_PREFIX = 'huduma-dm-quote:';

type LocalMediaKind = 'image' | 'video' | 'audio' | 'document';

type PendingAttachment = {
  id: string;
  file: File;
  previewUrl: string;
  kind: LocalMediaKind;
  durationSec?: number;
};

type UploadingDirectMessageState = {
  clientTempId: string;
  conversationId: number;
  content: string;
  files: Array<{name: string; size: number; kind: LocalMediaKind}>;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
};

function inferLocalAttachmentKind(file: File): LocalMediaKind {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  if (mime.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp)$/.test(name)) return 'image';
  if (mime.startsWith('video/') || /\.(mp4|mov|m4v|mkv|avi|3gp)$/.test(name)) return 'video';
  if (mime.startsWith('audio/') || /\.(mp3|wav|ogg|opus|flac|weba|webm|m4a|aac)$/.test(name)) {
    return 'audio';
  }
  return 'document';
}

function isAllowedUploadFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  if (
    mime.startsWith('image/') ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/') ||
    mime === 'application/pdf' ||
    mime === 'text/plain' ||
    mime === 'text/csv' ||
    mime.includes('wordprocessingml') ||
    mime === 'application/msword'
  ) {
    return true;
  }
  return /\.(jpg|jpeg|png|gif|webp|mp3|wav|ogg|opus|flac|weba|webm|m4a|aac|mp4|mov|m4v|mkv|avi|3gp|pdf|txt|doc|docx|csv)$/.test(
    name,
  );
}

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

function formatConversationTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
  }
  const yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) {
    return 'Yesterday';
  }
  return d.toLocaleDateString([], {month: 'short', day: 'numeric'});
}

function dayKey(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toDateString();
}

function formatDayLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function roleLabel(role: string): string {
  if (role === 'admin') return 'Admin';
  if (role === 'manager') return 'Manager';
  if (role === 'department') return 'Dept Officer';
  return 'Citizen';
}

function formatRecordingClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function attachmentSummaryLabel(
  attachmentType?: string | null,
  attachmentName?: string | null,
  attachmentCount?: number,
): string {
  if (attachmentCount && attachmentCount > 1) return `${attachmentCount} attachments`;
  if (attachmentType === 'image') return `Photo: ${attachmentName || 'image'}`;
  if (attachmentType === 'video') return `Video: ${attachmentName || 'video'}`;
  if (attachmentType === 'audio') return `Voice note: ${attachmentName || 'audio'}`;
  return `Attachment: ${attachmentName || 'file'}`;
}

function getDirectMessageAttachments(msg: DirectMessage): MessageAttachment[] {
  if (msg.attachments && msg.attachments.length > 0) return msg.attachments;
  if (msg.attachmentUrl) {
    return [
      {
        url: msg.attachmentUrl,
        name: msg.attachmentName || 'attachment',
        type: msg.attachmentType || 'document',
        size: msg.attachmentSize || 0,
      },
    ];
  }
  return [];
}

const URL_PATTERN =
  /\b(?:(?:https?|hxxps?):\/\/[^\s<>"']+|www\.[^\s<>"']+|(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?:\/[^\s<>"']*)|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.(?:com|org|net|edu|gov|io|dev|app|ai|info|biz|co|me|tv|be|ly|gg|uk|za|tz|ug|rw|ke|go\.ke|co\.ke|ac\.ke|or\.ke|ne\.ke|sc\.ke|xxx|porn|sex|adult|sexy|top|xyz|click|loan|work|buzz|icu|cfd|rest|sbs|cam|monster|vip|win|bid|club|online|site|tk|ml|ga|cf|gq)(?:\/[^\s<>"']*)?)/gi;

function cleanUrlMatch(raw: string): string {
  let url = raw;
  while (/[.,;:!?'")\]}]$/.test(url)) {
    const last = url.slice(-1);
    const opener = last === ')' ? '(' : last === ']' ? '[' : last === '}' ? '{' : null;
    if (opener && url.split(opener).length >= url.split(last).length) break;
    url = url.slice(0, -1);
  }
  return url;
}

function getCurrentAllowHost(): string | undefined {
  return typeof window !== 'undefined' ? window.location.host || undefined : undefined;
}

function normalizeUrl(raw: string): string | null {
  const cleaned = raw.replace(/^hxxp(s?):\/\//i, 'http$1://');
  const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const u = new URL(withScheme);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function extractUrls(text: string): string[] {
  const out: string[] = [];
  const allowHost = getCurrentAllowHost();
  for (const m of text.matchAll(URL_PATTERN)) {
    const start = m.index ?? 0;
    if (start > 0 && /[@A-Za-z0-9_]/.test(text[start - 1])) continue;
    const href = normalizeUrl(cleanUrlMatch(m[0]));
    if (!href) continue;
    if (!checkUrlSafety(href, {allowHost}).allowed) continue;
    if (!out.includes(href)) out.push(href);
  }
  return out;
}

function renderPlainTextWithLinks(
  text: string,
  onOpenLink: (url: string) => void,
): React.ReactNode {
  if (!text) return null;
  const out: React.ReactNode[] = [];
  let last = 0;
  let k = 0;
  const allowHost = getCurrentAllowHost();
  for (const m of text.matchAll(URL_PATTERN)) {
    const start = m.index ?? 0;
    if (start > 0 && /[@A-Za-z0-9_]/.test(text[start - 1])) continue;
    const shown = cleanUrlMatch(m[0]);
    const href = normalizeUrl(shown);
    if (!href) continue;
    if (start > last) {
      out.push(<React.Fragment key={`t${k++}`}>{text.slice(last, start)}</React.Fragment>);
    }
    const safety = checkUrlSafety(href, {allowHost});
    if (!safety.allowed) {
      out.push(
        <span
          key={`ub${k++}`}
          title={safety.reason || 'Blocked unsafe or inappropriate link'}
          className="inline-block rounded bg-neutral-200/80 px-1.5 py-0.5 text-xs font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400"
        >
          [Blocked link]
        </span>,
      );
    } else {
      out.push(
        <a
          key={`u${k++}`}
          href={href}
          data-link-url={href}
          target="_blank"
          rel="noopener noreferrer nofollow"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
            e.preventDefault();
            onOpenLink(href);
          }}
          className="break-all text-sky-700 underline decoration-sky-700/30 underline-offset-2 hover:decoration-sky-700 dark:text-sky-400 dark:decoration-sky-400/40 dark:hover:decoration-sky-400"
        >
          {shown}
        </a>,
      );
    }
    last = start + shown.length;
  }
  if (last < text.length) {
    out.push(<React.Fragment key={`t${k++}`}>{text.slice(last)}</React.Fragment>);
  }
  return out;
}

function readTrustedHosts(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(TRUSTED_HOSTS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((h): h is string => typeof h === 'string') : [];
  } catch {
    return [];
  }
}

export function saveQuotedRoomDraft(
  conversationId: number,
  preview: DirectQuotedRoomPreview,
): void {
  try {
    window.sessionStorage.setItem(
      `${DM_QUOTE_DRAFT_STORAGE_PREFIX}${conversationId}:${preview.roomMessageId}`,
      JSON.stringify(preview),
    );
  } catch {
    // ignore storage errors
  }
}

function readQuotedRoomDraft(
  conversationId: number | null,
  quoteMsgId: number | undefined,
): DirectQuotedRoomPreview | null {
  if (!conversationId || !quoteMsgId) return null;
  try {
    const raw = window.sessionStorage.getItem(
      `${DM_QUOTE_DRAFT_STORAGE_PREFIX}${conversationId}:${quoteMsgId}`,
    );
    if (raw) {
      const parsed = JSON.parse(raw) as DirectQuotedRoomPreview;
      if (parsed && parsed.roomMessageId === quoteMsgId) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    roomMessageId: quoteMsgId,
    roomSlug: 'general',
    roomName: 'Chatroom',
    senderName: 'Member',
    content: `Quoted message #${quoteMsgId}`,
  };
}

function clearQuotedRoomDraft(conversationId: number | null, quoteMsgId?: number): void {
  if (!conversationId || !quoteMsgId) return;
  try {
    window.sessionStorage.removeItem(
      `${DM_QUOTE_DRAFT_STORAGE_PREFIX}${conversationId}:${quoteMsgId}`,
    );
  } catch {
    // ignore storage errors
  }
}

export const DirectMessagesPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({select: (s) => s.location.pathname});
  const dmSearch = useSearch({strict: false}) as {quoteMsgId?: number};
  const activeConversationId = useMemo(() => {
    const match = /^\/dm\/(\d+)$/.exec(pathname);
    if (!match) return null;
    const parsed = Number(match[1]);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }, [pathname]);

  const {
    user,
    isAuthLoading,
    isOnline,
    wsConnected,
    onlineUserIds,
    dmTypingUsers,
    maxMessageMediaMb,
    maxMessageMediaBytes,
    doodleBackdropEnabled,
    videoStreamChunkMb,
    sendDmTyping,
    stopDmTyping,
  } = useHuduma();
  const toast = useToast();
  const prefersReducedMotion = useReducedMotion();

  const [conversationSearch, setConversationSearch] = useState('');
  const [threadSearchOpen, setThreadSearchOpen] = useState(false);
  const [threadSearchQuery, setThreadSearchQuery] = useState('');
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatQuery, setNewChatQuery] = useState('');
  const [openingUserId, setOpeningUserId] = useState<number | null>(null);

  const [draft, setDraft] = usePersistedInput('', {
    storageKey: `huduma-dm-draft-${activeConversationId ?? 'none'}`,
  });
  const [replyToMessage, setReplyToMessage] = useState<DirectMessage | null>(null);
  const [activeQuoteDraft, setActiveQuoteDraft] = useState<DirectQuotedRoomPreview | null>(null);
  const [attachedFiles, setAttachedFiles] = useState<PendingAttachment[]>([]);
  const attachedFilesRef = useRef<PendingAttachment[]>([]);
  attachedFilesRef.current = attachedFiles;
  const [uploadingMessage, setUploadingMessage] = useState<UploadingDirectMessageState | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dragDepthRef = useRef(0);
  const [composerPreviewUrl, setComposerPreviewUrl] = useState<string | null>(null);
  const [dismissedComposerUrls, setDismissedComposerUrls] = useState<ReadonlySet<string>>(new Set());
  const [dismissedMessagePreviewKeys, setDismissedMessagePreviewKeys] = useState<
    ReadonlySet<string>
  >(new Set());
  const [showComposerEmoji, setShowComposerEmoji] = useState(false);
  const [reactionTargetMsgId, setReactionTargetMsgId] = useState<number | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<number | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    msg: DirectMessage;
    mode: 'media' | 'message';
    assetId?: number;
    assetName?: string;
  } | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{
    items: Array<{url: string; name: string; size?: number | null}>;
    index: number;
  } | null>(null);
  const [lightboxDirection, setLightboxDirection] = useState<1 | -1 | 0>(0);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    msg: DirectMessage;
    linkUrl?: string;
    selection?: string;
  } | null>(null);
  const [trustedHosts, setTrustedHosts] = useState<string[]>(readTrustedHosts);
  const [pendingExternalLink, setPendingExternalLink] = useState<{
    url: string;
    host: string;
  } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasNewBelow, setHasNewBelow] = useState(false);
  const [isNearBottom, setIsNearBottom] = useState(true);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordDurationRef = useRef<number>(0);

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastConvIdRef = useRef<number | null>(null);
  const prevMsgCountRef = useRef<number>(0);
  const markReadInFlightRef = useRef<number | null>(null);

  const isReadOnlyManager = Boolean(
    user?.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat'),
  );

  // Redirect unauthenticated visitors
  useEffect(() => {
    if (!isAuthLoading && !user) {
      void navigate({to: '/login', replace: true});
    }
  }, [isAuthLoading, user, navigate]);

  const {data: bootstrapData} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: api.getBootstrapStatus,
    staleTime: 60_000,
  });
  const branding: AppBranding | undefined = bootstrapData?.branding;
  const centreName = branding?.centerName || 'Huduma Centre';

  const {data: channelsData} = useQuery({
    queryKey: ['channels', user?.id ?? 'anon'],
    queryFn: api.getChannels,
    enabled: Boolean(user),
    staleTime: 30_000,
  });
  const allChannels: CachedChannel[] = channelsData?.channels || [];
  const generalChannel = useMemo(
    () => allChannels.find((c) => c.isGeneral) ?? null,
    [allChannels],
  );
  const departmentChannels = useMemo(
    () => allChannels.filter((c) => !c.isGeneral && c.roomType !== 'custom'),
    [allChannels],
  );

  const {data: conversationsData, isLoading: isConversationsLoading} = useQuery({
    queryKey: ['dm-conversations', user?.id ?? 'anon'],
    queryFn: api.getDirectConversations,
    enabled: Boolean(user),
    refetchInterval: wsConnected ? false : 10_000,
  });
  const conversations: DirectConversation[] = useMemo(
    () => conversationsData?.conversations || [],
    [conversationsData],
  );

  const totalDmUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [conversations],
  );

  const {
    data: threadData,
    isLoading: isThreadLoading,
    isError: isThreadError,
    error: threadError,
  } = useQuery({
    queryKey: ['dm-messages', activeConversationId ?? 0, user?.id ?? 'anon'],
    queryFn: () => api.getDirectMessages(activeConversationId!, {limit: 60}),
    enabled: Boolean(user && activeConversationId),
    refetchInterval: wsConnected ? false : 8_000,
  });

  const activeConversation = useMemo(() => {
    if (!activeConversationId) return null;
    return (
      conversations.find((c) => c.id === activeConversationId) ??
      threadData?.conversation ??
      null
    );
  }, [activeConversationId, conversations, threadData?.conversation]);

  const messages: DirectMessage[] = useMemo(
    () => threadData?.messages || [],
    [threadData?.messages],
  );
  const pagination = threadData?.pagination;

  const {data: directoryData, isLoading: isDirectoryLoading} = useQuery({
    queryKey: ['dm-users', newChatQuery.trim()],
    queryFn: () => api.getDirectUsers(newChatQuery),
    enabled: Boolean(user && newChatOpen),
  });
  const directoryUsers = directoryData?.users || [];

  useDocumentSeo(
    useMemo(
      () => ({
        title: activeConversation
          ? `${activeConversation.peer.name} — Private Chats · ${centreName}`
          : `Private Chats — ${centreName}`,
        description: `Private 1-on-1 direct messaging workspace at ${centreName}.`,
        path: pathname,
        noindex: true,
        siteName: 'Huduma Hub',
      }),
      [activeConversation, centreName, pathname],
    ),
  );

  // Sync quoted room message draft from URL query param ?quoteMsgId=
  useEffect(() => {
    const qId = typeof dmSearch?.quoteMsgId === 'number' ? dmSearch.quoteMsgId : undefined;
    if (activeConversationId && qId && qId > 0) {
      setActiveQuoteDraft(readQuotedRoomDraft(activeConversationId, qId));
    } else {
      setActiveQuoteDraft(null);
    }
  }, [activeConversationId, dmSearch?.quoteMsgId]);

  // Clear ephemeral thread UI state when switching conversations
  useEffect(() => {
    setReplyToMessage(null);
    setEditingMsgId(null);
    setEditingDraft('');
    setReactionTargetMsgId(null);
    setContextMenu(null);
    setThreadSearchOpen(false);
    setThreadSearchQuery('');
    setHasNewBelow(false);
    setIsNearBottom(true);
    setAttachedFiles((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      return [];
    });
  }, [activeConversationId]);

  // Mark conversation read whenever viewing and unread or new peer message arrives
  const latestThreadMsgId = messages[messages.length - 1]?.id ?? null;
  useEffect(() => {
    if (!user || !activeConversationId || !activeConversation) return;
    const latestFromPeer = [...messages].reverse().find((m) => m.senderId !== user.id);
    const hasUnread =
      (activeConversation.unreadCount || 0) > 0 ||
      Boolean(latestFromPeer && markReadInFlightRef.current !== latestFromPeer.id);

    if (!hasUnread) return;
    const targetMarkId = latestFromPeer?.id ?? latestThreadMsgId ?? 0;
    if (activeConversation.unreadCount === 0 && markReadInFlightRef.current === targetMarkId) {
      return;
    }
    markReadInFlightRef.current = targetMarkId;
    void api
      .markDirectConversationRead(activeConversationId)
      .then(() => {
        queryClient.setQueryData<{conversations: DirectConversation[]}>(
          ['dm-conversations', user.id],
          (old) => {
            if (!old) return old;
            return {
              ...old,
              conversations: old.conversations.map((c) =>
                c.id === activeConversationId ? {...c, unreadCount: 0} : c,
              ),
            };
          },
        );
      })
      .catch(() => {
        markReadInFlightRef.current = null;
      });
  }, [user, activeConversationId, activeConversation, messages, latestThreadMsgId, queryClient]);

  // Scroll handling
  const scrollToBottom = useCallback((smooth = true) => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth && !prefersReducedMotion ? 'smooth' : 'auto',
    });
    setHasNewBelow(false);
  }, [prefersReducedMotion]);

  useLayoutEffect(() => {
    if (!activeConversationId) return;
    if (lastConvIdRef.current !== activeConversationId && !isThreadLoading) {
      lastConvIdRef.current = activeConversationId;
      prevMsgCountRef.current = messages.length;
      const el = messagesContainerRef.current;
      if (el) el.scrollTop = el.scrollHeight;
      return;
    }
    if (messages.length > prevMsgCountRef.current) {
      const lastMsg = messages[messages.length - 1];
      if (isNearBottom || lastMsg?.senderId === user?.id) {
        scrollToBottom(true);
      } else {
        setHasNewBelow(true);
      }
    }
    prevMsgCountRef.current = messages.length;
  }, [activeConversationId, isThreadLoading, messages, isNearBottom, user?.id, scrollToBottom]);

  // Live composer URL preview detection
  const firstDraftUrl = useMemo(() => extractUrls(draft)[0] ?? null, [draft]);
  useEffect(() => {
    if (!firstDraftUrl || dismissedComposerUrls.has(firstDraftUrl)) {
      setComposerPreviewUrl(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setComposerPreviewUrl(firstDraftUrl);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [firstDraftUrl, dismissedComposerUrls]);

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      attachedFilesRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
    };
  }, []);

  const filteredConversations = useMemo(() => {
    const q = conversationSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.peer.name.toLowerCase().includes(q) ||
        (c.peer.departmentShortCode?.toLowerCase().includes(q) ?? false) ||
        (c.lastMessage?.content?.toLowerCase().includes(q) ?? false),
    );
  }, [conversations, conversationSearch]);

  const visibleMessages = useMemo(() => {
    const q = threadSearchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        (m.attachmentName?.toLowerCase().includes(q) ?? false) ||
        (m.quotedRoomMessage?.content?.toLowerCase().includes(q) ?? false),
    );
  }, [messages, threadSearchQuery]);

  const peerTyping = useMemo(() => {
    if (!activeConversationId || !user) return false;
    return dmTypingUsers.some(
      (t) => t.conversationId === activeConversationId && t.userId !== user.id,
    );
  }, [dmTypingUsers, activeConversationId, user]);

  const typingConvIds = useMemo(() => {
    if (!user) return new Set<number>();
    return new Set(
      dmTypingUsers.filter((t) => t.userId !== user.id).map((t) => t.conversationId),
    );
  }, [dmTypingUsers, user]);

  const handleOpenLink = useCallback(
    (url: string) => {
      const check = checkUrlSafety(url, {allowHost: getCurrentAllowHost()});
      if (!check.allowed) {
        toast.error(check.reason || 'Unsafe link blocked.');
        return;
      }
      try {
        const parsed = new URL(url);
        if (parsed.origin === window.location.origin) {
          if (parsed.pathname.startsWith('/')) {
            void navigate({href: `${parsed.pathname}${parsed.search}${parsed.hash}`});
            return;
          }
        }
        const host = parsed.hostname.replace(/^www\./, '');
        if (trustedHosts.includes(host)) {
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer nofollow';
          anchor.click();
          return;
        }
        setPendingExternalLink({url, host});
      } catch {
        toast.error('Invalid link URL.');
      }
    },
    [navigate, toast, trustedHosts],
  );

  const confirmOpenExternalLink = (rememberHost: boolean) => {
    if (!pendingExternalLink) return;
    if (rememberHost && !trustedHosts.includes(pendingExternalLink.host)) {
      const next = [...trustedHosts, pendingExternalLink.host];
      setTrustedHosts(next);
      try {
        window.localStorage.setItem(TRUSTED_HOSTS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    }
    const anchor = document.createElement('a');
    anchor.href = pendingExternalLink.url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer nofollow';
    anchor.click();
    setPendingExternalLink(null);
  };

  const copyToClipboard = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(msg);
    } catch {
      toast.error('Could not copy to clipboard.');
    }
  };

  const downloadAttachment = async (url: string, name: string) => {
    try {
      const token = getAuthToken();
      const headers: HeadersInit = {};
      if (token && isCrossOriginApi()) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(resolveApiUrl(url), {
        credentials: isCrossOriginApi() ? 'omit' : 'include',
        headers,
      });
      if (!res.ok) throw new Error('Failed to fetch file');
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = name || 'attachment';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch {
      toast.error('Unable to download file.');
    }
  };

  const handleOpenPeerChat = async (peerUserId: number) => {
    setOpeningUserId(peerUserId);
    try {
      const res = await api.openDirectConversation(peerUserId);
      await queryClient.invalidateQueries({queryKey: ['dm-conversations']});
      setNewChatOpen(false);
      setNewChatQuery('');
      void navigate({
        to: '/dm/$conversationId',
        params: {conversationId: String(res.conversation.id)},
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to start private chat.');
    } finally {
      setOpeningUserId(null);
    }
  };

  const appendFiles = useCallback(
    (incoming: File[]) => {
      if (incoming.length === 0) return;
      const valid: PendingAttachment[] = [];
      let totalSize = attachedFilesRef.current.reduce((s, a) => s + a.file.size, 0);

      for (const file of incoming) {
        if (attachedFilesRef.current.length + valid.length >= MAX_MESSAGE_MEDIA_COUNT) {
          toast.warning(`You can attach up to ${MAX_MESSAGE_MEDIA_COUNT} files per message.`);
          break;
        }
        if (!isAllowedUploadFile(file)) {
          toast.error(`Unsupported file type: ${file.name}`);
          continue;
        }
        if (totalSize + file.size >= maxMessageMediaBytes) {
          toast.error(`Total media upload size must be less than ${maxMessageMediaMb} MB.`);
          continue;
        }
        totalSize += file.size;
        valid.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          file,
          previewUrl: URL.createObjectURL(file),
          kind: inferLocalAttachmentKind(file),
        });
      }

      if (valid.length > 0) {
        setAttachedFiles((prev) => [...prev, ...valid]);
      }
    },
    [maxMessageMediaBytes, maxMessageMediaMb, toast],
  );

  const removeAttachedFile = (id: string) => {
    setAttachedFiles((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeConversationId || !user || isReadOnlyManager || uploadingMessage) return;

    const trimmed = draft.trim();
    const filesToSend = attachedFiles;
    if (!trimmed && filesToSend.length === 0) return;

    if (!isOnline) {
      toast.warning('Reconnect to the internet to send private messages.');
      return;
    }

    if (trimmed) {
      const check = checkTextAppropriateness(trimmed, {
        fieldLabel: 'Message',
        allowHost: getCurrentAllowHost(),
      });
      if (!check.allowed) {
        toast.error(check.reason || 'Message contains inappropriate content.');
        return;
      }
    }

    const clientTempId = `dm-${user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const quoteToSend = activeQuoteDraft?.roomMessageId ?? null;
    const replyIdToSend = replyToMessage?.id ?? null;

    stopDmTyping(activeConversationId);

    const totalBytes = filesToSend.reduce((sum, f) => sum + f.file.size, 0);
    setUploadingMessage({
      clientTempId,
      conversationId: activeConversationId,
      content: trimmed,
      files: filesToSend.map((f) => ({name: f.file.name, size: f.file.size, kind: f.kind})),
      loadedBytes: 0,
      totalBytes,
      percent: totalBytes > 0 ? 0 : 100,
    });

    try {
      const res = await api.sendDirectMessage({
        conversationId: activeConversationId,
        content: trimmed,
        replyToMessageId: replyIdToSend,
        quotedRoomMessageId: quoteToSend,
        clientTempId,
        files: filesToSend.map((f) => ({blob: f.file, name: f.file.name})),
        onUploadProgress:
          filesToSend.length > 0
            ? (prog) => {
                setUploadingMessage((prev) =>
                  prev && prev.clientTempId === clientTempId
                    ? {...prev, loadedBytes: prog.loaded, totalBytes: prog.total || totalBytes, percent: prog.percent}
                    : prev,
                );
              }
            : undefined,
      });

      setDraft('');
      setReplyToMessage(null);
      setComposerPreviewUrl(null);
      if (quoteToSend) {
        clearQuotedRoomDraft(activeConversationId, quoteToSend);
        setActiveQuoteDraft(null);
        if (dmSearch?.quoteMsgId) {
          void navigate({
            to: '/dm/$conversationId',
            params: {conversationId: String(activeConversationId)},
            replace: true,
          });
        }
      }
      setAttachedFiles((prev) => {
        prev.forEach((p) => URL.revokeObjectURL(p.previewUrl));
        return [];
      });

      queryClient.setQueryData<{
        conversation: DirectConversation;
        messages: DirectMessage[];
        pagination: {hasMore: boolean; nextBeforeId: number | null; limit: number};
      }>(['dm-messages', activeConversationId, user.id], (old) => {
        if (!old) return old;
        if (old.messages.some((m) => m.id === res.message.id)) return old;
        return {...old, messages: [...old.messages, res.message]};
      });
      void queryClient.invalidateQueries({queryKey: ['dm-conversations']});
      window.setTimeout(() => scrollToBottom(true), 40);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to send private message.');
    } finally {
      setUploadingMessage(null);
    }
  };

  const handleToggleReaction = async (messageId: number, emoji: string) => {
    if (isReadOnlyManager || !isOnline) return;
    setReactionTargetMsgId(null);
    try {
      const res = await api.toggleDirectReaction(messageId, emoji);
      if (activeConversationId && user) {
        queryClient.setQueryData<{
          conversation: DirectConversation;
          messages: DirectMessage[];
          pagination: {hasMore: boolean; nextBeforeId: number | null; limit: number};
        }>(['dm-messages', activeConversationId, user.id], (old) => {
          if (!old) return old;
          return {
            ...old,
            messages: old.messages.map((m) =>
              m.id === messageId ? {...m, reactions: res.reactions} : m,
            ),
          };
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update reaction.');
    }
  };

  const handleStartEdit = (msg: DirectMessage) => {
    setEditingMsgId(msg.id);
    setEditingDraft(msg.content);
    window.setTimeout(() => editTextareaRef.current?.focus(), 30);
  };

  const handleSaveEdit = async (msg: DirectMessage) => {
    const trimmed = editingDraft.trim();
    const hasMedia = getDirectMessageAttachments(msg).length > 0;
    if (!trimmed && !hasMedia) {
      toast.error('Message text cannot be empty. Delete the message instead.');
      return;
    }
    if (trimmed === msg.content) {
      setEditingMsgId(null);
      return;
    }
    if (trimmed) {
      const check = checkTextAppropriateness(trimmed, {
        fieldLabel: 'Message',
        allowHost: getCurrentAllowHost(),
      });
      if (!check.allowed) {
        toast.error(check.reason || 'Message contains inappropriate content.');
        return;
      }
    }
    setSavingEdit(true);
    try {
      const res = await api.editDirectMessage(msg.id, trimmed);
      if (activeConversationId && user) {
        queryClient.setQueryData<{
          conversation: DirectConversation;
          messages: DirectMessage[];
          pagination: {hasMore: boolean; nextBeforeId: number | null; limit: number};
        }>(['dm-messages', activeConversationId, user.id], (old) => {
          if (!old) return old;
          return {
            ...old,
            messages: old.messages.map((m) => (m.id === msg.id ? res.message : m)),
          };
        });
      }
      setEditingMsgId(null);
      void queryClient.invalidateQueries({queryKey: ['dm-conversations']});
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save edit.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm || deletingTarget) return;
    setDeletingTarget(true);
    try {
      if (deleteConfirm.mode === 'media') {
        await api.deleteDirectMessageMedia(deleteConfirm.msg.id, deleteConfirm.assetId);
      } else {
        await api.deleteDirectMessage(deleteConfirm.msg.id);
      }
      setDeleteConfirm(null);
      void queryClient.invalidateQueries({queryKey: ['dm-messages', activeConversationId]});
      void queryClient.invalidateQueries({queryKey: ['dm-conversations']});
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete.');
    } finally {
      setDeletingTarget(false);
    }
  };

  const loadEarlierMessages = async () => {
    if (!activeConversationId || !pagination?.hasMore || !pagination.nextBeforeId || loadingOlder) {
      return;
    }
    const container = messagesContainerRef.current;
    const prevHeight = container?.scrollHeight ?? 0;
    const prevTop = container?.scrollTop ?? 0;
    setLoadingOlder(true);
    try {
      const older = await api.getDirectMessages(activeConversationId, {
        before: pagination.nextBeforeId,
        limit: 60,
      });
      if (user) {
        queryClient.setQueryData<{
          conversation: DirectConversation;
          messages: DirectMessage[];
          pagination: {hasMore: boolean; nextBeforeId: number | null; limit: number};
        }>(['dm-messages', activeConversationId, user.id], (old) => {
          if (!old) return older;
          const existingIds = new Set(old.messages.map((m) => m.id));
          const merged = [
            ...older.messages.filter((m) => !existingIds.has(m.id)),
            ...old.messages,
          ];
          return {
            conversation: older.conversation,
            messages: merged,
            pagination: older.pagination,
          };
        });
      }
      window.requestAnimationFrame(() => {
        if (container) {
          const nextHeight = container.scrollHeight;
          container.scrollTop = prevTop + (nextHeight - prevHeight);
        }
      });
    } catch {
      toast.error('Unable to load earlier messages.');
    } finally {
      setLoadingOlder(false);
    }
  };

  const scrollToMessage = (messageId: number) => {
    const el = document.getElementById(`dm-msg-${messageId}`);
    if (!el) {
      toast.info('That message is earlier in the history.');
      return;
    }
    el.scrollIntoView({behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center'});
    setHighlightedMsgId(messageId);
    window.setTimeout(() => {
      setHighlightedMsgId((cur) => (cur === messageId ? null : cur));
    }, 1800);
  };

  // Voice recording handlers
  const startVoiceRecording = async () => {
    if (isRecording || !activeConversationId || isReadOnlyManager) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, {mimeType})
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      recordChunksRef.current = [];
      recordDurationRef.current = 0;
      setRecordingSec(0);
      setIsRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        setIsRecording(false);
        const blob = new Blob(recordChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size > 0) {
          const ext = (recorder.mimeType || '').includes('ogg') ? 'ogg' : 'webm';
          const file = new File([blob], `voice-note-${Date.now()}.${ext}`, {
            type: blob.type || 'audio/webm',
          });
          appendFiles([file]);
        }
      };

      recorder.start(250);
      recordTimerRef.current = window.setInterval(() => {
        recordDurationRef.current += 1;
        setRecordingSec(recordDurationRef.current);
      }, 1000);
    } catch {
      toast.error('Microphone permission is needed to record a voice note.');
    }
  };

  const stopVoiceRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  // Context menu helpers
  const dmLongPress = useTouchLongPress<DirectMessage>(({item, x, y}) => {
    setContextMenu({x, y, msg: item});
  });

  const openMessageMenu = (e: React.MouseEvent, msg: DirectMessage) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea')) return;
    e.preventDefault();
    const linkEl = target?.closest('a[data-link-url]') as HTMLAnchorElement | null;
    const selection = window.getSelection()?.toString().trim() || undefined;
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      msg,
      linkUrl: linkEl?.dataset.linkUrl,
      selection: selection && selection.length <= 500 ? selection : undefined,
    });
  };

  const buildContextMenu = (cm: NonNullable<typeof contextMenu>) => {
    const {msg, linkUrl, selection} = cm;
    const isOwn = msg.senderId === user?.id;
    const canInteract = !isReadOnlyManager;
    const items: MenuEntry[] = [];

    if (linkUrl) {
      items.push(
        {
          id: 'open-link',
          label: 'Open link',
          icon: <ExternalLink />,
          onSelect: () => handleOpenLink(linkUrl),
        },
        {
          id: 'copy-link',
          label: 'Copy link',
          icon: <Link2 />,
          onSelect: () => void copyToClipboard(linkUrl, 'Link copied.'),
        },
        {id: 'sep-link', separator: true},
      );
    }
    if (selection) {
      items.push({
        id: 'copy-selection',
        label: 'Copy',
        icon: <Copy />,
        onSelect: () => void copyToClipboard(selection, 'Copied.'),
      });
    }
    if (canInteract) {
      items.push(
        {
          id: 'react',
          label: 'Add reaction',
          icon: <Smile />,
          onSelect: () => setReactionTargetMsgId(msg.id),
        },
        {
          id: 'reply',
          label: 'Reply',
          icon: <Reply />,
          onSelect: () => {
            setReplyToMessage(msg);
            composerRef.current?.focus();
          },
        },
      );
      if (isOwn) {
        items.push({
          id: 'edit',
          label: 'Edit text',
          icon: <Pencil />,
          onSelect: () => handleStartEdit(msg),
        });
      }
    }
    if (msg.content) {
      items.push({
        id: 'copy-text',
        label: 'Copy text',
        icon: <Copy />,
        onSelect: () => void copyToClipboard(msg.content, 'Text copied.'),
      });
    }
    const msgAttachments = getDirectMessageAttachments(msg);
    const uploadedAttachments = msgAttachments.filter((a) => Boolean(a.url));
    if (uploadedAttachments.length > 0) {
      items.push({
        id: 'download-media',
        label:
          uploadedAttachments.length > 1
            ? `Download media (${uploadedAttachments.length})`
            : 'Download media',
        icon: <Download />,
        onSelect: () => {
          uploadedAttachments.forEach((att, idx) => {
            window.setTimeout(() => {
              void downloadAttachment(att.url, att.name || `attachment-${idx + 1}`);
            }, idx * 150);
          });
        },
      });
    }
    if (isOwn && !isReadOnlyManager) {
      const destructive: MenuEntry[] = [];
      if (uploadedAttachments.length > 0 && msg.content.trim().length > 0) {
        destructive.push({
          id: 'delete-media',
          label: uploadedAttachments.length > 1 ? 'Delete all media' : 'Delete attachment',
          danger: true,
          icon: <Trash2 />,
          onSelect: () => setDeleteConfirm({msg, mode: 'media'}),
        });
      }
      destructive.push({
        id: 'delete-msg',
        label: 'Delete message',
        danger: true,
        icon: <Trash2 />,
        onSelect: () => setDeleteConfirm({msg, mode: 'message'}),
      });
      items.push({id: 'sep-danger', separator: true}, ...destructive);
    }

    return {items, quick: canInteract ? QUICK_REACTIONS.slice(0, 4) : undefined};
  };

  // Keyboard shortcuts for Lightbox
  useEffect(() => {
    if (!lightboxImage) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxImage(null);
      } else if (e.key === 'ArrowRight' && lightboxImage.items.length > 1) {
        setLightboxDirection(1);
        setLightboxImage((prev) =>
          prev ? {...prev, index: (prev.index + 1) % prev.items.length} : null,
        );
      } else if (e.key === 'ArrowLeft' && lightboxImage.items.length > 1) {
        setLightboxDirection(-1);
        setLightboxImage((prev) =>
          prev
            ? {
                ...prev,
                index: (prev.index - 1 + prev.items.length) % prev.items.length,
              }
            : null,
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxImage]);

  if (isAuthLoading || !user) {
    return null;
  }

  const peerOnline = activeConversation
    ? onlineUserIds.includes(activeConversation.peer.id) || activeConversation.peer.isOnline
    : false;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-neutral-100">
      {/* Left Server Rail (Desktop) */}
      <nav
        aria-label="Workspace navigation"
        className="hidden w-[72px] shrink-0 flex-col items-center border-r border-neutral-200 bg-neutral-100 py-3 dark:border-neutral-800 dark:bg-neutral-900 lg:flex"
      >
        <div className="flex w-full flex-1 flex-col items-center gap-2 overflow-y-auto px-3 pb-2">
          <RailButton
            label="Private Chats"
            active
            accentColor="#059669"
            badge={totalDmUnread}
            onClick={() => {
              void navigate({to: '/dm'});
            }}
          >
            <MessageCircle className="h-5 w-5" />
          </RailButton>

          <div className="my-1 h-0.5 w-8 rounded-full bg-neutral-300 dark:bg-neutral-700" />

          <RailButton
            label={`${centreName} · #general`}
            accentColor="#059669"
            onClick={() => {
              void navigate({
                to: '/channels/$channelId',
                params: {channelId: generalChannel?.slug || 'general'},
              });
            }}
          >
            <CentreLogo
              logoUrl={branding?.logoUrl || generalChannel?.logoUrl}
              centerName={centreName}
              alt={centreName}
              size="md"
              framed={false}
              className="h-full w-full border-0"
            />
          </RailButton>

          {departmentChannels.map((ch) => (
            <RailButton
              key={ch.id}
              label={ch.name}
              accentColor={ch.accentColor || '#DC2626'}
              badge={user.role !== 'citizen' ? ch.openInquiries : 0}
              onClick={() => {
                void navigate({
                  to: '/channels/$channelId',
                  params: {channelId: ch.slug},
                });
              }}
            >
              {ch.logoUrl ? (
                <MediaImage
                  src={ch.logoUrl}
                  alt=""
                  wrapperClassName="h-full w-full"
                  placeholderContent={
                    <span className="text-[10px] font-bold" style={{color: ch.accentColor || undefined}}>
                      {ch.shortCode}
                    </span>
                  }
                  fallback={<span style={{color: ch.accentColor || undefined}}>{ch.shortCode}</span>}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span style={{color: ch.accentColor || undefined}}>{ch.shortCode}</span>
              )}
            </RailButton>
          ))}
        </div>
      </nav>

      {/* Conversations List Sidebar */}
      <aside
        aria-label="Private conversations"
        className={`flex h-full w-full shrink-0 flex-col border-r border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950 md:w-80 lg:w-84 ${
          activeConversationId ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-neutral-200 px-3 dark:border-neutral-800">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              to="/channels/$channelId"
              params={{channelId: generalChannel?.slug || 'general'}}
              aria-label="Back to chatrooms"
              title="Back to chatrooms"
              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-neutral-600 transition hover:bg-neutral-200/70 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white lg:hidden ${FOCUS_RING}`}
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate font-display text-base font-bold text-black dark:text-white">
                Private Chats
              </h1>
              {totalDmUnread > 0 && (
                <p className="text-[11px] font-medium text-emerald-600 tabular-nums dark:text-emerald-400">
                  {totalDmUnread} unread message{totalDmUnread === 1 ? '' : 's'}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Link
              to="/channels/$channelId"
              params={{channelId: generalChannel?.slug || 'general'}}
              title="Open #general chatroom"
              className={`hidden items-center gap-1 rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs font-medium text-neutral-700 transition hover:bg-neutral-100 hover:text-black dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white sm:inline-flex lg:hidden ${FOCUS_RING}`}
            >
              <Hash className="h-3.5 w-3.5" />
              <span>Rooms</span>
            </Link>
            {!isReadOnlyManager && (
              <Button
                size="sm"
                onClick={() => setNewChatOpen(true)}
                aria-label="Start new private chat"
                title="New private chat"
                className="gap-1.5"
              >
                <SquarePen className="h-3.5 w-3.5" />
                <span>New chat</span>
              </Button>
            )}
          </div>
        </div>

        <div className="border-b border-neutral-200 px-3 py-2 dark:border-neutral-800">
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400"
            />
            <Input
              value={conversationSearch}
              onChange={(e) => setConversationSearch(e.target.value)}
              placeholder="Search chats or people…"
              aria-label="Search private chats"
              className="h-8 pl-8 pr-7 text-xs"
            />
            {conversationSearch && (
              <button
                type="button"
                onClick={() => setConversationSearch('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-neutral-400 hover:text-black dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-1.5">
          {isConversationsLoading && conversations.length === 0 ? (
            <div className="flex items-center justify-center py-12 text-xs text-neutral-500 dark:text-neutral-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading conversations…
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                <MessageCircle className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-black dark:text-white">
                {conversationSearch.trim() ? 'No matching chats' : 'No private chats yet'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                {conversationSearch.trim()
                  ? 'Try another name or clear your search.'
                  : 'Message any member privately, or use “Reply privately” on any message in a chatroom.'}
              </p>
              {!conversationSearch.trim() && !isReadOnlyManager && (
                <Button
                  size="sm"
                  className="mt-4"
                  onClick={() => setNewChatOpen(true)}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Start a private chat</span>
                </Button>
              )}
            </div>
          ) : (
            <ul className="space-y-0.5">
              {filteredConversations.map((conv) => {
                const isSelected = conv.id === activeConversationId;
                const isPeerOnline = onlineUserIds.includes(conv.peer.id) || conv.peer.isOnline;
                const isConvTyping = typingConvIds.has(conv.id);
                const lastPreview = isConvTyping
                  ? 'typing…'
                  : conv.lastMessage
                    ? `${conv.lastMessage.senderId === user.id ? 'You: ' : ''}${
                        conv.lastMessage.content?.trim() ||
                        attachmentSummaryLabel(
                          conv.lastMessage.attachmentType,
                          conv.lastMessage.attachmentName,
                        )
                      }`
                    : 'No messages yet';

                return (
                  <li key={conv.id}>
                    <button
                      type="button"
                      onClick={() => {
                        void navigate({
                          to: '/dm/$conversationId',
                          params: {conversationId: String(conv.id)},
                        });
                      }}
                      className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-left transition ${FOCUS_RING} ${
                        isSelected
                          ? 'bg-neutral-200/80 text-black dark:bg-neutral-800 dark:text-white'
                          : 'text-neutral-800 hover:bg-neutral-200/50 dark:text-neutral-200 dark:hover:bg-neutral-900'
                      }`}
                    >
                      <UserAvatar
                        name={conv.peer.name}
                        color={conv.peer.avatarColor}
                        src={conv.peer.avatarUrl}
                        size="md"
                        online={isPeerOnline}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-black dark:text-white">
                              {conv.peer.name}
                            </span>
                            {conv.peer.departmentShortCode && (
                              <span className="shrink-0 font-mono text-[10px] font-semibold uppercase text-neutral-500 dark:text-neutral-400">
                                {conv.peer.departmentShortCode}
                              </span>
                            )}
                          </div>
                          <span
                            className={`shrink-0 font-mono text-[10px] tabular-nums ${
                              conv.unreadCount > 0
                                ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                : 'text-neutral-400 dark:text-neutral-500'
                            }`}
                          >
                            {formatConversationTime(
                              conv.lastMessage?.createdAt || conv.lastMessageAt,
                            )}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <span
                            className={`truncate text-xs ${
                              isConvTyping
                                ? 'font-medium text-emerald-600 dark:text-emerald-400'
                                : conv.unreadCount > 0
                                  ? 'font-medium text-neutral-800 dark:text-neutral-200'
                                  : 'text-neutral-500 dark:text-neutral-400'
                            }`}
                          >
                            {lastPreview}
                          </span>
                          {conv.unreadCount > 0 && (
                            <span className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-emerald-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                              {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Logged-in user footer bar */}
        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-t border-neutral-200 px-3 dark:border-neutral-800">
          <div className="flex min-w-0 items-center gap-2">
            <UserAvatar
              name={user.name}
              color={user.avatarColor}
              src={user.avatarUrl}
              size="sm"
              online={isOnline}
            />
            <div className="min-w-0 leading-tight">
              <div className="truncate text-xs font-semibold text-black dark:text-white">
                {user.name}
              </div>
              <div className="truncate text-[10px] text-neutral-500 dark:text-neutral-400">
                {roleLabel(user.role)}
              </div>
            </div>
          </div>
          <Link
            to="/settings"
            aria-label="Account settings"
            title="Account settings"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-200/70 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
          >
            <Settings className="h-4 w-4" />
          </Link>
        </div>
      </aside>

      {/* Main Conversation Pane */}
      <main
        className={`relative flex min-w-0 flex-1 flex-col bg-white dark:bg-neutral-950 ${
          activeConversationId ? 'flex' : 'hidden md:flex'
        }`}
        onDragEnter={(e) => {
          if (!activeConversationId || isReadOnlyManager) return;
          if (!e.dataTransfer?.types?.includes('Files')) return;
          e.preventDefault();
          dragDepthRef.current += 1;
          setIsDraggingFiles(true);
        }}
        onDragOver={(e) => {
          if (!activeConversationId || isReadOnlyManager) return;
          if (e.dataTransfer?.types?.includes('Files')) {
            e.preventDefault();
          }
        }}
        onDragLeave={() => {
          dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
          if (dragDepthRef.current === 0) setIsDraggingFiles(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragDepthRef.current = 0;
          setIsDraggingFiles(false);
          if (!activeConversationId || isReadOnlyManager) return;
          const dropped = Array.from(e.dataTransfer.files || []);
          appendFiles(dropped);
        }}
      >
        {doodleBackdropEnabled && <ChatDoodleBackdrop />}

        {isDraggingFiles && activeConversationId && (
          <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-white/80 backdrop-blur-xs dark:bg-neutral-950/80">
            <div className="rounded-2xl border-2 border-dashed border-emerald-600 bg-white px-8 py-6 text-center shadow-lg dark:bg-neutral-900">
              <Upload className="mx-auto h-7 w-7 text-emerald-600 dark:text-emerald-400" />
              <p className="mt-2 text-sm font-semibold text-black dark:text-white">
                Drop files to send privately
              </p>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                Up to {MAX_MESSAGE_MEDIA_COUNT} files, under {maxMessageMediaMb} MB total
              </p>
            </div>
          </div>
        )}

        {!activeConversationId ? (
          <div className="relative z-10 flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-neutral-200 bg-neutral-50 text-emerald-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-emerald-400">
              <MessageCircle className="h-7 w-7" />
            </div>
            <h2 className="mt-4 font-display text-xl font-bold text-black dark:text-white">
              Private Chats
            </h2>
            <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-neutral-500 dark:text-neutral-400">
              Select a conversation on the left, start a new private chat, or choose “Reply privately” on any message inside a chatroom.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {!isReadOnlyManager && (
                <Button onClick={() => setNewChatOpen(true)}>
                  <SquarePen className="h-4 w-4" />
                  <span>Start new chat</span>
                </Button>
              )}
              <Link
                to="/channels/$channelId"
                params={{channelId: generalChannel?.slug || 'general'}}
              >
                <Button variant="outline">
                  <Hash className="h-4 w-4" />
                  <span>Back to #general</span>
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <header className="relative z-10 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-neutral-200 bg-white/95 px-3 backdrop-blur-xs dark:border-neutral-800 dark:bg-neutral-950/95 sm:px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <Link
                  to="/dm"
                  aria-label="Back to private chats list"
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-neutral-600 transition hover:bg-neutral-100 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white md:hidden ${FOCUS_RING}`}
                >
                  <ArrowLeft className="h-4 w-4" />
                </Link>
                {activeConversation ? (
                  <>
                    <UserAvatar
                      name={activeConversation.peer.name}
                      color={activeConversation.peer.avatarColor}
                      src={activeConversation.peer.avatarUrl}
                      size="md"
                      online={peerOnline}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-display text-sm font-bold text-black dark:text-white sm:text-[15px]">
                          {activeConversation.peer.name}
                        </span>
                        <span className="hidden text-[11px] font-medium text-neutral-500 dark:text-neutral-400 sm:inline">
                          {roleLabel(activeConversation.peer.role)}
                          {activeConversation.peer.departmentShortCode
                            ? ` · ${activeConversation.peer.departmentShortCode}`
                            : ''}
                        </span>
                      </div>
                      <p
                        className={`truncate text-[11px] ${
                          peerTyping
                            ? 'font-medium text-emerald-600 dark:text-emerald-400'
                            : peerOnline
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        {peerTyping ? 'typing…' : peerOnline ? 'Online' : 'Offline'}
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-2 text-sm font-semibold text-neutral-500">
                    <Lock className="h-4 w-4" />
                    <span>Private conversation</span>
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <IconButton
                  label="Search in conversation"
                  active={threadSearchOpen}
                  onClick={() => {
                    setThreadSearchOpen((v) => !v);
                    if (threadSearchOpen) setThreadSearchQuery('');
                  }}
                >
                  <Search className="h-4 w-4" />
                </IconButton>
                <Link
                  to="/channels/$channelId"
                  params={{channelId: generalChannel?.slug || 'general'}}
                  title="Go to centre chatrooms"
                  className={`inline-flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition hover:bg-neutral-100 hover:text-black dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
                >
                  <Hash className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Chatrooms</span>
                </Link>
              </div>
            </header>

            {threadSearchOpen && (
              <div className="relative z-10 flex items-center gap-2 border-b border-neutral-200 bg-neutral-50 px-4 py-2 dark:border-neutral-800 dark:bg-neutral-900">
                <Search className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                <input
                  value={threadSearchQuery}
                  onChange={(e) => setThreadSearchQuery(e.target.value)}
                  placeholder="Search messages in this private chat…"
                  aria-label="Search messages in this chat"
                  autoFocus
                  className="min-w-0 flex-1 bg-transparent text-xs text-black placeholder:text-neutral-400 focus:outline-none dark:text-white"
                />
                {threadSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setThreadSearchQuery('')}
                    className="rounded p-1 text-neutral-400 hover:text-black dark:hover:text-white"
                    aria-label="Clear message search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Messages Scroll Container */}
            <div
              ref={messagesContainerRef}
              onScroll={() => {
                const el = messagesContainerRef.current;
                if (!el) return;
                const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
                setIsNearBottom(nearBottom);
                if (nearBottom) setHasNewBelow(false);
              }}
              className="relative z-10 flex-1 overflow-y-auto px-3 py-4 sm:px-6"
            >
              {isThreadError ? (
                <div className="mx-auto mt-10 max-w-md rounded-xl border border-red-200 bg-red-50 p-5 text-center dark:border-red-900/60 dark:bg-red-950/30">
                  <p className="text-sm font-semibold text-red-700 dark:text-red-300">
                    {threadError instanceof Error
                      ? threadError.message
                      : 'Unable to load this private conversation.'}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3"
                    onClick={() => void navigate({to: '/dm'})}
                  >
                    Back to Private Chats
                  </Button>
                </div>
              ) : isThreadLoading ? (
                <div className="flex items-center justify-center py-16 text-xs text-neutral-500 dark:text-neutral-400">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading messages…
                </div>
              ) : (
                <div className="mx-auto flex max-w-3xl flex-col">
                  {pagination?.hasMore && (
                    <div className="mb-4 flex justify-center">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void loadEarlierMessages()}
                        disabled={loadingOlder}
                      >
                        {loadingOlder ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Loading earlier…</span>
                          </>
                        ) : (
                          <span>Load earlier messages</span>
                        )}
                      </Button>
                    </div>
                  )}

                  {visibleMessages.length === 0 ? (
                    <div className="mx-auto my-12 max-w-sm rounded-xl border border-neutral-200 bg-white/90 p-5 text-center dark:border-neutral-800 dark:bg-neutral-900/90">
                      <Lock className="mx-auto h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                      <p className="mt-2 text-sm font-semibold text-black dark:text-white">
                        {threadSearchQuery.trim()
                          ? 'No matching messages'
                          : `Private chat with ${activeConversation?.peer.name || 'this user'}`}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                        {threadSearchQuery.trim()
                          ? 'Try a different search term.'
                          : 'Messages here are private 1-on-1 between the two of you.'}
                      </p>
                    </div>
                  ) : (
                    visibleMessages.map((msg, idx) => {
                      const prev = visibleMessages[idx - 1];
                      const isOwn = msg.senderId === user.id;
                      const newDay = !prev || dayKey(prev.createdAt) !== dayKey(msg.createdAt);
                      const grouped =
                        !newDay &&
                        prev &&
                        prev.senderId === msg.senderId &&
                        new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() <
                          5 * 60 * 1000;
                      const isHighlighted = highlightedMsgId === msg.id;
                      const attachments = getDirectMessageAttachments(msg);
                      const imageAtts = attachments.filter((a) => a.type === 'image');
                      const videoAtts = attachments.filter((a) => a.type === 'video');
                      const audioAtts = attachments.filter((a) => a.type === 'audio');
                      const docAtts = attachments.filter((a) => a.type === 'document');
                      const msgUrls = !isOwn || msg.content ? extractUrls(msg.content || '') : [];
                      const firstUrl = msgUrls[0] ?? null;
                      const previewKey = `${msg.id}:${firstUrl}`;
                      const showLinkPreview =
                        Boolean(firstUrl) && !dismissedMessagePreviewKeys.has(previewKey);

                      return (
                        <React.Fragment key={msg.clientTempId || msg.id}>
                          {newDay && (
                            <div
                              role="separator"
                              className="my-4 flex items-center gap-3 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400"
                            >
                              <span className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
                              <span className="rounded bg-neutral-100 px-2.5 py-0.5 dark:bg-neutral-900">
                                {formatDayLabel(msg.createdAt)}
                              </span>
                              <span className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
                            </div>
                          )}

                          <div
                            id={`dm-msg-${msg.id}`}
                            onContextMenu={(e) => openMessageMenu(e, msg)}
                            {...dmLongPress.getHandlers(msg)}
                            className={`group relative flex flex-col ${
                              isOwn ? 'items-end' : 'items-start'
                            } ${grouped ? 'mt-1' : 'mt-3'}`}
                          >
                            <div
                              className={`relative max-w-[88%] rounded-2xl border px-3.5 py-2 shadow-2xs transition sm:max-w-[74%] ${
                                isOwn
                                  ? 'rounded-tr-sm border-emerald-200/90 bg-emerald-50 text-black dark:border-emerald-900/60 dark:bg-emerald-950/35 dark:text-neutral-100'
                                  : 'rounded-tl-sm border-neutral-200 bg-white text-black dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100'
                              } ${
                                isHighlighted
                                  ? 'ring-2 ring-red-500/70'
                                  : ''
                              }`}
                            >
                              {/* Floating hover quick action bar */}
                              {!isReadOnlyManager && editingMsgId !== msg.id && (
                                <div
                                  className={`pointer-events-none absolute -top-4 ${
                                    isOwn ? 'left-0' : 'right-0'
                                  } z-20 flex items-center gap-0.5 rounded-md border border-neutral-200 bg-white p-0.5 opacity-0 shadow-md transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 dark:border-neutral-700 dark:bg-neutral-900 [@media(hover:none)]:hidden`}
                                >
                                  {QUICK_REACTIONS.slice(0, 3).map((em) => (
                                    <button
                                      key={em}
                                      type="button"
                                      aria-label={`React with ${em}`}
                                      onClick={() => void handleToggleReaction(msg.id, em)}
                                      className="flex h-6 w-6 items-center justify-center rounded text-xs transition hover:bg-neutral-100 dark:hover:bg-neutral-800"
                                    >
                                      {em}
                                    </button>
                                  ))}
                                  <IconButton
                                    label="Reply"
                                    className="h-6 w-6"
                                    onClick={() => {
                                      setReplyToMessage(msg);
                                      composerRef.current?.focus();
                                    }}
                                  >
                                    <Reply className="h-3.5 w-3.5" />
                                  </IconButton>
                                  {isOwn && (
                                    <IconButton
                                      label="Edit"
                                      className="h-6 w-6"
                                      onClick={() => handleStartEdit(msg)}
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </IconButton>
                                  )}
                                  <IconButton
                                    label="More actions"
                                    className="h-6 w-6"
                                    onClick={(e) => {
                                      const r = e.currentTarget.getBoundingClientRect();
                                      setContextMenu({x: r.right, y: r.bottom + 4, msg});
                                    }}
                                  >
                                    <MoreHorizontal className="h-3.5 w-3.5" />
                                  </IconButton>
                                </div>
                              )}

                              {/* Quoted chatroom message ("Reply privately" origin) */}
                              {msg.quotedRoomMessage && (
                                <Link
                                  to="/channels/$channelId"
                                  params={{channelId: msg.quotedRoomMessage.roomSlug}}
                                  hash={`msg-${msg.quotedRoomMessage.roomMessageId}`}
                                  className="mb-2 block rounded-lg border-l-4 border-red-600 bg-black/[0.04] px-2.5 py-1.5 text-left transition hover:bg-black/[0.07] dark:bg-white/[0.05] dark:hover:bg-white/[0.09]"
                                >
                                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-red-700 dark:text-red-400">
                                    <Hash className="h-3 w-3 shrink-0" aria-hidden />
                                    <span className="truncate">
                                      {msg.quotedRoomMessage.roomName} ·{' '}
                                      {msg.quotedRoomMessage.senderName}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 line-clamp-2 text-xs text-neutral-700 dark:text-neutral-300">
                                    {msg.quotedRoomMessage.content || 'Chatroom message'}
                                  </p>
                                </Link>
                              )}

                              {/* In-thread reply quote */}
                              {msg.replyTo && (
                                <button
                                  type="button"
                                  onClick={() => scrollToMessage(msg.replyTo!.id)}
                                  className="mb-2 block w-full rounded-lg border-l-4 border-emerald-600 bg-black/[0.04] px-2.5 py-1.5 text-left transition hover:bg-black/[0.07] dark:bg-white/[0.05] dark:hover:bg-white/[0.09]"
                                >
                                  <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                    <CornerUpLeft className="h-3 w-3 shrink-0" aria-hidden />
                                    <span className="truncate">{msg.replyTo.senderName}</span>
                                  </div>
                                  <p className="mt-0.5 line-clamp-2 text-xs text-neutral-600 dark:text-neutral-300">
                                    {msg.replyTo.content ||
                                      attachmentSummaryLabel(
                                        msg.replyTo.attachmentType,
                                        msg.replyTo.attachmentName,
                                        msg.replyTo.attachmentCount,
                                      )}
                                  </p>
                                </button>
                              )}

                              {/* Message content or inline edit */}
                              {editingMsgId === msg.id ? (
                                <div className="min-w-[220px] space-y-2 py-1">
                                  <Textarea
                                    ref={editTextareaRef}
                                    value={editingDraft}
                                    onChange={(e) => setEditingDraft(e.target.value)}
                                    rows={2}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') {
                                        e.preventDefault();
                                        setEditingMsgId(null);
                                      } else if (e.key === 'Enter' && !e.shiftKey) {
                                        e.preventDefault();
                                        void handleSaveEdit(msg);
                                      }
                                    }}
                                    className="text-sm"
                                  />
                                  <div className="flex justify-end gap-1.5">
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => setEditingMsgId(null)}
                                      disabled={savingEdit}
                                    >
                                      Cancel
                                    </Button>
                                    <Button
                                      size="sm"
                                      onClick={() => void handleSaveEdit(msg)}
                                      disabled={savingEdit}
                                    >
                                      {savingEdit ? 'Saving…' : 'Save'}
                                    </Button>
                                  </div>
                                </div>
                              ) : msg.content ? (
                                <div className="whitespace-pre-wrap break-words text-[14px] leading-relaxed">
                                  {renderPlainTextWithLinks(msg.content, handleOpenLink)}
                                </div>
                              ) : null}

                              {/* Image grid */}
                              {imageAtts.length > 0 && (
                                <div
                                  className={`mt-2 grid gap-1.5 ${
                                    imageAtts.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                                  }`}
                                >
                                  {imageAtts.map((img, i) => (
                                    <div key={img.id ?? `${img.url}-${i}`} className="group/att relative">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setLightboxDirection(0);
                                          setLightboxImage({
                                            items: imageAtts.map((a) => ({
                                              url: a.url,
                                              name: a.name,
                                              size: a.size,
                                            })),
                                            index: i,
                                          });
                                        }}
                                        className="block overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700"
                                      >
                                        <MediaImage
                                          src={img.url}
                                          alt={img.name || 'Image attachment'}
                                          loading="lazy"
                                          className="max-h-64 w-full object-cover"
                                        />
                                      </button>
                                      {isOwn && !isReadOnlyManager && img.id && (
                                        <button
                                          type="button"
                                          aria-label={`Delete ${img.name}`}
                                          onClick={() =>
                                            setDeleteConfirm({
                                              msg,
                                              mode: 'media',
                                              assetId: img.id,
                                              assetName: img.name,
                                            })
                                          }
                                          className="absolute right-1.5 top-1.5 rounded bg-black/70 p-1 text-white opacity-0 transition group-hover/att:opacity-100"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Videos */}
                              {videoAtts.length > 0 && (
                                <div className="mt-2 space-y-2">
                                  {videoAtts.map((vid, i) => (
                                    <div
                                      key={vid.id ?? `${vid.url}-${i}`}
                                      className="overflow-hidden rounded-lg border border-neutral-200 bg-black dark:border-neutral-700"
                                    >
                                      <MediaVideo
                                        src={vid.url}
                                        streamMb={videoStreamChunkMb}
                                        className="max-h-72 w-full"
                                      />
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Audio / Voice Notes */}
                              {audioAtts.length > 0 && (
                                <div className="mt-2 space-y-1.5">
                                  {audioAtts.map((aud, i) => (
                                    <VoiceNotePlayer
                                      key={aud.id ?? `${aud.url}-${i}`}
                                      src={aud.url}
                                      name={aud.name || 'Voice note'}
                                      accentColor="#059669"
                                      compact
                                      streamMb={videoStreamChunkMb}
                                      onDelete={
                                        isOwn && !isReadOnlyManager && aud.id
                                          ? () =>
                                              setDeleteConfirm({
                                                msg,
                                                mode: 'media',
                                                assetId: aud.id,
                                                assetName: aud.name,
                                              })
                                          : undefined
                                      }
                                    />
                                  ))}
                                </div>
                              )}

                              {/* Documents */}
                              {docAtts.length > 0 && (
                                <div className="mt-2 space-y-1.5">
                                  {docAtts.map((doc, i) => (
                                    <div
                                      key={doc.id ?? `${doc.url}-${i}`}
                                      className="flex items-center justify-between gap-2.5 rounded-lg border border-neutral-200 bg-white/80 px-2.5 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-950/60"
                                    >
                                      <div className="flex min-w-0 items-center gap-2">
                                        <FileText className="h-4 w-4 shrink-0 text-neutral-500" />
                                        <div className="min-w-0">
                                          <p className="truncate font-medium text-black dark:text-white">
                                            {doc.name}
                                          </p>
                                          {doc.size ? (
                                            <p className="text-[10px] text-neutral-500">
                                              {formatBytes(doc.size)}
                                            </p>
                                          ) : null}
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => void downloadAttachment(doc.url, doc.name)}
                                        aria-label={`Download ${doc.name}`}
                                        className="rounded p-1 text-neutral-600 hover:bg-neutral-200/70 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-800"
                                      >
                                        <Download className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Link preview */}
                              {showLinkPreview && firstUrl && (
                                <LinkPreviewCard
                                  url={firstUrl}
                                  online={isOnline}
                                  onOpen={handleOpenLink}
                                  onDismiss={() =>
                                    setDismissedMessagePreviewKeys((prev) => {
                                      const next = new Set(prev);
                                      next.add(previewKey);
                                      return next;
                                    })
                                  }
                                />
                              )}

                              {/* Timestamp + Edited */}
                              <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-neutral-500 dark:text-neutral-400">
                                {msg.editedAt && <span>(edited)</span>}
                                <time dateTime={msg.createdAt} className="font-mono tabular-nums">
                                  {formatTime(msg.createdAt)}
                                </time>
                                {isOwn && (
                                  <Check
                                    aria-hidden
                                    className="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                                  />
                                )}
                              </div>
                            </div>

                            {/* Reactions Row */}
                            {msg.reactions.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1 px-1">
                                {msg.reactions.map((rx) => {
                                  const reacted = rx.userIds.includes(user.id);
                                  return (
                                    <button
                                      key={rx.emoji}
                                      type="button"
                                      disabled={isReadOnlyManager || !isOnline}
                                      onClick={() => void handleToggleReaction(msg.id, rx.emoji)}
                                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition ${
                                        reacted
                                          ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                                          : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300'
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

                            {reactionTargetMsgId === msg.id && (
                              <div className="relative z-30 mt-1">
                                <EmojiPicker
                                  onSelect={(em) => void handleToggleReaction(msg.id, em)}
                                  onClose={() => setReactionTargetMsgId(null)}
                                />
                              </div>
                            )}
                          </div>
                        </React.Fragment>
                      );
                    })
                  )}

                  {uploadingMessage && uploadingMessage.conversationId === activeConversationId && (
                    <div className="mt-3 flex justify-end">
                      <div className="max-w-xs rounded-2xl rounded-tr-sm border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
                        <div className="flex items-center gap-2 font-medium text-emerald-800 dark:text-emerald-200">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>
                            Sending{' '}
                            {uploadingMessage.files.length > 0
                              ? `${uploadingMessage.files.length} file${uploadingMessage.files.length === 1 ? '' : 's'}… ${uploadingMessage.percent}%`
                              : 'message…'}
                          </span>
                        </div>
                        {uploadingMessage.files.length > 0 && (
                          <div className="mt-1.5 h-1.5 w-44 overflow-hidden rounded-full bg-emerald-200/70 dark:bg-emerald-900/60">
                            <div
                              className="h-full bg-emerald-600 transition-all duration-150"
                              style={{width: `${uploadingMessage.percent}%`}}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {peerTyping && (
                    <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      <span>{activeConversation?.peer.name || 'Typing'} is typing…</span>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>
              )}

              {hasNewBelow && (
                <button
                  type="button"
                  onClick={() => scrollToBottom(true)}
                  className="sticky bottom-3 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-black shadow-lg hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                  <span>New messages</span>
                </button>
              )}
            </div>

            {/* Composer */}
            <footer className="relative z-10 border-t border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950">
              {isReadOnlyManager ? (
                <div className="px-4 py-3 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  Read-only manager accounts cannot send or reply to private messages.
                </div>
              ) : (
                <div className="mx-auto max-w-3xl">
                  {/* Quoted chatroom message banner (Reply privately) */}
                  {activeQuoteDraft && (
                    <div className="flex items-start justify-between gap-2 border-b border-neutral-200 bg-red-50/70 px-4 py-2 dark:border-neutral-800 dark:bg-red-950/25">
                      <div className="min-w-0 flex-1 border-l-2 border-red-600 pl-2.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-red-700 dark:text-red-400">
                          <Hash className="h-3 w-3 shrink-0" />
                          <span className="truncate">
                            Replying privately to {activeQuoteDraft.senderName} in{' '}
                            {activeQuoteDraft.roomName}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-neutral-700 dark:text-neutral-300">
                          {activeQuoteDraft.content || 'Quoted message'}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="Remove quoted chatroom message"
                        onClick={() => {
                          clearQuotedRoomDraft(activeConversationId, activeQuoteDraft.roomMessageId);
                          setActiveQuoteDraft(null);
                          if (dmSearch?.quoteMsgId) {
                            void navigate({
                              to: '/dm/$conversationId',
                              params: {conversationId: String(activeConversationId)},
                              replace: true,
                            });
                          }
                        }}
                        className="rounded p-1 text-neutral-500 hover:bg-neutral-200/70 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {/* In-thread reply banner */}
                  {replyToMessage && (
                    <div className="flex items-start justify-between gap-2 border-b border-neutral-200 bg-neutral-50 px-4 py-2 dark:border-neutral-800 dark:bg-neutral-900">
                      <div className="min-w-0 flex-1 border-l-2 border-emerald-600 pl-2.5">
                        <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Replying to {replyToMessage.senderName}
                        </p>
                        <p className="truncate text-xs text-neutral-600 dark:text-neutral-300">
                          {replyToMessage.content ||
                            attachmentSummaryLabel(
                              replyToMessage.attachmentType,
                              replyToMessage.attachmentName,
                              replyToMessage.attachments?.length,
                            )}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="Cancel reply"
                        onClick={() => setReplyToMessage(null)}
                        className="rounded p-1 text-neutral-500 hover:bg-neutral-200/70 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Composer link preview */}
                  {composerPreviewUrl && (
                    <ComposerLinkPreviewCard
                      url={composerPreviewUrl}
                      online={isOnline}
                      onOpen={handleOpenLink}
                      onDismiss={() => {
                        setDismissedComposerUrls((prev) => {
                          const next = new Set(prev);
                          next.add(composerPreviewUrl);
                          return next;
                        });
                        setComposerPreviewUrl(null);
                      }}
                    />
                  )}

                  {/* Pending attachments preview strip */}
                  {attachedFiles.length > 0 && (
                    <div className="flex flex-wrap gap-2 border-b border-neutral-200 bg-neutral-50 px-4 py-2.5 dark:border-neutral-800 dark:bg-neutral-900">
                      {attachedFiles.map((att) => (
                        <div
                          key={att.id}
                          className="relative flex items-center gap-2 rounded-lg border border-neutral-200 bg-white p-1.5 pr-7 text-xs dark:border-neutral-700 dark:bg-neutral-950"
                        >
                          {att.kind === 'image' ? (
                            <img
                              src={att.previewUrl}
                              alt={att.file.name}
                              className="h-10 w-10 rounded object-cover"
                            />
                          ) : att.kind === 'video' ? (
                            <Film className="h-5 w-5 text-neutral-500" />
                          ) : att.kind === 'audio' ? (
                            <Mic className="h-5 w-5 text-emerald-600" />
                          ) : (
                            <FileText className="h-5 w-5 text-neutral-500" />
                          )}
                          <div className="max-w-[140px]">
                            <p className="truncate font-medium text-black dark:text-white">
                              {att.file.name}
                            </p>
                            <p className="text-[10px] text-neutral-500">
                              {formatBytes(att.file.size)}
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Remove ${att.file.name}`}
                            onClick={() => removeAttachedFile(att.id)}
                            className="absolute right-1 top-1 rounded p-0.5 text-neutral-400 hover:text-black dark:hover:text-white"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => void handleSend(e)}
                    className="relative flex items-end gap-2 px-3 py-2.5 sm:px-4"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/*,video/*,audio/*,.pdf,.txt,.doc,.docx,.csv"
                      className="hidden"
                      onChange={(e) => {
                        const list = Array.from(e.target.files || []);
                        appendFiles(list);
                        e.target.value = '';
                      }}
                    />

                    <IconButton
                      label="Attach files"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={!isOnline || Boolean(uploadingMessage)}
                    >
                      <Paperclip className="h-4 w-4" />
                    </IconButton>

                    {isRecording ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={stopVoiceRecording}
                        className="shrink-0 gap-1.5"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" />
                        <span className="font-mono tabular-nums">
                          {formatRecordingClock(recordingSec)}
                        </span>
                      </Button>
                    ) : (
                      <IconButton
                        label="Record voice note"
                        onClick={() => void startVoiceRecording()}
                        disabled={!isOnline || Boolean(uploadingMessage)}
                      >
                        <Mic className="h-4 w-4" />
                      </IconButton>
                    )}

                    <div className="relative flex-1">
                      <Textarea
                        ref={composerRef}
                        value={draft}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setDraft(nextVal);
                          if (activeConversationId) {
                            if (nextVal.trim()) {
                              sendDmTyping(activeConversationId);
                            } else {
                              stopDmTyping(activeConversationId);
                            }
                          }
                        }}
                        onBlur={() => {
                          if (activeConversationId) stopDmTyping(activeConversationId);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSend();
                          }
                        }}
                        onPaste={(e) => {
                          const pastedFiles = Array.from(e.clipboardData?.files || []);
                          if (pastedFiles.length > 0) {
                            e.preventDefault();
                            appendFiles(pastedFiles);
                          }
                        }}
                        placeholder={
                          activeConversation
                            ? `Message ${activeConversation.peer.name} privately…`
                            : 'Write a private message…'
                        }
                        rows={1}
                        className="max-h-36 min-h-[40px] resize-none py-2.5 pr-9 text-sm"
                      />
                      <button
                        type="button"
                        aria-label="Insert emoji"
                        onClick={() => setShowComposerEmoji((v) => !v)}
                        className="absolute bottom-2 right-2 rounded p-1 text-neutral-400 hover:text-black dark:hover:text-white"
                      >
                        <Smile className="h-4 w-4" />
                      </button>

                      {showComposerEmoji && (
                        <div className="absolute bottom-12 right-0 z-30">
                          <EmojiPicker
                            onSelect={(em) => {
                              setDraft((prev) => `${prev}${em}`);
                              setShowComposerEmoji(false);
                              composerRef.current?.focus();
                            }}
                            onClose={() => setShowComposerEmoji(false)}
                          />
                        </div>
                      )}
                    </div>

                    <Button
                      type="submit"
                      disabled={
                        (!draft.trim() && attachedFiles.length === 0) ||
                        !isOnline ||
                        Boolean(uploadingMessage)
                      }
                      aria-label="Send private message"
                      className="h-10 shrink-0 px-3.5"
                    >
                      {uploadingMessage ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                    </Button>
                  </form>
                </div>
              )}
            </footer>
          </>
        )}
      </main>

      {/* New Private Chat User Picker Dialog */}
      <Dialog open={newChatOpen} onOpenChange={setNewChatOpen}>
        <DialogHeader>
          <DialogTitle>New Private Chat</DialogTitle>
          <DialogDescription>
            Choose any active member or department officer to start a private 1-on-1 conversation.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <Input
              value={newChatQuery}
              onChange={(e) => setNewChatQuery(e.target.value)}
              placeholder="Search by name or department code…"
              autoFocus
              className="pl-9"
            />
          </div>

          <div className="max-h-72 overflow-y-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
            {isDirectoryLoading ? (
              <div className="flex items-center justify-center py-8 text-xs text-neutral-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Loading members…
              </div>
            ) : directoryUsers.length === 0 ? (
              <p className="py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                No matching users found.
              </p>
            ) : (
              <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {directoryUsers.map((person) => {
                  const personOnline = onlineUserIds.includes(person.id) || person.isOnline;
                  return (
                    <li key={person.id}>
                      <button
                        type="button"
                        disabled={openingUserId === person.id}
                        onClick={() => void handleOpenPeerChat(person.id)}
                        className={`flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition hover:bg-neutral-50 dark:hover:bg-neutral-900 ${FOCUS_RING}`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <UserAvatar
                            name={person.name}
                            color={person.avatarColor}
                            src={person.avatarUrl}
                            size="sm"
                            online={personOnline}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-black dark:text-white">
                              {person.name}
                            </p>
                            <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                              {roleLabel(person.role)}
                              {person.departmentShortCode ? ` · ${person.departmentShortCode}` : ''}
                              {personOnline ? ' · Online' : ''}
                            </p>
                          </div>
                        </div>
                        {openingUserId === person.id ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-neutral-400" />
                        ) : (
                          <MessageCircle className="h-4 w-4 shrink-0 text-neutral-400" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setNewChatOpen(false)}>
            Close
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Message Context Menu */}
      {contextMenu && (
        <MessageContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          {...(() => {
            const built = buildContextMenu(contextMenu);
            return {
              quickReactions: built.quick,
              onReact: (em: string) => void handleToggleReaction(contextMenu.msg.id, em),
              items: built.items,
            };
          })()}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteConfirm)}
        onOpenChange={(open) => {
          if (!open && !deletingTarget) setDeleteConfirm(null);
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {deleteConfirm?.mode === 'media'
              ? deleteConfirm.assetName
                ? `Delete ${deleteConfirm.assetName}?`
                : 'Delete media attachments?'
              : 'Delete private message?'}
          </DialogTitle>
          <DialogDescription>
            {deleteConfirm?.mode === 'media'
              ? 'This removes the selected attachment(s) permanently from this private conversation.'
              : 'This removes the message and any uploaded files from this private conversation.'}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={deletingTarget}
            onClick={() => setDeleteConfirm(null)}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={deletingTarget}
            onClick={() => void handleConfirmDelete()}
          >
            {deletingTarget ? 'Deleting…' : 'Delete'}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* External Link Safety Dialog */}
      <Dialog
        open={Boolean(pendingExternalLink)}
        onOpenChange={(open) => {
          if (!open) setPendingExternalLink(null);
        }}
      >
        <DialogHeader>
          <DialogTitle>Open external link?</DialogTitle>
          <DialogDescription>
            You are leaving Huduma Hub to visit{' '}
            <span className="font-semibold text-black dark:text-white">
              {pendingExternalLink?.host}
            </span>
            .
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <p className="break-all rounded-lg border border-neutral-200 bg-neutral-50 p-2.5 font-mono text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
            {pendingExternalLink?.url}
          </p>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setPendingExternalLink(null)}>
            Cancel
          </Button>
          <Button variant="outline" onClick={() => confirmOpenExternalLink(true)}>
            Trust site &amp; open
          </Button>
          <Button onClick={() => confirmOpenExternalLink(false)}>Open link</Button>
        </DialogFooter>
      </Dialog>

      {/* Image Lightbox */}
      <AnimatePresence>
        {lightboxImage && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Image preview"
            initial={prefersReducedMotion ? {opacity: 0} : {opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            transition={FAST_TRANSITION}
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-[80] flex flex-col bg-black/92 p-4 text-white backdrop-blur-sm"
          >
            <div className="flex items-center justify-between gap-4 pb-3">
              <div className="flex min-w-0 items-center gap-2 text-xs text-neutral-300">
                <ImageIcon className="h-4 w-4 shrink-0" />
                <span className="truncate font-medium">
                  {lightboxImage.items[lightboxImage.index]?.name || 'Image'}
                </span>
                {lightboxImage.items.length > 1 && (
                  <span className="font-mono text-neutral-400 tabular-nums">
                    {lightboxImage.index + 1} / {lightboxImage.items.length}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const cur = lightboxImage.items[lightboxImage.index];
                    if (cur) void downloadAttachment(cur.url, cur.name);
                  }}
                  aria-label="Download image"
                  className="rounded-lg bg-white/10 p-2 text-white transition hover:bg-white/20"
                >
                  <Download className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  aria-label="Close preview"
                  className="rounded-lg bg-white/10 p-2 text-white transition hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="relative flex min-h-0 flex-1 items-center justify-center">
              {lightboxImage.items.length > 1 && (
                <button
                  type="button"
                  aria-label="Previous image"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxDirection(-1);
                    setLightboxImage((prev) =>
                      prev
                        ? {
                            ...prev,
                            index: (prev.index - 1 + prev.items.length) % prev.items.length,
                          }
                        : null,
                    );
                  }}
                  className="absolute left-2 z-10 rounded-full bg-black/60 p-2 text-white transition hover:bg-black/80"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
              )}

              <LightboxStageImage
                url={lightboxImage.items[lightboxImage.index]?.url || ''}
                name={lightboxImage.items[lightboxImage.index]?.name || 'Image'}
                index={lightboxImage.index}
                direction={lightboxDirection}
                prefersReducedMotion={prefersReducedMotion}
                streamMb={videoStreamChunkMb}
                sizeBytes={lightboxImage.items[lightboxImage.index]?.size}
              />

              {lightboxImage.items.length > 1 && (
                <button
                  type="button"
                  aria-label="Next image"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxDirection(1);
                    setLightboxImage((prev) =>
                      prev ? {...prev, index: (prev.index + 1) % prev.items.length} : null,
                    );
                  }}
                  className="absolute right-2 z-10 rounded-full bg-black/60 p-2 text-white transition hover:bg-black/80"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
