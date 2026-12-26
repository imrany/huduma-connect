import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useParams, useSearch} from '@tanstack/react-router';
import {
  ArrowDown,
  BellOff,
  BookmarkCheck,
  Building2,
  CalendarCheck2,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Copy,
  CornerUpLeft,
  Download,
  ExternalLink,
  FileText,
  Handshake,
  Hash,
  HelpCircle,
  Image as ImageIcon,
  Info,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Maximize2,
  Megaphone,
  Menu,
  MessageCircle,
  Mic,
  Monitor,
  Moon,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Phone,
  Pin,
  Plus,
  QrCode,
  Reply,
  ScrollText,
  Search,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  Smile,
  Sparkles,
  Square,
  Sun,
  Terminal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {CategoryHeader} from '../components/chat/CategoryHeader.tsx';
import {ChatDoodleBackdrop} from '../components/chat/ChatDoodleBackdrop.tsx';
import {
  DirectChatConfirmDialog,
  buildDirectChatMenuEntries,
  renderDirectChatRowTrailing,
  sortDirectConversations,
  type DirectChatConfirmState,
} from '../components/chat/DirectChatMenu.tsx';
import {IconButton} from '../components/chat/IconButton.tsx';
import {LightboxStageImage} from '../components/chat/LightboxStageImage.tsx';
import {ComposerLinkPreviewCard, LinkPreviewCard} from '../components/chat/LinkPreviewCards.tsx';
import {MarkdownComposer} from '../components/chat/MarkdownComposer.tsx';
import {MessageContextMenu, type MenuEntry} from '../components/chat/MessageContextMenu.tsx';
import {
  QuickRepliesDialog,
  loadQuickReplies,
  saveQuickReplies,
  type QuickReplySnippet,
} from '../components/chat/QuickRepliesDialog.tsx';
import {renderMarkdown} from '../lib/markdown.tsx';
import {
  SlashCommandPalette,
  SlashCommandsHelpDialog,
  detectSlashTrigger,
  filterSlashCommands,
  matchSubmittedSlashCommand,
  type SlashArgOption,
  type SlashCommandDef,
  type SlashTrigger,
} from '../components/chat/SlashCommandPalette.tsx';
import {RailButton} from '../components/chat/RailButton.tsx';
import {VideoLightbox, type VideoLightboxItem} from '../components/chat/VideoLightbox.tsx';
import {VoiceCallBanner} from '../components/chat/VoiceCallBanner.tsx';
import {VoiceNotePlayer} from '../components/chat/VoiceNotePlayer.tsx';
import {useMediaLightboxChrome} from '../lib/useMediaLightboxChrome.ts';
import {useMediaViewerGestures} from '../lib/useMediaViewerGestures.ts';
import {useVoiceCall} from '../context/VoiceCallContext.tsx';
import {DepartmentIcon} from '../components/DepartmentIcon.tsx';
import {EmojiPicker, QUICK_REACTIONS} from '../components/EmojiPicker.tsx';
import {CentreLogo, HudumaLogoMark} from '../components/HudumaLogo.tsx';
import {MediaImage, MediaVideo} from '../components/MediaPlaceholder.tsx';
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
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  getAuthToken,
  isCrossOriginApi,
  resolveApiUrl,
  type AppBranding,
  type AvailableDepartment,
  type CentreEvent,
  type DirectConversation,
  type DirectMessage,
  type DirectPeerSummary,
  type DirectQuotedRoomPreview,
  type ThemeMode,
} from '../lib/api.ts';
import {formatEventTimeWindow, todayIsoDate} from '../lib/events.ts';
import {pauseAllMedia, streamAssetInChunks} from '../lib/mediaPlaybackManager.ts';
import {FAST_TRANSITION} from '../lib/motion.ts';
import {
  cacheChannels,
  type CachedChannel,
  type MessageAttachment,
} from '../lib/offlineDb.ts';
import {formatManagerRightsSummary, hasAdminRight} from '../lib/permissions.ts';
import {checkTextAppropriateness, checkUrlSafety} from '../lib/profanityFilter.ts';
import {
  readCachedChannelsPayload,
  readCachedEventsPayload,
  writeCachedChannelsPayload,
  writeCachedEventsPayload,
} from '../lib/pwaCache.ts';
import {useDocumentSeo} from '../lib/seo.ts';
import {useHorizontalSwipe, useTouchLongPress} from '../lib/touchGestures.ts';
import {useAdminAttention} from '../lib/useAdminAttention.ts';
import {usePersistedInput} from '../lib/usePersistedInput.ts';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

const QUOTED_ROOM_STORAGE_PREFIX = 'huduma-dm-quoted-room:';
const TRUSTED_HOSTS_KEY = 'huduma-trusted-link-hosts';
const MAX_MESSAGE_MEDIA_COUNT = 10;

export function saveQuotedRoomDraft(
  conversationId: number,
  preview: DirectQuotedRoomPreview,
): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      `${QUOTED_ROOM_STORAGE_PREFIX}${conversationId}`,
      JSON.stringify(preview),
    );
  } catch {
    // ignore storage errors
  }
}

function readQuotedRoomDraft(conversationId: number): DirectQuotedRoomPreview | null {
  if (typeof window === 'undefined' || !conversationId) return null;
  try {
    const raw = window.sessionStorage.getItem(`${QUOTED_ROOM_STORAGE_PREFIX}${conversationId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DirectQuotedRoomPreview>;
    if (
      typeof parsed.roomMessageId === 'number' &&
      typeof parsed.roomSlug === 'string' &&
      typeof parsed.roomName === 'string'
    ) {
      return {
        roomMessageId: parsed.roomMessageId,
        roomSlug: parsed.roomSlug,
        roomName: parsed.roomName,
        senderName: parsed.senderName || 'Member',
        content: parsed.content || '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function clearQuotedRoomDraft(conversationId: number): void {
  if (typeof window === 'undefined' || !conversationId) return;
  try {
    window.sessionStorage.removeItem(`${QUOTED_ROOM_STORAGE_PREFIX}${conversationId}`);
  } catch {
    // ignore storage errors
  }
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

function roleBadge(role: string): string | null {
  if (role === 'admin') return 'Admin';
  if (role === 'manager') return 'Manager';
  if (role === 'department') return 'Officer';
  return null;
}

function formatRecordingClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

type LocalMediaKind = 'image' | 'video' | 'audio' | 'document';

type PendingAttachment = {
  id: string;
  file: File;
  previewUrl: string;
  kind: LocalMediaKind;
  durationSec?: number;
};

type UploadingDmState = {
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
  if (mime.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp)$/.test(name)) {
    return 'image';
  }
  if (mime.startsWith('video/') || /\.(mp4|mov|m4v|mkv|avi|3gp)$/.test(name)) {
    return 'video';
  }
  if (
    mime.startsWith('audio/') ||
    /\.(mp3|wav|ogg|opus|flac|weba|webm|m4a|aac)$/.test(name)
  ) {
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

function getDmAttachments(msg: DirectMessage): MessageAttachment[] {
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

function readTrustedHosts(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(TRUSTED_HOSTS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((h): h is string => typeof h === 'string') : [];
  } catch {
    return [];
  }
}

function renderDmText(
  text: string,
  onOpenLink: (url: string) => void,
  trailing?: React.ReactNode,
): React.ReactNode {
  if (!text) return trailing ?? null;
  const allowHost = getCurrentAllowHost();

  const renderSafeLink = (label: React.ReactNode, href: string, key: string): React.ReactNode => {
    const linkSafety = checkUrlSafety(href, {allowHost});
    if (!linkSafety.allowed) {
      return (
        <span
          key={key}
          title={linkSafety.reason || 'Blocked unsafe or inappropriate link'}
          className="inline-block rounded bg-neutral-200/80 px-1.5 py-0.5 text-xs font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400"
        >
          [Blocked link]
        </span>
      );
    }
    return (
      <a
        key={key}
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
        {label}
      </a>
    );
  };

  const renderPlain = (chunk: string, keyPrefix: string): React.ReactNode => {
    const out: React.ReactNode[] = [];
    let k = 0;
    let last = 0;
    for (const m of chunk.matchAll(URL_PATTERN)) {
      const start = m.index ?? 0;
      if (start > 0 && /[@A-Za-z0-9_]/.test(chunk[start - 1])) continue;
      const shown = cleanUrlMatch(m[0]);
      const href = normalizeUrl(shown);
      if (!href) continue;
      if (start > last) {
        out.push(<React.Fragment key={`${keyPrefix}t${k++}`}>{chunk.slice(last, start)}</React.Fragment>);
      }
      out.push(renderSafeLink(shown, href, `${keyPrefix}u${k++}`));
      last = start + shown.length;
    }
    if (last < chunk.length) {
      out.push(<React.Fragment key={`${keyPrefix}t${k++}`}>{chunk.slice(last)}</React.Fragment>);
    }
    return out;
  };

  return renderMarkdown(text, {renderPlain, renderLink: renderSafeLink, trailing});
}

export const DirectMessagesPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const params = useParams({strict: false}) as {conversationId?: string};
  const search = useSearch({strict: false}) as {quoteMsgId?: number; profile?: boolean};

  const parsedConvId = params.conversationId ? Number(params.conversationId) : NaN;
  const activeConversationId =
    Number.isFinite(parsedConvId) && parsedConvId > 0 && Number.isInteger(parsedConvId)
      ? parsedConvId
      : null;

  const {
    user,
    isAuthLoading,
    isBootstrapLoading,
    isOnline,
    wsConnected,
    onlineUserIds,
    dmTypingUsers,
    maxMessageMediaMb,
    maxMessageMediaBytes,
    citizenToCitizenDmEnabled,
    doodleBackdropEnabled,
    setDoodleBackdropEnabled,
    themeMode,
    themeForced,
    setUserThemePreference,
    videoStreamChunkMb,
    logout,
    sendDmTyping,
    stopDmTyping,
  } = useHuduma();

  const toast = useToast();
  const voiceCall = useVoiceCall();
  const prefersReducedMotion = useReducedMotion();
  const {attentionCount: adminAttentionCount} = useAdminAttention();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileRightDrawerOpen, setMobileRightDrawerOpen] = useState(false);
  const [sidePanelOpen, setSidePanelOpen] = useState(false);
  const [newChatModalOpen, setNewChatModalOpen] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [debouncedUserSearch, setDebouncedUserSearch] = useState('');
  const [openingPeerId, setOpeningPeerId] = useState<number | null>(null);

  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem('huduma-workspace-collapsed');
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, boolean>;
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return {};
  });

  const toggleSectionCollapsed = useCallback((sectionId: string) => {
    setCollapsedSections((prev) => {
      const next = {...prev, [sectionId]: !prev[sectionId]};
      try {
        window.localStorage.setItem('huduma-workspace-collapsed', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const isSectionCollapsed = useCallback(
    (sectionId: string) => Boolean(collapsedSections[sectionId]),
    [collapsedSections],
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [draft, setDraft] = usePersistedInput('', {
    storageKey: `huduma-dm-draft-${activeConversationId ?? 'index'}`,
  });
  const [quotedRoomDraft, setQuotedRoomDraft] = useState<DirectQuotedRoomPreview | null>(null);
  const [replyToMessage, setReplyToMessage] = useState<DirectMessage | null>(null);
  const [attachedFiles, setAttachedFiles] = useState<PendingAttachment[]>([]);
  const attachedFilesRef = useRef<PendingAttachment[]>([]);
  attachedFilesRef.current = attachedFiles;
  const [uploadingMessage, setUploadingMessage] = useState<UploadingDmState | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dragDepthRef = useRef(0);
  const [composerPreviewUrl, setComposerPreviewUrl] = useState<string | null>(null);
  const [dismissedComposerUrls, setDismissedComposerUrls] = useState<ReadonlySet<string>>(new Set());
  const [showComposerEmoji, setShowComposerEmoji] = useState(false);
  const [slashTrigger, setSlashTrigger] = useState<SlashTrigger | null>(null);
  const [slashHighlightIdx, setSlashHighlightIdx] = useState(0);
  const [showSlashHelp, setShowSlashHelp] = useState(false);
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const [quickReplies, setQuickReplies] = useState<QuickReplySnippet[]>(() =>
    loadQuickReplies(user?.id),
  );
  useEffect(() => {
    setQuickReplies(loadQuickReplies(user?.id));
  }, [user?.id]);
  const desktopSearchInputRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [reactionTargetMsgId, setReactionTargetMsgId] = useState<number | null>(null);
  const [actionsMsgId, setActionsMsgId] = useState<number | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<number | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const editTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    msg: DirectMessage;
    mode: 'media' | 'message';
    assetId?: number;
    assetName?: string;
  } | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    msg: DirectMessage;
    linkUrl?: string;
    selection?: string;
  } | null>(null);
  const [workspaceContextMenu, setWorkspaceContextMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [dmMenu, setDmMenu] = useState<{
    x: number;
    y: number;
    conv: DirectConversation;
  } | null>(null);
  const [dmConfirm, setDmConfirm] = useState<DirectChatConfirmState | null>(null);
  const [dmActionBusy, setDmActionBusy] = useState(false);
  const suppressAutoReadConvIdRef = useRef<number | null>(null);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [pendingLink, setPendingLink] = useState<string | null>(null);
  const [trustHost, setTrustHost] = useState(false);
  const [dismissedPreviews, setDismissedPreviews] = useState<ReadonlySet<string>>(new Set());
  const [lightboxImage, setLightboxImage] = useState<{
    items: Array<{url: string; name: string; size?: number | null}>;
    index: number;
  } | null>(null);
  const [lightboxDirection, setLightboxDirection] = useState<1 | -1 | 0>(0);
  const lightboxChrome = useMediaLightboxChrome(Boolean(lightboxImage));
  const lightboxChromeVisible = lightboxChrome.visible;
  const lightboxGestures = useMediaViewerGestures({
    enabled: Boolean(lightboxImage),
    resetKey: lightboxImage ? `${lightboxImage.index}-${lightboxImage.items[lightboxImage.index]?.url ?? ''}` : null,
    allowZoom: true,
    allowHorizontalNav: Boolean(lightboxImage && lightboxImage.items.length > 1),
    allowDismiss: true,
    onNext: () => {
      setLightboxDirection(1);
      setLightboxImage((prev) =>
        prev && prev.items.length > 1
          ? {...prev, index: (prev.index + 1) % prev.items.length}
          : prev,
      );
    },
    onPrev: () => {
      setLightboxDirection(-1);
      setLightboxImage((prev) =>
        prev && prev.items.length > 1
          ? {...prev, index: (prev.index - 1 + prev.items.length) % prev.items.length}
          : prev,
      );
    },
    onDismiss: () => setLightboxImage(null),
    onSwipeUp: lightboxChrome.show,
    onSingleTap: lightboxChrome.toggle,
  });
  const [lightboxVideo, setLightboxVideo] = useState<VideoLightboxItem | null>(null);

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);

  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const discardRecordingRef = useRef(false);
  const recordStartedAtRef = useRef<number>(0);
  const recordStartingRef = useRef(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);
  const [unreadWhileScrolled, setUnreadWhileScrolled] = useState(0);
  const prevLastMsgIdRef = useRef<number | undefined>(undefined);
  const longPressRef = useRef<number | null>(null);
  const activeConvIdRef = useRef<number | null>(activeConversationId);
  activeConvIdRef.current = activeConversationId;

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedUserSearch(userSearch.trim());
    }, 180);
    return () => window.clearTimeout(t);
  }, [userSearch]);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
    }
  }, [user, isAuthLoading, navigate]);

  const {data: channelsData} = useQuery({
    queryKey: ['channels', user?.id],
    enabled: Boolean(user),
    networkMode: 'always',
    initialData: () => readCachedChannelsPayload(user?.id),
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      if (!user) {
        return {
          channels: [] as CachedChannel[],
          availableDepartments: [] as AvailableDepartment[],
          branding: undefined as AppBranding | undefined,
          onlineUserIds: [] as number[],
        };
      }
      const res = await api.getChannels();
      const normalized = {
        channels: res.channels,
        availableDepartments: res.availableDepartments || ([] as AvailableDepartment[]),
        branding: res.branding,
        onlineUserIds: res.onlineUserIds,
      };
      await cacheChannels(user.id, res.channels);
      writeCachedChannelsPayload(user.id, normalized);
      return normalized;
    },
  });

  const {data: eventsData} = useQuery({
    queryKey: ['events', user?.id],
    enabled: Boolean(user),
    initialData: () => readCachedEventsPayload(user?.id),
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      const res = await api.getEvents();
      writeCachedEventsPayload(user?.id, res);
      return res;
    },
  });

  const {data: dmConversationsData} = useQuery({
    queryKey: ['dm-conversations', user?.id ?? 'anon'],
    queryFn: api.getDirectConversations,
    enabled: Boolean(user && citizenToCitizenDmEnabled),
    refetchInterval: wsConnected ? false : 15_000,
    staleTime: 20_000,
  });

  const {
    data: dmMessagesData,
    isLoading: loadingMessages,
    error: dmMessagesError,
  } = useQuery({
    queryKey: ['dm-messages', activeConversationId],
    queryFn: () => api.getDirectMessages(activeConversationId!, {limit: 60}),
    enabled: Boolean(user && citizenToCitizenDmEnabled && activeConversationId),
    refetchInterval: wsConnected ? false : 12_000,
  });

  const {data: dmUsersData, isLoading: loadingDmUsers} = useQuery({
    queryKey: ['dm-users', debouncedUserSearch],
    queryFn: () => api.getDirectUsers(debouncedUserSearch),
    enabled: Boolean(
      user && citizenToCitizenDmEnabled && (!activeConversationId || newChatModalOpen),
    ),
    staleTime: 20_000,
  });

  const channels = channelsData?.channels || [];
  const branding = channelsData?.branding;
  const centreName = branding?.centerName || 'Huduma Hub';
  const dmConversations = useMemo(
    () => dmConversationsData?.conversations || [],
    [dmConversationsData],
  );
  const allEvents = (eventsData?.events || []) as CentreEvent[];
  const todayStr = todayIsoDate();
  const upcomingEvents = useMemo(
    () => allEvents.filter((ev) => !ev.isCancelled && ev.eventDate >= todayStr),
    [allEvents, todayStr],
  );
  const hasTodayEvent = useMemo(
    () => upcomingEvents.some((ev) => ev.eventDate === todayStr),
    [upcomingEvents, todayStr],
  );

  const generalChannel = channels.find((c) => c.isGeneral);
  const departmentChannels = channels.filter((c) => !c.isGeneral && c.roomType !== 'custom');
  const customChatrooms = channels.filter((c) => c.roomType === 'custom');

  const isAdminOrManager = user?.role === 'admin' || user?.role === 'manager';
  const canParticipateInChat = hasAdminRight(user, 'canParticipateInChat');
  const canManageChatrooms = hasAdminRight(user, 'canManageChatrooms');
  const canManageDepartments = hasAdminRight(user, 'canManageDepartments');
  const canManageSettings = hasAdminRight(user, 'canManageSettings');
  const canSendBroadcasts = hasAdminRight(user, 'canSendBroadcasts');
  const isReadOnlyManager = Boolean(user?.role === 'manager' && !canParticipateInChat);

  const {data: partnerOverview} = useQuery({
    queryKey: ['partner-portal-me', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getMyPartnerOverview(),
    staleTime: 60_000,
    retry: false,
  });
  const isPartnerManager = Boolean(partnerOverview?.isPartnerManager);

  const activeConversation: DirectConversation | undefined = citizenToCitizenDmEnabled
    ? dmMessagesData?.conversation ||
      dmConversations.find((c) => c.id === activeConversationId)
    : undefined;

  const isComposerLocked = isReadOnlyManager || !citizenToCitizenDmEnabled;

  const isPeerOnline = Boolean(
    activeConversation &&
      (onlineUserIds.includes(activeConversation.peer.id) || activeConversation.peer.isOnline),
  );

  useDocumentSeo(
    !citizenToCitizenDmEnabled
      ? {
          title: `Private Chats Disabled — ${centreName} | Huduma Hub`,
          description: `Private direct messages are currently disabled at ${centreName}.`,
          path: '/dm',
          noindex: true,
        }
      : activeConversation
        ? {
            title: `${activeConversation.peer.name} — Private Chat — ${centreName} | Huduma Hub`,
            description: `Private 1-on-1 conversation with ${activeConversation.peer.name} at ${centreName}.`,
            path: `/dm/${activeConversation.id}`,
            noindex: true,
          }
        : {
            title: `Private Chats — ${centreName} | Huduma Hub`,
            description: `Private 1-on-1 direct messaging workspace at ${centreName}.`,
            path: '/dm',
            noindex: true,
          },
    citizenToCitizenDmEnabled && activeConversation ? `/dm/${activeConversation.id}` : '/dm',
  );

  const messages = useMemo(
    () => dmMessagesData?.messages || [],
    [dmMessagesData],
  );
  const hasMoreMessages = Boolean(dmMessagesData?.pagination?.hasMore);
  const nextBeforeId = dmMessagesData?.pagination?.nextBeforeId ?? null;

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q) ||
        (m.attachmentName && m.attachmentName.toLowerCase().includes(q)) ||
        (m.quotedRoomMessage?.content &&
          m.quotedRoomMessage.content.toLowerCase().includes(q)),
    );
  }, [messages, searchQuery]);

  const messageRows = useMemo(
    () =>
      filteredMessages.map((msg, i) => {
        const prev = filteredMessages[i - 1];
        const newDay = !prev || dayKey(prev.createdAt) !== dayKey(msg.createdAt);
        const grouped =
          Boolean(prev) &&
          prev!.senderId === msg.senderId &&
          !newDay &&
          !msg.replyTo &&
          !msg.quotedRoomMessage &&
          Math.abs(new Date(msg.createdAt).getTime() - new Date(prev!.createdAt).getTime()) <
            5 * 60 * 1000;
        return {msg, newDay, grouped};
      }),
    [filteredMessages],
  );

  const activeTyping = useMemo(
    () =>
      dmTypingUsers.filter(
        (t) => activeConversationId && t.conversationId === activeConversationId && t.userId !== user?.id,
      ),
    [dmTypingUsers, activeConversationId, user?.id],
  );

  const clearRecordTimer = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  };

  const revokeAttachmentUrls = (items: PendingAttachment[]) => {
    items.forEach((a) => URL.revokeObjectURL(a.previewUrl));
  };

  const clearPendingAttachments = () => {
    setAttachedFiles((prev) => {
      revokeAttachmentUrls(prev);
      return [];
    });
  };

  const removePendingAttachment = (id: string) => {
    setAttachedFiles((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((a) => a.id !== id);
    });
  };

  const cancelRecording = () => {
    discardRecordingRef.current = true;
    clearRecordTimer();
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (recorder) {
      if (recorder.state !== 'inactive') {
        recorder.onstop = () => recorder.stream.getTracks().forEach((t) => t.stop());
        recorder.stop();
      } else {
        recorder.stream.getTracks().forEach((t) => t.stop());
      }
    }
    audioChunksRef.current = [];
    setRecording(false);
    setRecordingSeconds(0);
  };

  useEffect(() => {
    return () => {
      cancelRecording();
      pauseAllMedia();
      attachedFilesRef.current.forEach((a) => URL.revokeObjectURL(a.previewUrl));
    };
  }, []);

  useEffect(() => {
    if (lightboxImage) {
      pauseAllMedia();
    }
  }, [lightboxImage]);

  useEffect(() => {
    pauseAllMedia();
    setSearchQuery('');
    setMobileSearchOpen(false);
    setSendError(null);
    setReplyToMessage(null);
    setReactionTargetMsgId(null);
    setActionsMsgId(null);
    setContextMenu(null);
    setDmMenu(null);
    setEditingMsgId(null);
    setEditingDraft('');
    setDismissedComposerUrls(new Set());
    setComposerPreviewUrl(null);
    setShowComposerEmoji(false);
    clearPendingAttachments();
    cancelRecording();
    stickToBottomRef.current = true;
    setShowJumpToBottom(false);
    setUnreadWhileScrolled(0);
    prevLastMsgIdRef.current = undefined;
    if (activeConversationId) {
      const storedQuote = readQuotedRoomDraft(activeConversationId);
      setQuotedRoomDraft(storedQuote);
      if (search.quoteMsgId && !storedQuote) {
        setQuotedRoomDraft({
          roomMessageId: search.quoteMsgId,
          roomSlug: 'general',
          roomName: 'Chatroom',
          senderName: 'Message',
          content: 'Quoted chatroom message',
        });
      }
    } else {
      setQuotedRoomDraft(null);
    }
  }, [activeConversationId]);

  useEffect(() => {
    if (!activeConversationId || !search.profile) return;
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 1280px)').matches) {
      setSidePanelOpen(true);
    } else {
      setMobileRightDrawerOpen(true);
    }
  }, [activeConversationId, search.profile]);

  useEffect(() => {
    if (!user || !citizenToCitizenDmEnabled || !activeConversationId || !isOnline) return;
    if (suppressAutoReadConvIdRef.current === activeConversationId) return;
    if (!dmMessagesData) return;
    const latestId = messages[messages.length - 1]?.id;
    const convUnread = activeConversation?.unreadCount ?? 0;
    if (!latestId && convUnread === 0) return;
    void api
      .markDirectConversationRead(activeConversationId)
      .then(() => {
        queryClient.setQueryData<{conversations: DirectConversation[]}>(
          ['dm-conversations', user.id],
          (old) =>
            old
              ? {
                  conversations: old.conversations.map((c) =>
                    c.id === activeConversationId ? {...c, unreadCount: 0} : c,
                  ),
                }
              : old,
        );
      })
      .catch(() => {});
  }, [user, citizenToCitizenDmEnabled, activeConversationId, isOnline, dmMessagesData, messages.length, activeConversation?.unreadCount, queryClient]);

  useEffect(() => {
    const urls = extractUrls(draft);
    const candidate = urls.find((u) => !dismissedComposerUrls.has(u)) || null;
    if (!candidate) {
      setComposerPreviewUrl(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setComposerPreviewUrl(candidate);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draft, dismissedComposerUrls]);

  useEffect(() => {
    if (!editingMsgId) return;
    const raf = window.requestAnimationFrame(() => {
      const el = editTextareaRef.current;
      if (!el) return;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [editingMsgId]);

  useLayoutEffect(() => {
    const feed = feedRef.current;
    if (!feed || loadingMessages) return;
    const lastId = messages[messages.length - 1]?.id;
    const prevId = prevLastMsgIdRef.current;
    prevLastMsgIdRef.current = lastId;

    if (stickToBottomRef.current || prevId === undefined) {
      feed.scrollTop = feed.scrollHeight;
      setShowJumpToBottom(false);
      setUnreadWhileScrolled(0);
    } else if (lastId && lastId !== prevId) {
      setUnreadWhileScrolled((c) => c + 1);
    }
  }, [messages, loadingMessages]);

  const handleFeedScroll = () => {
    const feed = feedRef.current;
    if (!feed) return;
    const dist = feed.scrollHeight - feed.scrollTop - feed.clientHeight;
    const atBottom = dist < 96;
    stickToBottomRef.current = atBottom;
    setShowJumpToBottom(!atBottom);
    if (atBottom) setUnreadWhileScrolled(0);
  };

  const jumpToBottom = () => {
    const feed = feedRef.current;
    if (!feed) return;
    stickToBottomRef.current = true;
    feed.scrollTo({top: feed.scrollHeight, behavior: 'smooth'});
    setShowJumpToBottom(false);
    setUnreadWhileScrolled(0);
  };

  const dmLongPress = useTouchLongPress<DirectConversation>(({x, y, item}) => {
    setContextMenu(null);
    setWorkspaceContextMenu(null);
    setDmMenu({x, y, conv: item});
  });

  const mainSwipe = useHorizontalSwipe({
    enabled:
      !mobileDrawerOpen &&
      !mobileRightDrawerOpen &&
      !lightboxImage &&
      !contextMenu &&
      !dmMenu &&
      !workspaceContextMenu,
    allowRight: true,
    allowLeft: Boolean(activeConversation),
    onSwipeRight: () => setMobileDrawerOpen(true),
    onSwipeLeft: () => setMobileRightDrawerOpen(true),
  });

  const leftDrawerSwipe = useHorizontalSwipe({
    enabled: mobileDrawerOpen,
    allowLeft: true,
    allowRight: false,
    onSwipeLeft: () => setMobileDrawerOpen(false),
  });

  const rightDrawerSwipe = useHorizontalSwipe({
    enabled: mobileRightDrawerOpen,
    allowLeft: false,
    allowRight: true,
    onSwipeRight: () => setMobileRightDrawerOpen(false),
  });

  useEffect(() => {
    setSlashHighlightIdx(0);
  }, [slashTrigger?.mode, slashTrigger?.commandName, slashTrigger?.query]);

  useEffect(() => {
    setSlashTrigger(null);
  }, [activeConversationId]);

  if (isAuthLoading || !user || isBootstrapLoading) return null;

  if (!citizenToCitizenDmEnabled) {
    const fallbackChannelSlug =
      generalChannel?.slug || customChatrooms[0]?.slug || channels[0]?.slug || 'general';
    return (
      <main className="flex min-h-dvh items-center justify-center bg-neutral-50 px-4 py-12 dark:bg-neutral-950">
        <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-7 text-center shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-100 text-neutral-700 dark:border-neutral-800 dark:bg-neutral-800 dark:text-neutral-200">
            <Lock className="h-5 w-5" aria-hidden />
          </div>
          <h1 className="mt-4 font-display text-lg font-bold tracking-tight text-black dark:text-white">
            Private chats are disabled
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
            Direct 1-to-1 private messages are currently turned off for {centreName}. You can still
            use #chatrooms and private 1-to-1 department service desks.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button
              type="button"
              onClick={() =>
                void navigate({
                  to: '/channels/$channelId',
                  params: {channelId: fallbackChannelSlug},
                })
              }
            >
              <Hash className="h-4 w-4" aria-hidden />
              <span>Go to channels</span>
            </Button>
            {canManageSettings && (
              <Link
                to="/admin/settings"
                hash="dm-policy"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 text-sm font-medium text-neutral-900 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
              >
                <Settings className="h-4 w-4" aria-hidden />
                <span>Manage in Settings</span>
              </Link>
            )}
          </div>
        </div>
      </main>
    );
  }

  const openChannel = (slug: string) => {
    setMobileDrawerOpen(false);
    setMobileRightDrawerOpen(false);
    void navigate({to: '/channels/$channelId', params: {channelId: slug}});
  };

  const openConversation = (conversationId: number) => {
    if (suppressAutoReadConvIdRef.current === conversationId) {
      suppressAutoReadConvIdRef.current = null;
    }
    setMobileDrawerOpen(false);
    setMobileRightDrawerOpen(false);
    setNewChatModalOpen(false);
    void navigate({
      to: '/dm/$conversationId',
      params: {conversationId: String(conversationId)},
    });
  };

  const openEventsHub = () => {
    setMobileDrawerOpen(false);
    void navigate({to: '/events'});
  };

  const handleStartConversationWithUser = async (peer: DirectPeerSummary) => {
    if (!isOnline) {
      toast.warning('Reconnect to the internet to start a private chat.');
      return;
    }
    if (isReadOnlyManager) {
      toast.warning('Read-only manager accounts cannot start private chats.');
      return;
    }
    if (!citizenToCitizenDmEnabled) {
      toast.warning(
        'Private direct messages are currently disabled by the centre administrator.',
      );
      return;
    }
    setOpeningPeerId(peer.id);
    try {
      const res = await api.openDirectConversation(peer.id);
      await queryClient.invalidateQueries({queryKey: ['dm-conversations']});
      openConversation(res.conversation.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to start private chat.');
    } finally {
      setOpeningPeerId(null);
    }
  };

  const addPendingFiles = (incoming: File[], durationHints?: Record<string, number>) => {
    if (incoming.length === 0) return;
    const current = attachedFilesRef.current;
    let runningCount = current.length;
    let runningBytes = current.reduce((sum, item) => sum + item.file.size, 0);
    const added: PendingAttachment[] = [];
    const errors: string[] = [];

    for (const file of incoming) {
      if (!isAllowedUploadFile(file)) {
        errors.push(`${file.name} is not a supported media or document type.`);
        continue;
      }
      if (file.size <= 0) {
        errors.push(`${file.name} is empty.`);
        continue;
      }
      if (runningCount >= MAX_MESSAGE_MEDIA_COUNT) {
        errors.push(`Maximum ${MAX_MESSAGE_MEDIA_COUNT} files can be sent in one message.`);
        break;
      }
      if (runningBytes + file.size >= maxMessageMediaBytes) {
        errors.push(
          `Total attachments per message must be less than ${maxMessageMediaMb} MB (${file.name} skipped).`,
        );
        continue;
      }
      runningCount += 1;
      runningBytes += file.size;
      const previewUrl = URL.createObjectURL(file);
      const id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      added.push({
        id,
        file,
        previewUrl,
        kind: inferLocalAttachmentKind(file),
        durationSec: durationHints?.[file.name],
      });
    }

    if (added.length > 0) {
      setAttachedFiles((prev) => [...prev, ...added]);
      if (errors.length === 0) setSendError(null);
    }
    if (errors.length > 0) {
      const msg = errors[0];
      setSendError(msg);
      toast.warning(msg);
    }
  };

  const handleToggleVoiceRecord = async () => {
    if (recording) {
      discardRecordingRef.current = false;
      clearRecordTimer();
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (recordStartingRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error('Voice recording is not supported on this browser.');
      return;
    }
    recordStartingRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, {mimeType}) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      discardRecordingRef.current = false;
      recordStartedAtRef.current = Date.now();
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        clearRecordTimer();
        if (discardRecordingRef.current) {
          audioChunksRef.current = [];
          return;
        }
        const blob = new Blob(audioChunksRef.current, {type: recorder.mimeType || 'audio/webm'});
        audioChunksRef.current = [];
        if (blob.size <= 0) return;
        const durationSec = Math.max(1, Math.round((Date.now() - recordStartedAtRef.current) / 1000));
        const ext = (recorder.mimeType || '').includes('mp4') ? 'm4a' : 'webm';
        const name = `voice-note-${new Date().toISOString().replace(/[:.]/g, '-')}.${ext}`;
        const file = new File([blob], name, {type: blob.type || 'audio/webm'});
        addPendingFiles([file], {[name]: durationSec});
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordingSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      toast.error('Microphone access was denied or unavailable.');
    } finally {
      recordStartingRef.current = false;
    }
  };

  const openLightbox = (
    items: Array<{url: string; name: string; size?: number | null}>,
    index: number,
  ) => {
    setLightboxDirection(0);
    setLightboxImage({items, index});
  };

  const stepLightbox = (delta: 1 | -1) => {
    setLightboxDirection(delta);
    setLightboxImage((cur) =>
      cur
        ? {
            ...cur,
            index: (cur.index + delta + cur.items.length) % cur.items.length,
          }
        : null,
    );
  };

  const jumpLightbox = (targetIndex: number) => {
    setLightboxImage((cur) => {
      if (!cur || targetIndex === cur.index) return cur;
      setLightboxDirection(targetIndex > cur.index ? 1 : -1);
      return {...cur, index: targetIndex};
    });
  };

  const copyToClipboard = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      toast.error('Could not copy to the clipboard.');
      return false;
    }
  };

  const openExternal = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const downloadAttachment = async (url: string, filename: string) => {
    const resolvedUrl = resolveApiUrl(url);
    try {
      const token = getAuthToken();
      const {blob} = await streamAssetInChunks(resolvedUrl, {
        streamMb: videoStreamChunkMb,
        credentials: isCrossOriginApi() ? 'include' : 'same-origin',
        headers: token ? {Authorization: `Bearer ${token}`} : undefined,
      });
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename || 'attachment';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 10_000);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleOpenLink = (url: string) => {
    const safety = checkUrlSafety(url, {allowHost: window.location.host});
    if (!safety.allowed) {
      toast.error(safety.reason || 'This link was blocked for safety.', {
        title: 'Link blocked',
      });
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return;
    }
    if (parsed.origin === window.location.origin) {
      if (parsed.pathname.startsWith('/channels/')) {
        const slug = decodeURIComponent(parsed.pathname.split('/')[2] || '');
        if (slug) {
          void navigate({
            to: '/channels/$channelId',
            params: {channelId: slug},
            hash: parsed.hash.replace(/^#/, '') || undefined,
          });
          return;
        }
      }
      openExternal(url);
      return;
    }
    if (readTrustedHosts().includes(parsed.hostname)) {
      openExternal(url);
      return;
    }
    setTrustHost(false);
    setPendingLink(url);
  };

  const confirmOpenLink = () => {
    if (!pendingLink) return;
    if (trustHost) {
      try {
        const host = new URL(pendingLink).hostname;
        window.localStorage.setItem(
          TRUSTED_HOSTS_KEY,
          JSON.stringify(Array.from(new Set([...readTrustedHosts(), host]))),
        );
      } catch {
        // ignore
      }
    }
    openExternal(pendingLink);
    setPendingLink(null);
  };

  const scrollToMessage = (messageId: number) => {
    const el = document.getElementById(`dm-msg-${messageId}`);
    if (!el) return;
    el.scrollIntoView({behavior: 'smooth', block: 'center'});
    setHighlightedMsgId(messageId);
    window.setTimeout(() => {
      setHighlightedMsgId((cur) => (cur === messageId ? null : cur));
    }, 1800);
  };

  const loadOlderMessages = async () => {
    if (!activeConversationId || !hasMoreMessages || !nextBeforeId || loadingOlderMessages) return;
    const convSnapshot = activeConversationId;
    const feed = feedRef.current;
    const prevScrollHeight = feed?.scrollHeight || 0;
    const prevScrollTop = feed?.scrollTop || 0;
    setLoadingOlderMessages(true);
    try {
      const res = await api.getDirectMessages(convSnapshot, {before: nextBeforeId, limit: 60});
      if (activeConvIdRef.current !== convSnapshot) return;
      queryClient.setQueryData<{
        conversation: DirectConversation;
        messages: DirectMessage[];
        pagination: {hasMore: boolean; nextBeforeId: number | null; limit: number};
      }>(['dm-messages', convSnapshot], (old) => {
        if (!old) return old;
        const existingIds = new Set(old.messages.map((m) => m.id));
        const olderUnique = res.messages.filter((m) => !existingIds.has(m.id));
        return {
          ...old,
          messages: [...olderUnique, ...old.messages],
          pagination: res.pagination,
        };
      });
      window.requestAnimationFrame(() => {
        const el = feedRef.current;
        if (!el) return;
        const delta = el.scrollHeight - prevScrollHeight;
        if (delta > 0) el.scrollTop = prevScrollTop + delta;
      });
    } catch {
      toast.error('Unable to load earlier messages right now.');
    } finally {
      setLoadingOlderMessages(false);
    }
  };

  const handleSendMessage = async (e?: React.FormEvent, overrideText?: string) => {
    if (e) e.preventDefault();
    if (!activeConversationId || isComposerLocked || sending) return;

    const rawText = overrideText !== undefined ? overrideText : draft;
    const text = rawText.trim();
    const filesToSend = attachedFiles;
    if (!text && filesToSend.length === 0) return;

    if (overrideText === undefined && filesToSend.length === 0 && text.startsWith('/')) {
      const matchedCmd = matchSubmittedSlashCommand(text, dmSlashCommands);
      if (matchedCmd) {
        setDraft('');
        setSlashTrigger(null);
        await matchedCmd.command.execute(matchedCmd.args);
        return;
      }
    }

    if (!isOnline) {
      toast.warning('Reconnect to the internet to send private messages.');
      return;
    }

    if (text) {
      const check = checkTextAppropriateness(text, {
        fieldLabel: 'Message',
        allowHost: window.location.host,
      });
      if (!check.allowed) {
        const msg = check.reason || 'Please remove offensive or abusive language.';
        setSendError(msg);
        toast.error(msg, {title: 'Message not sent'});
        return;
      }
    }

    const totalMediaBytes = filesToSend.reduce((sum, item) => sum + item.file.size, 0);
    if (totalMediaBytes >= maxMessageMediaBytes) {
      const msg = `Total attachments per message must be less than ${maxMessageMediaMb} MB.`;
      setSendError(msg);
      toast.warning(msg);
      return;
    }

    const clientTempId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `dm-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const replyTarget = replyToMessage;
    const quotedTarget = quotedRoomDraft;

    setSending(true);
    setSendError(null);
    setDraft('');
    setReplyToMessage(null);
    setAttachedFiles([]);
    setShowComposerEmoji(false);
    stopDmTyping(activeConversationId);

    if (filesToSend.length > 0) {
      setUploadingMessage({
        clientTempId,
        conversationId: activeConversationId,
        content: text,
        files: filesToSend.map((f) => ({name: f.file.name, size: f.file.size, kind: f.kind})),
        loadedBytes: 0,
        totalBytes: totalMediaBytes,
        percent: 0,
      });
    }

    try {
      const res = await api.sendDirectMessage({
        conversationId: activeConversationId,
        content: text,
        replyToMessageId: replyTarget && replyTarget.id > 0 ? replyTarget.id : null,
        quotedRoomMessageId: quotedTarget?.roomMessageId ?? null,
        clientTempId,
        files: filesToSend.map((f) => ({blob: f.file, name: f.file.name})),
        onUploadProgress:
          filesToSend.length > 0
            ? (p) =>
                setUploadingMessage((cur) =>
                  cur && cur.clientTempId === clientTempId
                    ? {...cur, loadedBytes: p.loaded, totalBytes: p.total || cur.totalBytes, percent: p.percent}
                    : cur,
                )
            : undefined,
      });

      if (quotedTarget) {
        clearQuotedRoomDraft(activeConversationId);
        setQuotedRoomDraft(null);
      }

      revokeAttachmentUrls(filesToSend);
      queryClient.setQueryData<{
        conversation: DirectConversation;
        messages: DirectMessage[];
        pagination: {hasMore: boolean; nextBeforeId: number | null; limit: number};
      }>(['dm-messages', activeConversationId], (old) => {
        if (!old) return old;
        if (old.messages.some((m) => m.id === res.message.id)) return old;
        return {...old, messages: [...old.messages, res.message]};
      });
      void queryClient.invalidateQueries({queryKey: ['dm-conversations']});
      stickToBottomRef.current = true;
    } catch (err) {
      setDraft(text);
      setReplyToMessage(replyTarget);
      setAttachedFiles(filesToSend);
      const errMsg = err instanceof Error ? err.message : 'Unable to send message.';
      setSendError(errMsg);
      toast.error(errMsg);
    } finally {
      setSending(false);
      setUploadingMessage((cur) => (cur?.clientTempId === clientTempId ? null : cur));
    }
  };

  const handleToggleReaction = async (messageId: number, emoji: string) => {
    setReactionTargetMsgId(null);
    if (isComposerLocked || messageId <= 0 || !activeConversationId) return;
    if (!isOnline) {
      toast.info('Reconnect to add reactions.');
      return;
    }
    try {
      const res = await api.toggleDirectReaction(messageId, emoji);
      queryClient.setQueryData<{
        conversation: DirectConversation;
        messages: DirectMessage[];
        pagination: {hasMore: boolean; nextBeforeId: number | null; limit: number};
      }>(['dm-messages', activeConversationId], (old) => {
        if (!old) return old;
        return {
          ...old,
          messages: old.messages.map((m) =>
            m.id === messageId ? {...m, reactions: res.reactions} : m,
          ),
        };
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update reaction.');
    }
  };

  const handleStartEdit = (msg: DirectMessage) => {
    if (isComposerLocked || msg.senderId !== user.id || msg.id <= 0) return;
    setActionsMsgId(null);
    setReactionTargetMsgId(null);
    setContextMenu(null);
    setEditingMsgId(msg.id);
    setEditingDraft(msg.content || '');
  };

  const handleCancelEdit = () => {
    if (savingEdit) return;
    setEditingMsgId(null);
    setEditingDraft('');
  };

  const handleSaveEdit = async (msg: DirectMessage) => {
    if (savingEdit || msg.id <= 0 || !activeConversationId) return;
    const next = editingDraft.trim();
    const hasMedia = getDmAttachments(msg).length > 0;
    if (!next && !hasMedia) {
      toast.warning('Message text cannot be empty. Delete the message if you want to remove it.');
      return;
    }
    if (next) {
      const check = checkTextAppropriateness(next, {
        fieldLabel: 'Message',
        allowHost: window.location.host,
      });
      if (!check.allowed) {
        toast.error(check.reason || 'Please remove offensive or abusive language.', {
          title: 'Message blocked',
        });
        return;
      }
    }
    if (next === (msg.content || '').trim()) {
      setEditingMsgId(null);
      setEditingDraft('');
      return;
    }
    if (!isOnline) {
      toast.warning('Reconnect to the internet to save message edits.');
      return;
    }
    setSavingEdit(true);
    try {
      const res = await api.editDirectMessage(msg.id, next);
      queryClient.setQueryData<{
        conversation: DirectConversation;
        messages: DirectMessage[];
        pagination: {hasMore: boolean; nextBeforeId: number | null; limit: number};
      }>(['dm-messages', activeConversationId], (old) => {
        if (!old) return old;
        return {
          ...old,
          messages: old.messages.map((m) => (m.id === msg.id ? res.message : m)),
        };
      });
      void queryClient.invalidateQueries({queryKey: ['dm-conversations']});
      setEditingMsgId(null);
      setEditingDraft('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update message.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm || deletingTarget || !activeConversationId) return;
    setDeletingTarget(true);
    setSendError(null);
    try {
      if (deleteConfirm.mode === 'media') {
        await api.deleteDirectMessageMedia(deleteConfirm.msg.id, deleteConfirm.assetId);
      } else {
        await api.deleteDirectMessage(deleteConfirm.msg.id);
      }
      await queryClient.invalidateQueries({queryKey: ['dm-messages', activeConversationId]});
      await queryClient.invalidateQueries({queryKey: ['dm-conversations']});
      setDeleteConfirm(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to delete item.';
      setSendError(msg);
      toast.error(msg);
    } finally {
      setDeletingTarget(false);
    }
  };

  const openMessageMenu = (e: React.MouseEvent<HTMLElement>, msg: DirectMessage) => {
    if (e.shiftKey) return;
    const target = e.target as HTMLElement;
    if (target.closest('audio, video, input, textarea')) return;
    e.preventDefault();
    const sel = window.getSelection();
    const selected =
      sel && sel.anchorNode && e.currentTarget.contains(sel.anchorNode) ? sel.toString().trim() : '';
    setReactionTargetMsgId(null);
    setActionsMsgId(null);
    setWorkspaceContextMenu(null);
    setDmMenu(null);
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      msg,
      linkUrl: target.closest<HTMLElement>('[data-link-url]')?.dataset.linkUrl,
      selection: selected || undefined,
    });
  };

  const startLongPress = (e: React.TouchEvent<HTMLElement>, msg: DirectMessage) => {
    const touch = e.touches[0];
    if (!touch) return;
    if (longPressRef.current) window.clearTimeout(longPressRef.current);
    longPressRef.current = window.setTimeout(() => {
      longPressRef.current = null;
      setActionsMsgId(null);
      setContextMenu({x: touch.clientX, y: touch.clientY, msg});
      navigator.vibrate?.(8);
    }, 500);
  };

  const cancelLongPress = () => {
    if (longPressRef.current) {
      window.clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  };

  const buildContextMenu = (cm: NonNullable<typeof contextMenu>) => {
    const {msg, linkUrl, selection} = cm;
    const isOwn = msg.senderId === user.id;
    const real = msg.id > 0;
    const canInteract = !isComposerLocked && real;
    const items: MenuEntry[] = [];

    if (linkUrl) {
      items.push(
        {id: 'open-link', label: 'Open link', icon: <ExternalLink />, onSelect: () => handleOpenLink(linkUrl)},
        {id: 'copy-link', label: 'Copy link', icon: <Link2 />, onSelect: () => void copyToClipboard(linkUrl)},
        {id: 'sep-link', separator: true},
      );
    }
    if (selection) {
      items.push({id: 'copy-selection', label: 'Copy', icon: <Copy />, onSelect: () => void copyToClipboard(selection)});
    }
    if (canInteract) {
      items.push(
        {id: 'react', label: 'Add reaction', icon: <Smile />, onSelect: () => setReactionTargetMsgId(msg.id)},
        {
          id: 'reply',
          label: 'Reply',
          icon: <Reply />,
          onSelect: () => {
            setReplyToMessage(msg);
            window.setTimeout(() => composerRef.current?.focus(), 0);
          },
        },
      );
      if (isOwn) {
        items.push({id: 'edit', label: 'Edit text', icon: <Pencil />, onSelect: () => handleStartEdit(msg)});
      }
    }
    if (msg.content) {
      items.push({id: 'copy-text', label: 'Copy text', icon: <Copy />, onSelect: () => void copyToClipboard(msg.content)});
    }
    const msgAttachments = getDmAttachments(msg);
    const uploadedAttachments = msgAttachments.filter((a) => Boolean(a.url));
    const firstUploaded = uploadedAttachments[0];
    if (firstUploaded) {
      items.push(
        {
          id: 'download-attachment',
          label: uploadedAttachments.length > 1 ? `Download media (${uploadedAttachments.length})` : 'Download media',
          icon: <Download />,
          onSelect: () => {
            uploadedAttachments.forEach((att, index) => {
              window.setTimeout(() => {
                void downloadAttachment(att.url, att.name || `attachment-${index + 1}`);
              }, index * 150);
            });
          },
        },
        {id: 'open-attachment', label: 'Open attachment', icon: <ExternalLink />, onSelect: () => openExternal(firstUploaded.url)},
        {id: 'copy-attachment', label: 'Copy attachment link', icon: <Link2 />, onSelect: () => void copyToClipboard(firstUploaded.url)},
      );
    }

    if (real && isOwn && !isReadOnlyManager) {
      const destructive: MenuEntry[] = [];
      if (uploadedAttachments.length > 0 && msg.content) {
        destructive.push({
          id: 'delete-media',
          label: uploadedAttachments.length > 1 ? 'Delete all media' : 'Delete attachment',
          danger: true,
          icon: <Trash2 />,
          onSelect: () => setDeleteConfirm({msg, mode: 'media'}),
        });
      }
      destructive.push({
        id: 'delete',
        label: 'Delete message',
        danger: true,
        icon: <Trash2 />,
        onSelect: () => setDeleteConfirm({msg, mode: 'message'}),
      });
      items.push({id: 'sep-danger', separator: true}, ...destructive);
    }

    return {items, quick: canInteract ? QUICK_REACTIONS.slice(0, 4) : undefined};
  };

  const openWorkspaceMenu = (e: React.MouseEvent<HTMLElement>, anchorToTrigger = false) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu(null);
    setDmMenu(null);
    if (anchorToTrigger && workspaceContextMenu) {
      setWorkspaceContextMenu(null);
      return;
    }
    if (anchorToTrigger) {
      const r = e.currentTarget.getBoundingClientRect();
      setWorkspaceContextMenu({x: r.left + 8, y: r.bottom + 4});
      return;
    }
    setWorkspaceContextMenu({x: e.clientX, y: e.clientY});
  };

  const openDmMenu = (
    e: React.MouseEvent<HTMLElement>,
    conv: DirectConversation,
    anchorToElement = false,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu(null);
    setWorkspaceContextMenu(null);
    if (anchorToElement) {
      if (dmMenu?.conv.id === conv.id) {
        setDmMenu(null);
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      setDmMenu({x: rect.left, y: rect.bottom + 4, conv});
      return;
    }
    setDmMenu({x: e.clientX, y: e.clientY, conv});
  };

  const handleToggleDmPreference = async (
    conv: DirectConversation,
    patch: {muted?: boolean; pinned?: boolean},
  ) => {
    if (!isOnline) {
      toast.error('You need to be online to update chat settings.');
      return;
    }
    try {
      const res = await api.updateDirectConversationPreferences(conv.id, patch);
      queryClient.setQueryData<{conversations: DirectConversation[]}>(
        ['dm-conversations', user.id],
        (old) =>
          old
            ? {
                conversations: sortDirectConversations(
                  old.conversations.map((c) => (c.id === conv.id ? res.conversation : c)),
                ),
              }
            : old,
      );
      queryClient.setQueryData<{
        conversation: DirectConversation;
        messages: DirectMessage[];
        pagination: {hasMore: boolean; nextBeforeId: number | null; limit: number};
      }>(['dm-messages', conv.id], (old) =>
        old ? {...old, conversation: res.conversation} : old,
      );
      if (typeof patch.muted === 'boolean') {
        toast.success(
          patch.muted
            ? `Muted notifications for ${conv.peer.name}.`
            : `Unmuted notifications for ${conv.peer.name}.`,
        );
      } else if (typeof patch.pinned === 'boolean') {
        toast.success(
          patch.pinned ? `Pinned chat with ${conv.peer.name}.` : `Unpinned chat with ${conv.peer.name}.`,
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update chat settings.');
    }
  };

  const handleMarkDmRead = async (conv: DirectConversation) => {
    if (!isOnline) return;
    try {
      await api.markDirectConversationRead(conv.id);
      if (suppressAutoReadConvIdRef.current === conv.id) {
        suppressAutoReadConvIdRef.current = null;
      }
      queryClient.setQueryData<{conversations: DirectConversation[]}>(
        ['dm-conversations', user.id],
        (old) =>
          old
            ? {
                conversations: old.conversations.map((c) =>
                  c.id === conv.id ? {...c, unreadCount: 0} : c,
                ),
              }
            : old,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to mark chat as read.');
    }
  };

  const handleMarkDmUnread = async (conv: DirectConversation) => {
    if (!isOnline) return;
    try {
      suppressAutoReadConvIdRef.current = conv.id;
      const res = await api.markDirectConversationUnread(conv.id);
      queryClient.setQueryData<{conversations: DirectConversation[]}>(
        ['dm-conversations', user.id],
        (old) =>
          old
            ? {
                conversations: old.conversations.map((c) =>
                  c.id === conv.id ? {...c, unreadCount: res.unreadCount} : c,
                ),
              }
            : old,
      );
      if (activeConversationId === conv.id) {
        setSidePanelOpen(false);
        setMobileRightDrawerOpen(false);
        void navigate({to: '/dm'});
      }
    } catch (err) {
      suppressAutoReadConvIdRef.current = null;
      toast.error(err instanceof Error ? err.message : 'Failed to mark chat as unread.');
    }
  };

  const handleConfirmDmAction = async () => {
    if (!dmConfirm || dmActionBusy || !isOnline) return;
    const {conv, mode} = dmConfirm;
    setDmActionBusy(true);
    try {
      if (mode === 'clear') {
        await api.clearDirectConversationMessages(conv.id);
        queryClient.setQueryData<{conversations: DirectConversation[]}>(
          ['dm-conversations', user.id],
          (old) =>
            old
              ? {
                  conversations: sortDirectConversations(
                    old.conversations.map((c) =>
                      c.id === conv.id
                        ? {...c, lastMessage: null, lastMessageAt: null, unreadCount: 0}
                        : c,
                    ),
                  ),
                }
              : old,
        );
        queryClient.setQueryData<{
          conversation: DirectConversation;
          messages: DirectMessage[];
          pagination: {hasMore: boolean; nextBeforeId: number | null; limit: number};
        }>(['dm-messages', conv.id], (old) =>
          old
            ? {
                ...old,
                conversation: {
                  ...old.conversation,
                  lastMessage: null,
                  lastMessageAt: null,
                  unreadCount: 0,
                },
                messages: [],
                pagination: {...old.pagination, hasMore: false, nextBeforeId: null},
              }
            : old,
        );
        void queryClient.invalidateQueries({queryKey: ['dm-messages', conv.id]});
        if (activeConversationId === conv.id) {
          setReplyToMessage(null);
          setEditingMsgId(null);
          setEditingDraft('');
        }
        toast.success(`Cleared messages with ${conv.peer.name}.`);
      } else {
        await api.deleteDirectConversation(conv.id);
        queryClient.setQueryData<{conversations: DirectConversation[]}>(
          ['dm-conversations', user.id],
          (old) =>
            old
              ? {conversations: old.conversations.filter((c) => c.id !== conv.id)}
              : old,
        );
        queryClient.removeQueries({queryKey: ['dm-messages', conv.id]});
        if (activeConversationId === conv.id) {
          setSidePanelOpen(false);
          setMobileRightDrawerOpen(false);
          void navigate({to: '/dm'});
        }
        toast.success(`Deleted chat with ${conv.peer.name}.`);
      }
      setDmConfirm(null);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : mode === 'clear'
            ? 'Failed to clear messages.'
            : 'Failed to delete chat.',
      );
    } finally {
      setDmActionBusy(false);
    }
  };

  const buildWorkspaceContextMenuItems = (): MenuEntry[] => {
    const items: MenuEntry[] = [{id: 'hdr-centre', heading: centreName}];
    if (isAdminOrManager) {
      items.push({
        id: 'ws-admin-console',
        label: adminAttentionCount > 0 ? `Admin console (${adminAttentionCount})` : 'Admin console',
        icon: <Shield />,
        badge: adminAttentionCount > 0 ? adminAttentionCount : undefined,
        onSelect: () => void navigate({to: '/admin'}),
      });
    }
    items.push(
      {
        id: 'ws-centre-events',
        label: upcomingEvents.length > 0 ? `Centre events (${upcomingEvents.length})` : 'Centre events',
        icon: <CalendarDays />,
        onSelect: openEventsHub,
      },
      {
        id: 'ws-centre-poster',
        label: 'Centre QR poster',
        icon: <QrCode />,
        onSelect: () => void navigate({to: '/poster', search: {type: 'centre'}}),
      },
      {
        id: 'ws-centre-directory',
        label: 'Huduma Centre directory',
        icon: <Building2 />,
        onSelect: () => void navigate({to: '/centre'}),
      },
      {
        id: 'ws-account-settings',
        label: 'Account settings',
        icon: <Settings />,
        onSelect: () => void navigate({to: '/settings'}),
      },
      {id: 'sep-ws-signout', separator: true},
      {
        id: 'ws-sign-out',
        label: 'Sign out',
        danger: true,
        icon: <LogOut />,
        onSelect: () => setSignOutConfirmOpen(true),
      },
    );
    return items;
  };

  const focusDmSearch = (initialQuery?: string) => {
    if (initialQuery !== undefined) {
      setSearchQuery(initialQuery);
    }
    const isDesktop =
      typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;
    if (isDesktop) {
      window.setTimeout(() => desktopSearchInputRef.current?.focus(), 0);
    } else {
      setMobileSearchOpen(true);
      window.setTimeout(() => mobileSearchInputRef.current?.focus(), 40);
    }
  };

  const prefillDmSlashArg = (cmdName: string) => {
    const next = `/${cmdName} `;
    setDraft(next);
    setSlashTrigger({mode: 'arg', commandName: cmdName, query: ''});
    window.setTimeout(() => {
      composerRef.current?.focus();
    }, 0);
  };

  const dmCallAction = (() => {
    if (!activeConversation) return null;
    const dmCall = voiceCall.getCallForDm(activeConversation.id);
    const peerOnline =
      onlineUserIds.includes(activeConversation.peer.id) ||
      activeConversation.peer.isOnline;
    const canCall = Boolean(peerOnline && isOnline && wsConnected);
    const inThisCall = Boolean(dmCall && voiceCall.currentCall?.callId === dmCall.callId);
    const callDisabled =
      !dmCall && (!canCall || voiceCall.isConnecting || Boolean(voiceCall.currentCall));
    if (callDisabled) return null;
    return {
      label: dmCall
        ? inThisCall
          ? 'Voice call in progress'
          : 'Join voice call'
        : `Voice call ${activeConversation.peer.name}`,
      onClick: () => {
        if (dmCall) {
          if (!inThisCall) void voiceCall.joinCall(dmCall.callId);
        } else {
          void voiceCall.startDmCall(activeConversation.id);
        }
      },
    };
  })();

  const dmSlashCommands: SlashCommandDef[] = (() => {
    const cmds: SlashCommandDef[] = [
      {
        id: 'desk',
        name: 'desk',
        aliases: ['goto', 'room'],
        argHint: '[name]',
        description: 'Jump directly to a service desk or chatroom',
        category: 'navigation',
        keywords: ['channel', 'department', 'switch'],
        prefersArgFill: true,
        icon: <Hash className="h-4 w-4" />,
        execute: (args) => {
          const q = args.trim().toLowerCase();
          if (!q) {
            prefillDmSlashArg('desk');
            return;
          }
          const exact = channels.find(
            (c) =>
              c.slug.toLowerCase() === q ||
              c.name.toLowerCase() === q ||
              (c.shortCode && c.shortCode.toLowerCase() === q),
          );
          const partial =
            exact ||
            channels.find(
              (c) =>
                c.name.toLowerCase().includes(q) ||
                c.slug.toLowerCase().includes(q) ||
                (c.shortCode && c.shortCode.toLowerCase().includes(q)),
            );
          if (partial) {
            openChannel(partial.slug);
          } else {
            toast.warning(`No accessible desk or room matched "${args.trim()}".`);
          }
        },
      },
      {
        id: 'dm',
        name: 'dm',
        aliases: ['message', 'pm'],
        argHint: '[user]',
        description: 'Switch to another direct message conversation',
        category: 'navigation',
        keywords: ['private', 'chat', 'user'],
        prefersArgFill: true,
        icon: <MessageCircle className="h-4 w-4" />,
        execute: (args) => {
          const q = args.trim().toLowerCase();
          if (!q) {
            prefillDmSlashArg('dm');
            return;
          }
          const existing = dmConversations.find((c) =>
            c.peer.name.toLowerCase().includes(q),
          );
          if (existing) {
            openConversation(existing.id);
            return;
          }
          const peer = (dmUsersData?.users || []).find(
            (u) => u.id !== user.id && u.name.toLowerCase().includes(q),
          );
          if (peer) {
            void handleStartConversationWithUser(peer);
          } else {
            toast.warning(`No user matched "${args.trim()}".`);
          }
        },
      },
      {
        id: 'events',
        name: 'events',
        description: 'Open Huduma Centre upcoming events and clinics',
        category: 'navigation',
        keywords: ['calendar', 'schedule', 'rsvp'],
        icon: <CalendarDays className="h-4 w-4" />,
        execute: openEventsHub,
      },
      {
        id: 'centre',
        name: 'centre',
        aliases: ['center', 'home'],
        description: 'Open the Huduma Centre overview page',
        category: 'navigation',
        keywords: ['overview', 'hours'],
        icon: <Building2 className="h-4 w-4" />,
        execute: () => void navigate({to: '/centre'}),
      },
      {
        id: 'directory',
        name: 'directory',
        aliases: ['desks'],
        description: 'Browse all Departments & Service Desks',
        category: 'navigation',
        keywords: ['departments', 'services'],
        icon: <Compass className="h-4 w-4" />,
        execute: () => void navigate({to: '/departments'}),
      },
    ];

    if (user.role === 'citizen') {
      cmds.push({
        id: 'verify',
        name: 'verify',
        aliases: ['id'],
        description: 'Verify your National ID or check verification status',
        category: 'navigation',
        keywords: ['national id', 'kyc'],
        icon: <ShieldCheck className="h-4 w-4" />,
        execute: () => void navigate({to: '/settings/national-id'}),
      });
    }

    cmds.push(
      {
        id: 'poster',
        name: 'poster',
        aliases: ['qr'],
        description: 'Open the shareable Centre QR code poster',
        category: 'navigation',
        keywords: ['print', 'qr'],
        icon: <QrCode className="h-4 w-4" />,
        execute: () => void navigate({to: '/poster', search: {type: 'centre'}}),
      },
      {
        id: 'settings',
        name: 'settings',
        description: 'Open account, theme, and notification settings',
        category: 'navigation',
        keywords: ['preferences', 'profile'],
        icon: <Settings className="h-4 w-4" />,
        execute: () => void navigate({to: '/settings'}),
      },
      {
        id: 'search',
        name: 'search',
        aliases: ['find'],
        argHint: '[query]',
        description: 'Search messages in this direct conversation',
        category: 'chat',
        keywords: ['filter', 'messages'],
        icon: <Search className="h-4 w-4" />,
        execute: (args) => focusDmSearch(args ? args.trim() : undefined),
      },
      {
        id: 'profile',
        name: 'profile',
        aliases: ['members', 'info'],
        description: activeConversation
          ? `View ${activeConversation.peer.name}’s profile details`
          : 'View conversation profile panel',
        category: 'chat',
        keywords: ['details', 'user'],
        icon: <Users className="h-4 w-4" />,
        execute: () => {
          const isXl =
            typeof window !== 'undefined' &&
            window.matchMedia('(min-width: 1280px)').matches;
          if (isXl) {
            setSidePanelOpen(true);
          } else {
            setMobileRightDrawerOpen(true);
          }
        },
      },
    );

    if (dmCallAction) {
      cmds.push({
        id: 'call',
        name: 'call',
        aliases: ['audio'],
        description: dmCallAction.label,
        category: 'chat',
        keywords: ['audio', 'phone'],
        icon: <Phone className="h-4 w-4" />,
        execute: () => dmCallAction.onClick(),
      });
    }

    if (!isComposerLocked && upcomingEvents.length > 0) {
      cmds.push({
        id: 'share-event',
        name: 'share-event',
        aliases: ['event'],
        argHint: '[name]',
        description: 'Insert an upcoming Huduma Centre event card into the draft',
        category: 'chat',
        keywords: ['calendar', 'rsvp', 'invite'],
        prefersArgFill: true,
        icon: <CalendarCheck2 className="h-4 w-4" />,
        execute: (args) => {
          const q = args.trim().toLowerCase();
          if (!q) {
            prefillDmSlashArg('share-event');
            return;
          }
          const ev = upcomingEvents.find(
            (item) =>
              item.title.toLowerCase().includes(q) || item.category.toLowerCase().includes(q),
          );
          if (!ev) {
            toast.warning(`No upcoming event matched "${args.trim()}".`);
            return;
          }
          const lines = [
            `Upcoming Event: ${ev.title} (${ev.category})`,
            `Date: ${ev.eventDate} · ${formatEventTimeWindow(ev)}`,
            ev.location ? `Venue: ${ev.location}` : '',
            ev.summary ? ev.summary : '',
            ev.requirements ? `What to bring: ${ev.requirements}` : '',
          ].filter(Boolean);
          setDraft(lines.join('\n'));
          window.setTimeout(() => composerRef.current?.focus(), 0);
        },
      });
    }

    if (activeConversation) {
      cmds.push({
        id: 'mute',
        name: 'mute',
        description: activeConversation.isMuted
          ? `Unmute notifications for ${activeConversation.peer.name}`
          : `Mute notifications for ${activeConversation.peer.name}`,
        category: 'chat',
        keywords: ['notifications', 'silence', 'alerts'],
        icon: <BellOff className="h-4 w-4" />,
        execute: () =>
          void handleToggleDmPreference(activeConversation, {
            muted: !activeConversation.isMuted,
          }),
      });
    }

    if (!isComposerLocked) {
      cmds.push(
        {
          id: 'attach',
          name: 'attach',
          aliases: ['upload', 'file'],
          description: 'Attach photos, videos, audio files, or documents',
          category: 'chat',
          keywords: ['media', 'pdf', 'photo'],
          icon: <Paperclip className="h-4 w-4" />,
          execute: () => fileInputRef.current?.click(),
        },
        {
          id: 'voice',
          name: 'voice',
          aliases: ['mic', 'record'],
          description: recording ? 'Stop and attach voice note' : 'Record a voice note',
          category: 'chat',
          keywords: ['audio', 'microphone'],
          icon: <Mic className="h-4 w-4" />,
          execute: () => void handleToggleVoiceRecord(),
        },
      );
    }

    cmds.push({
      id: 'clear',
      name: 'clear',
      aliases: ['clear-search'],
      description: 'Clear active message search filter and show all messages',
      category: 'chat',
      keywords: ['reset', 'filter', 'search'],
      icon: <X className="h-4 w-4" />,
      execute: () => {
        setSearchQuery('');
        setMobileSearchOpen(false);
        toast.info('Search filter cleared.');
      },
    });

    if (!themeForced) {
      cmds.push({
        id: 'theme',
        name: 'theme',
        argHint: '[light|dark|system]',
        description: 'Switch between Light, Dark, or System appearance',
        category: 'chat',
        keywords: ['dark', 'light', 'appearance', 'mode'],
        prefersArgFill: true,
        icon:
          themeMode === 'dark' ? (
            <Moon className="h-4 w-4" />
          ) : themeMode === 'light' ? (
            <Sun className="h-4 w-4" />
          ) : (
            <Monitor className="h-4 w-4" />
          ),
        execute: (args) => {
          const clean = args.trim().toLowerCase();
          const next: ThemeMode =
            clean === 'light' || clean === 'dark' || clean === 'system'
              ? clean
              : themeMode === 'light'
                ? 'dark'
                : themeMode === 'dark'
                  ? 'system'
                  : 'light';
          setUserThemePreference(next);
          toast.info(`Theme switched to ${next}.`);
        },
      });
    }

    cmds.push(
      {
        id: 'doodle',
        name: 'doodle',
        aliases: ['backdrop'],
        description: doodleBackdropEnabled
          ? 'Hide the subtle chat doodle backdrop'
          : 'Show the subtle chat doodle backdrop',
        category: 'chat',
        keywords: ['background', 'wallpaper', 'pattern'],
        icon: <Sparkles className="h-4 w-4" />,
        execute: () => {
          const next = !doodleBackdropEnabled;
          setDoodleBackdropEnabled(next);
          toast.info(next ? 'Chat backdrop enabled.' : 'Chat backdrop hidden.');
        },
      },
      {
        id: 'signout',
        name: 'signout',
        aliases: ['logout'],
        description: 'Sign out of your Huduma Hub session',
        category: 'navigation',
        keywords: ['exit', 'account'],
        icon: <LogOut className="h-4 w-4" />,
        execute: () => setSignOutConfirmOpen(true),
      },
    );

    if (user.role === 'department' || isAdminOrManager) {
      cmds.push({
        id: 'reply',
        name: 'reply',
        aliases: ['canned', 'snippet'],
        argHint: '[template]',
        description: 'Insert or manage saved quick-reply templates',
        category: 'desk',
        roleBadge: 'Staff',
        keywords: ['template', 'canned', 'macro', 'snippet'],
        prefersArgFill: true,
        icon: <BookmarkCheck className="h-4 w-4" />,
        execute: (args) => {
          const q = args.trim().toLowerCase();
          if (!q) {
            prefillDmSlashArg('reply');
            return;
          }
          if (q === 'manage' || q === 'edit' || q === 'new' || q === 'add') {
            setShowQuickReplies(true);
            return;
          }
          const matched = quickReplies.find(
            (s) => s.title.toLowerCase().includes(q) || s.body.toLowerCase().includes(q),
          );
          if (matched) {
            setDraft((prev) =>
              prev && !prev.startsWith('/reply') ? `${prev}\n${matched.body}` : matched.body,
            );
            window.setTimeout(() => composerRef.current?.focus(), 0);
          } else {
            setShowQuickReplies(true);
          }
        },
      });
    }

    if (!isComposerLocked) {
      cmds.push(
        {
          id: 'shrug',
          name: 'shrug',
          argHint: '[message]',
          description: 'Append ¯\\_(ツ)_/¯ to your message and send',
          category: 'chat',
          keywords: ['emoticon', 'kaomoji'],
          icon: <Smile className="h-4 w-4" />,
          execute: (args) => {
            const payload = args ? `${args} ¯\\_(ツ)_/¯` : '¯\\_(ツ)_/¯';
            void handleSendMessage(undefined, payload);
          },
        },
        {
          id: 'me',
          name: 'me',
          argHint: '[action]',
          description: 'Send an italicized status or action message',
          category: 'chat',
          keywords: ['action', 'emote'],
          prefersArgFill: true,
          icon: <Sparkles className="h-4 w-4" />,
          execute: (args) => {
            const clean = args.trim();
            if (!clean) {
              prefillDmSlashArg('me');
              return;
            }
            void handleSendMessage(undefined, `*${clean}*`);
          },
        },
      );
    }

    if (isAdminOrManager) {
      cmds.push(
        {
          id: 'admin',
          name: 'admin',
          aliases: ['console'],
          description: 'Open the Huduma Centre Admin Console',
          category: 'admin',
          roleBadge: 'Admin',
          keywords: ['dashboard', 'moderation'],
          icon: <Shield className="h-4 w-4" />,
          execute: () => void navigate({to: '/admin'}),
        },
        {
          id: 'users',
          name: 'users',
          description: 'Open Admin Users directory & role management',
          category: 'admin',
          roleBadge: 'Admin',
          keywords: ['accounts', 'citizens', 'officers', 'managers'],
          icon: <Users className="h-4 w-4" />,
          execute: () => void navigate({to: '/admin/users'}),
        },
        {
          id: 'verifications',
          name: 'verifications',
          description: 'Review National ID verifications & access requests',
          category: 'admin',
          roleBadge: 'Admin',
          keywords: ['approvals', 'kyc', 'requests'],
          icon: <ShieldCheck className="h-4 w-4" />,
          execute: () => void navigate({to: '/admin/verifications'}),
        },
        {
          id: 'audit',
          name: 'audit',
          description: 'Open the Admin Audit Trail & compliance log',
          category: 'admin',
          roleBadge: 'Admin',
          keywords: ['logs', 'compliance', 'history'],
          icon: <ScrollText className="h-4 w-4" />,
          execute: () => void navigate({to: '/admin/audit-log'}),
        },
      );
      if (canManageSettings) {
        cmds.push({
          id: 'sponsors',
          name: 'sponsors',
          aliases: ['partners'],
          description: 'Manage centre partners, sponsors & ad campaigns',
          category: 'admin',
          roleBadge: 'Admin',
          keywords: ['partnerships', 'ads', 'campaigns'],
          icon: <Handshake className="h-4 w-4" />,
          execute: () => void navigate({to: '/admin/sponsors'}),
        });
      }
    }

    if (user.role === 'admin' || canSendBroadcasts) {
      cmds.push({
        id: 'broadcast',
        name: 'broadcast',
        aliases: ['announce'],
        description: 'Compose and publish a centre-wide broadcast announcement',
        category: 'admin',
        roleBadge: 'Admin',
        keywords: ['announcement', 'alert'],
        icon: <Megaphone className="h-4 w-4" />,
        execute: () => void navigate({to: '/admin/broadcasts/new'}),
      });
    }

    if (isPartnerManager) {
      cmds.push({
        id: 'partner',
        name: 'partner',
        aliases: ['campaigns'],
        description: 'Open your Partner Portal to manage partnerships & campaigns',
        category: 'admin',
        roleBadge: 'Partner',
        keywords: ['sponsor', 'campaigns', 'portal'],
        icon: <Handshake className="h-4 w-4" />,
        execute: () => void navigate({to: '/partner'}),
      });
    }

    cmds.push({
      id: 'help',
      name: 'help',
      aliases: ['commands'],
      description: 'Browse all available slash commands and shortcuts',
      category: 'chat',
      keywords: ['guide', 'shortcuts', 'list'],
      icon: <HelpCircle className="h-4 w-4" />,
      execute: () => setShowSlashHelp(true),
    });

    return cmds;
  })();

  const filteredDmSlashCommands =
    slashTrigger?.mode === 'command'
      ? filterSlashCommands(dmSlashCommands, slashTrigger.query)
      : [];

  const dmSlashArgOptions: SlashArgOption[] = (() => {
    if (!slashTrigger || slashTrigger.mode !== 'arg') return [];
    const q = slashTrigger.query.trim().toLowerCase();
    if (
      slashTrigger.commandName === 'desk' ||
      slashTrigger.commandName === 'goto' ||
      slashTrigger.commandName === 'room'
    ) {
      return channels
        .filter((c) => {
          if (!q) return true;
          return (
            c.name.toLowerCase().includes(q) ||
            c.slug.toLowerCase().includes(q) ||
            (c.shortCode && c.shortCode.toLowerCase().includes(q))
          );
        })
        .slice(0, 14)
        .map((c) => {
          const isGroup = Boolean(c.isGeneral || c.roomType === 'custom');
          return {
            id: `room-${c.id}`,
            label: c.isGeneral ? '#general' : isGroup ? `#${c.name}` : c.name,
            sublabel: c.shortCode
              ? `${c.shortCode}${c.counterNumber ? ` · ${c.counterNumber}` : ''}`
              : isGroup
                ? 'Community chatroom'
                : 'Service desk',
            icon: isGroup ? (
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                <Hash className="h-3.5 w-3.5" />
              </span>
            ) : (
              <div
                style={{backgroundColor: c.accentColor || '#059669'}}
                className="flex h-6 w-6 items-center justify-center rounded-md text-[9px] font-bold text-white"
              >
                {c.shortCode || c.name.slice(0, 2).toUpperCase()}
              </div>
            ),
            onSelect: () => {
              setDraft('');
              setSlashTrigger(null);
              openChannel(c.slug);
            },
          };
        });
    }

    if (slashTrigger.commandName === 'dm') {
      const seenPeerIds = new Set<number>();
      const opts: SlashArgOption[] = [];
      for (const conv of dmConversations) {
        if (q && !conv.peer.name.toLowerCase().includes(q)) continue;
        seenPeerIds.add(conv.peer.id);
        opts.push({
          id: `dm-${conv.id}`,
          label: conv.peer.name,
          sublabel: `${roleLabel(conv.peer.role)} · Recent chat`,
          badge: conv.id === activeConversation?.id ? 'Current' : undefined,
          icon: (
            <UserAvatar
              name={conv.peer.name}
              color={conv.peer.avatarColor}
              src={conv.peer.avatarUrl}
              size="xs"
              online={onlineUserIds.includes(conv.peer.id) || conv.peer.isOnline}
            />
          ),
          onSelect: () => {
            setDraft('');
            setSlashTrigger(null);
            openConversation(conv.id);
          },
        });
      }
      for (const peer of dmUsersData?.users || []) {
        if (peer.id === user.id || seenPeerIds.has(peer.id)) continue;
        if (q && !peer.name.toLowerCase().includes(q)) continue;
        opts.push({
          id: `peer-${peer.id}`,
          label: peer.name,
          sublabel: `${roleLabel(peer.role)} · Start private chat`,
          icon: (
            <UserAvatar
              name={peer.name}
              color={peer.avatarColor}
              src={peer.avatarUrl}
              size="xs"
              online={onlineUserIds.includes(peer.id) || peer.isOnline}
            />
          ),
          onSelect: () => {
            setDraft('');
            setSlashTrigger(null);
            void handleStartConversationWithUser(peer);
          },
        });
      }
      return opts.slice(0, 14);
    }

    if (slashTrigger.commandName === 'theme' && !themeForced) {
      const modes: Array<{id: ThemeMode; label: string; sublabel: string; icon: React.ReactNode}> = [
        {
          id: 'light',
          label: 'Light',
          sublabel: 'Crisp light surface',
          icon: <Sun className="h-4 w-4 text-neutral-600 dark:text-neutral-300" />,
        },
        {
          id: 'dark',
          label: 'Dark',
          sublabel: 'Low-glare dark mode',
          icon: <Moon className="h-4 w-4 text-neutral-600 dark:text-neutral-300" />,
        },
        {
          id: 'system',
          label: 'System',
          sublabel: 'Match your device setting',
          icon: <Monitor className="h-4 w-4 text-neutral-600 dark:text-neutral-300" />,
        },
      ];
      return modes
        .filter((m) => !q || m.id.includes(q) || m.label.toLowerCase().includes(q))
        .map((m) => ({
          id: `theme-${m.id}`,
          label: m.label,
          sublabel: m.sublabel,
          badge: themeMode === m.id ? 'Current' : undefined,
          icon: m.icon,
          onSelect: () => {
            setDraft('');
            setSlashTrigger(null);
            setUserThemePreference(m.id);
            toast.info(`Theme switched to ${m.label}.`);
          },
        }));
    }

    if (
      (slashTrigger.commandName === 'share-event' || slashTrigger.commandName === 'event') &&
      !isComposerLocked
    ) {
      return upcomingEvents
        .filter(
          (ev) =>
            !q ||
            ev.title.toLowerCase().includes(q) ||
            ev.category.toLowerCase().includes(q) ||
            (ev.location && ev.location.toLowerCase().includes(q)),
        )
        .slice(0, 12)
        .map((ev) => ({
          id: `share-ev-${ev.id}`,
          label: ev.title,
          sublabel: `${ev.eventDate} · ${formatEventTimeWindow(ev)}${ev.location ? ` · ${ev.location}` : ''}`,
          badge: ev.category,
          icon: <CalendarCheck2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />,
          onSelect: () => {
            const lines = [
              `Upcoming Event: ${ev.title} (${ev.category})`,
              `Date: ${ev.eventDate} · ${formatEventTimeWindow(ev)}`,
              ev.location ? `Venue: ${ev.location}` : '',
              ev.summary ? ev.summary : '',
              ev.requirements ? `What to bring: ${ev.requirements}` : '',
            ].filter(Boolean);
            setSlashTrigger(null);
            setDraft(lines.join('\n'));
            window.setTimeout(() => composerRef.current?.focus(), 0);
          },
        }));
    }

    if (
      (slashTrigger.commandName === 'reply' ||
        slashTrigger.commandName === 'canned' ||
        slashTrigger.commandName === 'snippet') &&
      (user.role === 'department' || isAdminOrManager)
    ) {
      const opts: SlashArgOption[] = quickReplies
        .filter(
          (s) =>
            !q ||
            s.title.toLowerCase().includes(q) ||
            s.body.toLowerCase().includes(q),
        )
        .map((s) => ({
          id: `qr-${s.id}`,
          label: s.title,
          sublabel: s.body,
          icon: <BookmarkCheck className="h-4 w-4 text-neutral-600 dark:text-neutral-300" />,
          onSelect: () => {
            setSlashTrigger(null);
            setDraft(s.body);
            window.setTimeout(() => composerRef.current?.focus(), 0);
          },
        }));
      opts.push({
        id: 'qr-manage',
        label: 'Manage quick replies…',
        sublabel: 'Create, edit, or delete saved response templates',
        icon: <Plus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />,
        onSelect: () => {
          setDraft('');
          setSlashTrigger(null);
          setShowQuickReplies(true);
        },
      });
      return opts;
    }

    return [];
  })();

  const handleSelectDmSlashCommand = (cmd: SlashCommandDef, mode: 'run' | 'fill' = 'run') => {
    if (mode === 'fill' && cmd.prefersArgFill) {
      prefillDmSlashArg(cmd.name);
      return;
    }
    setDraft('');
    setSlashTrigger(null);
    void cmd.execute('');
  };

  const channelRow = (
    key: string | number,
    active: boolean,
    onClick: () => void,
    icon: React.ReactNode,
    label: string,
    trailing?: React.ReactNode,
    accentColor?: string,
    onContextMenu?: (e: React.MouseEvent<HTMLButtonElement>) => void,
    onChevronClick?: (e: React.MouseEvent<HTMLButtonElement>) => void,
    menuOpen?: boolean,
    dmForTouch?: DirectConversation,
  ) => {
    const touchProps = dmForTouch ? dmLongPress.getHandlers(dmForTouch) : undefined;
    return (
      <div key={key} className="group/row relative flex w-full items-center">
        <button
          type="button"
          onClick={() => {
            if (dmLongPress.consumeRecentLongPress()) return;
            onClick();
          }}
          onContextMenu={onContextMenu}
          {...touchProps}
          aria-current={active ? 'page' : undefined}
          style={active && accentColor ? {borderLeftColor: accentColor, borderLeftWidth: '3px'} : undefined}
          className={`flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition [@media(pointer:coarse)]:py-2 ${FOCUS_RING} ${
            onChevronClick ? 'pr-8' : ''
          } ${
            active
              ? 'bg-neutral-200/80 font-semibold text-black dark:bg-neutral-800 dark:text-white'
              : 'text-neutral-600 hover:bg-neutral-200/50 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800/60 dark:hover:text-white'
          }`}
        >
          <span className="flex h-5 w-5 shrink-0 items-center justify-center text-neutral-500 dark:text-neutral-400">
            {icon}
          </span>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {trailing}
        </button>
        {onChevronClick && (
          <button
            type="button"
            data-dm-menu-toggle="true"
            onClick={(e) => {
              e.stopPropagation();
              onChevronClick(e);
            }}
            aria-haspopup="menu"
            aria-expanded={Boolean(menuOpen)}
            aria-label={`${label} options`}
            title={`${label} options`}
            className={`absolute right-1 flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-300/70 hover:text-black focus:opacity-100 group-hover/row:opacity-100 group-focus-within/row:opacity-100 dark:text-neutral-400 dark:hover:bg-neutral-700/70 dark:hover:text-white [@media(pointer:coarse)]:opacity-100 ${
              menuOpen
                ? 'bg-neutral-200/80 text-black opacity-100 dark:bg-neutral-800 dark:text-white'
                : 'opacity-45'
            } ${FOCUS_RING}`}
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                menuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        )}
      </div>
    );
  };

  const renderAttachment = (msg: DirectMessage) => {
    const attachments = getDmAttachments(msg);
    if (attachments.length === 0) return null;

    const uploaded = attachments.filter((a) => Boolean(a.url));
    const images = uploaded.filter((a) => a.type === 'image');
    const videos = uploaded.filter((a) => a.type === 'video');
    const audios = uploaded.filter((a) => a.type === 'audio');
    const docs = uploaded.filter((a) => a.type === 'document');
    const galleryItems = images.map((img) => ({
      url: img.url,
      name: img.name || 'Photo attachment',
      size: img.size,
    }));

    return (
      <div className="mt-1.5 space-y-2">
        {images.length === 1 && (
          <div className="inline-block max-w-md overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900">
            <button
              type="button"
              onClick={() => openLightbox(galleryItems, 0)}
              className="group/single block overflow-hidden"
            >
              <MediaImage
                src={images[0].url}
                alt={images[0].name || 'Image attachment'}
                referrerPolicy="no-referrer"
                streamMb={videoStreamChunkMb}
                sizeBytes={images[0].size}
                lazy
                loadingWrapperClassName="h-44 w-64 max-w-full"
                placeholderContent={
                  <div className="flex flex-col items-center gap-1.5 text-neutral-400 dark:text-neutral-500">
                    <ImageIcon className="h-6 w-6" />
                    <span className="text-[11px] font-medium">Loading photo…</span>
                  </div>
                }
                className="max-h-72 max-w-full object-contain transition-transform duration-200 group-hover/single:scale-[1.015]"
              />
            </button>
          </div>
        )}

        {images.length > 1 && (() => {
          const visibleImages = images.length > 4 ? images.slice(0, 4) : images;
          const extraCount = Math.max(0, images.length - 4);
          const isThreeGrid = visibleImages.length === 3;
          return (
            <div className="group/bundle inline-block w-full max-w-[440px] overflow-hidden rounded-xl border border-neutral-200 bg-neutral-200 dark:border-neutral-800 dark:bg-neutral-800">
              <div className="grid grid-cols-2 gap-0.5">
                {visibleImages.map((img, idx) => {
                  const isThreeHero = isThreeGrid && idx === 0;
                  const showOverflowBadge = extraCount > 0 && idx === 3;
                  return (
                    <div
                      key={img.id ?? `${img.url}-${idx}`}
                      className={`group/tile relative overflow-hidden bg-neutral-100 dark:bg-neutral-900 ${
                        isThreeHero ? 'row-span-2 min-h-[210px]' : 'aspect-[4/3]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openLightbox(galleryItems, idx)}
                        aria-label={
                          showOverflowBadge
                            ? `View all ${images.length} photos starting at photo 4`
                            : `View ${img.name || `photo ${idx + 1}`}`
                        }
                        className="relative block h-full w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500"
                      >
                        <MediaImage
                          src={img.url}
                          alt={img.name || `Image ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          streamMb={videoStreamChunkMb}
                          sizeBytes={img.size}
                          lazy
                          wrapperClassName="h-full w-full"
                          className="h-full w-full object-cover transition-transform duration-200 ease-out group-hover/tile:scale-[1.03]"
                        />
                        {showOverflowBadge && (
                          <div className="absolute inset-0 z-[2] flex flex-col items-center justify-center bg-black/60 text-white backdrop-blur-[1px] transition-colors group-hover/tile:bg-black/50">
                            <span className="font-display text-2xl font-bold tabular-nums">
                              +{extraCount}
                            </span>
                            <span className="mt-0.5 text-[11px] font-medium text-neutral-200">
                              {images.length} photos
                            </span>
                          </div>
                        )}
                      </button>
                      {msg.senderId === user.id && msg.id > 0 && !showOverflowBadge && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteConfirm({msg, mode: 'media', assetId: img.id, assetName: img.name});
                          }}
                          aria-label={`Delete ${img.name || 'image'}`}
                          title="Delete image"
                          className="absolute right-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-md bg-black/65 text-white opacity-0 transition hover:bg-red-600 group-hover/tile:opacity-100 focus:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {videos.map((vid, idx) => (
          <div
            key={vid.id ?? `${vid.url}-${idx}`}
            className="group/vid max-w-md overflow-hidden rounded-lg border border-neutral-200 bg-black dark:border-neutral-800"
          >
            <div className="relative">
              <MediaVideo
                controls
                preload="metadata"
                playsInline
                src={vid.url}
                streamMb={videoStreamChunkMb}
                className="max-h-80 w-full"
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const videoEl = e.currentTarget
                    .closest('.group\\/vid')
                    ?.querySelector('video');
                  const currentTime = videoEl ? videoEl.currentTime : 0;
                  videoEl?.pause();
                  setLightboxVideo({
                    url: vid.url,
                    name: vid.name || 'Video clip',
                    size: vid.size,
                    streamMb: videoStreamChunkMb,
                    startTime: currentTime > 0.2 ? currentTime : undefined,
                  });
                }}
                aria-label="Open video fullscreen with landscape view"
                title="Expand video"
                className="absolute right-2 top-2 z-10 inline-flex h-6 w-6 items-center justify-center rounded-md border border-white/20 bg-black/65 text-white backdrop-blur-xs transition hover:bg-black/90"
              >
                <Maximize2 className="h-3 w-3" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-neutral-200 bg-neutral-50 px-3 py-1.5 text-[11px] text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
              <span className="truncate font-medium text-black dark:text-white">
                {vid.name || 'Video clip'}
                {vid.size ? ` · ${formatBytes(vid.size)}` : ''}
                {` · ${videoStreamChunkMb} MB stream`}
              </span>
            </div>
          </div>
        ))}

        {audios.map((aud, idx) => (
          <VoiceNotePlayer
            key={aud.id ?? `${aud.url}-${idx}`}
            src={aud.url}
            name={aud.name || 'audio track'}
            streamMb={videoStreamChunkMb}
            accentColor="#059669"
            onDelete={
              msg.senderId === user.id && msg.id > 0
                ? () => setDeleteConfirm({msg, mode: 'media', assetId: aud.id, assetName: aud.name})
                : undefined
            }
          />
        ))}

        {docs.length > 0 && (
          <div className="flex flex-col items-start gap-1.5">
            {docs.map((doc, idx) => {
              const isLargeDoc = Boolean(doc.size && doc.size > videoStreamChunkMb * 1024 * 1024);
              return (
                <div
                  key={doc.id ?? `${doc.url}-${idx}`}
                  className="inline-flex max-w-full flex-wrap items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm text-black dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100"
                >
                  <button
                    type="button"
                    onClick={() => void downloadAttachment(doc.url, doc.name || 'document')}
                    className="inline-flex min-w-0 items-center gap-3 text-left hover:text-red-600 dark:hover:text-red-400"
                  >
                    <FileText className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{doc.name || 'Document'}</div>
                      <div className="font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                        {formatBytes(doc.size)}
                        {isLargeDoc ? ` · Streams in ${videoStreamChunkMb} MB chunks` : ' · Click to open'}
                      </div>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex h-full bg-white dark:bg-neutral-950">
      {/* Server rail */}
      <nav
        aria-label="Rooms"
        className="flex w-[72px] shrink-0 flex-col items-center border-r border-neutral-200 bg-neutral-100 py-3 dark:border-neutral-800 dark:bg-neutral-900"
      >
        <div className="flex w-full flex-1 flex-col items-center gap-2 overflow-y-auto px-3 pb-2">
          <RailButton
            label={`${centreName}${generalChannel ? ` · #general${generalChannel.isPublic === false ? ' (Private)' : ''}` : ''}`}
            accentColor="#059669"
            onClick={() => {
              const target =
                generalChannel?.slug ||
                customChatrooms[0]?.slug ||
                channels[0]?.slug ||
                'general';
              openChannel(target);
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

          {(departmentChannels.length > 0 || user.role === 'citizen') && (
            <div className="my-1 h-0.5 w-8 rounded-full bg-neutral-300 dark:bg-neutral-700" />
          )}

          {departmentChannels.map((ch) => (
            <RailButton
              key={ch.id}
              label={ch.name}
              accentColor={ch.accentColor || '#DC2626'}
              badge={user.role !== 'citizen' ? ch.openInquiries : 0}
              onClick={() => openChannel(ch.slug)}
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

          {user.role === 'citizen' && (
            <RailButton
              label="Browse and add departments"
              dashed
              onClick={() => {
                setMobileDrawerOpen(false);
                void navigate({to: '/departments'});
              }}
            >
              <Plus className="h-5 w-5" />
            </RailButton>
          )}
        </div>
      </nav>

      {/* Channel & Private Chat sidebar */}
      <div className="flex w-60 flex-1 flex-col bg-neutral-50 dark:bg-neutral-950">
        <button
          type="button"
          data-workspace-header
          data-workspace-menu-toggle
          onClick={(e) => openWorkspaceMenu(e, true)}
          onContextMenu={(e) => openWorkspaceMenu(e, false)}
          aria-expanded={Boolean(workspaceContextMenu)}
          aria-haspopup="menu"
          aria-label={`${centreName} workspace menu`}
          title="Open workspace menu"
          className={`flex h-12 w-full items-center justify-between gap-2 border-b border-neutral-200 pl-4 pr-3 text-left select-none transition hover:bg-neutral-100/80 dark:border-neutral-800 dark:hover:bg-neutral-900/80 ${
            workspaceContextMenu ? 'bg-neutral-100/90 dark:bg-neutral-900' : ''
          } ${FOCUS_RING}`}
        >
          <span className="min-w-0 truncate font-display text-[15px] font-bold text-black dark:text-white">
            {centreName}
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {isAdminOrManager && adminAttentionCount > 0 && (
              <span
                aria-label={`${adminAttentionCount} admin updates need attention`}
                className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums"
              >
                {adminAttentionCount > 99 ? '99+' : adminAttentionCount}
              </span>
            )}
            <ChevronDown
              aria-hidden
              className={`h-4 w-4 shrink-0 text-neutral-500 transition-transform duration-150 dark:text-neutral-400 ${
                workspaceContextMenu ? 'rotate-180 text-black dark:text-white' : ''
              }`}
            />
          </span>
        </button>

        <div className="flex-1 overflow-y-auto px-2 pb-3">
          {/* Events entry at top of server sidebar */}
          <div className="space-y-0.5 pt-2">
            <button
              type="button"
              onClick={openEventsHub}
              className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-neutral-700 transition hover:bg-neutral-200/50 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-800/60 dark:hover:text-white [@media(pointer:coarse)]:py-2 ${FOCUS_RING}`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center ${
                  hasTodayEvent
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-neutral-500 dark:text-neutral-400'
                }`}
              >
                <CalendarDays className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">Events</span>
              {hasTodayEvent ? (
                <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                  Today
                </span>
              ) : upcomingEvents.length > 0 ? (
                <span className="font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                  {upcomingEvents.length}
                </span>
              ) : null}
            </button>
          </div>

          {(generalChannel || customChatrooms.length > 0 || canManageChatrooms) && (
            <>
              <CategoryHeader
                label="Channels"
                count={(generalChannel ? 1 : 0) + customChatrooms.length}
                collapsible
                collapsed={isSectionCollapsed('channels')}
                onToggle={() => toggleSectionCollapsed('channels')}
                controlsId="sidebar-channels-list"
                action={
                  canManageChatrooms ? (
                    <button
                      type="button"
                      onClick={() =>
                        void navigate({
                          to: '/admin/chatrooms/new',
                          search: {type: 'room'},
                        })
                      }
                      aria-label="Create or manage chatrooms"
                      title="Create chatroom"
                      className={`rounded p-1 text-neutral-500 hover:bg-neutral-200/70 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  ) : undefined
                }
              />
              {!isSectionCollapsed('channels') && (
                <div id="sidebar-channels-list" className="space-y-0.5">
                  {generalChannel &&
                    channelRow(
                      generalChannel.id,
                      false,
                      () => openChannel(generalChannel.slug),
                      <Hash className="h-4 w-4" />,
                      'general',
                      generalChannel.isBlocked ? (
                        <span className="text-[10px] font-semibold text-red-600 dark:text-red-400">
                          Blocked
                        </span>
                      ) : generalChannel.isPublic === false ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                          <Lock className="h-3 w-3" aria-hidden />
                          <span>Private</span>
                        </span>
                      ) : generalChannel.messageCount > 0 ? (
                        <span className="font-mono text-[11px] text-neutral-400 tabular-nums dark:text-neutral-500">
                          {generalChannel.messageCount}
                        </span>
                      ) : null,
                    )}

                  {customChatrooms.map((ch) =>
                    channelRow(
                      ch.id,
                      false,
                      () => openChannel(ch.slug),
                      <Hash className="h-4 w-4" />,
                      ch.name,
                      ch.isBlocked ? (
                        <span className="text-[10px] font-semibold text-red-600 dark:text-red-400">
                          Blocked
                        </span>
                      ) : ch.isPublic === false ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-medium text-neutral-500 tabular-nums dark:text-neutral-400">
                          <Lock className="h-3 w-3" aria-hidden />
                          {typeof ch.memberCount === 'number' ? ch.memberCount : ''}
                        </span>
                      ) : ch.messageCount > 0 ? (
                        <span className="font-mono text-[11px] text-neutral-400 tabular-nums dark:text-neutral-500">
                          {ch.messageCount}
                        </span>
                      ) : null,
                    ),
                  )}
                </div>
              )}
            </>
          )}

          <CategoryHeader
            label="Private chats"
            count={dmConversations.length}
            collapsible
            collapsed={isSectionCollapsed('private-chats')}
            onToggle={() => toggleSectionCollapsed('private-chats')}
            controlsId="sidebar-private-chats-list"
            action={
              !isReadOnlyManager ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    setUserSearch('');
                    setNewChatModalOpen(true);
                  }}
                  aria-label="Start a private chat"
                  title="Start a private chat"
                  className={`rounded p-1 text-neutral-500 hover:bg-neutral-200/70 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
                >
                  <Plus className="h-4 w-4" />
                </button>
              ) : undefined
            }
          />
          {!isSectionCollapsed('private-chats') && (
            <div id="sidebar-private-chats-list" className="space-y-0.5">
              {dmConversations.length === 0 ? (
                <div className="px-2">
                  <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                    No private chats yet.
                  </p>
                  {!isReadOnlyManager && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-2 w-full"
                      onClick={() => {
                        setMobileDrawerOpen(false);
                        setUserSearch('');
                        setNewChatModalOpen(true);
                      }}
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>Start a private chat</span>
                    </Button>
                  )}
                </div>
              ) : (
                dmConversations.map((conv) =>
                  channelRow(
                    `dm-${conv.id}`,
                    activeConversationId === conv.id,
                    () => openConversation(conv.id),
                    <UserAvatar
                      name={conv.peer.name}
                      color={conv.peer.avatarColor}
                      src={conv.peer.avatarUrl}
                      size="2xs"
                      online={onlineUserIds.includes(conv.peer.id) || conv.peer.isOnline}
                    />,
                    conv.peer.name,
                    renderDirectChatRowTrailing(conv),
                    undefined,
                    (e) => openDmMenu(e, conv),
                    (e) => openDmMenu(e, conv, true),
                    dmMenu?.conv.id === conv.id,
                    conv,
                  ),
                )
              )}
            </div>
          )}

          <CategoryHeader
            label={
              user.role === 'citizen'
                ? 'Your departments'
                : user.role === 'department'
                  ? 'My desk'
                  : 'Department rooms'
            }
            count={departmentChannels.length}
            collapsible
            collapsed={isSectionCollapsed('departments')}
            onToggle={() => toggleSectionCollapsed('departments')}
            controlsId="sidebar-departments-list"
            action={
              user.role === 'citizen' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    void navigate({to: '/departments'});
                  }}
                  aria-label="Add departments"
                  title="Add departments"
                  className={`rounded p-1 text-neutral-500 hover:bg-neutral-200/70 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
                >
                  <Plus className="h-4 w-4" />
                </button>
              ) : canManageDepartments ? (
                <button
                  type="button"
                  onClick={() => void navigate({to: '/admin/departments/new'})}
                  aria-label="Add a department room"
                  title="Add a department room"
                  className={`rounded p-1 text-neutral-500 hover:bg-neutral-200/70 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
                >
                  <Plus className="h-4 w-4" />
                </button>
              ) : undefined
            }
          />
          {!isSectionCollapsed('departments') && (
            <div id="sidebar-departments-list" className="space-y-0.5">
              {departmentChannels.length === 0 ? (
                <div className="px-2">
                  <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                    {user.role === 'citizen'
                      ? 'No departments added yet.'
                      : 'No department rooms registered yet.'}
                  </p>
                </div>
              ) : (
                departmentChannels.map((ch) =>
                  channelRow(
                    ch.id,
                    false,
                    () => openChannel(ch.slug),
                    ch.logoUrl ? (
                      <MediaImage
                        src={ch.logoUrl}
                        alt=""
                        wrapperClassName="h-5 w-5 shrink-0 rounded"
                        placeholderContent={<DepartmentIcon name={ch.iconName} className="h-3.5 w-3.5 opacity-50" />}
                        fallback={
                          <span style={{color: ch.accentColor || undefined}}>
                            <DepartmentIcon name={ch.iconName} className="h-4 w-4" />
                          </span>
                        }
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span style={{color: ch.accentColor || undefined}}>
                        <DepartmentIcon name={ch.iconName} className="h-4 w-4" />
                      </span>
                    ),
                    ch.name,
                    user.role !== 'citizen' && ch.openInquiries > 0 ? (
                      <span
                        style={{color: ch.accentColor || '#DC2626'}}
                        className="font-mono text-[11px] font-bold tabular-nums"
                      >
                        {ch.openInquiries}
                      </span>
                    ) : ch.isBlocked ? (
                      <span className="text-[10px] font-semibold text-red-600 dark:text-red-400">
                        Blocked
                      </span>
                    ) : null,
                    ch.accentColor || undefined,
                  ),
                )
              )}
            </div>
          )}
        </div>

        {/* User panel */}
        <div
          data-user-menu-panel
          className="flex items-center gap-1 border-t border-neutral-200 bg-neutral-100 px-2 py-2 dark:border-neutral-800 dark:bg-neutral-900"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2 px-1.5 py-1">
            <UserAvatar
              name={user.name}
              color={user.avatarColor}
              src={user.avatarUrl}
              size="sm"
              online={wsConnected}
            />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[13px] font-semibold text-black dark:text-white">
                {user.name}
              </div>
              <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                {wsConnected
                  ? user.role === 'manager'
                    ? formatManagerRightsSummary(user.role, user.permissions)
                    : roleLabel(user.role)
                  : isOnline
                    ? 'Connecting…'
                    : 'Offline'}
              </div>
            </div>
          </div>
          <IconButton label="Account settings" onClick={() => void navigate({to: '/settings'})}>
            <Settings className="h-4 w-4" />
          </IconButton>
        </div>
      </div>
    </div>
  );

  const sidePanelBody = activeConversation ? (
    <div className="space-y-4 p-4">
      <div className="flex flex-col items-center text-center">
        <UserAvatar
          name={activeConversation.peer.name}
          color={activeConversation.peer.avatarColor}
          src={activeConversation.peer.avatarUrl}
          size="lg"
          online={isPeerOnline}
        />
        <h2 className="mt-2.5 font-display text-base font-bold text-black dark:text-white">
          {activeConversation.peer.name}
        </h2>
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
          {roleLabel(activeConversation.peer.role)}
          {activeConversation.peer.departmentShortCode
            ? ` · ${activeConversation.peer.departmentShortCode}`
            : ''}
          {' · '}
          <span
            className={
              isPeerOnline
                ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                : 'text-neutral-500 dark:text-neutral-400'
            }
          >
            {isPeerOnline ? 'Online' : 'Offline'}
          </span>
        </p>
      </div>

      <div className="rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
          Private conversation
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
          Messages, attachments, and reactions here are visible only to you and{' '}
          <span className="font-semibold text-black dark:text-white">
            {activeConversation.peer.name}
          </span>
          .
        </p>
        <dl className="mt-3 space-y-2 border-t border-neutral-100 pt-2.5 text-xs dark:border-neutral-800">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-neutral-500 dark:text-neutral-400">Account type</dt>
            <dd className="font-medium text-black dark:text-white">
              {roleLabel(activeConversation.peer.role)}
            </dd>
          </div>
          {activeConversation.peer.departmentShortCode && (
            <div className="flex items-center justify-between gap-2">
              <dt className="text-neutral-500 dark:text-neutral-400">Department</dt>
              <dd className="font-mono font-semibold text-black dark:text-white">
                {activeConversation.peer.departmentShortCode}
              </dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <dt className="text-neutral-500 dark:text-neutral-400">Messages loaded</dt>
            <dd className="font-mono font-medium text-black tabular-nums dark:text-white">
              {messages.length}
            </dd>
          </div>
        </dl>
      </div>

      {!isReadOnlyManager && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-full"
          onClick={() => {
            setUserSearch('');
            setNewChatModalOpen(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New private chat</span>
        </Button>
      )}
    </div>
  ) : null;

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-neutral-100">
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop sidebar */}
        <aside className="hidden h-full shrink-0 lg:flex">{sidebarContent}</aside>

        {/* Mobile left drawer */}
        <AnimatePresence>
          {mobileDrawerOpen && (
            <div className="fixed inset-0 z-40 flex lg:hidden">
              <motion.div
                initial={prefersReducedMotion ? false : {opacity: 0}}
                animate={{opacity: 1}}
                exit={prefersReducedMotion ? undefined : {opacity: 0}}
                onClick={() => setMobileDrawerOpen(false)}
                className="fixed inset-0 bg-black/40 backdrop-blur-xs"
              />
              <motion.aside
                role="dialog"
                aria-modal="true"
                aria-label="Rooms and private chats"
                initial={prefersReducedMotion ? false : {x: -320}}
                animate={{x: Math.min(0, leftDrawerSwipe.dragOffsetX)}}
                exit={prefersReducedMotion ? undefined : {x: -320}}
                transition={
                  leftDrawerSwipe.dragOffsetX < 0
                    ? {duration: 0}
                    : {type: 'spring', damping: 28, stiffness: 280}
                }
                {...leftDrawerSwipe.handlers}
                className="relative z-10 flex h-full max-w-[92vw] shadow-2xl"
              >
                {sidebarContent}
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Mobile / tablet right drawer: Peer profile */}
        <AnimatePresence>
          {mobileRightDrawerOpen && activeConversation && (
            <div className="fixed inset-0 z-40 flex justify-end xl:hidden">
              <motion.div
                initial={prefersReducedMotion ? false : {opacity: 0}}
                animate={{opacity: 1}}
                exit={prefersReducedMotion ? undefined : {opacity: 0}}
                onClick={() => setMobileRightDrawerOpen(false)}
                className="fixed inset-0 bg-black/40 backdrop-blur-xs"
              />
              <motion.aside
                role="dialog"
                aria-modal="true"
                aria-label="Contact details"
                initial={prefersReducedMotion ? false : {x: 320}}
                animate={{x: Math.max(0, rightDrawerSwipe.dragOffsetX)}}
                exit={prefersReducedMotion ? undefined : {x: 320}}
                transition={
                  rightDrawerSwipe.dragOffsetX > 0
                    ? {duration: 0}
                    : {type: 'spring', damping: 28, stiffness: 280}
                }
                {...rightDrawerSwipe.handlers}
                className="relative z-10 flex h-full w-80 max-w-[90vw] flex-col overflow-hidden border-l border-neutral-200 bg-neutral-50 shadow-2xl dark:border-neutral-800 dark:bg-neutral-950"
              >
                <div className="flex h-12 shrink-0 items-center justify-between border-b border-neutral-200 bg-neutral-50 px-3 dark:border-neutral-800 dark:bg-neutral-950">
                  <span className="truncate font-display text-sm font-bold text-black dark:text-white">
                    Contact details
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileRightDrawerOpen(false)}
                    aria-label="Close contact details"
                    className={`flex h-9 w-9 items-center justify-center rounded-lg text-neutral-600 transition hover:bg-neutral-200/70 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">{sidePanelBody}</div>
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main DM column matching ChatWorkspacePage */}
        <main
          {...mainSwipe.handlers}
          onDragEnter={(e) => {
            if (!activeConversationId || isComposerLocked) return;
            if (!e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
            dragDepthRef.current += 1;
            setIsDraggingFiles(true);
          }}
          onDragOver={(e) => {
            if (!activeConversationId || isComposerLocked) return;
            if (!e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
          }}
          onDragLeave={(e) => {
            if (!activeConversationId || isComposerLocked) return;
            if (!e.dataTransfer?.types?.includes('Files')) return;
            dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
            if (dragDepthRef.current === 0) setIsDraggingFiles(false);
          }}
          onDrop={(e) => {
            dragDepthRef.current = 0;
            setIsDraggingFiles(false);
            if (!activeConversationId || isComposerLocked) return;
            const dropped = Array.from(e.dataTransfer?.files || []);
            if (dropped.length > 0) {
              e.preventDefault();
              addPendingFiles(dropped);
            }
          }}
          className="relative flex min-w-0 flex-1 flex-col bg-white dark:bg-neutral-950"
        >
          {isDraggingFiles && (
            <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-white/80 backdrop-blur-xs dark:bg-neutral-950/80 lg:absolute">
              <div className="flex max-w-sm flex-col items-center rounded-xl border-2 border-dashed border-red-500 bg-white px-8 py-7 text-center shadow-lg dark:bg-neutral-900">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                  <Upload className="h-6 w-6" />
                </div>
                <p className="mt-3 font-display text-base font-bold text-black dark:text-white">
                  Drop media or documents
                </p>
                <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                  Attach up to {MAX_MESSAGE_MEDIA_COUNT} files · Less than {maxMessageMediaMb} MB total per message
                </p>
              </div>
            </div>
          )}

          {/* Header matching ChatWorkspacePage h-12 header */}
          <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-neutral-200 bg-white px-2.5 shadow-[0_1px_0_rgb(0_0_0/0.02)] sm:gap-3 sm:px-3 dark:border-neutral-800 dark:bg-neutral-950">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                aria-label="Open rooms and private chats"
                onClick={() => setMobileDrawerOpen(true)}
                className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-neutral-600 transition hover:bg-neutral-100 hover:text-black lg:hidden dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white ${FOCUS_RING}`}
              >
                <Menu className="h-5 w-5" />
                {isAdminOrManager && adminAttentionCount > 0 && (
                  <span
                    aria-hidden
                    className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-600 ring-2 ring-white dark:ring-neutral-950"
                  />
                )}
              </button>

              {activeConversation ? (
                <div
                  onContextMenu={(e) => openDmMenu(e, activeConversation)}
                  className="flex min-w-0 items-center gap-0.5 sm:gap-1"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        typeof window !== 'undefined' &&
                        window.matchMedia('(min-width: 1280px)').matches
                      ) {
                        setSidePanelOpen((v) => !v);
                      } else {
                        setMobileRightDrawerOpen(true);
                      }
                    }}
                    aria-label={
                      sidePanelOpen
                        ? `Hide ${activeConversation.peer.name}'s profile`
                        : `View ${activeConversation.peer.name}'s profile`
                    }
                    aria-expanded={sidePanelOpen || mobileRightDrawerOpen}
                    className={`flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-left transition hover:bg-neutral-100 dark:hover:bg-neutral-900 ${FOCUS_RING}`}
                  >
                    <UserAvatar
                      name={activeConversation.peer.name}
                      color={activeConversation.peer.avatarColor}
                      src={activeConversation.peer.avatarUrl}
                      size="xs"
                      online={isPeerOnline}
                    />
                    <h1 className="truncate font-display text-[15px] font-bold text-black dark:text-white">
                      {activeConversation.peer.name}
                    </h1>
                    {activeConversation.isMuted && (
                      <BellOff
                        className="h-3.5 w-3.5 shrink-0 text-neutral-400 dark:text-neutral-500"
                        aria-label="Notifications muted"
                      />
                    )}
                    {activeConversation.peer.departmentShortCode ? (
                      <span className="hidden shrink-0 font-mono text-[11px] font-bold text-emerald-700 sm:inline dark:text-emerald-400">
                        {activeConversation.peer.departmentShortCode}
                      </span>
                    ) : roleBadge(activeConversation.peer.role) ? (
                      <span className="hidden shrink-0 text-[11px] font-semibold text-neutral-500 sm:inline dark:text-neutral-400">
                        {roleBadge(activeConversation.peer.role)}
                      </span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    data-dm-menu-toggle="true"
                    onClick={(e) => openDmMenu(e, activeConversation, true)}
                    aria-haspopup="menu"
                    aria-expanded={dmMenu?.conv.id === activeConversation.id}
                    aria-label={`${activeConversation.peer.name} options`}
                    title={`${activeConversation.peer.name} options`}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:w-9 ${
                      dmMenu?.conv.id === activeConversation.id
                        ? 'bg-neutral-100 text-black dark:bg-neutral-900 dark:text-white'
                        : ''
                    } ${FOCUS_RING}`}
                  >
                    <ChevronDown
                      aria-hidden
                      className={`h-3.5 w-3.5 transition-transform duration-150 ${
                        dmMenu?.conv.id === activeConversation.id ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  <span className="mx-1 hidden h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-800 md:block" />
                  <p className="hidden min-w-0 truncate text-xs text-neutral-500 dark:text-neutral-400 md:block">
                    {isPeerOnline ? 'Online' : 'Offline'} · Private 1-on-1 chat
                  </p>
                </div>
              ) : (
                <div className="flex min-w-0 items-center gap-2">
                  <HudumaLogoMark
                    variant="monochrome"
                    className="h-7 w-7 shrink-0 rounded-lg"
                  />
                  <h1 className="truncate font-display text-[15px] font-bold text-black dark:text-white">
                    Private Chats
                  </h1>
                  <span className="mx-1 hidden h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-800 md:block" />
                  <p className="hidden min-w-0 truncate text-xs text-neutral-500 dark:text-neutral-400 md:block">
                    Direct 1-on-1 conversations across {centreName}
                  </p>
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {activeConversation && (
                <>
                  {(() => {
                    const dmCall = voiceCall.getCallForDm(activeConversation.id);
                    const peerOnline =
                      onlineUserIds.includes(activeConversation.peer.id) ||
                      activeConversation.peer.isOnline;
                    const canCall = Boolean(peerOnline && isOnline && wsConnected);
                    const inThisCall = Boolean(dmCall && voiceCall.currentCall?.callId === dmCall.callId);
                    const callDisabled =
                      !dmCall && (!canCall || voiceCall.isConnecting || Boolean(voiceCall.currentCall));
                    if (callDisabled) return null;
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          if (dmCall) {
                            if (!inThisCall) void voiceCall.joinCall(dmCall.callId);
                          } else {
                            void voiceCall.startDmCall(activeConversation.id);
                          }
                        }}
                        aria-label={dmCall ? 'Join voice call' : `Voice call ${activeConversation.peer.name}`}
                        title={
                          dmCall
                            ? inThisCall
                              ? 'Voice call in progress'
                              : 'Join voice call'
                            : `Start a voice call with ${activeConversation.peer.name}`
                        }
                        className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs font-semibold transition ${FOCUS_RING} ${
                          dmCall
                            ? 'border-emerald-500/50 bg-emerald-600/15 text-emerald-700 hover:bg-emerald-600/25 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : 'border-neutral-200 bg-white text-neutral-700 hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black'
                        }`}
                      >
                        <Phone className={`h-3.5 w-3.5 ${dmCall ? 'animate-pulse text-emerald-600 dark:text-emerald-400' : ''}`} />
                        <span className="hidden sm:inline">
                          {dmCall ? (inThisCall ? 'In call' : 'Join') : 'Call'}
                        </span>
                      </button>
                    );
                  })()}
                  <div className="relative hidden md:block">
                    <Search
                      aria-hidden
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500"
                    />
                    <input
                      ref={desktopSearchInputRef}
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search"
                      aria-label="Search messages"
                      className="h-8 w-32 rounded-md bg-neutral-100 pl-8 pr-2 text-xs text-black placeholder-neutral-500 transition-all focus:w-48 focus:bg-white focus:outline-none focus:ring-1 focus:ring-neutral-300 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder-neutral-400 dark:focus:bg-neutral-950 dark:focus:ring-neutral-700"
                    />
                  </div>
                  <button
                    type="button"
                    aria-label={mobileSearchOpen ? 'Close message search' : 'Search messages'}
                    aria-expanded={mobileSearchOpen}
                    onClick={() => {
                      if (mobileSearchOpen) setSearchQuery('');
                      setMobileSearchOpen((open) => !open);
                    }}
                    className={`flex h-9 w-9 items-center justify-center rounded-md transition md:hidden ${
                      mobileSearchOpen
                        ? 'bg-neutral-200/80 text-black dark:bg-neutral-800 dark:text-white'
                        : 'text-neutral-600 hover:bg-neutral-100 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white'
                    } ${FOCUS_RING}`}
                  >
                    {mobileSearchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
                  </button>
                </>
              )}

              {isAdminOrManager && (
                <button
                  type="button"
                  aria-label="Admin console"
                  onClick={() => void navigate({to: '/admin'})}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold transition ${FOCUS_RING} ${
                    adminAttentionCount > 0
                      ? 'bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950/80'
                      : 'text-neutral-600 hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white'
                  }`}
                >
                  <Shield className="h-4 w-4" />
                  <span className="hidden lg:inline">Admin console</span>
                  {adminAttentionCount > 0 && (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                      {adminAttentionCount > 99 ? '99+' : adminAttentionCount}
                    </span>
                  )}
                </button>
              )}

            </div>
          </header>

          {mobileSearchOpen && activeConversation && (
            <div className="border-b border-neutral-200 px-3 py-2 dark:border-neutral-800 md:hidden">
              <input
                ref={mobileSearchInputRef}
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search messages"
                placeholder="Search messages"
                className="w-full rounded-md bg-neutral-100 px-3 py-2 text-base text-black focus:bg-white focus:outline-none focus:ring-1 focus:ring-neutral-300 dark:bg-neutral-900 dark:text-neutral-100 dark:focus:bg-neutral-950 dark:focus:ring-neutral-700"
              />
            </div>
          )}

          <div className="flex min-h-0 flex-1 overflow-hidden">
            <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-neutral-50 dark:bg-neutral-950">
              {doodleBackdropEnabled && <ChatDoodleBackdrop />}
              {activeConversation && (() => {
                const pinnedDmCall = voiceCall.getCallForDm(activeConversation.id);
                if (!pinnedDmCall || !user) return null;
                return (
                  <div className="relative z-20 shrink-0">
                    <VoiceCallBanner call={pinnedDmCall} currentUserId={user.id} />
                  </div>
                );
              })()}

              {/* Directory / Index state when no conversationId is selected */}
              {!activeConversationId ? (
                <div className="relative z-10 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
                  <div className="mx-auto max-w-4xl space-y-6">
                    <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <h2 className="font-display text-xl font-bold text-black dark:text-white">
                            Start or continue a private chat
                          </h2>
                          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                            Private chats appear alongside your channels and department rooms in the sidebar.
                          </p>
                        </div>
                      </div>
                      <div className="relative mt-4">
                        <Search
                          aria-hidden
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
                        />
                        <input
                          type="search"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          placeholder="Search citizens, department officers, or administrators by name…"
                          aria-label="Find a user to message privately"
                          className="h-10 w-full rounded-lg border border-neutral-200 bg-neutral-50 pl-9 pr-3 text-sm text-black placeholder-neutral-500 focus:border-neutral-400 focus:bg-white focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white dark:placeholder-neutral-400 dark:focus:border-neutral-700"
                        />
                      </div>
                    </div>

                    {dmConversations.length > 0 && !debouncedUserSearch && (
                      <section className="rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
                        <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
                          <h3 className="font-display text-sm font-bold text-black dark:text-white">
                            Active private chats
                          </h3>
                          <span className="font-mono text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                            {dmConversations.length}
                          </span>
                        </div>
                        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                          {dmConversations.map((conv) => {
                            const online =
                              onlineUserIds.includes(conv.peer.id) || conv.peer.isOnline;
                            const lastLabel = conv.lastMessage
                              ? conv.lastMessage.content ||
                                (conv.lastMessage.hasAttachment
                                  ? conv.lastMessage.attachmentName || 'Sent an attachment'
                                  : 'Message')
                              : 'No messages yet';
                            return (
                              <li key={conv.id} className="group/dm relative flex items-center">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (dmLongPress.consumeRecentLongPress()) return;
                                    openConversation(conv.id);
                                  }}
                                  onContextMenu={(e) => openDmMenu(e, conv)}
                                  {...dmLongPress.getHandlers(conv)}
                                  className={`flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 pr-11 text-left transition hover:bg-neutral-50 dark:hover:bg-neutral-800/60 ${FOCUS_RING}`}
                                >
                                  <UserAvatar
                                    name={conv.peer.name}
                                    color={conv.peer.avatarColor}
                                    src={conv.peer.avatarUrl}
                                    size="md"
                                    online={online}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="flex min-w-0 items-center gap-1.5 truncate text-sm font-semibold text-black dark:text-white">
                                        <span className="truncate">
                                          {conv.peer.name}
                                          {conv.peer.departmentShortCode
                                            ? ` (${conv.peer.departmentShortCode})`
                                            : ''}
                                        </span>
                                        {conv.isPinned && (
                                          <Pin
                                            className="h-3 w-3 shrink-0 text-neutral-400 dark:text-neutral-500"
                                            aria-label="Pinned chat"
                                          />
                                        )}
                                        {conv.isMuted && (
                                          <BellOff
                                            className="h-3 w-3 shrink-0 text-neutral-400 dark:text-neutral-500"
                                            aria-label="Muted chat"
                                          />
                                        )}
                                      </span>
                                      {conv.lastMessageAt && (
                                        <span className="shrink-0 font-mono text-[11px] text-neutral-400 tabular-nums dark:text-neutral-500">
                                          {formatTime(conv.lastMessageAt)}
                                        </span>
                                      )}
                                    </div>
                                    <div className="mt-0.5 flex items-center justify-between gap-2">
                                      <span className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                                        {lastLabel}
                                      </span>
                                      {conv.unreadCount > 0 && (
                                        <span
                                          className={`inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold text-white tabular-nums ${
                                            conv.isMuted
                                              ? 'bg-neutral-400 dark:bg-neutral-600'
                                              : 'bg-emerald-600'
                                          }`}
                                        >
                                          {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  data-dm-menu-toggle="true"
                                  onClick={(e) => openDmMenu(e, conv, true)}
                                  aria-haspopup="menu"
                                  aria-expanded={dmMenu?.conv.id === conv.id}
                                  aria-label={`${conv.peer.name} options`}
                                  title={`${conv.peer.name} options`}
                                  className={`absolute right-2 flex h-8 w-8 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-200/70 hover:text-black focus:opacity-100 group-hover/dm:opacity-100 group-focus-within/dm:opacity-100 dark:text-neutral-400 dark:hover:bg-neutral-700/70 dark:hover:text-white [@media(pointer:coarse)]:opacity-100 ${
                                    dmMenu?.conv.id === conv.id
                                      ? 'bg-neutral-200/80 text-black opacity-100 dark:bg-neutral-800 dark:text-white'
                                      : 'opacity-50'
                                  } ${FOCUS_RING}`}
                                >
                                  <ChevronDown
                                    aria-hidden
                                    className={`h-3.5 w-3.5 transition-transform duration-150 ${
                                      dmMenu?.conv.id === conv.id ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    )}

                    <section className="rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
                      <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
                        <h3 className="font-display text-sm font-bold text-black dark:text-white">
                          {debouncedUserSearch ? `Matches for “${debouncedUserSearch}”` : 'People at Huduma Hub'}
                        </h3>
                        <span className="font-mono text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                          {dmUsersData?.users?.length ?? 0}
                        </span>
                      </div>
                      {loadingDmUsers ? (
                        <div className="flex items-center gap-2 px-4 py-6 text-xs text-neutral-500 dark:text-neutral-400">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Loading people…</span>
                        </div>
                      ) : (dmUsersData?.users || []).length === 0 ? (
                        <p className="px-4 py-6 text-sm text-neutral-500 dark:text-neutral-400">
                          No matching people found.
                        </p>
                      ) : (
                        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                          {(dmUsersData?.users || []).map((peer) => {
                            const online = onlineUserIds.includes(peer.id) || peer.isOnline;
                            return (
                              <li key={peer.id} className="flex items-center justify-between gap-3 px-4 py-3">
                                <div className="flex min-w-0 items-center gap-3">
                                  <UserAvatar
                                    name={peer.name}
                                    color={peer.avatarColor}
                                    src={peer.avatarUrl}
                                    size="sm"
                                    online={online}
                                  />
                                  <div className="min-w-0">
                                    <div className="truncate text-sm font-semibold text-black dark:text-white">
                                      {peer.name}
                                    </div>
                                    <div className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                                      {roleLabel(peer.role)}
                                      {peer.departmentShortCode ? ` · ${peer.departmentShortCode}` : ''}
                                      {' · '}
                                      {online ? 'Online' : 'Offline'}
                                    </div>
                                  </div>
                                </div>
                                {!isReadOnlyManager && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={openingPeerId === peer.id || !isOnline}
                                    onClick={() => void handleStartConversationWithUser(peer)}
                                  >
                                    {openingPeerId === peer.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <MessageCircle className="h-3.5 w-3.5" />
                                    )}
                                    <span>Message</span>
                                  </Button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>
                  </div>
                </div>
              ) : (
                <>
                  {/* Message feed matching ChatWorkspacePage */}
                  <div className="relative z-10 flex min-h-0 flex-1 flex-col">
                    <div
                      ref={feedRef}
                      role="log"
                      aria-live="polite"
                      aria-label="Private messages"
                      onScroll={handleFeedScroll}
                      className="flex-1 overflow-y-auto pb-4"
                    >
                      <div className="flex min-h-full flex-col">
                        {loadingMessages ? (
                          <div className="space-y-5 px-4 py-6">
                            {[1, 2, 3].map((n) => (
                              <div key={n} className="flex animate-pulse gap-4">
                                <div className="h-10 w-10 rounded-full bg-neutral-200 dark:bg-neutral-800" />
                                <div className="flex-1 space-y-2">
                                  <div className="h-3.5 w-40 rounded bg-neutral-200 dark:bg-neutral-800" />
                                  <div className="h-4 w-3/4 rounded bg-neutral-100 dark:bg-neutral-900" />
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : dmMessagesError ? (
                          <div className="flex flex-1 flex-col justify-end px-4 pb-8 pt-16">
                            <h2 className="font-display text-2xl font-bold text-black dark:text-white">
                              Conversation unavailable
                            </h2>
                            <p className="mt-1.5 max-w-md text-sm text-neutral-600 dark:text-neutral-400">
                              {dmMessagesError instanceof Error
                                ? dmMessagesError.message
                                : 'Could not open this private chat.'}
                            </p>
                            <div className="mt-4">
                              <Button size="sm" onClick={() => void navigate({to: '/dm'})}>
                                Back to Private Chats
                              </Button>
                            </div>
                          </div>
                        ) : filteredMessages.length === 0 && searchQuery.trim() ? (
                          <div className="py-16 text-center text-sm text-neutral-600 dark:text-neutral-400">
                            <p>No messages match “{searchQuery.trim()}”.</p>
                            <button
                              type="button"
                              onClick={() => setSearchQuery('')}
                              className="mt-2 font-semibold text-red-600 hover:underline dark:text-red-400"
                            >
                              Clear search
                            </button>
                          </div>
                        ) : filteredMessages.length === 0 && activeConversation ? (
                          <div className="flex flex-1 flex-col justify-end px-4 pb-6 pt-16">
                            <UserAvatar
                              name={activeConversation.peer.name}
                              color={activeConversation.peer.avatarColor}
                              src={activeConversation.peer.avatarUrl}
                              size="lg"
                              online={isPeerOnline}
                            />
                            <h2 className="mt-3 font-display text-3xl font-bold text-black dark:text-white">
                              {activeConversation.peer.name}
                            </h2>
                            <p className="mt-1.5 max-w-xl text-sm text-neutral-600 dark:text-neutral-400">
                              This is the beginning of your private 1-on-1 chat with{' '}
                              <span className="font-semibold text-black dark:text-white">
                                {activeConversation.peer.name}
                              </span>
                              . Only the two of you can see messages here.
                            </p>
                          </div>
                        ) : (
                          <>
                            {hasMoreMessages && !searchQuery.trim() && (
                              <div className="flex justify-center px-4 pb-2 pt-3">
                                <button
                                  type="button"
                                  disabled={loadingOlderMessages}
                                  onClick={() => void loadOlderMessages()}
                                  className={`inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-700 transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white disabled:opacity-60 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black ${FOCUS_RING}`}
                                >
                                  {loadingOlderMessages ? (
                                    <>
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      <span>Loading earlier messages...</span>
                                    </>
                                  ) : (
                                    <span>Load earlier messages</span>
                                  )}
                                </button>
                              </div>
                            )}
                            {messageRows.map(({msg, newDay, grouped}) => {
                              const isOwn = msg.senderId === user.id;
                              const isHighlighted = highlightedMsgId === msg.id;
                              const badge = roleBadge(msg.senderRole);
                              const canAct = msg.id > 0 && !isComposerLocked;
                              return (
                                <React.Fragment key={msg.clientTempId || msg.id}>
                                  {newDay && (
                                    <div
                                      role="separator"
                                      className="mx-4 my-3 flex items-center gap-3 text-[11px] font-semibold text-neutral-500 first:mt-4 dark:text-neutral-400"
                                    >
                                      <span className="h-px flex-1 bg-neutral-300/80 dark:bg-neutral-800" />
                                      <span className="rounded bg-neutral-50/90 px-2 py-0.5 dark:bg-neutral-950/90">
                                        {formatDayLabel(msg.createdAt)}
                                      </span>
                                      <span className="h-px flex-1 bg-neutral-300/80 dark:bg-neutral-800" />
                                    </div>
                                  )}

                                  <div
                                    id={msg.id > 0 ? `dm-msg-${msg.id}` : undefined}
                                    data-msg-id={msg.id > 0 ? msg.id : undefined}
                                    onContextMenu={(e) => openMessageMenu(e, msg)}
                                    onTouchStart={(e) => startLongPress(e, msg)}
                                    onTouchEnd={cancelLongPress}
                                    onTouchMove={cancelLongPress}
                                    onTouchCancel={cancelLongPress}
                                    className={`group relative flex gap-4 px-4 py-0.5 transition-colors ${
                                      grouped ? '' : 'mt-3.5'
                                    } ${
                                      isHighlighted
                                        ? 'bg-red-50/95 ring-1 ring-inset ring-red-200 dark:bg-red-950/45 dark:ring-red-900'
                                        : contextMenu?.msg.id === msg.id
                                          ? 'bg-black/[0.055] dark:bg-white/[0.06]'
                                          : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.04]'
                                    }`}
                                  >
                                    <div className="w-10 shrink-0">
                                      {grouped ? (
                                        <span className="invisible block select-none pt-1 text-right font-mono text-[10px] text-neutral-400 tabular-nums group-hover:visible dark:text-neutral-500">
                                          {formatTime(msg.createdAt)}
                                        </span>
                                      ) : (
                                        <UserAvatar
                                          name={msg.senderName}
                                          color={msg.senderAvatarColor}
                                          src={msg.senderAvatarUrl}
                                          size="md"
                                          className="mt-0.5"
                                        />
                                      )}
                                    </div>

                                    <div className="min-w-0 flex-1">
                                      {msg.replyTo && (
                                        <button
                                          type="button"
                                          onClick={() => scrollToMessage(msg.replyTo!.id)}
                                          className="mb-0.5 flex max-w-full items-center gap-1.5 text-left text-xs text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                                        >
                                          <CornerUpLeft className="h-3 w-3 shrink-0 text-neutral-400" aria-hidden />
                                          <span className="shrink-0 font-semibold text-neutral-700 dark:text-neutral-300">
                                            {msg.replyTo.senderName}
                                          </span>
                                          <span className="truncate">
                                            {msg.replyTo.content ||
                                              attachmentSummaryLabel(
                                                msg.replyTo.attachmentType,
                                                msg.replyTo.attachmentName,
                                                msg.replyTo.attachmentCount,
                                              )}
                                          </span>
                                        </button>
                                      )}

                                      {!grouped && (
                                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                          <span className="text-[15px] font-semibold text-black dark:text-white">
                                            {msg.senderName}
                                          </span>
                                          {msg.senderDepartmentShortCode ? (
                                            <span className="rounded bg-emerald-100 px-1.5 py-px font-mono text-[10px] font-bold tracking-wide text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                                              {msg.senderDepartmentShortCode}
                                            </span>
                                          ) : badge ? (
                                            <span
                                              className={`rounded px-1.5 py-px text-[10px] font-semibold ${
                                                msg.senderRole === 'manager'
                                                  ? 'bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                                                  : 'bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300'
                                              }`}
                                            >
                                              {badge}
                                            </span>
                                          ) : null}
                                          <time
                                            dateTime={msg.createdAt}
                                            className="font-mono text-[11px] text-neutral-400 tabular-nums dark:text-neutral-500"
                                          >
                                            {formatTime(msg.createdAt)}
                                          </time>
                                        </div>
                                      )}

                                      {msg.quotedRoomMessage && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void navigate({
                                              to: '/channels/$channelId',
                                              params: {channelId: msg.quotedRoomMessage!.roomSlug},
                                              hash: `msg-${msg.quotedRoomMessage!.roomMessageId}`,
                                            })
                                          }
                                          className="mt-1 mb-1 block w-full max-w-md rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-left transition hover:border-neutral-300 hover:bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700"
                                        >
                                          <div className="flex items-center justify-between gap-2 text-[11px]">
                                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                              {msg.quotedRoomMessage.roomName} ·{' '}
                                              {msg.quotedRoomMessage.senderName}
                                            </span>
                                            <span className="text-neutral-400">Jump to message</span>
                                          </div>
                                          <p className="mt-0.5 line-clamp-2 text-xs text-neutral-600 dark:text-neutral-300">
                                            {msg.quotedRoomMessage.content}
                                          </p>
                                        </button>
                                      )}

                                      {editingMsgId === msg.id ? (
                                        <div className="mt-1.5 space-y-2 rounded-lg border border-neutral-300 bg-neutral-50 p-2.5 dark:border-neutral-700 dark:bg-neutral-900">
                                          <MarkdownComposer
                                            ref={editTextareaRef}
                                            value={editingDraft}
                                            disabled={savingEdit}
                                            rows={1}
                                            autoResizeMaxHeight={220}
                                            aria-label="Edit message text"
                                            placeholder={
                                              getDmAttachments(msg).length > 0
                                                ? 'Add or edit caption text...'
                                                : 'Edit message text...'
                                            }
                                            onValueChange={(val) => setEditingDraft(val)}
                                            onKeyDown={(e) => {
                                              if (e.nativeEvent.isComposing) return;
                                              if (e.key === 'Escape') {
                                                e.preventDefault();
                                                handleCancelEdit();
                                              } else if (e.key === 'Enter' && !e.shiftKey) {
                                                e.preventDefault();
                                                void handleSaveEdit(msg);
                                              }
                                            }}
                                            wrapperClassName="w-full rounded-md border border-neutral-300 bg-white focus-within:border-red-600 dark:border-neutral-700 dark:bg-neutral-950"
                                            inputClassName="max-h-[220px] min-h-[36px] px-3 py-2 text-sm leading-5"
                                            placeholderClassName="text-neutral-400 dark:text-neutral-500"
                                          />
                                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                                            <span>
                                              <kbd className="rounded border border-neutral-300 bg-white px-1 py-px font-mono text-[10px] dark:border-neutral-700 dark:bg-neutral-800">
                                                Esc
                                              </kbd>{' '}
                                              to cancel ·{' '}
                                              <kbd className="rounded border border-neutral-300 bg-white px-1 py-px font-mono text-[10px] dark:border-neutral-700 dark:bg-neutral-800">
                                                Enter
                                              </kbd>{' '}
                                              to save
                                            </span>
                                            <div className="flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                disabled={savingEdit}
                                                onClick={handleCancelEdit}
                                                className="rounded px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-800"
                                              >
                                                Cancel
                                              </button>
                                              <button
                                                type="button"
                                                disabled={savingEdit || !isOnline}
                                                onClick={() => void handleSaveEdit(msg)}
                                                className="rounded bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                                              >
                                                {savingEdit ? 'Saving…' : 'Save'}
                                              </button>
                                            </div>
                                          </div>
                                        </div>
                                      ) : msg.content ? (
                                        <div className="whitespace-pre-wrap break-words text-[15px] leading-[1.4] text-neutral-900 dark:text-neutral-100">
                                          {renderDmText(
                                            msg.content,
                                            handleOpenLink,
                                            msg.editedAt ? (
                                              <span
                                                title={`Edited ${formatTime(msg.editedAt)}`}
                                                className="ml-1.5 select-none text-[11px] font-normal text-neutral-400 dark:text-neutral-500"
                                              >
                                                (edited)
                                              </span>
                                            ) : undefined,
                                          )}
                                        </div>
                                      ) : msg.editedAt ? (
                                        <span
                                          title={`Edited ${formatTime(msg.editedAt)}`}
                                          className="select-none text-[11px] font-normal text-neutral-400 dark:text-neutral-500"
                                        >
                                          (edited)
                                        </span>
                                      ) : null}

                                      {renderAttachment(msg)}

                                      {extractUrls(msg.content || '')
                                        .slice(0, 2)
                                        .filter((u) => !dismissedPreviews.has(`${msg.id}:${u}`))
                                        .map((u) => (
                                          <LinkPreviewCard
                                            key={u}
                                            url={u}
                                            online={isOnline}
                                            onOpen={handleOpenLink}
                                            onDismiss={() =>
                                              setDismissedPreviews((prev) =>
                                                new Set(prev).add(`${msg.id}:${u}`),
                                              )
                                            }
                                          />
                                        ))}

                                      {msg.reactions.length > 0 && (
                                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                          {msg.reactions.map((rx) => {
                                            const reacted = rx.userIds.includes(user.id);
                                            return (
                                              <button
                                                key={rx.emoji}
                                                type="button"
                                                disabled={isComposerLocked}
                                                onClick={() => void handleToggleReaction(msg.id, rx.emoji)}
                                                className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition disabled:cursor-default ${
                                                  reacted
                                                    ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300'
                                                    : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-neutral-700'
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

                                    {canAct && editingMsgId !== msg.id && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setActionsMsgId((current) =>
                                              current === msg.id ? null : msg.id,
                                            )
                                          }
                                          aria-expanded={actionsMsgId === msg.id}
                                          aria-label={`Actions for message from ${msg.senderName}`}
                                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 [@media(hover:hover)]:sr-only"
                                        >
                                          <MoreHorizontal className="h-4 w-4" />
                                        </button>
                                        <div
                                          className={`absolute -top-4 right-4 z-10 items-center gap-0.5 rounded-md border border-neutral-200 bg-white p-0.5 shadow-sm group-hover:flex dark:border-neutral-700 dark:bg-neutral-900 [@media(hover:hover)]:group-focus-within:flex ${
                                            actionsMsgId === msg.id ? 'flex' : 'hidden'
                                          }`}
                                        >
                                          {QUICK_REACTIONS.slice(0, 3).map((em) => (
                                            <button
                                              key={em}
                                              type="button"
                                              onClick={() => void handleToggleReaction(msg.id, em)}
                                              className="rounded px-1.5 py-0.5 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
                                            >
                                              {em}
                                            </button>
                                          ))}
                                          <IconButton
                                            label="Add reaction"
                                            className="h-7 w-7"
                                            onClick={() =>
                                              setReactionTargetMsgId(
                                                reactionTargetMsgId === msg.id ? null : msg.id,
                                              )
                                            }
                                          >
                                            <Smile className="h-4 w-4" />
                                          </IconButton>
                                          <IconButton
                                            label="Reply"
                                            className="h-7 w-7"
                                            onClick={() => {
                                              setReplyToMessage(msg);
                                              window.setTimeout(() => composerRef.current?.focus(), 0);
                                            }}
                                          >
                                            <Reply className="h-4 w-4" />
                                          </IconButton>
                                          {isOwn && (
                                            <IconButton
                                              label="Edit text"
                                              className="h-7 w-7"
                                              onClick={() => handleStartEdit(msg)}
                                            >
                                              <Pencil className="h-4 w-4" />
                                            </IconButton>
                                          )}
                                          {isOwn && (
                                            <IconButton
                                              label={
                                                getDmAttachments(msg).length > 0
                                                  ? 'Delete message and uploaded media'
                                                  : 'Delete message'
                                              }
                                              className="h-7 w-7 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                              onClick={() => setDeleteConfirm({msg, mode: 'message'})}
                                            >
                                              <Trash2 className="h-4 w-4" />
                                            </IconButton>
                                          )}
                                          <IconButton
                                            label="More"
                                            className="h-7 w-7"
                                            onClick={(e) => {
                                              const r = e.currentTarget.getBoundingClientRect();
                                              setActionsMsgId(null);
                                              setContextMenu({x: r.right, y: r.bottom + 4, msg});
                                            }}
                                          >
                                            <MoreHorizontal className="h-4 w-4" />
                                          </IconButton>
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
                                  </div>
                                </React.Fragment>
                              );
                            })}
                          </>
                        )}

                        {uploadingMessage &&
                          uploadingMessage.conversationId === activeConversationId && (
                            <div
                              aria-live="polite"
                              className="mt-3.5 flex gap-4 bg-neutral-50/70 px-4 py-2 dark:bg-neutral-900/40"
                            >
                              <div className="w-10 shrink-0">
                                <UserAvatar
                                  name={user.name}
                                  color={user.avatarColor}
                                  src={user.avatarUrl}
                                  size="md"
                                  className="mt-0.5"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-[15px] font-semibold text-black dark:text-white">
                                    {user.name}
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                    <span>Uploading media · {uploadingMessage.percent}%</span>
                                  </span>
                                </div>
                                {uploadingMessage.content && (
                                  <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-[1.4] text-neutral-700 dark:text-neutral-300">
                                    {uploadingMessage.content}
                                  </p>
                                )}
                                <div className="mt-2 max-w-md rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
                                  <div className="flex items-center justify-between gap-3 text-xs">
                                    <span className="truncate font-medium text-black dark:text-white">
                                      {uploadingMessage.files.length === 1
                                        ? uploadingMessage.files[0].name
                                        : `Uploading ${uploadingMessage.files.length} files`}
                                    </span>
                                    <span className="shrink-0 font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                                      {formatBytes(uploadingMessage.loadedBytes)} /{' '}
                                      {formatBytes(uploadingMessage.totalBytes)}
                                    </span>
                                  </div>
                                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                                    <div
                                      className="h-full rounded-full bg-emerald-600 transition-[width] duration-150"
                                      style={{width: `${Math.max(4, uploadingMessage.percent)}%`}}
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                      </div>
                    </div>

                    <AnimatePresence>
                      {showJumpToBottom && messages.length > 0 && !loadingMessages && (
                        <motion.div
                          initial={{opacity: 0, y: 8}}
                          animate={{opacity: 1, y: 0}}
                          exit={{opacity: 0, y: 8}}
                          transition={FAST_TRANSITION}
                          className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-end px-4"
                        >
                          <button
                            type="button"
                            onClick={jumpToBottom}
                            className={`pointer-events-auto inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white/95 px-3 py-1.5 text-xs font-semibold text-neutral-800 shadow-md backdrop-blur-sm transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-700 dark:bg-neutral-900/95 dark:text-neutral-100 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black ${FOCUS_RING}`}
                          >
                            <ArrowDown className="h-3.5 w-3.5 text-red-600 dark:text-red-400" aria-hidden />
                            <span>
                              {unreadWhileScrolled > 0
                                ? `${unreadWhileScrolled} new · Jump to latest`
                                : 'Jump to latest'}
                            </span>
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Composer matching ChatWorkspacePage */}
                  {activeConversation && (
                    <div className="relative z-10 shrink-0 px-4 pb-1 pt-1">
                      {isComposerLocked ? (
                        <div className="flex items-center gap-2 rounded-lg bg-neutral-100 px-4 py-3 text-sm text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300">
                          <Lock className="h-4 w-4 shrink-0 text-neutral-500" aria-hidden />
                          <span>
                            {isReadOnlyManager
                              ? 'You’re in read-only mode and cannot send private messages.'
                              : 'Private direct messages are currently disabled by the centre administrator.'}
                          </span>
                        </div>
                      ) : (
                        <>
                          {sendError && (
                            <div
                              role="alert"
                              className="mb-2 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                            >
                              <span>{sendError}</span>
                              <button
                                type="button"
                                onClick={() => setSendError(null)}
                                aria-label="Dismiss error"
                                className="text-red-600 hover:text-red-900 dark:text-red-400 dark:hover:text-red-200"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}

                          {(() => {
                            const showComposerLinkPreview = Boolean(
                              composerPreviewUrl && !dismissedComposerUrls.has(composerPreviewUrl),
                            );
                            const hasComposerTray = Boolean(
                              quotedRoomDraft ||
                                replyToMessage ||
                                attachedFiles.length > 0 ||
                                showComposerLinkPreview,
                            );
                            const totalAttachedBytes = attachedFiles.reduce((s, f) => s + f.file.size, 0);
                            const capacityPct = Math.min(
                              100,
                              Math.round((totalAttachedBytes / maxMessageMediaBytes) * 100),
                            );
                            const lightboxAttachedImages = attachedFiles
                              .filter((f) => f.kind === 'image')
                              .map((f) => ({url: f.previewUrl, name: f.file.name}));

                            return (
                              <>
                                {quotedRoomDraft && (
                                  <div className="flex items-center justify-between gap-3 rounded-t-lg border-b border-neutral-200/70 bg-emerald-50/90 px-3 py-1.5 text-xs text-neutral-700 dark:border-neutral-700/70 dark:bg-emerald-950/35 dark:text-neutral-200">
                                    <span className="min-w-0 truncate">
                                      Quoting from{' '}
                                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                        {quotedRoomDraft.roomName}
                                      </span>{' '}
                                      ({quotedRoomDraft.senderName}):{' '}
                                      <span className="text-neutral-600 dark:text-neutral-400">
                                        {quotedRoomDraft.content}
                                      </span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (activeConversationId) clearQuotedRoomDraft(activeConversationId);
                                        setQuotedRoomDraft(null);
                                      }}
                                      aria-label="Remove quoted room message"
                                      className="shrink-0 rounded-full p-0.5 text-neutral-500 hover:bg-neutral-200 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                )}

                                {replyToMessage && (
                                  <div
                                    className={`flex items-center justify-between gap-3 border-b border-neutral-200/70 bg-neutral-200/70 px-3 py-1.5 text-xs text-neutral-600 dark:border-neutral-700/70 dark:bg-neutral-800 dark:text-neutral-300 ${
                                      quotedRoomDraft ? '' : 'rounded-t-lg'
                                    }`}
                                  >
                                    <span className="min-w-0 truncate">
                                      Replying to{' '}
                                      <span className="font-semibold text-black dark:text-white">
                                        {replyToMessage.senderName}
                                      </span>
                                      <span className="ml-2 text-neutral-500 dark:text-neutral-400">
                                        {replyToMessage.content ||
                                          attachmentSummaryLabel(
                                            replyToMessage.attachmentType,
                                            replyToMessage.attachmentName,
                                            getDmAttachments(replyToMessage).length,
                                          )}
                                      </span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setReplyToMessage(null)}
                                      aria-label="Cancel reply"
                                      className="shrink-0 rounded-full p-0.5 text-neutral-500 hover:bg-neutral-300 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-white"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                )}

                                {showComposerLinkPreview && composerPreviewUrl && (
                                  <div
                                    className={
                                      quotedRoomDraft || replyToMessage ? '' : 'overflow-hidden rounded-t-lg'
                                    }
                                  >
                                    <ComposerLinkPreviewCard
                                      url={composerPreviewUrl}
                                      online={isOnline}
                                      onOpen={handleOpenLink}
                                      onDismiss={() =>
                                        setDismissedComposerUrls((prev) =>
                                          new Set(prev).add(composerPreviewUrl),
                                        )
                                      }
                                    />
                                  </div>
                                )}

                                {attachedFiles.length > 0 && (
                                  <div
                                    className={`border-b border-neutral-200 bg-neutral-100 px-3 py-2.5 dark:border-neutral-800 dark:bg-neutral-900 ${
                                      quotedRoomDraft || replyToMessage || showComposerLinkPreview
                                        ? ''
                                        : 'rounded-t-lg'
                                    }`}
                                  >
                                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-600 dark:text-neutral-400">
                                      <div className="flex items-center gap-2">
                                        <span className="font-semibold text-black dark:text-white">
                                          {attachedFiles.length}{' '}
                                          {attachedFiles.length === 1 ? 'file' : 'files'} attached
                                        </span>
                                        <span>·</span>
                                        <span className="font-mono tabular-nums">
                                          {formatBytes(totalAttachedBytes)} / {maxMessageMediaMb} MB
                                        </span>
                                        <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800 sm:inline-block">
                                          <span
                                            className="block h-full rounded-full transition-[width]"
                                            style={{
                                              width: `${capacityPct}%`,
                                              backgroundColor: capacityPct > 85 ? '#DC2626' : '#059669',
                                            }}
                                          />
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        {attachedFiles.length < MAX_MESSAGE_MEDIA_COUNT &&
                                          totalAttachedBytes < maxMessageMediaBytes - 1024 && (
                                            <button
                                              type="button"
                                              onClick={() => fileInputRef.current?.click()}
                                              className="font-semibold text-red-600 hover:underline dark:text-red-400"
                                            >
                                              + Add more
                                            </button>
                                          )}
                                        <button
                                          type="button"
                                          onClick={clearPendingAttachments}
                                          className="font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                                        >
                                          Clear
                                        </button>
                                      </div>
                                    </div>

                                    <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto">
                                      {attachedFiles.map((item) => {
                                        if (item.kind === 'image') {
                                          const imgIdx = lightboxAttachedImages.findIndex(
                                            (i) => i.url === item.previewUrl,
                                          );
                                          return (
                                            <div
                                              key={item.id}
                                              className="group/prev relative h-20 w-24 shrink-0 overflow-hidden rounded-lg border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-950"
                                            >
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  openLightbox(
                                                    lightboxAttachedImages,
                                                    Math.max(0, imgIdx),
                                                  )
                                                }
                                                aria-label={`Preview ${item.file.name}`}
                                                className="block h-full w-full"
                                              >
                                                <MediaImage
                                                  src={item.previewUrl}
                                                  alt={item.file.name}
                                                  wrapperClassName="h-full w-full"
                                                  className="h-full w-full object-cover"
                                                />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => removePendingAttachment(item.id)}
                                                aria-label={`Remove ${item.file.name}`}
                                                className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white hover:bg-red-600"
                                              >
                                                <X className="h-3 w-3" />
                                              </button>
                                              <div className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-black/55 px-1.5 py-0.5 font-mono text-[9px] text-white">
                                                {formatBytes(item.file.size)}
                                              </div>
                                            </div>
                                          );
                                        }

                                        if (item.kind === 'video') {
                                          return (
                                            <div
                                              key={item.id}
                                              className="relative flex w-44 shrink-0 flex-col overflow-hidden rounded-lg border border-neutral-200 bg-black dark:border-neutral-700"
                                            >
                                              <MediaVideo
                                                src={item.previewUrl}
                                                muted
                                                preload="metadata"
                                                compact
                                                className="h-14 w-full object-cover"
                                              />
                                              <div className="flex items-center justify-between gap-1.5 bg-white px-2 py-1 text-[11px] dark:bg-neutral-950">
                                                <span className="truncate font-medium text-black dark:text-white">
                                                  {item.file.name}
                                                </span>
                                                <span className="shrink-0 font-mono text-[10px] text-neutral-500 tabular-nums">
                                                  {formatBytes(item.file.size)}
                                                </span>
                                              </div>
                                              <button
                                                type="button"
                                                onClick={() => removePendingAttachment(item.id)}
                                                aria-label={`Remove ${item.file.name}`}
                                                className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white hover:bg-red-600"
                                              >
                                                <X className="h-3 w-3" />
                                              </button>
                                            </div>
                                          );
                                        }

                                        if (item.kind === 'audio') {
                                          return (
                                            <div key={item.id} className="w-full max-w-xs shrink-0">
                                              <VoiceNotePlayer
                                                src={item.previewUrl}
                                                name={item.file.name}
                                                durationHint={item.durationSec}
                                                accentColor="#059669"
                                                compact
                                                onDelete={() => removePendingAttachment(item.id)}
                                              />
                                            </div>
                                          );
                                        }

                                        return (
                                          <div
                                            key={item.id}
                                            className="flex max-w-[230px] items-center gap-2 rounded-lg border border-neutral-200 bg-white px-2.5 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-950"
                                          >
                                            <FileText className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                                            <div className="min-w-0 flex-1">
                                              <div className="truncate font-medium text-black dark:text-white">
                                                {item.file.name}
                                              </div>
                                              <div className="font-mono text-[10px] text-neutral-500 tabular-nums dark:text-neutral-400">
                                                {formatBytes(item.file.size)}
                                              </div>
                                            </div>
                                            <button
                                              type="button"
                                              onClick={() => removePendingAttachment(item.id)}
                                              aria-label={`Remove ${item.file.name}`}
                                              className="rounded p-0.5 text-neutral-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                                            >
                                              <X className="h-3.5 w-3.5" />
                                            </button>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}

                                <div
                                  className={`relative flex items-end gap-1 bg-white px-2 py-1.5 shadow-xs ring-1 ring-neutral-200/90 focus-within:ring-neutral-400 dark:bg-neutral-900 dark:ring-neutral-800 dark:focus-within:ring-neutral-700 ${
                                    hasComposerTray ? 'rounded-b-lg' : 'rounded-lg'
                                  }`}
                                >
                                  {uploadingMessage && (
                                    <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-neutral-200 dark:bg-neutral-800">
                                      <div
                                        className="h-full bg-emerald-600 transition-[width] duration-150"
                                        style={{width: `${Math.max(5, uploadingMessage.percent)}%`}}
                                      />
                                    </div>
                                  )}

                                  <SlashCommandPalette
                                    open={Boolean(slashTrigger)}
                                    mode={slashTrigger?.mode || 'command'}
                                    headerTitle={
                                      slashTrigger?.mode === 'arg'
                                        ? slashTrigger.commandName === 'dm'
                                          ? 'Switch direct message'
                                          : slashTrigger.commandName === 'theme'
                                            ? 'Switch theme'
                                            : slashTrigger.commandName === 'share-event' ||
                                                slashTrigger.commandName === 'event'
                                              ? 'Share upcoming event'
                                              : slashTrigger.commandName === 'reply' ||
                                                  slashTrigger.commandName === 'canned' ||
                                                  slashTrigger.commandName === 'snippet'
                                                ? 'Insert quick reply'
                                                : 'Switch to service desk or room'
                                        : 'Slash commands'
                                    }
                                    commands={filteredDmSlashCommands}
                                    argOptions={dmSlashArgOptions}
                                    highlightIdx={slashHighlightIdx}
                                    emptyLabel={
                                      slashTrigger?.mode === 'arg'
                                        ? 'No matching options.'
                                        : 'No matching command. Try /help.'
                                    }
                                    accentColor="#059669"
                                    onSelectCommand={(cmd) =>
                                      handleSelectDmSlashCommand(
                                        cmd,
                                        cmd.prefersArgFill ? 'fill' : 'run',
                                      )
                                    }
                                    onSelectArgOption={(opt) => opt.onSelect()}
                                  />

                                  <input
                                    ref={fileInputRef}
                                    type="file"
                                    multiple
                                    accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt,.csv"
                                    className="hidden"
                                    aria-label="Attach photos, videos, audio files or documents"
                                    onChange={(e) => {
                                      const selected = Array.from(e.target.files || []);
                                      addPendingFiles(selected);
                                      e.target.value = '';
                                    }}
                                  />

                                  <IconButton
                                    label="Attach photos, videos, audio files or documents"
                                    className="h-9 w-9 rounded-full bg-neutral-300/60 text-neutral-600 hover:bg-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
                                    onClick={() => fileInputRef.current?.click()}
                                  >
                                    <Plus className="h-5 w-5" />
                                  </IconButton>

                                  {recording ? (
                                    <div className="flex min-h-[36px] min-w-0 flex-1 items-center justify-between gap-2 px-2 text-sm font-medium text-red-700 dark:text-red-400">
                                      <div className="flex min-w-0 items-center gap-2">
                                        <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-600" aria-hidden />
                                        <span className="truncate">Recording voice note</span>
                                        <span className="font-mono tabular-nums">
                                          {formatRecordingClock(recordingSeconds)}
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={cancelRecording}
                                        className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-neutral-600 hover:bg-neutral-200 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                        <span>Discard</span>
                                      </button>
                                    </div>
                                  ) : (
                                    <MarkdownComposer
                                      ref={composerRef}
                                      rows={1}
                                      value={draft}
                                      autoResizeMaxHeight={128}
                                      showFormatTips
                                      onPaste={(e) => {
                                        const pastedFiles: File[] = [];
                                        if (e.clipboardData?.files?.length) {
                                          pastedFiles.push(...Array.from(e.clipboardData.files));
                                        } else if (e.clipboardData?.items?.length) {
                                          for (const item of Array.from(e.clipboardData.items)) {
                                            if (item.kind === 'file') {
                                              const f = item.getAsFile();
                                              if (f) pastedFiles.push(f);
                                            }
                                          }
                                        }
                                        if (pastedFiles.length > 0) {
                                          e.preventDefault();
                                          addPendingFiles(pastedFiles);
                                        }
                                      }}
                                      onValueChange={(val, caret) => {
                                        setDraft(val);
                                        setSlashTrigger(detectSlashTrigger(val, caret));
                                        if (activeConversationId) {
                                          if (val.trim().length > 0) {
                                            sendDmTyping(activeConversationId);
                                          } else {
                                            stopDmTyping(activeConversationId);
                                          }
                                        }
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.nativeEvent.isComposing) return;
                                        if (slashTrigger) {
                                          const activeLen =
                                            slashTrigger.mode === 'command'
                                              ? filteredDmSlashCommands.length
                                              : dmSlashArgOptions.length;
                                          if (e.key === 'Escape') {
                                            e.preventDefault();
                                            setSlashTrigger(null);
                                            return;
                                          }
                                          if (activeLen > 0) {
                                            if (e.key === 'ArrowDown') {
                                              e.preventDefault();
                                              setSlashHighlightIdx((idx) => (idx + 1) % activeLen);
                                              return;
                                            }
                                            if (e.key === 'ArrowUp') {
                                              e.preventDefault();
                                              setSlashHighlightIdx(
                                                (idx) => (idx - 1 + activeLen) % activeLen,
                                              );
                                              return;
                                            }
                                            if (e.key === 'Tab') {
                                              e.preventDefault();
                                              if (slashTrigger.mode === 'command') {
                                                const picked =
                                                  filteredDmSlashCommands[
                                                    Math.min(slashHighlightIdx, activeLen - 1)
                                                  ];
                                                if (picked) {
                                                  handleSelectDmSlashCommand(
                                                    picked,
                                                    picked.prefersArgFill ? 'fill' : 'run',
                                                  );
                                                }
                                              } else {
                                                const pickedOpt =
                                                  dmSlashArgOptions[
                                                    Math.min(slashHighlightIdx, activeLen - 1)
                                                  ];
                                                pickedOpt?.onSelect();
                                              }
                                              return;
                                            }
                                            if (e.key === 'Enter' && !e.shiftKey) {
                                              e.preventDefault();
                                              if (slashTrigger.mode === 'command') {
                                                const picked =
                                                  filteredDmSlashCommands[
                                                    Math.min(slashHighlightIdx, activeLen - 1)
                                                  ];
                                                if (picked) {
                                                  handleSelectDmSlashCommand(
                                                    picked,
                                                    picked.prefersArgFill ? 'fill' : 'run',
                                                  );
                                                }
                                              } else {
                                                const pickedOpt =
                                                  dmSlashArgOptions[
                                                    Math.min(slashHighlightIdx, activeLen - 1)
                                                  ];
                                                pickedOpt?.onSelect();
                                              }
                                              return;
                                            }
                                          } else if (e.key === 'Enter' && !e.shiftKey) {
                                            e.preventDefault();
                                            if (slashTrigger.mode === 'arg') {
                                              void handleSendMessage();
                                            } else {
                                              toast.info('Unknown command. Type /help to see available commands.');
                                            }
                                            return;
                                          }
                                        }
                                        if (e.key === 'Enter' && !e.shiftKey) {
                                          e.preventDefault();
                                          void handleSendMessage();
                                        }
                                      }}
                                      aria-label={`Message ${activeConversation.peer.name}`}
                                      placeholder={`Message ${activeConversation.peer.name}`}
                                      wrapperClassName="min-w-0 flex-1"
                                      inputClassName="max-h-32 min-h-[36px] px-2 py-2 text-[15px] leading-[1.4]"
                                    />
                                  )}

                                  <IconButton
                                    label={recording ? 'Stop and attach voice note' : 'Record a voice note'}
                                    active={recording}
                                    className={`h-9 w-9 ${recording ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300' : ''}`}
                                    onClick={() => void handleToggleVoiceRecord()}
                                  >
                                    {recording ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-5 w-5" />}
                                  </IconButton>

                                  {!recording && (
                                    <IconButton
                                      label="Insert emoji"
                                      className="hidden h-9 w-9 sm:flex"
                                      onClick={() => setShowComposerEmoji((v) => !v)}
                                    >
                                      <Smile className="h-5 w-5" />
                                    </IconButton>
                                  )}

                                  <Button
                                    size="icon"
                                    disabled={sending || (!draft.trim() && attachedFiles.length === 0)}
                                    onClick={() => void handleSendMessage()}
                                    title="Send message"
                                    aria-label="Send message"
                                    className="h-9 w-9 shrink-0 rounded-md text-white hover:opacity-90"
                                  >
                                    {sending ? (
                                      <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                      <Send className="h-4 w-4" />
                                    )}
                                  </Button>

                                  <AnimatePresence>
                                    {showComposerEmoji && (
                                      <div className="absolute bottom-full right-0 z-30 mb-2">
                                        <EmojiPicker
                                          onSelect={(em) => setDraft((prev) => `${prev}${em}`)}
                                          onClose={() => setShowComposerEmoji(false)}
                                        />
                                      </div>
                                    )}
                                  </AnimatePresence>
                                </div>
                              </>
                            );
                          })()}
                        </>
                      )}

                      {/* Typing indicator matching ChatWorkspacePage */}
                      <div
                        className="flex h-6 items-center px-1 text-xs text-neutral-600 dark:text-neutral-400"
                        aria-live="polite"
                      >
                        <AnimatePresence mode="wait">
                          {activeTyping.length > 0 && (
                            <motion.div
                              key={activeTyping.map((t) => t.userId).join('-')}
                              initial={{opacity: 0}}
                              animate={{opacity: 1}}
                              exit={{opacity: 0}}
                              transition={{duration: 0.12}}
                              className="flex items-center gap-2"
                            >
                              <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                                {[0, 1, 2].map((dot) => (
                                  <motion.span
                                    key={dot}
                                    animate={{y: [0, -2, 0], opacity: [0.4, 1, 0.4]}}
                                    transition={{duration: 0.9, repeat: Infinity, delay: dot * 0.16}}
                                    className="h-1.5 w-1.5 rounded-full bg-neutral-500 dark:bg-neutral-400"
                                  />
                                ))}
                              </span>
                              <span className="truncate">
                                <span className="font-semibold text-black dark:text-white">
                                  {activeTyping.map((t) => t.userName).join(', ')}
                                </span>{' '}
                                {activeTyping.length === 1 ? 'is' : 'are'} typing…
                              </span>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {sidePanelOpen && activeConversation && (
              <aside
                aria-label="Contact details"
                className="hidden w-64 shrink-0 flex-col overflow-y-auto border-l border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950 xl:flex"
              >
                {sidePanelBody}
              </aside>
            )}
          </div>
        </main>
      </div>

      {/* New Private Chat dialog */}
      <Dialog
        open={newChatModalOpen}
        onOpenChange={(open) => {
          if (!open && openingPeerId === null) setNewChatModalOpen(false);
        }}
        maxWidthClassName="max-w-lg"
      >
        <DialogHeader onClose={() => openingPeerId === null && setNewChatModalOpen(false)}>
          <DialogTitle>Start a private chat</DialogTitle>
          <DialogDescription>
            Choose a citizen, department officer, or administrator to message privately.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
            />
            <input
              type="search"
              autoFocus
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search by name or department code…"
              aria-label="Search people"
              className="h-9 w-full rounded-lg border border-neutral-200 bg-neutral-50 pl-9 pr-3 text-sm text-black placeholder-neutral-500 focus:border-neutral-400 focus:bg-white focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white dark:placeholder-neutral-400"
            />
          </div>
          <div className="max-h-72 overflow-y-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
            {loadingDmUsers ? (
              <div className="flex items-center gap-2 px-4 py-6 text-xs text-neutral-500 dark:text-neutral-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading people…</span>
              </div>
            ) : (dmUsersData?.users || []).length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                No matching users found.
              </p>
            ) : (
              <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {(dmUsersData?.users || []).map((peer) => {
                  const online = onlineUserIds.includes(peer.id) || peer.isOnline;
                  return (
                    <li key={peer.id}>
                      <button
                        type="button"
                        disabled={openingPeerId !== null || !isOnline}
                        onClick={() => void handleStartConversationWithUser(peer)}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-neutral-50 disabled:opacity-60 dark:hover:bg-neutral-800/60"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <UserAvatar
                            name={peer.name}
                            color={peer.avatarColor}
                            src={peer.avatarUrl}
                            size="sm"
                            online={online}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-black dark:text-white">
                              {peer.name}
                            </div>
                            <div className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                              {roleLabel(peer.role)}
                              {peer.departmentShortCode ? ` · ${peer.departmentShortCode}` : ''}
                            </div>
                          </div>
                        </div>
                        {openingPeerId === peer.id ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-neutral-400" />
                        ) : (
                          <span className="shrink-0 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            Chat
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </DialogBody>
      </Dialog>

      {/* Lightbox Gallery */}
      <AnimatePresence>
        {lightboxImage && lightboxImage.items[lightboxImage.index] && (() => {
          const total = lightboxImage.items.length;
          const activeItem = lightboxImage.items[lightboxImage.index];
          return (
            <motion.div
              key="dm-lightbox"
              role="dialog"
              aria-modal="true"
              aria-label={`Image viewer: ${activeItem.name}`}
              tabIndex={-1}
              autoFocus
              initial={prefersReducedMotion ? false : {opacity: 0}}
              animate={{opacity: 1}}
              exit={prefersReducedMotion ? undefined : {opacity: 0}}
              transition={{duration: 0.18}}
              onClick={() => {
                if (!lightboxGestures.shouldSuppressBackdropClick()) setLightboxImage(null);
              }}
              onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setLightboxImage(null);
                  return;
                }
                if (total <= 1) return;
                if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  stepLightbox(1);
                } else if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  stepLightbox(-1);
                }
              }}
              style={
                lightboxGestures.dismissProgress > 0
                  ? {backgroundColor: `rgba(0, 0, 0, ${Math.max(0.22, 0.92 - lightboxGestures.dismissProgress * 0.65)})`}
                  : undefined
              }
              className="fixed inset-0 z-[80] flex flex-col bg-black/92 text-white backdrop-blur-md focus:outline-none"
            >
              {/* Slim overlay top control bar (hide / show) */}
              <div
                onClick={(e) => e.stopPropagation()}
                onMouseEnter={lightboxChrome.onChromePointerEnter}
                onMouseLeave={lightboxChrome.onChromePointerLeave}
                className={`absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 border-b border-white/10 bg-black/70 px-3 py-1.5 backdrop-blur-md transition-all duration-200 sm:px-4 ${
                  lightboxChromeVisible
                    ? 'translate-y-0 opacity-100'
                    : 'pointer-events-none -translate-y-full opacity-0'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-white">{activeItem.name}</div>
                  {total > 1 && (
                    <div className="font-mono text-[10px] text-neutral-400 tabular-nums">
                      {lightboxImage.index + 1} / {total}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void downloadAttachment(activeItem.url, activeItem.name)}
                    aria-label="Download image"
                    title="Download image"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:bg-white/20"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openExternal(activeItem.url)}
                    aria-label="Open original in new tab"
                    title="Open original"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:bg-white/20"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={lightboxChrome.hide}
                    aria-label="Hide controls bar"
                    title="Hide controls bar"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:bg-white/20"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxImage(null)}
                    aria-label="Close gallery"
                    title="Close (Esc)"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:border-red-500 hover:bg-red-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {!lightboxChromeVisible && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    lightboxChrome.show();
                  }}
                  aria-label="Show controls bar"
                  title="Show controls bar"
                  className="absolute right-2.5 top-2 z-30 inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/80"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              )}

              <div
                className="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden p-2 sm:p-4"
                {...lightboxGestures.handlers}
              >
                {total > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Previous image"
                      onClick={(e) => {
                        e.stopPropagation();
                        stepLightbox(-1);
                      }}
                      className={`absolute left-2 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/85 sm:left-3 ${
                        lightboxChromeVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
                      }`}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next image"
                      onClick={(e) => {
                        e.stopPropagation();
                        stepLightbox(1);
                      }}
                      className={`absolute right-2 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/85 sm:right-3 ${
                        lightboxChromeVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
                      }`}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </>
                )}
                <div
                  className="flex h-full w-full items-center justify-center will-change-transform"
                  style={lightboxGestures.stageTransformStyle}
                >
                  <AnimatePresence mode="popLayout" custom={lightboxDirection}>
                    <LightboxStageImage
                      key={`${lightboxImage.index}-${activeItem.url}`}
                      url={activeItem.url}
                      name={activeItem.name}
                      index={lightboxImage.index}
                      direction={lightboxDirection}
                      prefersReducedMotion={prefersReducedMotion}
                      streamMb={videoStreamChunkMb}
                      sizeBytes={activeItem.size}
                      onToggleChrome={lightboxChrome.toggle}
                      onMediaClick={lightboxGestures.handleMediaClick}
                      onMediaDoubleClick={lightboxGestures.handleMediaDoubleClick}
                    />
                  </AnimatePresence>
                </div>
              </div>

              {total > 1 && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  onMouseEnter={lightboxChrome.onChromePointerEnter}
                  onMouseLeave={lightboxChrome.onChromePointerLeave}
                  className={`absolute inset-x-0 bottom-0 z-30 flex items-center justify-center gap-1.5 overflow-x-auto border-t border-white/10 bg-black/70 px-3 py-2 backdrop-blur-md transition-all duration-200 ${
                    lightboxChromeVisible
                      ? 'translate-y-0 opacity-100'
                      : 'pointer-events-none translate-y-full opacity-0'
                  }`}
                >
                  {lightboxImage.items.map((item, idx) => {
                    const isCurrent = idx === lightboxImage.index;
                    return (
                      <button
                        key={`${item.url}-${idx}`}
                        type="button"
                        onClick={() => jumpLightbox(idx)}
                        aria-label={`Jump to photo ${idx + 1}: ${item.name}`}
                        className={`relative h-10 w-10 shrink-0 overflow-hidden rounded-md transition ${
                          isCurrent ? 'opacity-100' : 'opacity-50 hover:opacity-85'
                        }`}
                      >
                        <MediaImage
                          src={item.url}
                          alt=""
                          referrerPolicy="no-referrer"
                          wrapperClassName="h-full w-full"
                          placeholderClassName="bg-neutral-800 text-neutral-500"
                          className="h-full w-full object-cover"
                        />
                        {isCurrent && (
                          <motion.span
                            layoutId="dm-lightbox-active-thumb"
                            transition={FAST_TRANSITION}
                            className="pointer-events-none absolute inset-0 rounded-md ring-2 ring-inset ring-white"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {contextMenu && (() => {
        const model = buildContextMenu(contextMenu);
        return (
          <MessageContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            items={model.items}
            quickReactions={model.quick}
            onReact={(em) => void handleToggleReaction(contextMenu.msg.id, em)}
            onClose={() => setContextMenu(null)}
          />
        );
      })()}

      {workspaceContextMenu && (
        <MessageContextMenu
          x={workspaceContextMenu.x}
          y={workspaceContextMenu.y}
          ariaLabel={`${centreName} menu`}
          ignoreOutsideSelector="[data-workspace-menu-toggle]"
          items={buildWorkspaceContextMenuItems()}
          footer={<div className="px-2 pt-1 empty:hidden"><PWAInstallButton /></div>}
          onClose={() => setWorkspaceContextMenu(null)}
        />
      )}

      {dmMenu && (() => {
        const conv =
          dmConversations.find((c) => c.id === dmMenu.conv.id) ||
          (activeConversation?.id === dmMenu.conv.id ? activeConversation : dmMenu.conv);
        const isActive = activeConversationId === conv.id;
        return (
          <MessageContextMenu
            x={dmMenu.x}
            y={dmMenu.y}
            ariaLabel={`${conv.peer.name} private chat options`}
            ignoreOutsideSelector="[data-dm-menu-toggle]"
            items={buildDirectChatMenuEntries({
              conv,
              currentUserId: user.id,
              isActive,
              isProfileOpen: isActive && (sidePanelOpen || mobileRightDrawerOpen),
              isOnline,
              onOpen: () => openConversation(conv.id),
              onViewProfile: () => {
                setMobileDrawerOpen(false);
                if (isActive) {
                  if (
                    typeof window !== 'undefined' &&
                    window.matchMedia('(min-width: 1280px)').matches
                  ) {
                    setSidePanelOpen((v) => !v);
                  } else {
                    setMobileRightDrawerOpen((v) => !v);
                  }
                } else {
                  if (suppressAutoReadConvIdRef.current === conv.id) {
                    suppressAutoReadConvIdRef.current = null;
                  }
                  void navigate({
                    to: '/dm/$conversationId',
                    params: {conversationId: String(conv.id)},
                    search: {profile: true},
                  });
                }
              },
              onMarkRead: () => void handleMarkDmRead(conv),
              onMarkUnread: () => void handleMarkDmUnread(conv),
              onTogglePin: () => void handleToggleDmPreference(conv, {pinned: !conv.isPinned}),
              onToggleMute: () => void handleToggleDmPreference(conv, {muted: !conv.isMuted}),
              onCopyLink: () => {
                const url = `${window.location.origin}/dm/${conv.id}`;
                void copyToClipboard(url).then((ok) => {
                  if (ok) toast.success('Chat link copied.');
                });
              },
              onClearMessages: () => setDmConfirm({conv, mode: 'clear'}),
              onDeleteChat: () => setDmConfirm({conv, mode: 'delete'}),
            })}
            onClose={() => setDmMenu(null)}
          />
        );
      })()}

      <DirectChatConfirmDialog
        target={dmConfirm}
        busy={dmActionBusy}
        isOnline={isOnline}
        onClose={() => setDmConfirm(null)}
        onConfirm={() => void handleConfirmDmAction()}
      />

      {/* Delete confirmation */}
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
                  ? deleteConfirm.assetName
                    ? `Delete ${deleteConfirm.assetName}?`
                    : getDmAttachments(deleteConfirm.msg).length > 1
                      ? 'Delete all uploaded media?'
                      : 'Delete uploaded media?'
                  : 'Delete your message?'}
              </DialogTitle>
              <DialogDescription>
                {deleteConfirm.mode === 'media'
                  ? 'This permanently deletes this attachment from storage.'
                  : 'This permanently deletes your message and any attached media.'}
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
                <span>{deletingTarget ? 'Deleting…' : 'Delete'}</span>
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>

      {/* Sign out confirmation dialog */}
      <Dialog
        open={signOutConfirmOpen}
        onOpenChange={setSignOutConfirmOpen}
        maxWidthClassName="max-w-md"
      >
        <DialogHeader onClose={() => setSignOutConfirmOpen(false)}>
          <DialogTitle>Sign out of Huduma Hub?</DialogTitle>
          <DialogDescription>
            Any unsent messages queued offline stay stored on this device until your next sign-in.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setSignOutConfirmOpen(false)}>
            Stay signed in
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setSignOutConfirmOpen(false);
              logout();
              void navigate({to: '/login'});
            }}
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </Button>
        </DialogFooter>
      </Dialog>

      {/* External link confirmation */}
      <Dialog
        open={Boolean(pendingLink)}
        onOpenChange={(open) => {
          if (!open) setPendingLink(null);
        }}
        maxWidthClassName="max-w-md"
      >
        {pendingLink && (
          <>
            <DialogHeader onClose={() => setPendingLink(null)}>
              <DialogTitle>Leaving Huduma Hub</DialogTitle>
              <DialogDescription>
                This link opens another website. Only continue if you trust it.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-3">
              <div className="break-all rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 font-mono text-xs text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200">
                {pendingLink}
              </div>
              <label className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={trustHost}
                  onChange={(e) => setTrustHost(e.target.checked)}
                  className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                />
                <span>
                  Don’t ask again for{' '}
                  <span className="font-semibold">
                    {(() => {
                      try {
                        return new URL(pendingLink).hostname;
                      } catch {
                        return 'this site';
                      }
                    })()}
                  </span>
                </span>
              </label>
            </DialogBody>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setPendingLink(null)}>
                Cancel
              </Button>
              <Button variant="outline" size="sm" onClick={() => void copyToClipboard(pendingLink)}>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy link</span>
              </Button>
              <Button size="sm" onClick={confirmOpenLink}>
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open link</span>
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>
      <VideoLightbox
        video={lightboxVideo}
        onClose={() => setLightboxVideo(null)}
        formatBytes={formatBytes}
      />
      <SlashCommandsHelpDialog
        open={showSlashHelp}
        onOpenChange={setShowSlashHelp}
        commands={dmSlashCommands}
        accentColor="#059669"
        onRunOrFill={(cmd) =>
          handleSelectDmSlashCommand(cmd, cmd.prefersArgFill ? 'fill' : 'run')
        }
      />
      <QuickRepliesDialog
        open={showQuickReplies}
        onOpenChange={setShowQuickReplies}
        snippets={quickReplies}
        onChangeSnippets={(next) => {
          setQuickReplies(next);
          saveQuickReplies(user.id, next);
        }}
        onInsertSnippet={(snippet) => {
          setDraft(snippet.body);
          window.setTimeout(() => composerRef.current?.focus(), 0);
        }}
        accentColor="#059669"
      />
    </div>
  );
};
