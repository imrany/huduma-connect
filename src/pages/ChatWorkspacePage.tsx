import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useParams, useSearch} from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUp,
  AtSign,
  BarChart3,
  Bell,
  BookmarkCheck,
  BookOpen,
  Building2,
  CalendarCheck2,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  CornerUpLeft,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Film,
  Flag,
  Handshake,
  Hash,
  HelpCircle,
  Image as ImageIcon,
  Inbox,
  Info,
  KeyRound,
  Link2,
  ListChecks,
  Loader2,
  Lock,
  LogOut,
  Maximize2,
  Megaphone,
  Menu,
  MessageCircle,
  MessageSquare,
  Mic,
  Monitor,
  Moon,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Phone,
  Pin,
  PinOff,
  Plus,
  QrCode,
  Reply,
  RotateCcw,
  ScanFace,
  ScrollText,
  Search,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Square,
  StickyNote,
  Sun,
  Terminal,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {CategoryHeader} from '../components/chat/CategoryHeader.tsx';
import {ChatDoodleBackdrop} from '../components/chat/ChatDoodleBackdrop.tsx';
import {DepartmentDeskWorkbench} from '../components/chat/DepartmentDeskWorkbench.tsx';
import {MarkdownComposer} from '../components/chat/MarkdownComposer.tsx';
import {renderMarkdown} from '../lib/markdown.tsx';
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
import {MessageContextMenu, type MenuEntry} from '../components/chat/MessageContextMenu.tsx';
import {PollCard} from '../components/chat/PollCard.tsx';
import {PollComposerDialog} from '../components/chat/PollComposerDialog.tsx';
import {
  QuickRepliesDialog,
  loadQuickReplies,
  saveQuickReplies,
  type QuickReplySnippet,
} from '../components/chat/QuickRepliesDialog.tsx';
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
import {InquiryFeedbackCard} from '../components/chat/InquiryFeedbackCard.tsx';
import {ChatroomSponsorBanner, ChatroomSponsoredCard} from '../components/chat/SponsorAdUnits.tsx';
import {VideoLightbox, type VideoLightboxItem} from '../components/chat/VideoLightbox.tsx';
import {VoiceCallBanner} from '../components/chat/VoiceCallBanner.tsx';
import {VoiceNotePlayer} from '../components/chat/VoiceNotePlayer.tsx';
import {getDeskOpenStatus} from '../lib/serviceHours.ts';
import {formatRemainingCountdown, usePrivacyClock} from '../lib/privacyTiming.ts';
import {useMediaLightboxChrome} from '../lib/useMediaLightboxChrome.ts';
import {useMediaViewerGestures} from '../lib/useMediaViewerGestures.ts';
import {useVoiceCall} from '../context/VoiceCallContext.tsx';
import {DepartmentIcon} from '../components/DepartmentIcon.tsx';
import {EmojiPicker, QUICK_REACTIONS} from '../components/EmojiPicker.tsx';
import {CentreLogo} from '../components/HudumaLogo.tsx';
import {MediaImage, MediaVideo} from '../components/MediaPlaceholder.tsx';
import {PWAInstallButton} from '../components/PWAInstallButton.tsx';
import {RoomRulesDrawer, canEditRoomRules} from '../components/RoomRulesView.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {Skeleton} from '../components/ui/skeleton.tsx';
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
  DropdownMenuSeparator,
} from '../components/ui/dropdown-menu.tsx';
import {Input, Select, Textarea} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {useAdminAttention} from '../lib/useAdminAttention.ts';
import {pauseAllMedia, streamAssetInChunks} from '../lib/mediaPlaybackManager.ts';
import {
  api,
  getAuthToken,
  isCrossOriginApi,
  maskValue,
  resolveApiUrl,
  type AppBranding,
  type AvailableDepartment,
  type CentreEvent,
  type ChatParticipant,
  type ChatPoll,
  type DataAccessPurpose,
  type DataAccessScope,
  type DepartmentMentionTarget,
  type FaceVerificationStatus,
  type InquiryPriority,
  type InquiryQueueLane,
  type InquirySummary,
  type ThemeMode,
  type TicketStatus,
} from '../lib/api.ts';
import {
  downloadEventIcs,
  formatEventTimeWindow,
  getEventCalendarParts,
  getEventScheduleState,
  todayIsoDate,
} from '../lib/events.ts';
import {
  useConsumeFaceCaptureResults,
  setPendingFaceCaptureRequest,
} from '../lib/faceCaptureBridge.ts';
import {FAST_TRANSITION} from '../lib/motion.ts';
import {
  cacheChannelMessages,
  cacheChannels,
  clearSharedTargetPayload,
  enqueueOutboxMessage,
  getCachedChannelMessageSnapshot,
  getCachedChannels,
  getLatestSharedTargetPayload,
  getOutboxMessages,
  type CachedChannel,
  type ChatMessage,
  type DirectConversation,
  type MessageAttachment,
} from '../lib/offlineDb.ts';
import {formatManagerRightsSummary, hasAdminRight} from '../lib/permissions.ts';
import {checkTextAppropriateness, checkUrlSafety} from '../lib/profanityFilter.ts';
import {
  readCachedChannelsPayload,
  readCachedEventsPayload,
  readCachedInquiriesPayload,
  readCachedMessagesPayload,
  readCachedOfficersPayload,
  readCachedParticipantsPayload,
  writeCachedChannelsPayload,
  writeCachedEventsPayload,
  writeCachedInquiriesPayload,
  writeCachedMessagesPayload,
  writeCachedOfficersPayload,
  writeCachedParticipantsPayload,
} from '../lib/pwaCache.ts';
import {useDocumentSeo} from '../lib/seo.ts';
import {useHorizontalSwipe, useTouchLongPress} from '../lib/touchGestures.ts';
import {usePersistedInput} from '../lib/usePersistedInput.ts';
import {saveQuotedRoomDraft} from './DirectMessagesPage.tsx';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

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

const PRIORITY_LABELS: Record<InquiryPriority, string> = {
  urgent: 'Urgent',
  high: 'High',
  normal: 'Normal',
  low: 'Low',
};

const PRIORITY_TEXT_CLASS: Record<InquiryPriority, string> = {
  urgent: 'text-red-600 dark:text-red-400',
  high: 'text-amber-700 dark:text-amber-400',
  normal: 'text-neutral-600 dark:text-neutral-400',
  low: 'text-neutral-400 dark:text-neutral-500',
};

const QUEUE_LANE_LABELS: Record<InquiryQueueLane, string> = {
  intake: 'Intake',
  triage: 'Triage',
  processing: 'Processing',
  ready_collection: 'Ready for pickup',
  escalated: 'Escalated',
};

const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  waiting_citizen: 'Waiting on citizen',
  escalated: 'Escalated',
  resolved: 'Resolved',
};

const FACE_STATUS_LABELS: Record<FaceVerificationStatus, string> = {
  pending: 'Requested',
  verified: 'Matched',
  review_required: 'Needs review',
  mismatch: 'Mismatch',
  declined: 'Declined',
};

interface SavedFeedScrollState {
  atBottom: boolean;
  anchorMsgId: number | null;
  offsetTop: number;
  updatedAt: number;
}

function feedScrollStorageKey(
  userId: number | undefined,
  slug: string | undefined,
  citizenId: number | null,
): string | null {
  if (!userId || !slug) return null;
  return `huduma-chat-scroll:${userId}:${slug}:${citizenId ?? 'all'}`;
}

function readSavedFeedScroll(key: string | null): SavedFeedScrollState | null {
  if (!key || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedFeedScrollState>;
    if (typeof parsed.atBottom !== 'boolean') return null;
    return {
      atBottom: parsed.atBottom,
      anchorMsgId: typeof parsed.anchorMsgId === 'number' ? parsed.anchorMsgId : null,
      offsetTop:
        typeof parsed.offsetTop === 'number' && Number.isFinite(parsed.offsetTop)
          ? parsed.offsetTop
          : 0,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function writeSavedFeedScroll(key: string | null, state: SavedFeedScrollState) {
  if (!key || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

const MAX_MESSAGE_MEDIA_COUNT = 10;

type LocalMediaKind = 'image' | 'video' | 'audio' | 'document';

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

const URL_PATTERN =
  /\b(?:(?:https?|hxxps?):\/\/[^\s<>"']+|www\.[^\s<>"']+|(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?:\/[^\s<>"']*)|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.(?:com|org|net|edu|gov|io|dev|app|ai|info|biz|co|me|tv|be|ly|gg|uk|za|tz|ug|rw|ke|go\.ke|co\.ke|ac\.ke|or\.ke|ne\.ke|sc\.ke|xxx|porn|sex|adult|sexy|top|xyz|click|loan|work|buzz|icu|cfd|rest|sbs|cam|monster|vip|win|bid|club|online|site|tk|ml|ga|cf|gq)(?:\/[^\s<>"']*)?)/gi;

/** Splits trailing punctuation off a matched URL so "see https://x.go.ke." links correctly. */
function cleanUrlMatch(raw: string): string {
  let url = raw;
  while (/[.,;:!?'")\]}]$/.test(url)) {
    const last = url.slice(-1);
    const opener = last === ')' ? '(' : last === ']' ? '[' : last === '}' ? '{' : null;
    // Keep a closing bracket that has its opener inside the URL, e.g. wiki links.
    if (opener && url.split(opener).length >= url.split(last).length) break;
    url = url.slice(0, -1);
  }
  return url;
}

function getCurrentAllowHost(): string | undefined {
  return typeof window !== 'undefined' ? window.location.host || undefined : undefined;
}

/** Only http(s) links are ever made clickable. */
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

/** Renders message text with safe Markdown, clickable links, and @department / @personal mentions. */
function renderMessageText(
  text: string,
  participantNames: string[],
  departmentMentions: DepartmentMentionTarget[],
  onOpenLink: (url: string) => void,
  onOpenDepartment?: (slug: string) => void,
  trailing?: React.ReactNode,
): React.ReactNode {
  if (!text) return trailing ?? null;

  const deptByToken = new Map<string, DepartmentMentionTarget>();
  const deptTokens: string[] = [];
  for (const d of departmentMentions) {
    if (d.shortCode?.trim()) {
      deptByToken.set(d.shortCode.trim().toLowerCase(), d);
      deptTokens.push(d.shortCode.trim());
    }
    if (d.name?.trim()) {
      deptByToken.set(d.name.trim().toLowerCase(), d);
      deptTokens.push(d.name.trim());
    }
  }

  const allKnownTokens = Array.from(
    new Set([...deptTokens, ...participantNames.map((n) => n.trim()).filter(Boolean)]),
  )
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  const pattern =
    allKnownTokens.length > 0
      ? new RegExp(`(@(?:${allKnownTokens.join('|')}|[A-Za-z0-9_.-]+))`, 'gi')
      : /(@[A-Za-z0-9_.-]+)/g;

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
          // Let modified clicks use the browser's own behaviour.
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

    // Mentions are only looked for outside links, so https://x.com/@user stays one link.
    const pushMentions = (sub: string) => {
      const parts = sub.split(pattern);
      parts.forEach((part, idx) => {
        // split() with a capture group puts matches at odd positions. A match that directly
        // follows a letter or digit is part of something else, such as an email address.
        if (idx % 2 === 1 && !/[A-Za-z0-9_]$/.test(parts[idx - 1] || '')) {
          const rawToken = part.slice(1).trim().toLowerCase();
          const deptMatch = deptByToken.get(rawToken);
          if (deptMatch) {
            const accent = /^#[0-9a-fA-F]{6}$/.test(deptMatch.accentColor)
              ? deptMatch.accentColor
              : '#059669';
            out.push(
              <button
                key={`${keyPrefix}dm${k++}`}
                type="button"
                onClick={() => onOpenDepartment?.(deptMatch.slug)}
                title={`${deptMatch.name} (${deptMatch.shortCode}) — Department account`}
                style={{
                  backgroundColor: `${accent}18`,
                  color: accent,
                  borderColor: `${accent}40`,
                }}
                className="inline-flex items-center rounded border px-1 py-px font-semibold transition hover:opacity-85"
              >
                {part}
              </button>,
            );
          } else {
            out.push(
              <span
                key={`${keyPrefix}m${k++}`}
                title="Personal account mention"
                className="rounded bg-red-100 px-1 py-0.5 font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300"
              >
                {part}
              </span>,
            );
          }
        } else if (part) {
          out.push(<React.Fragment key={`${keyPrefix}t${k++}`}>{part}</React.Fragment>);
        }
      });
    };

    let last = 0;
    for (const m of chunk.matchAll(URL_PATTERN)) {
      const start = m.index ?? 0;
      if (start > 0 && /[@A-Za-z0-9_]/.test(chunk[start - 1])) continue;
      const shown = cleanUrlMatch(m[0]);
      const href = normalizeUrl(shown);
      if (!href) continue;
      if (start > last) pushMentions(chunk.slice(last, start));
      out.push(renderSafeLink(shown, href, `${keyPrefix}u${k++}`));
      last = start + shown.length;
    }
    if (last < chunk.length) pushMentions(chunk.slice(last));
    return out;
  };

  return renderMarkdown(text, {renderPlain, renderLink: renderSafeLink, trailing});
}

const TRUSTED_HOSTS_KEY = 'huduma-trusted-link-hosts';

function readTrustedHosts(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(TRUSTED_HOSTS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((h): h is string => typeof h === 'string') : [];
  } catch {
    return [];
  }
}

/** True when a send failed because the server couldn't be reached, so retrying makes sense. */
function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  return err instanceof Error && /network|failed to fetch|load failed|timed? ?out/i.test(err.message);
}

type PendingAttachment = {
  id: string;
  file: File;
  previewUrl: string;
  kind: LocalMediaKind;
  durationSec?: number;
};

type UploadingMessageState = {
  clientTempId: string;
  channelSlug: string;
  citizenId: number | null;
  content: string;
  files: Array<{name: string; size: number; kind: LocalMediaKind}>;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  sendAsDepartment: boolean;
  senderDepartmentName?: string | null;
  senderDepartmentShortCode?: string | null;
  senderDepartmentLogoUrl?: string | null;
  senderDepartmentAccentColor?: string | null;
  replyTo?: ChatMessage | null;
};

function getMessageAttachments(msg: ChatMessage): MessageAttachment[] {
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

function formatRecordingClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const ChatWorkspacePage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {channelId: routeSlug} = useParams({from: '/channels/$channelId'});
  const channelSearch = useSearch({from: '/channels/$channelId'});
  const {
    user,
    isAuthLoading,
    isOnline,
    wsConnected,
    onlineUserIds,
    typingUsers,
    maxMessageMediaMb,
    maxMessageMediaBytes,
    faceVerificationMode,
    citizenToCitizenDmEnabled,
    doodleBackdropEnabled,
    setDoodleBackdropEnabled,
    themeMode,
    themeForced,
    setUserThemePreference,
    videoStreamChunkMb,
    refreshUser,
    logout,
    sendTyping,
    stopTyping,
    refreshOutboxCount,
  } = useHuduma();
  const toast = useToast();
  const voiceCall = useVoiceCall();
  const prefersReducedMotion = useReducedMotion();
  const {attentionCount: adminAttentionCount} = useAdminAttention();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileRightDrawerOpen, setMobileRightDrawerOpen] = useState(false);
  const [sidePanelOpen, setSidePanelOpen] = useState(false);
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
    return {'profile-notes': true};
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
  const [dismissedBannerEventId, setDismissedBannerEventId] = useState<number | null>(null);
  const [dismissedFaceBannerKeys, setDismissedFaceBannerKeys] = useState<Record<string, boolean>>(
    {},
  );
  const [rsvpBusyId, setRsvpBusyId] = useState<number | null>(null);
  const [selectedCitizenId, setSelectedCitizenId] = useState<number | null>(
    () => channelSearch.citizenId ?? null,
  );
  const [revealClientContact, setRevealClientContact] = useState(false);
  const [verificationPreview, setVerificationPreview] = useState<{
    url: string;
    title: string;
    subtitle?: string;
    oneTimeUse?: boolean;
    citizenId?: number;
    openedAtLabel?: string;
  } | null>(null);
  const [pendingOneTimePreview, setPendingOneTimePreview] = useState<{
    url: string;
    title: string;
    subtitle?: string;
    citizenId?: number;
  } | null>(null);
  const [previewPrivacyVeil, setPreviewPrivacyVeil] = useState(false);
  const [citizenRevokingGrantId, setCitizenRevokingGrantId] = useState<number | null>(null);
  const [citizenConfirmRevokeGrantId, setCitizenConfirmRevokeGrantId] = useState<number | null>(
    null,
  );
  const [clientListSearch, setClientListSearch] = useState('');
  const [clientStatusFilter, setClientStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [clientAssignFilter, setClientAssignFilter] = useState<
    'all' | 'mine' | 'unassigned' | 'priority'
  >('all');
  const [clientLaneFilter, setClientLaneFilter] = useState<'all' | InquiryQueueLane>('all');
  const [triageBusy, setTriageBusy] = useState(false);
  const [internalNotesDraft, setInternalNotesDraft] = useState('');
  const [savingInternalNotes, setSavingInternalNotes] = useState(false);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferTargetSlug, setTransferTargetSlug] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [transferBusy, setTransferBusy] = useState(false);
  const [requestingFaceCheck, setRequestingFaceCheck] = useState(false);
  const [reviewingFaceId, setReviewingFaceId] = useState<number | null>(null);
  const [dataAccessModalOpen, setDataAccessModalOpen] = useState(false);
  const [dataAccessScope, setDataAccessScope] = useState<DataAccessScope>('national_id');
  const [dataAccessPurpose, setDataAccessPurpose] =
    useState<DataAccessPurpose>('verify_identity');
  const [dataAccessReason, setDataAccessReason] = useState('');
  const [requestingDataAccess, setRequestingDataAccess] = useState(false);
  const [revokingGrantId, setRevokingGrantId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [draft, setDraft] = usePersistedInput('', {
    storageKey: `huduma-draft-${routeSlug}:${selectedCitizenId ?? 'all'}`,
  });
  const [replyIdentity, setReplyIdentity] = usePersistedInput('department', {
    storageKey: `huduma-reply-identity-${user?.id ?? 'anon'}`,
  });
  const [attachedFiles, setAttachedFiles] = useState<PendingAttachment[]>([]);
  const attachedFilesRef = useRef<PendingAttachment[]>([]);
  attachedFilesRef.current = attachedFiles;
  const [uploadingMessage, setUploadingMessage] = useState<UploadingMessageState | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dragDepthRef = useRef(0);
  const [composerPreviewUrl, setComposerPreviewUrl] = useState<string | null>(null);
  const [dismissedComposerUrls, setDismissedComposerUrls] = useState<ReadonlySet<string>>(new Set());
  const [showComposerEmoji, setShowComposerEmoji] = useState(false);
  const [showPollComposer, setShowPollComposer] = useState(false);
  const [editingPollTarget, setEditingPollTarget] = useState<{
    message: ChatMessage;
    poll: ChatPoll;
  } | null>(null);
  const [pollBusyId, setPollBusyId] = useState<number | null>(null);
  const [reactionTargetMsgId, setReactionTargetMsgId] = useState<number | null>(null);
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
  const [replyToMessage, setReplyToMessage] = useState<ChatMessage | null>(null);
  const [selectedRecipient, setSelectedRecipient] = useState<ChatParticipant | null>(null);
  const [mentionTrigger, setMentionTrigger] = useState<{
    startIndex: number;
    endIndex: number;
    query: string;
  } | null>(null);
  const [mentionHighlightIdx, setMentionHighlightIdx] = useState(0);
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
  const [highlightedMsgId, setHighlightedMsgId] = useState<number | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    msg: ChatMessage;
    mode: 'media' | 'message' | 'moderate';
    assetId?: number;
    assetName?: string;
  } | null>(null);
  const [actionsMsgId, setActionsMsgId] = useState<number | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [pinBusyMsgId, setPinBusyMsgId] = useState<number | null>(null);
  const [pinnedDrawerOpen, setPinnedDrawerOpen] = useState(false);
  const editTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [deletingTarget, setDeletingTarget] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    msg: ChatMessage;
    linkUrl?: string;
    selection?: string;
  } | null>(null);
  const [deptMenu, setDeptMenu] = useState<{
    x: number;
    y: number;
    dept: CachedChannel;
  } | null>(null);
  const [dmMenu, setDmMenu] = useState<{
    x: number;
    y: number;
    conv: DirectConversation;
  } | null>(null);
  const [dmConfirm, setDmConfirm] = useState<DirectChatConfirmState | null>(null);
  const [dmActionBusy, setDmActionBusy] = useState(false);
  const [workspaceContextMenu, setWorkspaceContextMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [inquiryMenu, setInquiryMenu] = useState<{
    x: number;
    y: number;
    inquiry: InquirySummary;
  } | null>(null);
  const [queueFilterMenu, setQueueFilterMenu] = useState<{
    x: number;
    y: number;
    view?: 'root' | 'stage';
  } | null>(null);
  const [rulesDrawerChannel, setRulesDrawerChannel] = useState<CachedChannel | null>(null);
  const [deptActionConfirm, setDeptActionConfirm] = useState<{
    dept: Pick<CachedChannel, 'id' | 'slug' | 'name'>;
    action: 'clear-chats' | 'leave';
  } | null>(null);
  const [deptActionBusy, setDeptActionBusy] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [pendingLink, setPendingLink] = useState<string | null>(null);
  const [trustHost, setTrustHost] = useState(false);
  const [dismissedPreviews, setDismissedPreviews] = useState<ReadonlySet<string>>(new Set());
  const longPressRef = useRef<number | null>(null);
  const handledHashRef = useRef<string | null>(null);

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const discardRecordingRef = useRef(false);
  const recordStartedAtRef = useRef<number>(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const feedContentRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);
  const [restoredFromLastScroll, setRestoredFromLastScroll] = useState(false);
  const [unreadWhileScrolled, setUnreadWhileScrolled] = useState(0);
  const scrollSaveTimerRef = useRef<number | null>(null);
  const restoredConvKeyRef = useRef<string | null>(null);
  const restoringScrollRef = useRef(false);
  const prevLastMessageKeyRef = useRef<string | number | undefined>(undefined);
  const scrollStorageKeyRef = useRef<string | null>(null);
  const recordStartingRef = useRef(false);

  // Lets async work check that the user is still in the conversation it started in.
  const conversationKey = `${routeSlug}:${selectedCitizenId}`;
  const conversationKeyRef = useRef(conversationKey);
  conversationKeyRef.current = conversationKey;

  useEffect(() => {
    setEditingMsgId(null);
    setEditingDraft('');
  }, [conversationKey]);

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
    return () => {
      attachedFilesRef.current.forEach((a) => URL.revokeObjectURL(a.previewUrl));
    };
  }, []);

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
        errors.push(`Total attachments per message must be less than ${maxMessageMediaMb} MB (${file.name} skipped).`);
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

  /** Stops the microphone and throws the audio away. */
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

  /** Anything half-written belongs to one conversation and must not follow the user. */
  const resetComposer = () => {
    setDraft('');
    clearPendingAttachments();
    cancelRecording();
    setShowComposerEmoji(false);
    setDismissedComposerUrls(new Set());
    setComposerPreviewUrl(null);
  };

  const resetConversationUi = () => {
    setSearchQuery('');
    setSendError(null);
    setReplyToMessage(null);
    setSelectedRecipient(null);
    setMentionTrigger(null);
    setSlashTrigger(null);
    setReactionTargetMsgId(null);
    setActionsMsgId(null);
    setContextMenu(null);
    setDeptMenu(null);
    setDmMenu(null);
    setWorkspaceContextMenu(null);
    setInquiryMenu(null);
    setQueueFilterMenu(null);
    setPinnedDrawerOpen(false);
    setShowPollComposer(false);
    setEditingPollTarget(null);
  };

  const selectCitizen = (citizenId: number | null) => {
    if (citizenId === selectedCitizenId) return;
    // Text typed in the overview has no recipient yet, so it can carry into a thread.
    if (selectedCitizenId !== null) resetComposer();
    resetConversationUi();
    setRevealClientContact(false);
    setSelectedCitizenId(citizenId);
  };

  const openChannel = (slug: string) => {
    setMobileDrawerOpen(false);
    setMobileRightDrawerOpen(false);
    void navigate({to: '/channels/$channelId', params: {channelId: slug}});
  };

  const openDiscover = () => {
    setMobileDrawerOpen(false);
    setMobileRightDrawerOpen(false);
    void navigate({to: '/departments'});
  };

  const openRoomMembersPage = (roomId: number) => {
    setMobileDrawerOpen(false);
    setMobileRightDrawerOpen(false);
    void navigate({
      to: '/chatrooms/$roomId/members',
      params: {roomId: String(roomId)},
    });
  };

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
  }, [user, isAuthLoading, navigate]);

  useEffect(() => {
    pauseAllMedia();
    if (channelSearch.shared !== '1') {
      resetComposer();
    }
    resetConversationUi();
    setSelectedCitizenId(channelSearch.citizenId ?? null);
    setClientListSearch('');
    setMobileDrawerOpen(false);
    setMobileRightDrawerOpen(false);
    setMobileSearchOpen(false);
    setTransferModalOpen(false);
  }, [routeSlug]);

  useEffect(() => {
    pauseAllMedia();
  }, [selectedCitizenId]);

  useEffect(() => {
    if (lightboxImage) {
      pauseAllMedia();
    }
  }, [lightboxImage]);

  // Never leave the microphone or chat multimedia running after the page closes.
  useEffect(() => {
    return () => {
      cancelRecording();
      pauseAllMedia();
    };
  }, []);

  const {data: dmConversationsData} = useQuery({
    queryKey: ['dm-conversations', user?.id ?? 'anon'],
    queryFn: api.getDirectConversations,
    enabled: Boolean(user && citizenToCitizenDmEnabled),
    refetchInterval: wsConnected ? false : 15_000,
    staleTime: 20_000,
  });

  const dmConversations = useMemo(
    () => (citizenToCitizenDmEnabled ? dmConversationsData?.conversations || [] : []),
    [citizenToCitizenDmEnabled, dmConversationsData],
  );

  const {data: partnerOverview} = useQuery({
    queryKey: ['partner-portal-me', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getMyPartnerOverview(),
    staleTime: 60_000,
    retry: false,
  });
  const isPartnerManager = Boolean(partnerOverview?.isPartnerManager);

  const {data: channelsData, isLoading: loadingChannels} = useQuery({
    queryKey: ['channels', user?.id],
    enabled: Boolean(user),
    networkMode: 'always', // falls back to the local cache when offline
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
      try {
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
      } catch (err) {
        const pwaSnapshot = readCachedChannelsPayload(user.id);
        const cached = await getCachedChannels(user.id);
        if (cached.length > 0) {
          return {
            channels: cached,
            availableDepartments:
              pwaSnapshot?.availableDepartments || ([] as AvailableDepartment[]),
            branding: pwaSnapshot?.branding,
            onlineUserIds: [] as number[],
          };
        }
        if (pwaSnapshot) {
          return pwaSnapshot;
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

  const workspaceCentreName = branding?.centerName || 'Huduma Hub';
  const activeChannelDisplay = activeChannel
    ? activeChannel.isGeneral || activeChannel.roomType === 'custom'
      ? `#${activeChannel.name}`
      : activeChannel.name
    : `#${routeSlug}`;
  useDocumentSeo(
    {
      title: `${activeChannelDisplay} — ${workspaceCentreName} | Huduma Hub`,
      description:
        activeChannel?.description?.trim() ||
        `Live citizen service conversation in ${activeChannelDisplay} at ${workspaceCentreName}.`,
      path: `/channels/${routeSlug}`,
      image: activeChannel?.logoUrl || branding?.heroImageUrl || branding?.logoUrl || '/og-image.png',
      imageAlt: `${activeChannelDisplay} — ${workspaceCentreName}`,
      noindex: true,
      siteName: 'Huduma Hub',
    },
    `/channels/${routeSlug}`,
  );

  // If the user is removed from a private room or visits an inaccessible room slug, fall back to their first available room.
  useEffect(() => {
    if (!channelsData || channels.length === 0) return;
    if (!channels.some((c) => c.slug === routeSlug)) {
      void navigate({
        to: '/channels/$channelId',
        params: {channelId: channels[0].slug},
        replace: true,
      });
    }
  }, [channelsData, channels, routeSlug, navigate]);

  const {data: eventsData, isLoading: loadingEvents} = useQuery({
    queryKey: ['events', user?.id ?? 'anon'],
    enabled: Boolean(user && isOnline),
    initialData: () => readCachedEventsPayload(user?.id ?? 'anon'),
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      const res = await api.getEvents();
      writeCachedEventsPayload(user?.id ?? 'anon', res);
      return res;
    },
  });
  const allEvents = eventsData?.events || [];
  const todayStr = todayIsoDate();
  const upcomingEvents = useMemo(
    () => allEvents.filter((ev) => !ev.isCancelled && ev.eventDate >= todayStr),
    [allEvents, todayStr],
  );
  const hasTodayEvent = useMemo(
    () => upcomingEvents.some((ev) => ev.eventDate === todayStr),
    [upcomingEvents, todayStr],
  );

  const isCustomRoom = activeChannel?.roomType === 'custom';
  const isDepartmentRoom = Boolean(activeChannel && !activeChannel.isGeneral && !isCustomRoom);

  const canParticipateInChat = hasAdminRight(user, 'canParticipateInChat');
  const isReadOnlyManager = user?.role === 'manager' && !canParticipateInChat;
  const isAdminOrManager = user?.role === 'admin' || user?.role === 'manager';
  const canModerateMessages = hasAdminRight(user, 'canModerateMessages');
  const canManageChatrooms = hasAdminRight(user, 'canManageChatrooms');
  const canManageDepartments = hasAdminRight(user, 'canManageDepartments');
  const canManageEvents = hasAdminRight(user, 'canManageEvents');
  const canSendBroadcasts = hasAdminRight(user, 'canSendBroadcasts');
  const canManageSettings = hasAdminRight(user, 'canManageSettings');
  const isDeptBlocked = Boolean(activeChannel && !activeChannel.isGeneral && activeChannel.isBlocked);

  const canManageInquiries = Boolean(
    user &&
      isDepartmentRoom &&
      (user.role === 'admin' || user.role === 'manager' || user.role === 'department'),
  );

  useEffect(() => {
    if (!canManageInquiries || typeof channelSearch.citizenId !== 'number') return;
    if (selectedCitizenId !== channelSearch.citizenId) {
      resetConversationUi();
      setRevealClientContact(false);
      setSelectedCitizenId(channelSearch.citizenId);
    }
  }, [channelSearch.citizenId, canManageInquiries, selectedCitizenId]);

  const {data: inquiriesData, isLoading: loadingInquiries} = useQuery({
    queryKey: ['inquiries', activeChannel?.slug, user?.id],
    enabled: Boolean(canManageInquiries && activeChannel && isOnline),
    initialData: () =>
      canManageInquiries ? readCachedInquiriesPayload(user?.id, activeChannel?.slug) : undefined,
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      if (!activeChannel) return {inquiries: []};
      const res = await api.getInquiries(activeChannel.slug);
      if (user) {
        writeCachedInquiriesPayload(user.id, activeChannel.slug, res);
      }
      return res;
    },
  });

  const {data: officersData, isLoading: loadingOfficers} = useQuery({
    queryKey: ['channel-officers', activeChannel?.slug],
    enabled: Boolean(canManageInquiries && activeChannel && isOnline),
    initialData: () =>
      canManageInquiries ? readCachedOfficersPayload(activeChannel?.slug) : undefined,
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      if (!activeChannel) return {officers: []};
      const res = await api.getChannelOfficers(activeChannel.slug);
      writeCachedOfficersPayload(activeChannel.slug, res);
      return res;
    },
  });

  const faceCitizenTargetId = canManageInquiries
    ? selectedCitizenId
    : isDepartmentRoom && user?.role === 'citizen'
      ? user.id
      : null;

  const inquiries = inquiriesData?.inquiries || [];
  const faceTargetInquiry =
    canManageInquiries && faceCitizenTargetId
      ? inquiries.find((i) => i.citizenId === faceCitizenTargetId)
      : undefined;
  const {data: inquiryFaceData, isLoading: loadingInquiryFaceData} = useQuery({
    queryKey: ['face-verifications', activeChannel?.slug, faceCitizenTargetId],
    enabled: Boolean(
      activeChannel &&
        isDepartmentRoom &&
        isOnline &&
        faceCitizenTargetId &&
        faceTargetInquiry?.canOpen !== false,
    ),
    queryFn: async () => {
      if (!activeChannel || !faceCitizenTargetId) {
        return {
          departmentRequiresFaceVerification: false,
          citizenHasFaceReference: false,
          citizenFaceReferenceUrl: null,
          citizenFaceReferenceAngles: [],
          citizenHasNationalIdSelfie: false,
          citizenNationalIdSelfieUrl: null,
          citizenFaceCapturedAt: null,
          citizenHasVerifiedFaceCheck: false,
          citizenLatestVerifiedFaceAt: null,
          verifications: [],
        };
      }
      return api.getInquiryFaceVerifications(activeChannel.slug, faceCitizenTargetId);
    },
  });

  const citizenHasFaceSetup = Boolean(
    faceCitizenTargetId && faceCitizenTargetId === user?.id
      ? user.hasFaceReference
      : inquiryFaceData?.citizenHasFaceReference,
  );
  const deptRequiresFace = Boolean(
    isDepartmentRoom &&
      (activeChannel?.requiresFaceVerification ||
        inquiryFaceData?.departmentRequiresFaceVerification),
  );
  const citizenLatestFaceCheck = inquiryFaceData?.verifications?.[0] || null;
  const citizenHasVerifiedForDept = Boolean(
    (inquiryFaceData?.verifications || []).some((v) => v.status === 'verified'),
  );
  const citizenHasManualSubmissionForDept = Boolean(
    faceVerificationMode === 'manual' && citizenLatestFaceCheck?.status === 'review_required',
  );
  const citizenBlockedByDeptFaceReq = Boolean(
    isDepartmentRoom &&
      user?.role === 'citizen' &&
      deptRequiresFace &&
      !loadingInquiryFaceData &&
      !citizenHasVerifiedForDept &&
      !citizenHasManualSubmissionForDept,
  );

  const privacyNowMs = usePrivacyClock(Boolean(user && isDepartmentRoom));

  const {data: citizenDeptAccessData} = useQuery({
    queryKey: ['my-department-data-access', user?.id],
    enabled: Boolean(user?.role === 'citizen' && isDepartmentRoom && activeChannel),
    queryFn: () => api.getMyDepartmentDataAccess(),
    staleTime: 15_000,
  });

  const citizenActiveDeptGrants = useMemo(() => {
    if (!activeChannel || user?.role !== 'citizen') return [];
    const grants = citizenDeptAccessData?.grants || [];
    return grants.filter(
      (g) =>
        g.channelId === activeChannel.id &&
        g.isActive &&
        !g.revokedAt &&
        new Date(g.expiresAt).getTime() > privacyNowMs,
    );
  }, [activeChannel, user?.role, citizenDeptAccessData?.grants, privacyNowMs]);

  useEffect(() => {
    if (!verificationPreview) {
      setPreviewPrivacyVeil(false);
      return;
    }
    setPreviewPrivacyVeil(false);
    const handleBlur = () => setPreviewPrivacyVeil(true);
    const handleFocus = () => {
      if (document.visibilityState === 'visible') {
        setPreviewPrivacyVeil(false);
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') {
        setPreviewPrivacyVeil(true);
      } else if (document.hasFocus()) {
        setPreviewPrivacyVeil(false);
      }
    };
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [verificationPreview]);

  const handleCitizenRevokeDeptGrant = useCallback(
    async (grantId: number) => {
      if (!user || citizenRevokingGrantId !== null || !isOnline) return;
      setCitizenRevokingGrantId(grantId);
      setCitizenConfirmRevokeGrantId(null);
      try {
        await api.revokeMyDepartmentDataAccess(grantId);
        await Promise.all([
          queryClient.invalidateQueries({queryKey: ['my-department-data-access', user.id]}),
          queryClient.invalidateQueries({queryKey: ['inquiries']}),
          queryClient.invalidateQueries({queryKey: ['admin-overview']}),
        ]);
        toast.success('Department data access revoked immediately.');
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'Could not revoke department access right now.',
        );
      } finally {
        setCitizenRevokingGrantId(null);
      }
    },
    [user, citizenRevokingGrantId, isOnline, queryClient, toast],
  );

  const deskOfficers = officersData?.officers || [];

  const filteredInquiries = useMemo(() => {
    const q = clientListSearch.trim().toLowerCase();
    return inquiries.filter((inq) => {
      if (clientStatusFilter !== 'all' && inq.status !== clientStatusFilter) {
        return false;
      }
      if (clientAssignFilter === 'mine' && inq.assignedOfficerId !== user?.id) {
        return false;
      }
      if (clientAssignFilter === 'unassigned' && inq.assignedOfficerId) {
        return false;
      }
      if (
        clientAssignFilter === 'priority' &&
        inq.priority !== 'urgent' &&
        inq.priority !== 'high'
      ) {
        return false;
      }
      if (clientLaneFilter !== 'all' && (inq.queueLane || 'intake') !== clientLaneFilter) {
        return false;
      }
      if (!q) return true;
      return [
        inq.citizenName,
        inq.citizenPhone,
        inq.citizenPhoneMasked,
        inq.citizenNationalId,
        inq.citizenNationalIdMasked,
        inq.citizenEmail,
        inq.citizenEmailMasked,
        inq.lastMessage,
        inq.assignedOfficerName || '',
      ].some((value) => value?.toLowerCase().includes(q));
    });
  }, [
    inquiries,
    clientListSearch,
    clientStatusFilter,
    clientAssignFilter,
    clientLaneFilter,
    user?.id,
  ]);

  const {data: participantsData, isLoading: loadingParticipants} = useQuery({
    queryKey: ['participants', activeChannel?.slug, selectedCitizenId, user?.id],
    enabled: Boolean(user && activeChannel && isOnline),
    initialData: () =>
      readCachedParticipantsPayload(user?.id, activeChannel?.slug, selectedCitizenId),
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      if (!activeChannel) {
        return {
          participants: [] as ChatParticipant[],
          departmentMentions: [] as DepartmentMentionTarget[],
        };
      }
      const res = await api.getChannelParticipants(activeChannel.slug, selectedCitizenId);
      const normalized = {
        participants: res.participants,
        departmentMentions: res.departmentMentions || ([] as DepartmentMentionTarget[]),
      };
      if (user) {
        writeCachedParticipantsPayload(user.id, activeChannel.slug, selectedCitizenId, normalized);
      }
      return normalized;
    },
  });

  const liveOnlineSet = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);
  const channelParticipants = useMemo(() => {
    const raw = participantsData?.participants || [];
    if (!wsConnected && liveOnlineSet.size === 0) return raw;
    const hasAuthoritativeWsPresence = wsConnected && liveOnlineSet.size > 0;
    const updated = raw.map((p) => {
      const liveOnline = hasAuthoritativeWsPresence
        ? liveOnlineSet.has(p.id) || (user ? p.id === user.id : false)
        : p.isOnline ||
          liveOnlineSet.has(p.id) ||
          Boolean(wsConnected && user && p.id === user.id);
      return liveOnline === p.isOnline ? p : {...p, isOnline: liveOnline};
    });
    return updated.sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
  }, [participantsData?.participants, wsConnected, liveOnlineSet, user]);
  const departmentMentions = participantsData?.departmentMentions || [];
  const participantNames = useMemo(
    () => channelParticipants.map((p) => p.name),
    [channelParticipants],
  );

  type MentionOption =
    | {kind: 'department'; dept: DepartmentMentionTarget}
    | {kind: 'user'; participant: ChatParticipant};

  const filteredMentions = useMemo<MentionOption[]>(() => {
    if (!mentionTrigger) return [];
    const q = mentionTrigger.query.trim().toLowerCase();
    const matchedDepts: MentionOption[] = departmentMentions
      .filter((d) => {
        if (!q) return true;
        return (
          d.shortCode.toLowerCase().includes(q) ||
          d.name.toLowerCase().includes(q) ||
          d.slug.toLowerCase().includes(q) ||
          'department'.includes(q)
        );
      })
      .map((dept) => ({kind: 'department', dept}));

    const matchedUsers: MentionOption[] = channelParticipants
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          roleLabel(p.role).toLowerCase().includes(q) ||
          'personal'.includes(q)
        );
      })
      .map((participant) => ({kind: 'user', participant}));

    return [...matchedDepts, ...matchedUsers];
  }, [mentionTrigger, departmentMentions, channelParticipants]);

  useEffect(() => {
    setMentionHighlightIdx(0);
  }, [mentionTrigger?.query]);

  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);

  const {data: messagesData, isLoading: loadingMessages} = useQuery({
    queryKey: ['messages', activeChannel?.slug, selectedCitizenId, user?.id],
    enabled: Boolean(user && activeChannel),
    networkMode: 'always', // shows cached and queued messages when offline
    initialData: () =>
      readCachedMessagesPayload(user?.id, activeChannel?.slug, selectedCitizenId),
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      if (!user || !activeChannel) {
        return {
          channel: activeChannel,
          messages: [] as ChatMessage[],
          pinnedMessages: [] as ChatMessage[],
          pagination: {hasMore: false, nextBeforeId: null as number | null, limit: 60},
        };
      }
      const targetCitizenFilter =
        user.role === 'citizen' ? user.id : selectedCitizenId;

      let fetched: ChatMessage[] = [];
      let pinnedMessagesFromServer: ChatMessage[] = [];
      let paginationMeta: {hasMore: boolean; nextBeforeId: number | null; limit: number} = {
        hasMore: false,
        nextBeforeId: null,
        limit: 60,
      };
      try {
        const res = await api.getMessages(activeChannel.slug, selectedCitizenId, {limit: 60});
        fetched = res.messages;
        pinnedMessagesFromServer = res.pinnedMessages || [];
        if (res.pagination) {
          paginationMeta = res.pagination;
        }
        await cacheChannelMessages(
          user.id,
          activeChannel.slug,
          targetCitizenFilter,
          fetched,
          pinnedMessagesFromServer,
          paginationMeta,
        );
        writeCachedMessagesPayload(user.id, activeChannel.slug, selectedCitizenId, {
          channel: activeChannel,
          messages: fetched,
          pinnedMessages: pinnedMessagesFromServer,
          pagination: paginationMeta,
        });
      } catch (err) {
        const apiCode = (err as {code?: string} | null)?.code;
        if (
          apiCode === 'INQUIRY_UNASSIGNED' ||
          apiCode === 'INQUIRY_ASSIGNED_OTHER' ||
          apiCode === 'INQUIRY_REQUIRED'
        ) {
          return {
            channel: activeChannel,
            messages: [] as ChatMessage[],
            pinnedMessages: [] as ChatMessage[],
            pagination: {hasMore: false, nextBeforeId: null as number | null, limit: 60},
          };
        }
        const snap = await getCachedChannelMessageSnapshot(
          user.id,
          activeChannel.slug,
          targetCitizenFilter,
        );
        if (snap.messages.length > 0) {
          fetched = snap.messages;
          pinnedMessagesFromServer = snap.pinnedMessages;
          if (snap.pagination) {
            paginationMeta = snap.pagination;
          }
        } else {
          const fallback = readCachedMessagesPayload(
            user.id,
            activeChannel.slug,
            selectedCitizenId,
          );
          if (fallback) {
            fetched = fallback.messages;
            pinnedMessagesFromServer = fallback.pinnedMessages || [];
            if (fallback.pagination) {
              paginationMeta = fallback.pagination;
            }
          }
        }
      }

      const outbox = await getOutboxMessages(user.id);
      const pendingForChannel: ChatMessage[] = outbox
        .filter(
          (item) =>
            item.channelSlug === activeChannel.slug &&
            (selectedCitizenId === null || item.citizenId === selectedCitizenId) &&
            !fetched.some((m) => m.clientTempId === item.clientTempId),
        )
        .map((item, idx) => {
          const rawFiles =
            item.files && item.files.length > 0
              ? item.files
              : item.fileName
                ? [
                    {
                      blob: item.fileBlob as Blob,
                      name: item.fileName,
                      type: item.fileType || '',
                    },
                  ]
                : [];
          const mappedAttachments: MessageAttachment[] = rawFiles.map((f) => ({
            url: '',
            name: f.name,
            type: f.type.startsWith('image/')
              ? 'image'
              : f.type.startsWith('video/')
                ? 'video'
                : f.type.startsWith('audio/')
                  ? 'audio'
                  : 'document',
            size: f.blob?.size || 0,
            mimeType: f.type || undefined,
          }));

          return {
            id: -(idx + 1),
            channelId: item.channelId,
            channelSlug: item.channelSlug,
            senderId: item.senderId,
            senderName: item.senderName,
            senderRole: item.senderRole,
            senderAvatarColor: item.senderAvatarColor,
            senderAvatarUrl: item.senderAvatarUrl || null,
            sendAsDepartment: item.sendAsDepartment,
            senderDepartmentId: item.senderDepartmentId ?? null,
            senderDepartmentName: item.senderDepartmentName ?? null,
            senderDepartmentShortCode: item.senderDepartmentShortCode ?? null,
            senderDepartmentLogoUrl: item.senderDepartmentLogoUrl ?? null,
            senderDepartmentAccentColor: item.senderDepartmentAccentColor ?? null,
            recipientId: item.recipientId ?? null,
            citizenId: item.citizenId,
            replyToMessageId: item.replyToMessageId ?? null,
            replyTo: item.replyToPreview ?? null,
            content: item.content,
            attachmentUrl: null,
            attachmentName: mappedAttachments[0]?.name || item.fileName || null,
            attachmentType: mappedAttachments[0]?.type || null,
            attachmentSize: mappedAttachments[0]?.size || item.fileBlob?.size || null,
            attachments: mappedAttachments,
            clientTempId: item.clientTempId,
            status: 'open',
            createdAt: item.createdAt,
            reactions: [],
            pendingOffline: true,
          };
        });

      return {
        channel: activeChannel,
        messages: [...fetched, ...pendingForChannel],
        pinnedMessages: pinnedMessagesFromServer,
        pagination: paginationMeta,
      };
    },
  });

  // Keep synchronous PWA message cache current after live WebSocket updates, edits, pins, or deletions.
  useEffect(() => {
    if (!user || !activeChannel || !messagesData || loadingMessages) return;
    const persistedMessages = messagesData.messages.filter(
      (m) => !m.pendingOffline && m.id > 0,
    );
    writeCachedMessagesPayload(user.id, activeChannel.slug, selectedCitizenId, {
      channel: messagesData.channel || activeChannel,
      messages: persistedMessages,
      pinnedMessages: messagesData.pinnedMessages,
      pagination: messagesData.pagination,
    });
  }, [user, activeChannel, selectedCitizenId, messagesData, loadingMessages]);

  const allMessages = messagesData?.messages || [];
  const hasMoreMessages = Boolean(messagesData?.pagination?.hasMore);
  const nextBeforeId = messagesData?.pagination?.nextBeforeId ?? null;

  const loadOlderMessages = async () => {
    if (!user || !activeChannel || !hasMoreMessages || !nextBeforeId || loadingOlderMessages) {
      return;
    }
    const targetSlug = activeChannel.slug;
    const targetCitizen = selectedCitizenId;
    const keySnapshot = conversationKeyRef.current;
    const feed = feedRef.current;
    const prevScrollHeight = feed?.scrollHeight || 0;
    const prevScrollTop = feed?.scrollTop || 0;

    setLoadingOlderMessages(true);
    try {
      const res = await api.getMessages(targetSlug, targetCitizen, {
        before: nextBeforeId,
        limit: 60,
      });
      if (conversationKeyRef.current !== keySnapshot) return;

      queryClient.setQueryData<{
        channel: unknown;
        messages: ChatMessage[];
        pinnedMessages?: ChatMessage[];
        pagination?: {hasMore: boolean; nextBeforeId: number | null; limit: number};
      }>(['messages', targetSlug, targetCitizen, user.id], (old) => {
        if (!old) return old;
        const existingIds = new Set(old.messages.map((m) => m.id));
        const olderUnique = res.messages.filter((m) => !existingIds.has(m.id));
        return {
          ...old,
          messages: [...olderUnique, ...old.messages],
          pagination: res.pagination || {
            hasMore: false,
            nextBeforeId: null,
            limit: 60,
          },
        };
      });

      window.requestAnimationFrame(() => {
        const el = feedRef.current;
        if (!el) return;
        const delta = el.scrollHeight - prevScrollHeight;
        if (delta > 0) {
          el.scrollTop = prevScrollTop + delta;
        }
      });
    } catch {
      toast.error('Unable to load earlier messages right now.');
    } finally {
      setLoadingOlderMessages(false);
    }
  };

  const pinnedMessages = useMemo(() => {
    const byId = new Map<number, ChatMessage>();
    for (const pm of messagesData?.pinnedMessages || []) {
      byId.set(pm.id, pm);
    }
    for (const m of allMessages) {
      if (m.isPinned) {
        byId.set(m.id, m);
      } else {
        byId.delete(m.id);
      }
    }
    return Array.from(byId.values()).sort((a, b) =>
      (b.pinnedAt || b.createdAt).localeCompare(a.pinnedAt || a.createdAt),
    );
  }, [allMessages, messagesData?.pinnedMessages]);

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allMessages;
    return allMessages.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q) ||
        (m.senderDepartmentName && m.senderDepartmentName.toLowerCase().includes(q)) ||
        (m.senderDepartmentShortCode && m.senderDepartmentShortCode.toLowerCase().includes(q)) ||
        (m.citizenName && m.citizenName.toLowerCase().includes(q)) ||
        (m.attachmentName && m.attachmentName.toLowerCase().includes(q)) ||
        (m.poll &&
          (m.poll.question.toLowerCase().includes(q) ||
            m.poll.options.some((opt) => opt.label.toLowerCase().includes(q)))),
    );
  }, [allMessages, searchQuery]);

  // Discord-style rows: a date divider when the day changes, and consecutive messages from the
  // same sender identity within five minutes collapse under one name and avatar.
  const messageRows = useMemo(
    () =>
      filteredMessages.map((msg, i) => {
        const prev = filteredMessages[i - 1];
        const newDay = !prev || dayKey(prev.createdAt) !== dayKey(msg.createdAt);
        const prevAsDept = Boolean(prev?.sendAsDepartment);
        const curAsDept = Boolean(msg.sendAsDepartment);
        const sameIdentity =
          Boolean(prev) &&
          prevAsDept === curAsDept &&
          (curAsDept
            ? prev!.senderDepartmentId === msg.senderDepartmentId
            : prev!.senderId === msg.senderId);
        const grouped =
          sameIdentity &&
          !newDay &&
          (prev!.citizenId ?? null) === (msg.citizenId ?? null) &&
          !msg.replyTo &&
          Math.abs(new Date(msg.createdAt).getTime() - new Date(prev!.createdAt).getTime()) <
            5 * 60 * 1000;
        return {msg, newDay, grouped};
      }),
    [filteredMessages],
  );

  const lastMessage = allMessages[allMessages.length - 1];
  const lastMessageKey = lastMessage?.clientTempId || lastMessage?.id;
  const scrollStorageKey = feedScrollStorageKey(user?.id, activeChannel?.slug, selectedCitizenId);
  scrollStorageKeyRef.current = scrollStorageKey;

  const computeCurrentScrollSnapshot = useCallback((): SavedFeedScrollState | null => {
    const feed = feedRef.current;
    if (!feed) return null;
    const distanceFromBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight;
    const atBottom = distanceFromBottom < 96;
    if (atBottom) {
      return {
        atBottom: true,
        anchorMsgId: null,
        offsetTop: 0,
        updatedAt: Date.now(),
      };
    }

    const feedRect = feed.getBoundingClientRect();
    const nodes = feed.querySelectorAll<HTMLElement>('[data-msg-id]');
    let anchorMsgId: number | null = null;
    let offsetTop = 0;
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      const rect = node.getBoundingClientRect();
      if (rect.bottom > feedRect.top + 12) {
        const idAttr = Number(node.dataset.msgId);
        if (Number.isFinite(idAttr) && idAttr > 0) {
          anchorMsgId = idAttr;
          offsetTop = Math.round(rect.top - feedRect.top);
          break;
        }
      }
    }
    return {
      atBottom: false,
      anchorMsgId,
      offsetTop,
      updatedAt: Date.now(),
    };
  }, []);

  const persistCurrentScroll = useCallback(
    (immediate = false, targetKey?: string | null) => {
      if (
        restoringScrollRef.current ||
        loadingMessages ||
        restoredConvKeyRef.current !== conversationKeyRef.current
      ) {
        return;
      }
      const key = targetKey ?? scrollStorageKeyRef.current;
      if (!key) return;

      const writeNow = () => {
        const snap = computeCurrentScrollSnapshot();
        if (snap) writeSavedFeedScroll(key, snap);
      };

      if (immediate) {
        if (scrollSaveTimerRef.current !== null) {
          window.clearTimeout(scrollSaveTimerRef.current);
          scrollSaveTimerRef.current = null;
        }
        writeNow();
        return;
      }

      if (scrollSaveTimerRef.current !== null) {
        window.clearTimeout(scrollSaveTimerRef.current);
      }
      scrollSaveTimerRef.current = window.setTimeout(() => {
        scrollSaveTimerRef.current = null;
        writeNow();
      }, 120);
    },
    [computeCurrentScrollSnapshot, loadingMessages],
  );

  const handleFeedScroll = useCallback(() => {
    const el = feedRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 96;
    stickToBottomRef.current = nearBottom;
    setShowJumpToBottom(!nearBottom && el.scrollHeight > el.clientHeight + 48);
    if (nearBottom) {
      setUnreadWhileScrolled(0);
      setRestoredFromLastScroll(false);
    }
    persistCurrentScroll(false);
  }, [persistCurrentScroll]);

  const jumpToBottom = useCallback(() => {
    const feed = feedRef.current;
    if (!feed) return;
    stickToBottomRef.current = true;
    restoringScrollRef.current = false;
    setShowJumpToBottom(false);
    setUnreadWhileScrolled(0);
    setRestoredFromLastScroll(false);
    feed.scrollTo({top: feed.scrollHeight, behavior: prefersReducedMotion ? 'auto' : 'smooth'});
    writeSavedFeedScroll(scrollStorageKeyRef.current, {
      atBottom: true,
      anchorMsgId: null,
      offsetTop: 0,
      updatedAt: Date.now(),
    });
  }, [prefersReducedMotion]);

  // Flush saved scroll position immediately on page refresh/unload.
  useEffect(() => {
    const keySnapshot = scrollStorageKey;
    const onUnload = () => persistCurrentScroll(true, keySnapshot);
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('beforeunload', onUnload);
      if (scrollSaveTimerRef.current !== null) {
        window.clearTimeout(scrollSaveTimerRef.current);
        scrollSaveTimerRef.current = null;
      }
    };
  }, [scrollStorageKey, persistCurrentScroll]);

  // Reset per-conversation transient markers when switching rooms or threads.
  useEffect(() => {
    restoredConvKeyRef.current = null;
    restoringScrollRef.current = false;
    prevLastMessageKeyRef.current = undefined;
    stickToBottomRef.current = true;
    setShowJumpToBottom(false);
    setRestoredFromLastScroll(false);
    setUnreadWhileScrolled(0);
  }, [conversationKey]);

  // Restore last known scroll position (or snap cleanly to latest bottom message) once feed messages render.
  useLayoutEffect(() => {
    if (!user || !activeChannel || activeChannel.slug !== routeSlug) return;
    if (loadingMessages || !messagesData) return;
    if (restoredConvKeyRef.current === conversationKey) return;
    const feed = feedRef.current;
    if (!feed) return;

    restoredConvKeyRef.current = conversationKey;
    prevLastMessageKeyRef.current = lastMessageKey;

    if (/^#msg-\d+$/.test(window.location.hash)) {
      return;
    }

    const saved = readSavedFeedScroll(scrollStorageKey);
    const anchorEl =
      saved && !saved.atBottom && saved.anchorMsgId !== null
        ? document.getElementById(`msg-${saved.anchorMsgId}`)
        : null;

    restoringScrollRef.current = true;
    let cancelled = false;

    const applyTargetPosition = () => {
      if (cancelled) return;
      const el = feedRef.current;
      if (!el) return;
      if (anchorEl && el.contains(anchorEl) && saved) {
        stickToBottomRef.current = false;
        const feedRect = el.getBoundingClientRect();
        const anchorRect = anchorEl.getBoundingClientRect();
        const nextTop = el.scrollTop + (anchorRect.top - feedRect.top - saved.offsetTop);
        el.scrollTop = Math.max(0, nextTop);
        const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
        setShowJumpToBottom(dist >= 96 && el.scrollHeight > el.clientHeight + 48);
        setRestoredFromLastScroll(dist >= 96);
      } else {
        stickToBottomRef.current = true;
        el.scrollTop = el.scrollHeight;
        setShowJumpToBottom(false);
        setRestoredFromLastScroll(false);
      }
    };

    applyTargetPosition();

    if (anchorEl && saved && !saved.atBottom && saved.anchorMsgId !== null) {
      const targetHighlightId = saved.anchorMsgId;
      setHighlightedMsgId(targetHighlightId);
      window.setTimeout(
        () => setHighlightedMsgId((cur) => (cur === targetHighlightId ? null : cur)),
        1800,
      );
    }

    // Re-apply across late layout shifts (loaded images, media embeds, link previews) until user interacts.
    const cancelLock = () => {
      if (cancelled) return;
      cancelled = true;
      restoringScrollRef.current = false;
    };

    feed.addEventListener('wheel', cancelLock, {passive: true, once: true});
    feed.addEventListener('touchstart', cancelLock, {passive: true, once: true});
    feed.addEventListener('pointerdown', cancelLock, {passive: true, once: true});

    const raf1 = window.requestAnimationFrame(() => {
      applyTargetPosition();
      window.requestAnimationFrame(applyTargetPosition);
    });

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            applyTargetPosition();
          })
        : null;
    if (observer) {
      observer.observe(feed);
      if (feedContentRef.current) {
        observer.observe(feedContentRef.current);
      }
    }

    const settleTimer = window.setTimeout(() => {
      cancelLock();
      observer?.disconnect();
    }, 1500);

    return () => {
      cancelled = true;
      restoringScrollRef.current = false;
      window.cancelAnimationFrame(raf1);
      window.clearTimeout(settleTimer);
      observer?.disconnect();
      feed.removeEventListener('wheel', cancelLock);
      feed.removeEventListener('touchstart', cancelLock);
      feed.removeEventListener('pointerdown', cancelLock);
    };
  }, [
    user,
    activeChannel,
    routeSlug,
    loadingMessages,
    messagesData,
    conversationKey,
    scrollStorageKey,
    lastMessageKey,
  ]);

  // Follow new live messages when already at bottom (or when sending a message), and count unread when scrolled up.
  useEffect(() => {
    const feed = feedRef.current;
    if (!feed || loadingMessages || restoredConvKeyRef.current !== conversationKey) {
      return;
    }

    const lastChanged = prevLastMessageKeyRef.current !== lastMessageKey;
    prevLastMessageKeyRef.current = lastMessageKey;
    if (!lastChanged && !uploadingMessage) return;

    if (
      stickToBottomRef.current ||
      lastMessage?.senderId === user?.id ||
      Boolean(uploadingMessage)
    ) {
      stickToBottomRef.current = true;
      setShowJumpToBottom(false);
      setUnreadWhileScrolled(0);
      setRestoredFromLastScroll(false);
      feed.scrollTo({top: feed.scrollHeight, behavior: prefersReducedMotion ? 'auto' : 'smooth'});
      writeSavedFeedScroll(scrollStorageKey, {
        atBottom: true,
        anchorMsgId: null,
        offsetTop: 0,
        updatedAt: Date.now(),
      });
    } else if (lastChanged && lastMessage && lastMessage.senderRole !== 'system') {
      setUnreadWhileScrolled((c) => c + 1);
      setShowJumpToBottom(true);
    }
  }, [
    lastMessageKey,
    loadingMessages,
    conversationKey,
    uploadingMessage?.clientTempId,
    lastMessage?.senderId,
    lastMessage?.senderRole,
    user?.id,
    scrollStorageKey,
    prefersReducedMotion,
  ]);

  // Open a copied message link: scroll to and flash the message once the feed has loaded.
  useEffect(() => {
    if (loadingMessages || allMessages.length === 0) return;
    const match = /^#msg-(\d+)$/.exec(window.location.hash);
    if (!match) return;
    const marker = `${routeSlug}${window.location.hash}`;
    if (handledHashRef.current === marker) return;
    handledHashRef.current = marker;
    const id = Number(match[1]);
    window.setTimeout(() => {
      document.getElementById(`msg-${id}`)?.scrollIntoView({behavior: 'smooth', block: 'center'});
      setHighlightedMsgId(id);
      window.setTimeout(() => setHighlightedMsgId((cur) => (cur === id ? null : cur)), 1800);
    }, 150);
  }, [loadingMessages, allMessages.length, routeSlug]);

  // Grow the composer with its text.
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    // An empty box stays one line; a long placeholder must not stretch it.
    el.style.height = '';
    if (draft) el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [draft]);

  const selectedInquiry = inquiries.find((i) => i.citizenId === selectedCitizenId);

  useEffect(() => {
    setInternalNotesDraft(selectedInquiry?.internalNotes || '');
  }, [selectedInquiry?.citizenId, selectedInquiry?.internalNotes]);

  useEffect(() => {
    setRevealClientContact(false);
    setVerificationPreview(null);
  }, [selectedInquiry?.citizenId]);

  const transferDestinations = useMemo(
    () =>
      channels.filter(
        (c) =>
          !c.isGeneral &&
          c.roomType !== 'custom' &&
          !c.isBlocked &&
          activeChannel &&
          c.id !== activeChannel.id,
      ),
    [channels, activeChannel],
  );

  const liveRulesDrawerChannel = useMemo(
    () =>
      rulesDrawerChannel
        ? channels.find((c) => c.id === rulesDrawerChannel.id) || rulesDrawerChannel
        : null,
    [rulesDrawerChannel, channels],
  );

  useEffect(() => {
    const shareEventId = channelSearch.shareEvent;
    if (!user || !shareEventId || allEvents.length === 0) return;
    const ev = allEvents.find((item) => item.id === shareEventId);
    if (ev && !ev.isCancelled && !isReadOnlyManager && !isDeptBlocked) {
      const lines = [
        `Upcoming Event: ${ev.title} (${ev.category})`,
        `Date: ${ev.eventDate} · ${formatEventTimeWindow(ev)}`,
        ev.location ? `Venue: ${ev.location}` : '',
        ev.summary ? ev.summary : '',
        ev.requirements ? `What to bring: ${ev.requirements}` : '',
      ].filter(Boolean);
      setDraft(lines.join('\n'));
      window.setTimeout(() => {
        composerRef.current?.focus();
      }, 60);
    }
    void navigate({
      to: '/channels/$channelId',
      params: {channelId: routeSlug},
      search: {},
      replace: true,
    });
  }, [
    user,
    channelSearch.shareEvent,
    allEvents,
    isReadOnlyManager,
    isDeptBlocked,
    routeSlug,
    navigate,
    setDraft,
  ]);

  // Consume external media/text forwarded from /share-target once the target room/thread is active.
  useEffect(() => {
    if (!user || !activeChannel || channelSearch.shared !== '1') return;
    if (
      canManageInquiries &&
      typeof channelSearch.citizenId === 'number' &&
      selectedCitizenId !== channelSearch.citizenId
    ) {
      return;
    }

    let cancelled = false;
    void getLatestSharedTargetPayload().then((payload) => {
      if (cancelled) return;
      void clearSharedTargetPayload();
      if (payload && !isReadOnlyManager && !isDeptBlocked) {
        const textParts = Array.from(
          new Set(
            [payload.title, payload.text, payload.url]
              .map((part) => part.trim())
              .filter(Boolean),
          ),
        );
        if (textParts.length > 0) {
          setDraft(textParts.join('\n'));
        }
        if (payload.files.length > 0) {
          const files = payload.files.map(
            (entry) =>
              new File([entry.blob], entry.name, {
                type: entry.type || entry.blob.type || 'application/octet-stream',
              }),
          );
          addPendingFiles(files);
        }
        window.setTimeout(() => {
          composerRef.current?.focus();
        }, 60);
      } else if (payload && (isReadOnlyManager || isDeptBlocked)) {
        toast.warning('Shared media could not be attached because this channel is read-only or paused.');
      }
      void navigate({
        to: '/channels/$channelId',
        params: {channelId: routeSlug},
        search: {},
        replace: true,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    user,
    activeChannel,
    channelSearch.shared,
    channelSearch.citizenId,
    canManageInquiries,
    selectedCitizenId,
    isReadOnlyManager,
    isDeptBlocked,
    routeSlug,
    navigate,
    setDraft,
  ]);

  useConsumeFaceCaptureResults(['chat_inquiry'], (capture) => {
    if (capture.purpose !== 'chat_inquiry' || capture.status !== 'completed') return;
    void Promise.all([
      refreshUser(),
      queryClient.invalidateQueries({queryKey: ['face-verifications']}),
      queryClient.invalidateQueries({queryKey: ['my-face-verifications']}),
      queryClient.invalidateQueries({queryKey: ['inquiries']}),
      queryClient.invalidateQueries({queryKey: ['messages']}),
      queryClient.invalidateQueries({queryKey: ['channels']}),
    ]);
    if (capture.verification.status === 'verified') {
      toast.success(capture.verification.summary || 'Identity matched and verified.');
    } else if (capture.verification.status === 'mismatch') {
      toast.error(
        capture.verification.summary || 'Live capture did not match enrolled portrait.',
      );
    } else {
      toast.info(
        capture.verification.summary || 'Live capture sent to desk officers for confirmation.',
      );
    }
  });

  useEffect(() => {
    setDataAccessModalOpen(false);
    setRevealClientContact(false);
  }, [selectedCitizenId, activeChannel?.slug]);

  const selectedHasUnlockedPiiAccess = Boolean(
    selectedInquiry?.citizenDataAccess?.mode === 'admin_full' ||
      selectedInquiry?.citizenDataAccess?.hasContactAccess ||
      selectedInquiry?.citizenDataAccess?.hasNationalIdAccess,
  );
  useEffect(() => {
    if (!selectedHasUnlockedPiiAccess) {
      setRevealClientContact(false);
    }
  }, [selectedHasUnlockedPiiAccess]);

  useEffect(() => {
    if (!dataAccessModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !requestingDataAccess) {
        setDataAccessModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dataAccessModalOpen, requestingDataAccess]);

  const roomLongPress = useTouchLongPress<CachedChannel>(({x, y, item}) => {
    setContextMenu(null);
    setWorkspaceContextMenu(null);
    setDmMenu(null);
    setInquiryMenu(null);
    setQueueFilterMenu(null);
    setDeptMenu({x, y, dept: item});
  });

  const dmLongPress = useTouchLongPress<DirectConversation>(({x, y, item}) => {
    setContextMenu(null);
    setWorkspaceContextMenu(null);
    setDeptMenu(null);
    setInquiryMenu(null);
    setQueueFilterMenu(null);
    setDmMenu({x, y, conv: item});
  });

  const inquiryLongPress = useTouchLongPress<InquirySummary>(({x, y, item}) => {
    setContextMenu(null);
    setWorkspaceContextMenu(null);
    setDeptMenu(null);
    setDmMenu(null);
    setQueueFilterMenu(null);
    setInquiryMenu({x, y, inquiry: item});
  });

  const mainSwipe = useHorizontalSwipe({
    enabled:
      !mobileDrawerOpen &&
      !mobileRightDrawerOpen &&
      !rulesDrawerChannel &&
      !lightboxImage &&
      !contextMenu &&
      !deptMenu &&
      !dmMenu &&
      !workspaceContextMenu &&
      !inquiryMenu,
    allowRight: true,
    allowLeft: Boolean(activeChannel),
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

  const inquiryFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (clientStatusFilter !== 'all') {
      parts.push(clientStatusFilter === 'open' ? 'Open' : 'Resolved');
    }
    if (clientAssignFilter === 'mine') parts.push('Mine');
    else if (clientAssignFilter === 'unassigned') parts.push('Unassigned');
    else if (clientAssignFilter === 'priority') parts.push('Urgent/High');
    if (clientLaneFilter !== 'all') {
      parts.push(QUEUE_LANE_LABELS[clientLaneFilter]);
    }
    return parts.length > 0 ? parts.join(' · ') : 'All queue';
  }, [clientAssignFilter, clientLaneFilter, clientStatusFilter]);

  const openInquiriesCount = useMemo(
    () => inquiries.filter((i) => i.status !== 'resolved').length,
    [inquiries],
  );

  if (isAuthLoading || !user) return null;

  const typingInChannel = typingUsers.filter(
    (t) => activeChannel && t.channelId === activeChannel.id && t.userId !== user.id,
  );

  const activeTyping = typingInChannel.filter(
    (t) =>
      activeChannel &&
      (activeChannel.isGeneral ||
        activeChannel.roomType === 'custom' ||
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
  const departmentChannels = channels.filter((c) => !c.isGeneral && c.roomType !== 'custom');
  const customChatrooms = channels.filter((c) => c.roomType === 'custom');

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

  const openEventsHub = (eventId: number | null = null) => {
    setMobileDrawerOpen(false);
    if (eventId) {
      void navigate({
        to: '/events/$eventId',
        params: {eventId: String(eventId)},
        search: activeChannel?.slug ? {returnTo: activeChannel.slug} : {},
      });
      return;
    }
    void navigate({
      to: '/events',
      search: activeChannel?.slug ? {returnTo: activeChannel.slug} : {},
    });
  };

  const handleToggleEventRsvp = async (ev: CentreEvent) => {
    if (!isOnline || rsvpBusyId === ev.id) return;
    setRsvpBusyId(ev.id);
    try {
      const res = await api.toggleEventRsvp(ev.id);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['events']}),
        queryClient.invalidateQueries({queryKey: ['admin-events']}),
      ]);
      if (res.isRsvped) {
        toast.success('RSVP confirmed. You’ll receive a push reminder 3 hours before it starts.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update your RSVP right now.');
    } finally {
      setRsvpBusyId(null);
    }
  };

  const matchEventFromMessage = (content: string): CentreEvent | null => {
    if (!content || allEvents.length === 0) return null;
    const lines = content.split('\n');
    for (const line of lines) {
      const match = /^Upcoming Event:\s*(.+)$/i.exec(line.trim());
      if (!match) continue;
      const rawHeader = match[1].trim();
      const found = allEvents.find((ev) => {
        const expectedPrefix = `${ev.title} (${ev.category})`;
        return (
          rawHeader.toLowerCase() === expectedPrefix.toLowerCase() ||
          rawHeader.toLowerCase() === ev.title.toLowerCase() ||
          rawHeader.toLowerCase().startsWith(`${ev.title.toLowerCase()} (`)
        );
      });
      if (found) return found;
    }
    return null;
  };

  const extractCustomTextFromEventMessage = (content: string, ev: CentreEvent): string => {
    const summaryNormalized = (ev.summary || '').trim();
    const lines = content.split('\n');
    const kept: string[] = [];
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (/^Upcoming Event:/i.test(line)) continue;
      if (/^Date:/i.test(line)) continue;
      if (/^Venue:/i.test(line)) continue;
      if (/^What to bring:/i.test(line)) continue;
      if (summaryNormalized && summaryNormalized.split('\n').some((s) => s.trim() === line)) {
        continue;
      }
      kept.push(rawLine);
    }
    return kept.join('\n').trim();
  };

  const handleToggleVoiceRecord = async () => {
    if (recording) {
      discardRecordingRef.current = false;
      clearRecordTimer();
      setRecording(false);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      return;
    }
    if (recordStartingRef.current) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      const msg = 'Voice recording is not supported in this browser.';
      setSendError(msg);
      toast.error(msg);
      return;
    }
    const usedBytes = attachedFilesRef.current.reduce((s, a) => s + a.file.size, 0);
    if (attachedFilesRef.current.length >= MAX_MESSAGE_MEDIA_COUNT) {
      const msg = `Remove an attachment before adding a voice note (max ${MAX_MESSAGE_MEDIA_COUNT} files).`;
      setSendError(msg);
      toast.warning(msg);
      return;
    }
    if (usedBytes >= maxMessageMediaBytes - 1024) {
      const msg = `Not enough space under the ${maxMessageMediaMb} MB limit for a voice note.`;
      setSendError(msg);
      toast.warning(msg);
      return;
    }

    recordStartingRef.current = true;
    const startedIn = conversationKeyRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      if (conversationKeyRef.current !== startedIn) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4',
        'audio/ogg',
      ];
      const chosenMime =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? preferredTypes.find((t) => MediaRecorder.isTypeSupported(t))
          : undefined;
      const recorder = chosenMime
        ? new MediaRecorder(stream, {mimeType: chosenMime})
        : new MediaRecorder(stream);
      audioChunksRef.current = [];
      discardRecordingRef.current = false;
      recordStartedAtRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onerror = () => {
        stream.getTracks().forEach((t) => t.stop());
        clearRecordTimer();
        mediaRecorderRef.current = null;
        audioChunksRef.current = [];
        setRecording(false);
        setRecordingSeconds(0);
        const msg = 'Recording failed while capturing audio.';
        setSendError(msg);
        toast.error(msg);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        clearRecordTimer();
        mediaRecorderRef.current = null;
        setRecording(false);

        const elapsedSec = Math.max(1, Math.round((Date.now() - recordStartedAtRef.current) / 1000));
        setRecordingSeconds(0);

        if (discardRecordingRef.current || conversationKeyRef.current !== startedIn) {
          audioChunksRef.current = [];
          discardRecordingRef.current = false;
          return;
        }

        const rawMime = recorder.mimeType || chosenMime || 'audio/webm';
        const baseMime = rawMime.split(';')[0].trim() || 'audio/webm';
        const ext = baseMime.includes('mp4') ? 'm4a' : baseMime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(audioChunksRef.current, {type: baseMime});
        audioChunksRef.current = [];

        if (blob.size < 100) {
          toast.warning('No audio was captured. Check your microphone and try again.');
          return;
        }

        const fileName = `voice-note-${Date.now()}.${ext}`;
        const file = new File([blob], fileName, {type: baseMime});
        addPendingFiles([file], {[fileName]: elapsedSec});
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      setRecordingSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      const msg =
        name === 'NotFoundError' || name === 'DevicesNotFoundError'
          ? 'No microphone was detected on this device.'
          : name === 'NotReadableError'
            ? 'Microphone is busy in another application.'
            : 'Microphone permission is needed to record voice notes.';
      setSendError(msg);
      toast.error(msg);
    } finally {
      recordStartingRef.current = false;
    }
  };

  const detectMentionTrigger = (text: string, caretIndex: number | null) => {
    const slash = detectSlashTrigger(text, caretIndex);
    if (slash) {
      setSlashTrigger(slash);
      setMentionTrigger(null);
      return;
    }
    setSlashTrigger(null);

    if (isDepartmentRoom) {
      setMentionTrigger(null);
      return;
    }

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

  const handleSelectMention = (option: MentionOption) => {
    const insertText =
      option.kind === 'department'
        ? `@${option.dept.shortCode} `
        : `@${option.participant.name} `;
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
    setMentionTrigger(null);

    if (option.kind === 'user') {
      // Personal mention targets ONLY that user's personal account, never the department.
      setSelectedRecipient(option.participant);
      if (
        canManageInquiries &&
        selectedCitizenId === null &&
        option.participant.role === 'citizen'
      ) {
        setSelectedCitizenId(option.participant.id);
      }
    } else {
      // Department mention targets the department identity, not an individual user account.
      setSelectedRecipient(null);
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

  const canMessagePeerRole = (_peerRole?: string | null) => Boolean(citizenToCitizenDmEnabled);

  const handleReplyPrivately = async (msg: ChatMessage) => {
    if (!user || isReadOnlyManager || msg.senderId === user.id || msg.senderId <= 0) return;
    if (!canMessagePeerRole(msg.senderRole)) {
      toast.warning(
        'Private direct messages are currently disabled by the centre administrator.',
      );
      return;
    }
    if (!isOnline) {
      toast.warning('Reconnect to the internet to reply privately.');
      return;
    }
    try {
      const res = await api.openDirectConversation(msg.senderId);
      const roomName = activeChannel
        ? activeChannel.isGeneral
          ? '#general'
          : activeChannel.name
        : 'Chatroom';
      const roomSlug = activeChannel?.slug || msg.channelSlug || 'general';
      const senderDept = msg.sendAsDepartment && msg.senderDepartmentName
        ? msg.senderDepartmentName
        : msg.senderName;
      const previewContent =
        msg.content?.trim() ||
        (msg.poll
          ? `Poll: ${msg.poll.question}`
          : attachmentSummaryLabel(
              msg.attachmentType,
              msg.attachmentName,
              msg.attachments?.length,
            ));
      saveQuotedRoomDraft(res.conversation.id, {
        roomMessageId: msg.id,
        roomSlug,
        roomName,
        senderName: senderDept,
        content: previewContent.slice(0, 500),
      });
      await queryClient.invalidateQueries({queryKey: ['dm-conversations']});
      setMobileDrawerOpen(false);
      void navigate({
        to: '/dm/$conversationId',
        params: {conversationId: String(res.conversation.id)},
        search: {quoteMsgId: msg.id},
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to start private reply.');
    }
  };

  const handleStartPrivateChat = async (peerUserId: number, peerRole?: string | null) => {
    if (!user || isReadOnlyManager || peerUserId === user.id || peerUserId <= 0) return;
    if (!canMessagePeerRole(peerRole)) {
      toast.warning(
        'Private direct messages are currently disabled by the centre administrator.',
      );
      return;
    }
    if (!isOnline) {
      toast.warning('Reconnect to the internet to start a private chat.');
      return;
    }
    try {
      const res = await api.openDirectConversation(peerUserId);
      await queryClient.invalidateQueries({queryKey: ['dm-conversations']});
      setMobileDrawerOpen(false);
      setMobileRightDrawerOpen(false);
      void navigate({
        to: '/dm/$conversationId',
        params: {conversationId: String(res.conversation.id)},
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to start private chat.');
    }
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

  const copyToClipboard = async (text: string, _done?: string): Promise<boolean> => {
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
    // Links back into Huduma Hub stay in the app.
    if (parsed.origin === window.location.origin) {
      if (parsed.pathname.startsWith('/channels/')) {
        const slug = decodeURIComponent(parsed.pathname.split('/')[2] || '');
        const msgMatch = /^#msg-(\d+)$/.exec(parsed.hash);
        if (slug && slug === routeSlug && msgMatch) {
          scrollToMessage(Number(msgMatch[1]));
          return;
        }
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
        // Remembering the site is a convenience only.
      }
    }
    openExternal(pendingLink);
    setPendingLink(null);
  };

  const openMessageMenu = (e: React.MouseEvent<HTMLElement>, msg: ChatMessage) => {
    if (e.shiftKey) return; // Shift + right-click keeps the browser's own menu
    const target = e.target as HTMLElement;
    if (target.closest('audio, video, input, textarea')) return;
    e.preventDefault();
    const sel = window.getSelection();
    const selected =
      sel && sel.anchorNode && e.currentTarget.contains(sel.anchorNode) ? sel.toString().trim() : '';
    setReactionTargetMsgId(null);
    setActionsMsgId(null);
    setDeptMenu(null);
    setDmMenu(null);
    setWorkspaceContextMenu(null);
    setQueueFilterMenu(null);
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      msg,
      linkUrl: target.closest<HTMLElement>('[data-link-url]')?.dataset.linkUrl,
      selection: selected || undefined,
    });
  };

  const startLongPress = (e: React.TouchEvent<HTMLElement>, msg: ChatMessage) => {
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
    const canInteract = !isReadOnlyManager && !isDeptBlocked && real;
    const items: MenuEntry[] = [];

    if (linkUrl) {
      items.push(
        {id: 'open-link', label: 'Open link', icon: <ExternalLink />, onSelect: () => handleOpenLink(linkUrl)},
        {id: 'copy-link', label: 'Copy link', icon: <Link2 />, onSelect: () => void copyToClipboard(linkUrl, 'Link copied.')},
        {id: 'sep-link', separator: true},
      );
    }
    if (selection) {
      items.push({id: 'copy-selection', label: 'Copy', icon: <Copy />, onSelect: () => void copyToClipboard(selection, 'Copied.')});
    }
    if (canInteract) {
      items.push(
        {id: 'react', label: 'Add reaction', icon: <Smile />, onSelect: () => setReactionTargetMsgId(msg.id)},
        {id: 'reply', label: 'Reply', icon: <Reply />, onSelect: () => handleStartReply(msg)},
      );
      if (
        !isOwn &&
        msg.senderId > 0 &&
        msg.senderRole !== 'system' &&
        canMessagePeerRole(msg.senderRole)
      ) {
        items.push({
          id: 'reply-privately',
          label: 'Reply privately',
          icon: <MessageCircle />,
          onSelect: () => void handleReplyPrivately(msg),
        });
      }
      if (isOwn && !msg.poll) {
        items.push({id: 'edit', label: 'Edit text', icon: <Pencil />, onSelect: () => handleStartEdit(msg)});
      } else if (isOwn && msg.poll && real) {
        items.push({
          id: 'edit-poll',
          label: 'Edit poll',
          icon: <Pencil />,
          onSelect: () => setEditingPollTarget({message: msg, poll: msg.poll!}),
        });
      }
    }
    if (canModerateMessages && real) {
      items.push({
        id: 'pin',
        label: msg.isPinned ? 'Unpin message' : 'Pin message',
        icon: msg.isPinned ? <PinOff /> : <Pin />,
        onSelect: () => void handleTogglePinMessage(msg),
      });
    }
    if (msg.content) {
      items.push({id: 'copy-text', label: 'Copy text', icon: <Copy />, onSelect: () => void copyToClipboard(msg.content, 'Text copied.')});
    } else if (msg.poll?.question) {
      items.push({id: 'copy-poll', label: 'Copy poll question', icon: <Copy />, onSelect: () => void copyToClipboard(msg.poll!.question, 'Poll question copied.')});
    }
    if (real && activeChannel) {
      const link = `${window.location.origin}/channels/${activeChannel.slug}#msg-${msg.id}`;
      items.push({id: 'copy-message-link', label: 'Copy message link', icon: <Link2 />, onSelect: () => void copyToClipboard(link, 'Message link copied.')});
    }
    const msgAttachments = getMessageAttachments(msg);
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
        {id: 'copy-attachment', label: 'Copy attachment link', icon: <Link2 />, onSelect: () => void copyToClipboard(firstUploaded.url, 'Attachment link copied.')},
      );
    }
    if (canManageInquiries && msg.citizenId && selectedCitizenId !== msg.citizenId) {
      items.push({id: 'open-conversation', label: 'Open conversation', icon: <MessageSquare />, onSelect: () => selectCitizen(msg.citizenId ?? null)});
    }

    const destructive: MenuEntry[] = [];
    if (real && isOwn && !isReadOnlyManager) {
      if (uploadedAttachments.length > 0 && (msg.content || msg.poll)) {
        destructive.push({
          id: 'delete-media',
          label: uploadedAttachments.length > 1 ? 'Delete all media' : 'Delete attachment',
          danger: true,
          icon: <Trash2 />,
          onSelect: () => setDeleteConfirm({msg, mode: 'media'}),
        });
      }
      destructive.push({id: 'delete', label: 'Delete message', danger: true, icon: <Trash2 />, onSelect: () => setDeleteConfirm({msg, mode: 'message'})});
    } else if (real && !isOwn && canModerateMessages && uploadedAttachments.length === 0) {
      destructive.push({id: 'remove', label: 'Remove message', danger: true, icon: <Trash2 />, onSelect: () => setDeleteConfirm({msg, mode: 'moderate'})});
    }
    if (destructive.length > 0) items.push({id: 'sep-danger', separator: true}, ...destructive);

    return {items, quick: canInteract ? QUICK_REACTIONS.slice(0, 4) : undefined};
  };

  const handleStartEdit = (msg: ChatMessage) => {
    if (isReadOnlyManager || isDeptBlocked || msg.senderId !== user.id || msg.id <= 0) return;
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

  const handleSaveEdit = async (msg: ChatMessage) => {
    if (savingEdit || msg.id <= 0) return;
    const next = editingDraft.trim();
    const hasMedia = getMessageAttachments(msg).length > 0;
    if (!next && !hasMedia) {
      toast.warning('Message text cannot be empty. Use delete if you want to remove it.');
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
      const res = await api.editMessage(msg.id, next);
      queryClient.setQueriesData<{channel: unknown; messages: ChatMessage[]}>(
        {queryKey: ['messages']},
        (old) => {
          if (!old) return old;
          return {
            ...old,
            messages: old.messages.map((m) => {
              if (m.id === msg.id) return res.message;
              if (m.replyTo?.id === msg.id) {
                return {
                  ...m,
                  replyTo: {...m.replyTo, content: res.message.content},
                };
              }
              return m;
            }),
          };
        },
      );
      void queryClient.invalidateQueries({queryKey: ['messages']});
      void queryClient.invalidateQueries({queryKey: ['channels']});
      void queryClient.invalidateQueries({queryKey: ['inquiries']});
      setEditingMsgId(null);
      setEditingDraft('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update message');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleTogglePinMessage = async (msg: ChatMessage) => {
    if (!canModerateMessages || msg.id <= 0 || pinBusyMsgId === msg.id) return;
    if (!isOnline) {
      toast.warning('Reconnect to pin or unpin messages.');
      return;
    }
    setActionsMsgId(null);
    setContextMenu(null);
    setPinBusyMsgId(msg.id);
    try {
      const res = await api.pinMessage(msg.id, !msg.isPinned);
      queryClient.setQueriesData<{channel: unknown; messages: ChatMessage[]}>(
        {queryKey: ['messages']},
        (old) => {
          if (!old) return old;
          return {
            ...old,
            messages: old.messages.map((m) => (m.id === msg.id ? res.message : m)),
          };
        },
      );
      void queryClient.invalidateQueries({queryKey: ['messages']});
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update pinned message');
    } finally {
      setPinBusyMsgId(null);
    }
  };

  const applyPollUpdateToCache = (updatedPoll: ChatPoll) => {
    queryClient.setQueriesData<{
      channel: unknown;
      messages: ChatMessage[];
      pinnedMessages?: ChatMessage[];
    }>({queryKey: ['messages']}, (old) => {
      if (!old) return old;
      return {
        ...old,
        pinnedMessages: old.pinnedMessages?.map((p) =>
          p.id === updatedPoll.messageId
            ? {...p, editedAt: updatedPoll.editedAt ?? p.editedAt ?? null, poll: updatedPoll}
            : p,
        ),
        messages: old.messages.map((m) =>
          m.id === updatedPoll.messageId
            ? {...m, editedAt: updatedPoll.editedAt ?? m.editedAt ?? null, poll: updatedPoll}
            : m,
        ),
      };
    });
  };

  const handlePollCreated = (createdMessage: ChatMessage) => {
    if (activeChannel) {
      const msgCitizenId =
        isDepartmentRoom && user.role === 'citizen'
          ? user.id
          : isDepartmentRoom
            ? selectedCitizenId
            : null;
      queryClient.setQueryData<{
        channel: unknown;
        messages: ChatMessage[];
        pinnedMessages?: ChatMessage[];
      }>(['messages', activeChannel.slug, msgCitizenId, user.id], (old) => {
        if (!old) return old;
        if (old.messages.some((m) => m.id === createdMessage.id)) return old;
        return {
          ...old,
          messages: [...old.messages, createdMessage],
        };
      });
    }
    setReplyToMessage(null);
    void queryClient.invalidateQueries({queryKey: ['channels']});
    void queryClient.invalidateQueries({queryKey: ['inquiries']});
  };

  const handleVotePoll = async (poll: ChatPoll, optionIds: number[]) => {
    if (isReadOnlyManager || isDeptBlocked || poll.isClosed || pollBusyId === poll.id) return;
    if (!isOnline) {
      toast.warning('Reconnect to the internet to vote in polls.');
      return;
    }
    setPollBusyId(poll.id);
    try {
      const res = await api.votePoll(poll.id, optionIds);
      applyPollUpdateToCache(res.poll);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to submit your vote.');
    } finally {
      setPollBusyId(null);
    }
  };

  const handleTogglePollClosed = async (poll: ChatPoll, closed: boolean) => {
    if (pollBusyId === poll.id) return;
    if (!isOnline) {
      toast.warning('Reconnect to the internet to update poll status.');
      return;
    }
    setPollBusyId(poll.id);
    try {
      const res = await api.setPollClosed(poll.id, closed);
      applyPollUpdateToCache(res.poll);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update poll status.');
    } finally {
      setPollBusyId(null);
    }
  };

  const handlePollUpdated = (updatedMessage: ChatMessage) => {
    queryClient.setQueriesData<{
      channel: unknown;
      messages: ChatMessage[];
      pinnedMessages?: ChatMessage[];
    }>({queryKey: ['messages']}, (old) => {
      if (!old) return old;
      return {
        ...old,
        pinnedMessages: old.pinnedMessages?.map((p) =>
          p.id === updatedMessage.id ? updatedMessage : p,
        ),
        messages: old.messages.map((m) =>
          m.id === updatedMessage.id ? updatedMessage : m,
        ),
      };
    });
    toast.success('Poll updated.');
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm || deletingTarget) return;
    setDeletingTarget(true);
    setSendError(null);
    try {
      if (deleteConfirm.mode === 'media') {
        await api.deleteMessageMedia(deleteConfirm.msg.id, deleteConfirm.assetId);
      } else if (deleteConfirm.mode === 'moderate') {
        await api.deleteMessage(deleteConfirm.msg.id);
      } else {
        await api.deleteMyMessage(deleteConfirm.msg.id);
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

  const handleSendMessage = async (e?: React.FormEvent, overrideText?: string) => {
    if (e) e.preventDefault();
    if (!activeChannel || isReadOnlyManager || isDeptBlocked || sending) return;

    const rawText = overrideText !== undefined ? overrideText : draft;
    const text = rawText.trim();
    const filesToSend = attachedFiles;
    if (!text && filesToSend.length === 0) return;

    if (overrideText === undefined && filesToSend.length === 0 && text.startsWith('/')) {
      const matchedCmd = matchSubmittedSlashCommand(text, slashCommands);
      if (matchedCmd) {
        setDraft('');
        setSlashTrigger(null);
        await matchedCmd.command.execute(matchedCmd.args);
        return;
      }
    }

    if (
      canManageInquiries &&
      selectedCitizenId !== null &&
      inquiries.find((i) => i.citizenId === selectedCitizenId)?.canOpen === false
    ) {
      toast.error('Claim this inquiry before sending a reply.');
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

    if (
      isDepartmentRoom &&
      (user.role === 'department' || user.role === 'admin' || (user.role === 'manager' && canParticipateInChat)) &&
      !selectedCitizenId
    ) {
      const msg =
        'Select a citizen inquiry thread on the left before sending a private reply.';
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

    const isGroupChannel = Boolean(activeChannel.isGeneral || isCustomRoom);
    const targetCitizenId = isGroupChannel
      ? null
      : user.role === 'citizen'
        ? user.id
        : selectedCitizenId;

    const myManagedDepartment =
      user.role === 'department' && user.departmentId
        ? channels.find((c) => c.id === user.departmentId && !c.isGeneral && c.roomType !== 'custom')
        : undefined;
    const hasActiveManagedDept = Boolean(myManagedDepartment && !myManagedDepartment.isBlocked);
    const isOwnDeptPrivateRoom = Boolean(
      hasActiveManagedDept &&
        isDepartmentRoom &&
        activeChannel.id === myManagedDepartment!.id,
    );
    const sendAsDeptFlag = isOwnDeptPrivateRoom
      ? true
      : Boolean(hasActiveManagedDept && isGroupChannel && replyIdentity !== 'personal');

    const replyIdToSend =
      replyToMessage && replyToMessage.id > 0 ? replyToMessage.id : null;
    const replyAttachmentCount = replyToMessage ? getMessageAttachments(replyToMessage).length : 0;
    const replyPreviewToSave = replyToMessage
      ? {
          id: replyToMessage.id,
          senderId: replyToMessage.senderId,
          senderName: replyToMessage.senderName,
          senderRole: replyToMessage.senderRole,
          sendAsDepartment: replyToMessage.sendAsDepartment,
          senderDepartmentName: replyToMessage.senderDepartmentName,
          senderDepartmentShortCode: replyToMessage.senderDepartmentShortCode,
          content: replyToMessage.content,
          attachmentName: replyToMessage.attachmentName,
          attachmentType: replyToMessage.attachmentType,
          attachmentCount: replyAttachmentCount || undefined,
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

    const replyToRestore = replyToMessage;
    const recipientToRestore = selectedRecipient;
    const sentFrom = conversationKeyRef.current;
    setDraft('');
    setAttachedFiles([]);
    setReplyToMessage(null);
    setSelectedRecipient(null);
    setMentionTrigger(null);
    setShowComposerEmoji(false);
    setDismissedComposerUrls(new Set());
    setComposerPreviewUrl(null);
    stopTyping(activeChannel.id, isGroupChannel, targetCitizenId);

    const queueOffline = async () => {
      await enqueueOutboxMessage({
        clientTempId,
        channelSlug: activeChannel.slug,
        channelId: activeChannel.id,
        citizenId: targetCitizenId,
        recipientId: recipientIdToSend,
        replyToMessageId: replyIdToSend,
        replyToPreview: replyPreviewToSave,
        sendAsDepartment: sendAsDeptFlag,
        senderDepartmentId: myManagedDepartment?.id ?? null,
        senderDepartmentName: myManagedDepartment?.name ?? null,
        senderDepartmentShortCode: myManagedDepartment?.shortCode ?? null,
        senderDepartmentLogoUrl: myManagedDepartment?.logoUrl ?? null,
        senderDepartmentAccentColor: myManagedDepartment?.accentColor ?? null,
        content: text,
        files:
          filesToSend.length > 0
            ? filesToSend.map((f) => ({
                blob: f.file,
                name: f.file.name,
                type: f.file.type,
              }))
            : undefined,
        fileBlob: filesToSend[0]?.file || undefined,
        fileName: filesToSend[0]?.file.name,
        fileType: filesToSend[0]?.file.type,
        senderId: user.id,
        senderName: user.name,
        senderRole: user.role,
        senderAvatarColor: user.avatarColor,
        senderAvatarUrl: user.avatarUrl || null,
        createdAt: new Date().toISOString(),
      });
      revokeAttachmentUrls(filesToSend);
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
        setAttachedFiles((current) => (current.length > 0 ? current : filesToSend));
        setReplyToMessage((current) => current || replyToRestore);
        setSelectedRecipient((current) => current || recipientToRestore);
        setSendError(reason);
        toast.error(reason, {title: 'Message not sent'});
      } else {
        revokeAttachmentUrls(filesToSend);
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

      if (filesToSend.length > 0) {
        setUploadingMessage({
          clientTempId,
          channelSlug: activeChannel.slug,
          citizenId: targetCitizenId,
          content: text,
          files: filesToSend.map((f) => ({
            name: f.file.name,
            size: f.file.size,
            kind: f.kind,
          })),
          loadedBytes: 0,
          totalBytes: totalMediaBytes,
          percent: 0,
          sendAsDepartment: sendAsDeptFlag,
          senderDepartmentName: myManagedDepartment?.name ?? null,
          senderDepartmentShortCode: myManagedDepartment?.shortCode ?? null,
          senderDepartmentLogoUrl: myManagedDepartment?.logoUrl ?? null,
          senderDepartmentAccentColor: myManagedDepartment?.accentColor ?? null,
          replyTo: replyToRestore,
        });
      }

      let res: Awaited<ReturnType<typeof api.sendMessage>>;
      try {
        res = await api.sendMessage({
          slug: activeChannel.slug,
          content: text,
          citizenId: targetCitizenId,
          recipientId: recipientIdToSend,
          replyToMessageId: replyIdToSend,
          sendAsDepartment: sendAsDeptFlag,
          clientTempId,
          files: filesToSend.map((f) => ({blob: f.file, name: f.file.name})),
          onUploadProgress:
            filesToSend.length > 0
              ? (prog) => {
                  setUploadingMessage((cur) =>
                    cur && cur.clientTempId === clientTempId
                      ? {
                          ...cur,
                          loadedBytes: prog.loaded,
                          totalBytes: prog.total || totalMediaBytes,
                          percent: prog.percent,
                        }
                      : cur,
                  );
                }
              : undefined,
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

      revokeAttachmentUrls(filesToSend);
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
      setUploadingMessage((cur) => (cur?.clientTempId === clientTempId ? null : cur));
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

  const handleUpdateInquiryStatus = async (
    status: 'open' | 'resolved',
    targetCitizenId?: number,
  ) => {
    const cid = targetCitizenId ?? selectedCitizenId;
    if (!activeChannel || !cid || isReadOnlyManager) return;
    try {
      await api.updateInquiryStatus(activeChannel.slug, cid, status);
      await queryClient.invalidateQueries({queryKey: ['inquiries']});
      await queryClient.invalidateQueries({queryKey: ['messages']});
      await queryClient.invalidateQueries({queryKey: ['channels']});
      toast.success(status === 'resolved' ? 'Inquiry marked resolved.' : 'Inquiry reopened.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update inquiry status';
      setSendError(msg);
      toast.error(msg);
    }
  };

  const handleTriageInquiry = async (
    payload: Parameters<typeof api.triageInquiry>[2],
    successToast?: string,
    targetCitizenId?: number,
  ) => {
    const cid = targetCitizenId ?? selectedCitizenId;
    if (!activeChannel || !cid || isReadOnlyManager || !isOnline) return;
    setTriageBusy(true);
    try {
      await api.triageInquiry(activeChannel.slug, cid, payload);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['inquiries']}),
        queryClient.invalidateQueries({queryKey: ['messages']}),
      ]);
      if (successToast) toast.success(successToast);
    } catch (err) {
      const apiErr = err as Error & {status?: number; code?: string};
      if (apiErr.status === 409 || apiErr.status === 403) {
        await Promise.all([
          queryClient.invalidateQueries({queryKey: ['inquiries']}),
          queryClient.invalidateQueries({queryKey: ['messages']}),
        ]);
      }
      toast.error(err instanceof Error ? err.message : 'Unable to update inquiry triage');
    } finally {
      setTriageBusy(false);
    }
  };

  const handleSaveInternalNotes = async () => {
    if (!activeChannel || !selectedCitizenId || isReadOnlyManager || !isOnline) return;
    setSavingInternalNotes(true);
    try {
      await api.triageInquiry(activeChannel.slug, selectedCitizenId, {
        internalNotes: internalNotesDraft,
      });
      await queryClient.invalidateQueries({queryKey: ['inquiries']});
      toast.success('Internal handoff notes saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save internal notes');
    } finally {
      setSavingInternalNotes(false);
    }
  };

  const handleTransferInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannel || !selectedCitizenId || !transferTargetSlug || isReadOnlyManager || !isOnline) {
      return;
    }
    setTransferBusy(true);
    try {
      const res = await api.triageInquiry(activeChannel.slug, selectedCitizenId, {
        transferToChannelSlug: transferTargetSlug,
        transferNote: transferNote.trim(),
      });
      setTransferModalOpen(false);
      setTransferNote('');
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['inquiries']}),
        queryClient.invalidateQueries({queryKey: ['messages']}),
        queryClient.invalidateQueries({queryKey: ['channels']}),
      ]);
      toast.success(
        `Client inquiry transferred to ${res.transferredTo?.name || 'the destination desk'}.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to transfer client inquiry');
    } finally {
      setTransferBusy(false);
    }
  };

  const handleRequestFaceCheck = async () => {
    if (!activeChannel || !selectedCitizenId || isReadOnlyManager || !isOnline) return;
    setRequestingFaceCheck(true);
    try {
      await api.requestInquiryFaceVerification(activeChannel.slug, selectedCitizenId);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['face-verifications']}),
        queryClient.invalidateQueries({queryKey: ['inquiries']}),
        queryClient.invalidateQueries({queryKey: ['messages']}),
      ]);
      toast.success('Live face verification check requested from citizen.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to request face verification');
    } finally {
      setRequestingFaceCheck(false);
    }
  };

  const handleOpenCitizenFaceCapture = () => {
    if (!activeChannel || !user || !isOnline) return;
    const pendingCheck = (inquiryFaceData?.verifications || []).find(
      (v) => v.status === 'pending',
    );
    const hasExistingSetup = Boolean(
      user.hasFaceReference || inquiryFaceData?.citizenHasFaceReference,
    );
    setPendingFaceCaptureRequest({
      purpose: 'chat_inquiry',
      returnTo: `/channels/${activeChannel.slug}`,
      returnLabel: activeChannel.name,
      title: citizenHasFaceSetup
        ? `Verify with your Face ID for ${activeChannel.name}`
        : `Set up & verify Face ID for ${activeChannel.name}`,
      description: !citizenHasFaceSetup
        ? `You have not set up a Face ID yet. Capturing now saves your private account reference and verifies you for ${activeChannel.name}.`
        : faceVerificationMode === 'manual'
          ? 'Your account already has a Face ID set up. Capture a live portrait for desk officer visual confirmation.'
          : 'Your account already has a Face ID set up. Capture a live portrait for instant automated match verification.',
      confirmLabel: !citizenHasFaceSetup ? 'Set up & verify' : 'Verify face now',
      busyLabel: !citizenHasFaceSetup ? 'Setting up & verifying…' : 'Verifying…',
      meta: {
        channelSlug: activeChannel.slug,
        userId: user.id,
        verificationId: pendingCheck?.id,
        enrollIfMissing: !hasExistingSetup,
      },
    });
  };

  const handleReviewFaceCheck = async (
    verificationId: number,
    status: FaceVerificationStatus,
  ) => {
    if (!activeChannel || !selectedCitizenId || isReadOnlyManager || !isOnline) return;
    setReviewingFaceId(verificationId);
    try {
      await api.reviewInquiryFaceVerification(
        activeChannel.slug,
        selectedCitizenId,
        verificationId,
        {status},
      );
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['face-verifications']}),
        queryClient.invalidateQueries({queryKey: ['inquiries']}),
        queryClient.invalidateQueries({queryKey: ['messages']}),
      ]);
      toast.success(status === 'verified' ? 'Face verification confirmed.' : 'Flagged as mismatch.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to review face verification');
    } finally {
      setReviewingFaceId(null);
    }
  };

  const DATA_ACCESS_PURPOSE_REASON_DEFAULTS: Record<DataAccessPurpose, string> = {
    verify_identity: 'Verify citizen identity against official desk records.',
    process_application: 'Process an active department service application for the citizen.',
    service_record: 'Review or update an active department service record.',
    other: '',
  };

  const openDataAccessDialog = (
    scope: DataAccessScope = 'national_id',
    purpose: DataAccessPurpose = 'verify_identity',
  ) => {
    setDataAccessScope(scope);
    setDataAccessPurpose(purpose);
    setDataAccessReason(DATA_ACCESS_PURPOSE_REASON_DEFAULTS[purpose] || '');
    setDataAccessModalOpen(true);
  };

  const handleSubmitDataAccessRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannel || !selectedCitizenId || isReadOnlyManager || !isOnline) return;
    const trimmedReason = dataAccessReason.trim();
    if (trimmedReason.length < 5) {
      toast.error('Please enter a specific reason (at least 5 characters) for the audit log.');
      return;
    }
    setRequestingDataAccess(true);
    try {
      const res = await api.requestDepartmentCitizenDataAccess(
        activeChannel.slug,
        selectedCitizenId,
        {
          scope: dataAccessScope,
          purpose: dataAccessPurpose,
          reason: trimmedReason,
        },
      );
      setDataAccessModalOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['inquiries']}),
        queryClient.invalidateQueries({queryKey: ['face-verifications']}),
        queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      ]);
      toast.success(
        res.request.decisionNote ||
          'Data access automatically approved for 30 minutes and recorded in the audit log.',
      );
    } catch (err) {
      void queryClient.invalidateQueries({queryKey: ['inquiries']});
      void queryClient.invalidateQueries({queryKey: ['admin-overview']});
      toast.error(
        err instanceof Error ? err.message : 'Automated request denied and recorded in audit log.',
      );
    } finally {
      setRequestingDataAccess(false);
    }
  };

  const handleRevokeDataAccessGrant = async (requestId: number) => {
    if (!activeChannel || !selectedCitizenId || isReadOnlyManager || !isOnline) return;
    setRevokingGrantId(requestId);
    try {
      await api.revokeDepartmentCitizenDataAccess(
        activeChannel.slug,
        selectedCitizenId,
        requestId,
      );
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['inquiries']}),
        queryClient.invalidateQueries({queryKey: ['face-verifications']}),
        queryClient.invalidateQueries({queryKey: ['admin-overview']}),
      ]);
      toast.info('Temporary citizen data access revoked and logged.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to revoke data access');
    } finally {
      setRevokingGrantId(null);
    }
  };

  const openRoomMenu = (
    e: React.MouseEvent<HTMLElement>,
    room: CachedChannel,
    anchorToElement = false,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu(null);
    setWorkspaceContextMenu(null);
    setDmMenu(null);
    setInquiryMenu(null);
    setQueueFilterMenu(null);
    if (anchorToElement) {
      if (deptMenu?.dept.id === room.id) {
        setDeptMenu(null);
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      setDeptMenu({x: rect.left, y: rect.bottom + 4, dept: room});
      return;
    }
    setDeptMenu({x: e.clientX, y: e.clientY, dept: room});
  };

  const openDmMenu = (
    e: React.MouseEvent<HTMLElement>,
    conv: DirectConversation,
    anchorToElement = false,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu(null);
    setDeptMenu(null);
    setWorkspaceContextMenu(null);
    setInquiryMenu(null);
    setQueueFilterMenu(null);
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
    if (!user || !isOnline) {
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
    if (!user || !isOnline) return;
    try {
      await api.markDirectConversationRead(conv.id);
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
    if (!user || !isOnline) return;
    try {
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
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to mark chat as unread.');
    }
  };

  const handleConfirmDmAction = async () => {
    if (!user || !dmConfirm || dmActionBusy || !isOnline) return;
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
        void queryClient.invalidateQueries({queryKey: ['dm-messages', conv.id]});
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

  const openWorkspaceMenu = (
    e: React.MouseEvent<HTMLElement>,
    anchorToHeader = false,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu(null);
    setDeptMenu(null);
    setDmMenu(null);
    setInquiryMenu(null);
    setQueueFilterMenu(null);
    if (anchorToHeader) {
      if (workspaceContextMenu) {
        setWorkspaceContextMenu(null);
        return;
      }
      const headerEl = e.currentTarget.closest<HTMLElement>('[data-workspace-header]');
      const rect = (headerEl || e.currentTarget).getBoundingClientRect();
      setWorkspaceContextMenu({x: rect.left + 8, y: rect.bottom + 4});
      return;
    }
    setWorkspaceContextMenu({x: e.clientX, y: e.clientY});
  };

  const openInquiryMenu = (
    e: React.MouseEvent<HTMLElement>,
    inquiry: InquirySummary,
    anchorToElement = false,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu(null);
    setDeptMenu(null);
    setDmMenu(null);
    setWorkspaceContextMenu(null);
    setQueueFilterMenu(null);
    if (anchorToElement) {
      if (inquiryMenu?.inquiry.citizenId === inquiry.citizenId) {
        setInquiryMenu(null);
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      setInquiryMenu({x: rect.left, y: rect.bottom + 4, inquiry});
      return;
    }
    setInquiryMenu({x: e.clientX, y: e.clientY, inquiry});
  };

  const openQueueFilterMenu = (
    e: React.MouseEvent<HTMLElement>,
    anchorToElement = false,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu(null);
    setDeptMenu(null);
    setDmMenu(null);
    setWorkspaceContextMenu(null);
    setInquiryMenu(null);
    if (anchorToElement) {
      if (queueFilterMenu) {
        setQueueFilterMenu(null);
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      setQueueFilterMenu({x: rect.left, y: rect.bottom + 4, view: 'root'});
      return;
    }
    setQueueFilterMenu({x: e.clientX, y: e.clientY, view: 'root'});
  };

  const handleConfirmDeptAction = async () => {
    if (!deptActionConfirm || deptActionBusy || !isOnline) return;
    const {dept, action} = deptActionConfirm;
    setDeptActionBusy(true);
    try {
      if (action === 'clear-chats') {
        await api.deleteMyDepartmentChats(dept.slug);
      } else {
        await api.leaveDepartment(dept.slug);
      }
      setDeptActionConfirm(null);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['messages']}),
        queryClient.invalidateQueries({queryKey: ['channels']}),
        queryClient.invalidateQueries({queryKey: ['public-department']}),
        queryClient.invalidateQueries({queryKey: ['inquiries']}),
      ]);
      if (action === 'leave' && routeSlug === dept.slug) {
        const fallbackSlug =
          generalChannel?.slug ||
          channels.find((c) => c.slug !== dept.slug)?.slug ||
          'general';
        void navigate({to: '/channels/$channelId', params: {channelId: fallbackSlug}});
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete department action';
      setSendError(msg);
      toast.error(msg);
    } finally {
      setDeptActionBusy(false);
    }
  };

  /* ---------- Derived view state ---------- */

  const inDept = isDepartmentRoom;
  const deptAccent =
    isDepartmentRoom && activeChannel?.accentColor ? activeChannel.accentColor : null;
  const centreName = branding?.centerName || 'Huduma Hub';
  const onlineCount = onlineUserIds.length || (wsConnected ? 1 : 0);
  const canEditActiveDesk = Boolean(
    inDept &&
      activeChannel &&
      (canManageDepartments ||
        (user.role === 'department' && user.departmentId === activeChannel.id)),
  );
  const canEditActiveRoomRules = canEditRoomRules(user, activeChannel);
  const canRequestPoster =
    user.role === 'admin' ||
    user.role === 'manager' ||
    Boolean(
      user.role === 'department' &&
        activeChannel &&
        isDepartmentRoom &&
        user.departmentId === activeChannel.id,
    );

  const myManagedDepartment =
    user.role === 'department' && user.departmentId
      ? channels.find((c) => c.id === user.departmentId && !c.isGeneral && c.roomType !== 'custom')
      : undefined;
  const hasActiveManagedDept = Boolean(myManagedDepartment && !myManagedDepartment.isBlocked);
  const isOwnDepartmentRoom = Boolean(
    hasActiveManagedDept &&
      activeChannel &&
      isDepartmentRoom &&
      activeChannel.id === myManagedDepartment!.id,
  );
  const canToggleReplyIdentity = Boolean(
    hasActiveManagedDept && (activeChannel?.isGeneral || isCustomRoom),
  );
  const effectiveReplyAsDept = isOwnDepartmentRoom
    ? true
    : canToggleReplyIdentity
      ? replyIdentity !== 'personal'
      : false;

  const composerPlaceholder = activeChannel?.isGeneral
    ? effectiveReplyAsDept && myManagedDepartment
      ? `Message #general as ${myManagedDepartment.shortCode}`
      : hasActiveManagedDept
        ? `Message #general as ${user.name}`
        : 'Message #general'
    : isCustomRoom && activeChannel
      ? effectiveReplyAsDept && myManagedDepartment
        ? `Message #${activeChannel.name} as ${myManagedDepartment.shortCode}`
        : `Message #${activeChannel.name}`
      : canManageInquiries && selectedInquiry
        ? effectiveReplyAsDept && myManagedDepartment
          ? `Reply to ${selectedInquiry.citizenName} as ${myManagedDepartment.shortCode}`
          : `Message ${selectedInquiry.citizenName}`
        : canManageInquiries
          ? 'Select a conversation to reply'
          : `Message ${activeChannel?.name ?? 'the desk'}`;

  const isSelectedInquiryLocked = Boolean(
    canManageInquiries && selectedInquiry && selectedInquiry.canOpen === false,
  );
  const hasOpenThreadControls = Boolean(
    canManageInquiries && selectedInquiry && !isSelectedInquiryLocked,
  );

  const workspaceVoiceCallAction: {
    label: string;
    isActive: boolean;
    onClick: () => void;
  } | null = (() => {
    if (!activeChannel || !user) return null;
    const isGroupCallRoom = Boolean(activeChannel.isGeneral || isCustomRoom);
    if (isGroupCallRoom) {
      const roomCall = voiceCall.getCallForChannel(activeChannel.id);
      const isInRoomCall = Boolean(
        roomCall && voiceCall.currentCall?.callId === roomCall.callId,
      );
      const canStartRoomCall = onlineUserIds.length > 1 && isOnline && wsConnected;
      const disabled =
        !roomCall &&
        (!canStartRoomCall ||
          voiceCall.isConnecting ||
          Boolean(voiceCall.currentCall));
      if (disabled) return null;
      return {
        label: roomCall
          ? isInRoomCall
            ? 'In voice call'
            : `Join voice call (${roomCall.participantCount})`
          : 'Start voice call',
        isActive: Boolean(roomCall),
        onClick: () => {
          if (roomCall) {
            if (!isInRoomCall) void voiceCall.joinCall(roomCall.callId);
          } else {
            void voiceCall.startChannelCall(activeChannel.id);
          }
        },
      };
    }
    if (user.role === 'citizen') {
      const inqCall = voiceCall.getCallForInquiry(activeChannel.id, user.id);
      const canCallInquiry = Boolean(
        isOnline && wsConnected && onlineUserIds.length > 1,
      );
      const disabled =
        !inqCall &&
        (!canCallInquiry ||
          voiceCall.isConnecting ||
          Boolean(voiceCall.currentCall));
      if (disabled) return null;
      return {
        label: inqCall ? 'Join voice call' : 'Call assigned officer',
        isActive: Boolean(inqCall),
        onClick: () => {
          if (inqCall) {
            if (voiceCall.currentCall?.callId !== inqCall.callId) {
              void voiceCall.joinCall(inqCall.callId);
            }
          } else {
            void voiceCall.startInquiryCall(activeChannel.id, user.id);
          }
        },
      };
    }
    if (
      selectedInquiry &&
      (selectedInquiry.assignedOfficerId === user.id || isAdminOrManager)
    ) {
      const inqCall = voiceCall.getCallForInquiry(
        activeChannel.id,
        selectedInquiry.citizenId,
      );
      const citizenOnline = onlineUserIds.includes(selectedInquiry.citizenId);
      const disabled =
        !inqCall &&
        (!citizenOnline ||
          !wsConnected ||
          voiceCall.isConnecting ||
          Boolean(voiceCall.currentCall));
      if (disabled) return null;
      return {
        label: inqCall ? 'Join voice call' : `Call ${selectedInquiry.citizenName}`,
        isActive: Boolean(inqCall),
        onClick: () => {
          if (inqCall) {
            if (voiceCall.currentCall?.callId !== inqCall.callId) {
              void voiceCall.joinCall(inqCall.callId);
            }
          } else {
            void voiceCall.startInquiryCall(
              activeChannel.id,
              selectedInquiry.citizenId,
            );
          }
        },
      };
    }
    return null;
  })();

  const focusRoomSearch = (initialQuery?: string) => {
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

  const prefillSlashArg = (cmdName: string) => {
    const next = `/${cmdName} `;
    setDraft(next);
    setMentionTrigger(null);
    setSlashTrigger({mode: 'arg', commandName: cmdName, query: ''});
    window.setTimeout(() => {
      composerRef.current?.focus();
    }, 0);
  };

  const slashCommands = useMemo<SlashCommandDef[]>(() => {
    const cmds: SlashCommandDef[] = [
      {
        id: 'desk',
        name: 'desk',
        aliases: ['goto', 'room'],
        argHint: '[name]',
        description: 'Jump directly to a service desk or chatroom',
        category: 'navigation',
        keywords: ['channel', 'department', 'switch', 'navigate'],
        prefersArgFill: true,
        icon: <Hash className="h-4 w-4" />,
        execute: (args) => {
          const q = args.trim().toLowerCase();
          if (!q) {
            prefillSlashArg('desk');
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
    ];

    if (citizenToCitizenDmEnabled && !isReadOnlyManager) {
      cmds.push({
        id: 'dm',
        name: 'dm',
        aliases: ['message', 'pm'],
        argHint: '[user]',
        description: 'Open Direct Messages or chat privately with a user',
        category: 'navigation',
        keywords: ['private', 'direct', 'chat'],
        prefersArgFill: true,
        icon: <MessageCircle className="h-4 w-4" />,
        execute: (args) => {
          const q = args.trim().toLowerCase();
          if (!q) {
            void navigate({to: '/dm'});
            return;
          }
          const existing = dmConversations.find((c) =>
            c.peer.name.toLowerCase().includes(q),
          );
          if (existing) {
            void navigate({
              to: '/dm/$conversationId',
              params: {conversationId: String(existing.id)},
            });
            return;
          }
          const participant = channelParticipants.find(
            (p) => p.id !== user?.id && p.name.toLowerCase().includes(q),
          );
          if (participant) {
            void handleStartPrivateChat(participant.id, participant.role);
          } else {
            toast.warning(`No user matched "${args.trim()}".`);
          }
        },
      });
    }

    cmds.push(
      {
        id: 'events',
        name: 'events',
        description: 'Open Huduma Centre upcoming events and outreach clinics',
        category: 'navigation',
        keywords: ['calendar', 'clinic', 'schedule', 'rsvp'],
        icon: <CalendarDays className="h-4 w-4" />,
        execute: () => openEventsHub(null),
      },
      {
        id: 'centre',
        name: 'centre',
        aliases: ['center', 'home'],
        description: 'Open the Huduma Centre overview and services page',
        category: 'navigation',
        keywords: ['overview', 'hours', 'public'],
        icon: <Building2 className="h-4 w-4" />,
        execute: () => void navigate({to: '/centre'}),
      },
      {
        id: 'directory',
        name: 'directory',
        aliases: ['desks'],
        description: 'Browse the full Departments & Service Desks directory',
        category: 'navigation',
        keywords: ['departments', 'list', 'services'],
        icon: <Compass className="h-4 w-4" />,
        execute: () => void navigate({to: '/departments'}),
      },
    );

    if (user?.role === 'citizen') {
      cmds.push({
        id: 'verify',
        name: 'verify',
        aliases: ['id'],
        description: 'Verify your National ID or check verification status',
        category: 'navigation',
        keywords: ['national id', 'kyc', 'identity'],
        icon: <ShieldCheck className="h-4 w-4" />,
        execute: () => void navigate({to: '/settings/national-id'}),
      });
    }

    cmds.push(
      {
        id: 'poster',
        name: 'poster',
        aliases: ['qr'],
        description: 'Open the shareable QR code poster studio',
        category: 'navigation',
        keywords: ['print', 'qr code', 'flyer'],
        icon: <QrCode className="h-4 w-4" />,
        execute: () =>
          void navigate({
            to: '/poster',
            search:
              canRequestPoster && isDepartmentRoom && activeChannel
                ? {type: 'department', dept: activeChannel.slug}
                : {type: 'centre'},
          }),
      },
      {
        id: 'settings',
        name: 'settings',
        description: 'Open your account, theme, and notification settings',
        category: 'navigation',
        keywords: ['preferences', 'profile', 'dark mode', 'notifications'],
        icon: <Settings className="h-4 w-4" />,
        execute: () => void navigate({to: '/settings'}),
      },
      {
        id: 'search',
        name: 'search',
        aliases: ['find'],
        argHint: '[query]',
        description: 'Search messages in the current room or inquiry',
        category: 'chat',
        keywords: ['filter', 'messages', 'history'],
        icon: <Search className="h-4 w-4" />,
        execute: (args) => focusRoomSearch(args ? args.trim() : undefined),
      },
    );

    if (activeChannel) {
      cmds.push(
        {
          id: 'info',
          name: 'info',
          aliases: ['rules', 'about'],
          description: 'Open the current room rules, description & requirements',
          category: 'chat',
          keywords: ['guidelines', 'requirements', 'drawer'],
          icon: <BookOpen className="h-4 w-4" />,
          execute: () => setRulesDrawerChannel(activeChannel),
        },
        {
          id: 'members',
          name: 'members',
          aliases: ['profile'],
          description: selectedInquiry
            ? 'Open the selected citizen profile panel'
            : 'View room members and online participants',
          category: 'chat',
          keywords: ['online', 'people', 'users', 'client'],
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
    }

    const activeHours = isDepartmentRoom
      ? activeChannel?.serviceHours?.trim()
      : branding?.serviceHours?.trim();
    if (activeHours || isDepartmentRoom) {
      cmds.push({
        id: 'hours',
        name: 'hours',
        description: 'Check live opening status and service hours (EAT)',
        category: 'chat',
        keywords: ['open', 'closed', 'schedule', 'time'],
        icon: <Clock className="h-4 w-4" />,
        execute: () => {
          const status = getDeskOpenStatus(activeHours);
          const place = activeChannel?.name || centreName;
          const counter =
            activeChannel && (activeChannel.counterNumber || activeChannel.floorWing)
              ? ` · ${[activeChannel.counterNumber, activeChannel.floorWing].filter(Boolean).join(', ')}`
              : '';
          if (!activeHours) {
            toast.info(`Service hours are not configured yet for ${place}.`);
          } else {
            const statusText =
              status.isOpen === null
                ? activeHours
                : `${status.label}${status.detail ? ` (${status.detail})` : ''} · ${activeHours}`;
            toast.info(`${place}${counter}: ${statusText}`);
          }
        },
      });
    }

    if (workspaceVoiceCallAction) {
      cmds.push({
        id: 'call',
        name: 'call',
        aliases: ['audio'],
        description: workspaceVoiceCallAction.label,
        category: 'chat',
        keywords: ['audio', 'phone', 'join'],
        icon: <Phone className="h-4 w-4" />,
        execute: () => workspaceVoiceCallAction.onClick(),
      });
    }

    if (!isDepartmentRoom && isOnline && !isReadOnlyManager && !isDeptBlocked) {
      cmds.push({
        id: 'poll',
        name: 'poll',
        aliases: ['vote'],
        description: 'Create an interactive community poll in this room',
        category: 'chat',
        keywords: ['survey', 'question', 'vote'],
        icon: <BarChart3 className="h-4 w-4" />,
        execute: () => setShowPollComposer(true),
      });
    }

    if (
      isDepartmentRoom &&
      activeChannel &&
      !isReadOnlyManager &&
      !isDeptBlocked &&
      (activeChannel.servicesOffered ||
        activeChannel.serviceHours ||
        activeChannel.counterNumber ||
        activeChannel.rules)
    ) {
      cmds.push({
        id: 'checklist',
        name: 'checklist',
        aliases: ['services'],
        description: 'Insert this desk’s services, counter & hours summary into draft',
        category: 'chat',
        keywords: ['requirements', 'summary', 'template'],
        icon: <ListChecks className="h-4 w-4" />,
        execute: () => {
          const lines: string[] = [`**${activeChannel.name}**`];
          const loc = [activeChannel.counterNumber, activeChannel.floorWing]
            .map((v) => v?.trim())
            .filter(Boolean)
            .join(' · ');
          if (loc) lines.push(`Location: ${loc}`);
          if (activeChannel.serviceHours?.trim()) {
            lines.push(`Hours: ${activeChannel.serviceHours.trim()}`);
          }
          if (activeChannel.servicesOffered?.trim()) {
            lines.push(`Services: ${activeChannel.servicesOffered.trim()}`);
          }
          if (activeChannel.requiresFaceVerification) {
            lines.push('Face ID verification required before starting.');
          }
          setDraft(lines.join('\n'));
          window.setTimeout(() => composerRef.current?.focus(), 0);
        },
      });
    }

    if (!isReadOnlyManager && !isDeptBlocked && upcomingEvents.length > 0) {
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
            prefillSlashArg('share-event');
            return;
          }
          const ev = upcomingEvents.find((item) =>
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

    if (activeChannel) {
      cmds.push({
        id: 'pinned',
        name: 'pinned',
        aliases: ['pins'],
        description: 'Toggle the pinned messages drawer for this conversation',
        category: 'chat',
        keywords: ['important', 'saved', 'messages'],
        icon: <Pin className="h-4 w-4" />,
        execute: () => setPinnedDrawerOpen((open) => !open),
      });
    }

    if (user?.role === 'citizen') {
      cmds.push({
        id: 'discover',
        name: 'discover',
        aliases: ['join'],
        description: 'Browse and add new Huduma service desks to your workspace',
        category: 'navigation',
        keywords: ['add', 'department', 'desks'],
        icon: <Plus className="h-4 w-4" />,
        execute: openDiscover,
      });
    }

    if (!isReadOnlyManager && !isDeptBlocked) {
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

    if (canToggleReplyIdentity && myManagedDepartment) {
      cmds.push({
        id: 'as',
        name: 'as',
        aliases: ['identity'],
        argHint: '[dept|personal]',
        description: `Switch reply identity between ${myManagedDepartment.shortCode} and ${user?.name || 'Personal'}`,
        category: 'desk',
        roleBadge: 'Staff',
        keywords: ['department', 'personal', 'profile'],
        prefersArgFill: true,
        icon: <Building2 className="h-4 w-4" />,
        execute: (args) => {
          const q = args.trim().toLowerCase();
          const next =
            q === 'personal' || q === 'me' || q === 'user'
              ? 'personal'
              : q === 'dept' || q === 'department'
                ? 'department'
                : effectiveReplyAsDept
                  ? 'personal'
                  : 'department';
          setReplyIdentity(next);
          toast.info(
            next === 'department'
              ? `Now replying as ${myManagedDepartment.name} (${myManagedDepartment.shortCode}).`
              : `Now replying personally as ${user?.name}.`,
          );
        },
      });
    }

    if (user?.role === 'department' || isAdminOrManager) {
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
            prefillSlashArg('reply');
            return;
          }
          if (q === 'manage' || q === 'edit' || q === 'new' || q === 'add') {
            setShowQuickReplies(true);
            return;
          }
          const matched = quickReplies.find(
            (s) =>
              s.title.toLowerCase().includes(q) || s.body.toLowerCase().includes(q),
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

    if (canManageInquiries) {
      cmds.push({
        id: 'queue',
        name: 'queue',
        argHint: '[all|mine|unassigned|urgent]',
        description: 'Filter the citizen inquiry queue on this desk',
        category: 'desk',
        roleBadge: 'Staff',
        keywords: ['filter', 'inbox', 'triage'],
        prefersArgFill: true,
        icon: <Inbox className="h-4 w-4" />,
        execute: (args) => {
          const q = args.trim().toLowerCase();
          if (!q) {
            prefillSlashArg('queue');
            return;
          }
          if (q === 'all') {
            setClientStatusFilter('all');
            setClientAssignFilter('all');
            toast.info('Queue filter: All inquiries.');
          } else if (q === 'mine' || q === 'my') {
            setClientStatusFilter('open');
            setClientAssignFilter('mine');
            toast.info('Queue filter: Assigned to me.');
          } else if (q === 'unassigned') {
            setClientStatusFilter('open');
            setClientAssignFilter('unassigned');
            toast.info('Queue filter: Unassigned.');
          } else if (q === 'urgent' || q === 'priority') {
            setClientStatusFilter('open');
            setClientAssignFilter('priority');
            toast.info('Queue filter: Urgent / High priority.');
          } else {
            toast.warning('Use all, mine, unassigned, or urgent.');
          }
        },
      });
    }

    if (!isReadOnlyManager && !isDeptBlocked) {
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
          keywords: ['action', 'emote', 'status'],
          prefersArgFill: true,
          icon: <Sparkles className="h-4 w-4" />,
          execute: (args) => {
            const clean = args.trim();
            if (!clean) {
              prefillSlashArg('me');
              return;
            }
            void handleSendMessage(undefined, `*${clean}*`);
          },
        },
      );
    }

    if (canManageInquiries && selectedInquiry && !isReadOnlyManager && isOnline) {
      if (!selectedInquiry.assignedOfficerId) {
        cmds.push({
          id: 'claim',
          name: 'claim',
          description: `Assign ${selectedInquiry.citizenName}'s inquiry to yourself`,
          category: 'desk',
          roleBadge: 'Staff',
          keywords: ['assign', 'take', 'triage'],
          icon: <UserCheck className="h-4 w-4" />,
          execute: () =>
            void handleTriageInquiry({claimForSelf: true}, 'Inquiry assigned to you.'),
        });
      }
      cmds.push(
        {
          id: 'priority',
          name: 'priority',
          argHint: '[urgent|high|normal|low]',
          description: `Set priority for ${selectedInquiry.citizenName}'s inquiry`,
          category: 'desk',
          roleBadge: 'Staff',
          keywords: ['urgent', 'triage', 'level'],
          prefersArgFill: true,
          icon: <Flag className="h-4 w-4" />,
          execute: (args) => {
            const q = args.trim().toLowerCase();
            if (!q) {
              prefillSlashArg('priority');
              return;
            }
            if (q === 'urgent' || q === 'high' || q === 'normal' || q === 'low') {
              void handleTriageInquiry(
                {priority: q},
                `Priority updated to ${q}.`,
              );
            } else {
              toast.warning('Choose urgent, high, normal, or low.');
            }
          },
        },
        {
          id: 'note',
          name: 'note',
          argHint: '[text]',
          description: 'Save an internal handoff note on this inquiry',
          category: 'desk',
          roleBadge: 'Staff',
          keywords: ['internal', 'handoff', 'memo'],
          prefersArgFill: true,
          icon: <StickyNote className="h-4 w-4" />,
          execute: async (args) => {
            const text = args.trim();
            if (!text) {
              prefillSlashArg('note');
              return;
            }
            if (!activeChannel || !selectedCitizenId) return;
            const existing = (selectedInquiry.internalNotes || '').trim();
            const combined = existing ? `${existing}\n${text}` : text;
            try {
              await api.triageInquiry(activeChannel.slug, selectedCitizenId, {
                internalNotes: combined,
              });
              setInternalNotesDraft(combined);
              await queryClient.invalidateQueries({queryKey: ['inquiries']});
              toast.success('Internal handoff note saved.');
            } catch (err) {
              toast.error(
                err instanceof Error ? err.message : 'Unable to save internal note',
              );
            }
          },
        },
        {
          id: 'face-check',
          name: 'face-check',
          aliases: ['face'],
          description: `Request a live Face ID check from ${selectedInquiry.citizenName}`,
          category: 'desk',
          roleBadge: 'Staff',
          keywords: ['biometric', 'verify', 'selfie'],
          icon: <ScanFace className="h-4 w-4" />,
          execute: () => void handleRequestFaceCheck(),
        },
      );
      if (selectedInquiry.citizenDataAccess?.mode === 'request_required') {
        cmds.push({
          id: 'data-access',
          name: 'data-access',
          aliases: ['pii'],
          description: `Request temporary access to ${selectedInquiry.citizenName}’s protected details`,
          category: 'desk',
          roleBadge: 'Staff',
          keywords: ['privacy', 'national id', 'contact', 'grant'],
          icon: <KeyRound className="h-4 w-4" />,
          execute: () => setDataAccessModalOpen(true),
        });
      }
      if (hasOpenThreadControls && transferDestinations.length > 0) {
        cmds.push({
          id: 'transfer',
          name: 'transfer',
          aliases: ['handoff'],
          description: 'Transfer this citizen inquiry to another service desk',
          category: 'desk',
          roleBadge: 'Staff',
          keywords: ['move', 'department', 'escalate'],
          icon: <ArrowRightLeft className="h-4 w-4" />,
          execute: () => {
            setTransferTargetSlug(transferDestinations[0]?.slug || '');
            setTransferModalOpen(true);
          },
        });
      }
    }

    if (canEditActiveDesk && activeChannel) {
      cmds.push({
        id: 'desk-settings',
        name: 'desk-settings',
        description: `Configure ${activeChannel.name} hours, counter & services`,
        category: 'desk',
        roleBadge: 'Staff',
        keywords: ['department', 'settings', 'counter', 'hours'],
        icon: <SlidersHorizontal className="h-4 w-4" />,
        execute: () =>
          void navigate({
            to: '/department-settings',
            search: {dept: activeChannel.slug},
          }),
      });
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
          keywords: ['dashboard', 'moderation', 'users'],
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

    if (user?.role === 'admin' || canSendBroadcasts) {
      cmds.push({
        id: 'broadcast',
        name: 'broadcast',
        aliases: ['announce'],
        description: 'Compose and publish a centre-wide broadcast announcement',
        category: 'admin',
        roleBadge: 'Admin',
        keywords: ['announcement', 'alert', 'push'],
        icon: <Megaphone className="h-4 w-4" />,
        execute: () => void navigate({to: '/admin/broadcasts/new'}),
      });
    }

    if (canEditActiveRoomRules && activeChannel) {
      cmds.push({
        id: 'edit-room',
        name: 'edit-room',
        description: 'Edit rules and description for the current chatroom',
        category: 'admin',
        roleBadge: 'Admin',
        keywords: ['rules', 'description', 'manage'],
        icon: <Pencil className="h-4 w-4" />,
        execute: () =>
          void navigate({
            to: '/channels/$channelId/rules',
            params: {channelId: activeChannel.slug},
          }),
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
  }, [
    channels,
    citizenToCitizenDmEnabled,
    isReadOnlyManager,
    dmConversations,
    channelParticipants,
    user?.id,
    user?.role,
    user?.name,
    canRequestPoster,
    isDepartmentRoom,
    activeChannel,
    selectedInquiry,
    selectedCitizenId,
    branding?.serviceHours,
    centreName,
    workspaceVoiceCallAction,
    isOnline,
    isDeptBlocked,
    upcomingEvents,
    recording,
    themeForced,
    themeMode,
    doodleBackdropEnabled,
    canToggleReplyIdentity,
    myManagedDepartment,
    effectiveReplyAsDept,
    quickReplies,
    canManageInquiries,
    hasOpenThreadControls,
    transferDestinations,
    canEditActiveDesk,
    isAdminOrManager,
    canManageSettings,
    canSendBroadcasts,
    canEditActiveRoomRules,
    isPartnerManager,
  ]);

  const filteredSlashCommands = useMemo(() => {
    if (!slashTrigger || slashTrigger.mode !== 'command') return [];
    return filterSlashCommands(slashCommands, slashTrigger.query);
  }, [slashTrigger, slashCommands]);

  const slashArgOptions = useMemo<SlashArgOption[]>(() => {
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
            badge: c.id === activeChannel?.id ? 'Current' : undefined,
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

    if (slashTrigger.commandName === 'dm' && citizenToCitizenDmEnabled && !isReadOnlyManager) {
      const seenPeerIds = new Set<number>();
      const opts: SlashArgOption[] = [];

      for (const conv of dmConversations) {
        if (q && !conv.peer.name.toLowerCase().includes(q)) continue;
        seenPeerIds.add(conv.peer.id);
        opts.push({
          id: `dm-${conv.id}`,
          label: conv.peer.name,
          sublabel: `${roleLabel(conv.peer.role)} · Recent chat`,
          badge: conv.unreadCount > 0 ? `${conv.unreadCount} unread` : undefined,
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
            void navigate({
              to: '/dm/$conversationId',
              params: {conversationId: String(conv.id)},
            });
          },
        });
      }

      for (const p of channelParticipants) {
        if (p.id === user?.id || seenPeerIds.has(p.id)) continue;
        if (q && !p.name.toLowerCase().includes(q)) continue;
        opts.push({
          id: `user-${p.id}`,
          label: p.name,
          sublabel: `${roleLabel(p.role)} · Start private chat`,
          icon: (
            <UserAvatar
              name={p.name}
              color={p.avatarColor}
              src={p.avatarUrl}
              size="xs"
              online={p.isOnline}
            />
          ),
          onSelect: () => {
            setDraft('');
            setSlashTrigger(null);
            void handleStartPrivateChat(p.id, p.role);
          },
        });
      }

      return opts.slice(0, 14);
    }

    if (slashTrigger.commandName === 'priority' && canManageInquiries && selectedInquiry) {
      const levels: Array<{id: InquiryPriority; label: string; sublabel: string}> = [
        {id: 'urgent', label: 'Urgent', sublabel: 'Immediate escalation / top of queue'},
        {id: 'high', label: 'High', sublabel: 'Prioritized follow-up'},
        {id: 'normal', label: 'Normal', sublabel: 'Standard service queue'},
        {id: 'low', label: 'Low', sublabel: 'Non-urgent inquiry'},
      ];
      return levels
        .filter((l) => !q || l.id.includes(q) || l.label.toLowerCase().includes(q))
        .map((l) => ({
          id: `prio-${l.id}`,
          label: l.label,
          sublabel: l.sublabel,
          badge: (selectedInquiry.priority || 'normal') === l.id ? 'Current' : undefined,
          icon: <Flag className="h-4 w-4 text-neutral-600 dark:text-neutral-300" />,
          onSelect: () => {
            setDraft('');
            setSlashTrigger(null);
            void handleTriageInquiry({priority: l.id}, `Priority updated to ${l.id}.`);
          },
        }));
    }

    if (slashTrigger.commandName === 'queue' && canManageInquiries) {
      const views: Array<{
        id: 'all' | 'mine' | 'unassigned' | 'priority';
        label: string;
        sublabel: string;
        active: boolean;
        apply: () => void;
      }> = [
        {
          id: 'all',
          label: 'All inquiries',
          sublabel: 'Show all open and resolved threads',
          active: clientStatusFilter === 'all' && clientAssignFilter === 'all',
          apply: () => {
            setClientStatusFilter('all');
            setClientAssignFilter('all');
          },
        },
        {
          id: 'mine',
          label: 'Assigned to me',
          sublabel: 'Open inquiries claimed by you',
          active: clientAssignFilter === 'mine',
          apply: () => {
            setClientStatusFilter('open');
            setClientAssignFilter('mine');
          },
        },
        {
          id: 'unassigned',
          label: 'Unassigned',
          sublabel: 'Open inquiries waiting to be claimed',
          active: clientAssignFilter === 'unassigned',
          apply: () => {
            setClientStatusFilter('open');
            setClientAssignFilter('unassigned');
          },
        },
        {
          id: 'priority',
          label: 'Urgent & High priority',
          sublabel: 'Open urgent or high-priority inquiries',
          active: clientAssignFilter === 'priority',
          apply: () => {
            setClientStatusFilter('open');
            setClientAssignFilter('priority');
          },
        },
      ];
      return views
        .filter((v) => !q || v.label.toLowerCase().includes(q) || v.id.includes(q))
        .map((v) => ({
          id: `queue-${v.id}`,
          label: v.label,
          sublabel: v.sublabel,
          badge: v.active ? 'Active' : undefined,
          icon: <Inbox className="h-4 w-4 text-neutral-600 dark:text-neutral-300" />,
          onSelect: () => {
            setDraft('');
            setSlashTrigger(null);
            v.apply();
          },
        }));
    }

    if (slashTrigger.commandName === 'as' && canToggleReplyIdentity && myManagedDepartment) {
      return [
        {
          id: 'as-dept',
          label: `${myManagedDepartment.name} (${myManagedDepartment.shortCode})`,
          sublabel: 'Send public room replies as the official desk',
          badge: effectiveReplyAsDept ? 'Active' : undefined,
          icon: <Building2 className="h-4 w-4 text-neutral-600 dark:text-neutral-300" />,
          onSelect: () => {
            setDraft('');
            setSlashTrigger(null);
            setReplyIdentity('department');
          },
        },
        {
          id: 'as-personal',
          label: `${user?.name || 'Personal'} (Personal)`,
          sublabel: 'Send public room replies under your personal profile',
          badge: !effectiveReplyAsDept ? 'Active' : undefined,
          icon: <Users className="h-4 w-4 text-neutral-600 dark:text-neutral-300" />,
          onSelect: () => {
            setDraft('');
            setSlashTrigger(null);
            setReplyIdentity('personal');
          },
        },
      ].filter((o) => !q || o.label.toLowerCase().includes(q));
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
      !isReadOnlyManager &&
      !isDeptBlocked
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
          icon: <CalendarCheck2 className="h-4 w-4 text-red-600 dark:text-red-400" />,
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
      (user?.role === 'department' || isAdminOrManager)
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
        icon: <Plus className="h-4 w-4 text-red-600 dark:text-red-400" />,
        onSelect: () => {
          setDraft('');
          setSlashTrigger(null);
          setShowQuickReplies(true);
        },
      });
      return opts;
    }

    return [];
  }, [
    slashTrigger,
    channels,
    activeChannel?.id,
    citizenToCitizenDmEnabled,
    isReadOnlyManager,
    dmConversations,
    channelParticipants,
    user?.id,
    user?.name,
    user?.role,
    onlineUserIds,
    canManageInquiries,
    selectedInquiry,
    clientStatusFilter,
    clientAssignFilter,
    canToggleReplyIdentity,
    myManagedDepartment,
    effectiveReplyAsDept,
    themeForced,
    themeMode,
    isDeptBlocked,
    upcomingEvents,
    quickReplies,
    isAdminOrManager,
  ]);

  useEffect(() => {
    setSlashHighlightIdx(0);
  }, [slashTrigger?.mode, slashTrigger?.commandName, slashTrigger?.query]);

  const handleSelectSlashCommand = (cmd: SlashCommandDef, mode: 'run' | 'fill' = 'run') => {
    if (mode === 'fill' && cmd.prefersArgFill) {
      prefillSlashArg(cmd.name);
      return;
    }
    setDraft('');
    setSlashTrigger(null);
    void cmd.execute('');
  };

  /* ---------- Menus ---------- */

  const buildWorkspaceContextMenuItems = (): MenuEntry[] => {
    const items: MenuEntry[] = [];
    items.push({id: 'hdr-centre', heading: centreName});
    if (isAdminOrManager) {
      items.push({
        id: 'ws-admin-console',
        label:
          adminAttentionCount > 0
            ? `Admin console (${adminAttentionCount})`
            : 'Admin console',
        icon: <Shield />,
        badge: adminAttentionCount > 0 ? adminAttentionCount : undefined,
        onSelect: () => void navigate({to: '/admin'}),
      });
    }
    items.push({
      id: 'ws-centre-events',
      label:
        upcomingEvents.length > 0
          ? `Centre events (${upcomingEvents.length})`
          : 'Centre events',
      icon: <CalendarDays />,
      onSelect: () => openEventsHub(null),
    });
    if (!inDept && canRequestPoster) {
      items.push({
        id: 'ws-centre-poster',
        label: 'Centre QR poster',
        icon: <QrCode />,
        onSelect: () => void navigate({to: '/poster', search: {type: 'centre'}}),
      });
    }
    items.push(
      {
        id: 'ws-centre-directory',
        label: 'Huduma Centre directory',
        icon: <Building2 />,
        onSelect: () => void navigate({to: '/centre'}),
      },
      ...(isPartnerManager
        ? [
            {
              id: 'ws-partner-portal',
              label: 'Partner portal',
              icon: <Handshake />,
              onSelect: () => void navigate({to: '/partner'}),
            },
          ]
        : []),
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

  /* ---------- Sidebar ---------- */

  const channelRow = (
    key: string | number,
    active: boolean,
    onClick: () => void,
    icon: React.ReactNode,
    label: string,
    trailing?: React.ReactNode,
    onContextMenu?: (e: React.MouseEvent<HTMLButtonElement>) => void,
    accentColor?: string,
    onChevronClick?: (e: React.MouseEvent<HTMLButtonElement>) => void,
    menuOpen?: boolean,
    roomForTouch?: CachedChannel,
    dmForTouch?: DirectConversation,
  ) => {
    const touchProps = roomForTouch
      ? roomLongPress.getHandlers(roomForTouch)
      : dmForTouch
        ? dmLongPress.getHandlers(dmForTouch)
        : undefined;
    return (
      <div key={key} className="group/row relative flex w-full items-center">
        <button
          type="button"
          onClick={() => {
            if (roomLongPress.consumeRecentLongPress() || dmLongPress.consumeRecentLongPress()) {
              return;
            }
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
            data-room-menu-toggle="true"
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

  const activeInquiryFilterCount =
    (clientStatusFilter !== 'all' ? 1 : 0) +
    (clientAssignFilter !== 'all' ? 1 : 0) +
    (clientLaneFilter !== 'all' ? 1 : 0);

  const conversationsPanel =
    canManageInquiries && activeChannel ? (
      <div className="pt-2">
        <button
          type="button"
          onClick={() => {
            selectCitizen(null);
            setMobileDrawerOpen(false);
          }}
          aria-current={selectedCitizenId === null ? 'page' : undefined}
          style={
            selectedCitizenId === null && deptAccent
              ? {backgroundColor: `${deptAccent}18`}
              : undefined
          }
          className={`mb-2 flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition ${FOCUS_RING} ${
            selectedCitizenId === null
              ? deptAccent
                ? 'font-semibold text-black dark:text-white'
                : 'bg-neutral-200/80 font-semibold text-black dark:bg-neutral-800 dark:text-white'
              : 'text-neutral-700 hover:bg-neutral-200/50 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-800/60 dark:hover:text-white'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2">
            <Inbox
              className="h-4 w-4 shrink-0"
              style={selectedCitizenId === null && deptAccent ? {color: deptAccent} : undefined}
              aria-hidden
            />
            <span className="truncate">Desk overview</span>
          </span>
          <span className="shrink-0 font-mono text-[11px] font-semibold text-neutral-500 tabular-nums dark:text-neutral-400">
            {openInquiriesCount} open
          </span>
        </button>

        <CategoryHeader label="Citizen queue" count={inquiries.length} />
        <div className="space-y-2 px-1 pb-2">
          <div className="flex items-center gap-1.5">
            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400"
              />
              <input
                type="search"
                value={clientListSearch}
                onChange={(e) => setClientListSearch(e.target.value)}
                placeholder="Find a client"
                aria-label="Find a client conversation"
                className="h-8 w-full rounded-md bg-neutral-200/70 pl-8 pr-2 text-xs text-black placeholder-neutral-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-neutral-300 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder-neutral-400 dark:focus:bg-neutral-900 dark:focus:ring-neutral-700"
              />
            </div>
            <button
              type="button"
              data-queue-filter-menu-toggle="true"
              onClick={(e) => openQueueFilterMenu(e, true)}
              onContextMenu={(e) => openQueueFilterMenu(e, false)}
              aria-haspopup="menu"
              aria-expanded={Boolean(queueFilterMenu)}
              aria-label={`Advanced queue filters (${inquiryFilterSummary})`}
              title={`Filter queue (${inquiryFilterSummary})`}
              className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition ${FOCUS_RING} ${
                activeInquiryFilterCount > 0 || queueFilterMenu
                  ? 'border-neutral-300 bg-white text-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-white'
                  : 'border-neutral-200 bg-neutral-100/80 text-neutral-600 hover:bg-white hover:text-black dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>

          <div
            role="group"
            aria-label="Quick queue filters"
            className="grid grid-cols-4 gap-0.5 rounded-lg border border-neutral-200/80 bg-neutral-100/80 p-0.5 dark:border-neutral-800 dark:bg-neutral-900/70"
          >
            {(
              [
                {id: 'all', label: 'All', status: 'all', assign: 'all'},
                {id: 'unassigned', label: 'Free', status: 'open', assign: 'unassigned'},
                {id: 'mine', label: 'Mine', status: 'open', assign: 'mine'},
                {id: 'priority', label: 'Urgent', status: 'open', assign: 'priority'},
              ] as const
            ).map((tab) => {
              const isActive =
                clientStatusFilter === tab.status &&
                clientAssignFilter === tab.assign &&
                clientLaneFilter === 'all';
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setClientStatusFilter(tab.status);
                    setClientAssignFilter(tab.assign);
                    setClientLaneFilter('all');
                  }}
                  className={`whitespace-nowrap rounded-md px-1.5 py-1 text-[11px] font-semibold transition ${FOCUS_RING} ${
                    isActive
                      ? 'bg-white text-black shadow-xs dark:bg-neutral-800 dark:text-white'
                      : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {filteredInquiries.length === 0 ? (
          <div className="mx-1 mt-2 rounded-lg border border-dashed border-neutral-200 px-3 py-4 text-center dark:border-neutral-800">
            <p className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
              {inquiries.length === 0
                ? 'Queue is currently empty'
                : 'No conversations match your filter'}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400">
              {inquiries.length === 0
                ? 'Citizen inquiries to this desk will appear here automatically.'
                : 'Try switching back to All to inspect every thread.'}
            </p>
            {inquiries.length > 0 && activeInquiryFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setClientStatusFilter('all');
                  setClientAssignFilter('all');
                  setClientLaneFilter('all');
                  setClientListSearch('');
                }}
                className="mt-2 text-[11px] font-semibold text-red-600 hover:underline dark:text-red-400"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <ul className="mt-0.5 space-y-1">
            {filteredInquiries.map((inq) => {
              const isSelected = selectedCitizenId === inq.citizenId;
              const typing = typingCitizenIds.has(inq.citizenId);
              const resolved = inq.status === 'resolved';
              const inqPriority = inq.priority || 'normal';
              const inqLane = inq.queueLane || 'intake';
              const isAssigned = Boolean(inq.assignedOfficerId);
              const isAssignedToMe = Boolean(
                inq.assignedOfficerId && inq.assignedOfficerId === user.id,
              );
              const isLockedForCaller = inq.canOpen === false;
              const isLockedByOther = isLockedForCaller && inq.accessState === 'assigned_other';
              const officerDisplayName = isAssignedToMe
                ? 'You'
                : inq.assignedOfficerName || 'Officer';
              const rowAccent = deptAccent || '#DC2626';
              const isMenuOpen = inquiryMenu?.inquiry.citizenId === inq.citizenId;
              const inqTouchProps = inquiryLongPress.getHandlers(inq);
              return (
                <li key={inq.citizenId} className="group/inq relative flex items-center">
                  <button
                    type="button"
                    onClick={() => {
                      if (inquiryLongPress.consumeRecentLongPress()) return;
                      selectCitizen(inq.citizenId);
                      setMobileDrawerOpen(false);
                    }}
                    onContextMenu={(e) => openInquiryMenu(e, inq)}
                    {...inqTouchProps}
                    aria-current={isSelected ? 'true' : undefined}
                    style={
                      isSelected && deptAccent
                        ? {backgroundColor: `${deptAccent}18`}
                        : undefined
                    }
                    className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-2 pl-2 pr-8 text-left transition ${FOCUS_RING} ${
                      isSelected
                        ? deptAccent
                          ? 'ring-1 ring-inset ring-neutral-300/70 dark:ring-neutral-700'
                          : 'bg-neutral-200/80 dark:bg-neutral-800'
                        : 'hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60'
                    }`}
                  >
                    <UserAvatar
                      name={inq.citizenName}
                      color={inq.avatarColor}
                      src={inq.avatarUrl}
                      size="sm"
                      online={onlineUserIds.includes(inq.citizenId)}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`truncate text-[13px] ${
                            resolved
                              ? 'font-medium text-neutral-500 dark:text-neutral-400'
                              : 'font-semibold text-black dark:text-white'
                          }`}
                        >
                          {inq.citizenName}
                          {inq.citizenBlocked && (
                            <span className="ml-1 text-[10px] font-semibold text-red-600 dark:text-red-400">
                              · Blocked
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-neutral-400 tabular-nums dark:text-neutral-500">
                          {formatTime(inq.lastMessageAt)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {isLockedForCaller ? (
                          <span className="inline-flex min-w-0 items-center gap-1 truncate text-xs italic text-neutral-500 dark:text-neutral-400">
                            <Lock className="h-3 w-3 shrink-0" aria-hidden />
                            <span className="truncate">
                              {isLockedByOther
                                ? `Locked · ${officerDisplayName}`
                                : 'Claim to view messages'}
                            </span>
                          </span>
                        ) : typing ? (
                          <span
                            className="truncate text-xs font-medium"
                            style={{color: rowAccent}}
                          >
                            typing…
                          </span>
                        ) : (
                          <span className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                            {inq.lastMessage}
                          </span>
                        )}
                        {resolved && (
                          <CheckCircle2
                            aria-label="Resolved"
                            className="ml-auto h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                          />
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-neutral-500 dark:text-neutral-400">
                        <span
                          className={
                            resolved
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'font-medium text-neutral-600 dark:text-neutral-300'
                          }
                        >
                          {resolved ? 'Resolved' : 'Open'}
                        </span>
                        {inqPriority !== 'normal' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className={`font-bold ${PRIORITY_TEXT_CLASS[inqPriority]}`}>
                              {PRIORITY_LABELS[inqPriority]}
                            </span>
                          </>
                        )}
                        {inqLane !== 'intake' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{QUEUE_LANE_LABELS[inqLane]}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span
                          className={`truncate ${
                            isAssignedToMe
                              ? 'font-semibold text-black dark:text-white'
                              : isAssigned
                                ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                : ''
                          }`}
                          style={isAssignedToMe && deptAccent ? {color: rowAccent} : undefined}
                        >
                          {isAssigned ? officerDisplayName : 'Unassigned'}
                        </span>
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    data-inquiry-menu-toggle="true"
                    onClick={(e) => openInquiryMenu(e, inq, true)}
                    aria-haspopup="menu"
                    aria-expanded={isMenuOpen}
                    aria-label={`${inq.citizenName} conversation options`}
                    title="Triage & conversation actions"
                    className={`absolute right-1 top-2 flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-300/70 hover:text-black focus:opacity-100 group-hover/inq:opacity-100 group-focus-within/inq:opacity-100 dark:text-neutral-400 dark:hover:bg-neutral-700/70 dark:hover:text-white [@media(pointer:coarse)]:opacity-100 ${
                      isMenuOpen
                        ? 'bg-neutral-200/80 text-black opacity-100 dark:bg-neutral-800 dark:text-white'
                        : 'opacity-40'
                    } ${FOCUS_RING}`}
                  >
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-150 ${
                        isMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    ) : null;

  const sidebarContent = (
    <div className="flex h-full bg-white dark:bg-neutral-950">
      {/* Server rail */}
      <nav
        aria-label="Rooms"
        className="flex w-[72px] shrink-0 flex-col items-center border-r border-neutral-200 bg-neutral-100 py-3 dark:border-neutral-800 dark:bg-neutral-900"
      >
        <div className="flex w-full flex-1 flex-col items-center gap-2 overflow-y-auto px-3 pb-2">
          <RailButton
            label={`${centreName}${generalChannel ? ` · #general${generalChannel.isPublic === false ? ' (Private)' : ''}` : ''} (right-click or hold for options)`}
            active={Boolean(!inDept && (activeChannel?.isGeneral || isCustomRoom || !activeChannel))}
            accentColor="#059669"
            onClick={() => {
              if (roomLongPress.consumeRecentLongPress()) return;
              const target =
                generalChannel?.slug ||
                customChatrooms[0]?.slug ||
                channels[0]?.slug ||
                'general';
              openChannel(target);
            }}
            onContextMenu={(e) =>
              generalChannel ? openRoomMenu(e, generalChannel) : openWorkspaceMenu(e, false)
            }
            {...(generalChannel ? roomLongPress.getHandlers(generalChannel) : {})}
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
        </div>
      </nav>

      {/* Channel sidebar */}
      <div className="flex w-60 flex-1 flex-col bg-neutral-50 dark:bg-neutral-950">
        <button
          type="button"
          data-workspace-header
          data-workspace-menu-toggle
          onClick={(e) => openWorkspaceMenu(e, true)}
          onContextMenu={(e) => openWorkspaceMenu(e, false)}
          aria-expanded={Boolean(workspaceContextMenu)}
          aria-haspopup="menu"
          aria-label={`${inDept && activeChannel && canManageInquiries ? activeChannel.name : centreName} workspace menu`}
          title="Open workspace menu"
          className={`flex h-12 w-full items-center justify-between gap-2 border-b border-neutral-200 pl-4 pr-3 text-left select-none transition hover:bg-neutral-100/80 dark:border-neutral-800 dark:hover:bg-neutral-900/80 ${
            workspaceContextMenu ? 'bg-neutral-100/90 dark:bg-neutral-900' : ''
          } ${FOCUS_RING}`}
        >
          <span className="min-w-0 truncate font-display text-[15px] font-bold text-black dark:text-white">
            {inDept && activeChannel && canManageInquiries ? activeChannel.name : centreName}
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
          {inDept && activeChannel && canManageInquiries ? (
            conversationsPanel
          ) : (
            <>
              {/* Events entry at top of server sidebar */}
              <div className="space-y-0.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    openEventsHub(null);
                  }}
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
                          activeChannel?.slug === generalChannel.slug,
                          () => openChannel(generalChannel.slug),
                          <Hash className="h-4 w-4" />,
                          'general',
                          generalChannel.isBlocked ? (
                            <span className="text-[10px] font-semibold text-red-600 dark:text-red-400">
                              Blocked
                            </span>
                          ) : generalChannel.isPublic === false ? (
                            <span title="Private" className="inline-flex items-center text-neutral-400 dark:text-neutral-500">
                              <Lock className="h-3 w-3" aria-label="Private" />
                            </span>
                          ) : null,
                          (e) => openRoomMenu(e, generalChannel),
                          undefined,
                          (e) => openRoomMenu(e, generalChannel, true),
                          deptMenu?.dept.id === generalChannel.id,
                          generalChannel,
                        )}

                      {customChatrooms.map((ch) =>
                        channelRow(
                          ch.id,
                          activeChannel?.slug === ch.slug,
                          () => openChannel(ch.slug),
                          <Hash className="h-4 w-4" />,
                          ch.name,
                          ch.isBlocked ? (
                            <span className="text-[10px] font-semibold text-red-600 dark:text-red-400">
                              Blocked
                            </span>
                          ) : ch.isPublic === false ? (
                            <span title="Private" className="inline-flex items-center text-neutral-400 dark:text-neutral-500">
                              <Lock className="h-3 w-3" aria-label="Private" />
                            </span>
                          ) : null,
                          (e) => openRoomMenu(e, ch),
                          undefined,
                          (e) => openRoomMenu(e, ch, true),
                          deptMenu?.dept.id === ch.id,
                          ch,
                        ),
                      )}

                      {!generalChannel && customChatrooms.length === 0 && canManageChatrooms && (
                        <div className="px-2">
                          <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                            No #general or chatrooms yet. Create one and set public or private access.
                          </p>
                          <Button
                            size="sm"
                            variant="outline"
                            className="mt-2 w-full"
                            onClick={() =>
                              void navigate({
                                to: '/admin/chatrooms/new',
                                search: {type: !generalChannel ? 'general' : 'room'},
                              })
                            }
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Create chatroom</span>
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {citizenToCitizenDmEnabled && (
                <>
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
                        void navigate({to: '/dm'});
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
                            void navigate({to: '/dm'});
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
                        false,
                        () => {
                          setMobileDrawerOpen(false);
                          setMobileRightDrawerOpen(false);
                          void navigate({
                            to: '/dm/$conversationId',
                            params: {conversationId: String(conv.id)},
                          });
                        },
                        <UserAvatar
                          name={conv.peer.name}
                          color={conv.peer.avatarColor}
                          src={conv.peer.avatarUrl}
                          size="2xs"
                          online={onlineUserIds.includes(conv.peer.id) || conv.peer.isOnline}
                        />,
                        conv.peer.name,
                        renderDirectChatRowTrailing(conv),
                        (e) => openDmMenu(e, conv),
                        undefined,
                        (e) => openDmMenu(e, conv, true),
                        dmMenu?.conv.id === conv.id,
                        undefined,
                        conv,
                      ),
                    )
                  )}
                </div>
              )}
                </>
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
                      onClick={openDiscover}
                      aria-label="Add departments"
                      title="Add departments"
                      className={`rounded p-1 text-neutral-500 hover:bg-neutral-200/70 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  ) : canManageDepartments ? (
                    <button
                      type="button"
                      onClick={() =>
                        void navigate({
                          to: '/admin/departments/new',
                        })
                      }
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
                      {user.role === 'citizen' && (
                        <Button size="sm" className="mt-2.5 w-full" onClick={openDiscover}>
                          <Plus className="h-3.5 w-3.5" />
                          <span>Browse departments</span>
                        </Button>
                      )}
                    </div>
                  ) : (
                    departmentChannels.map((ch) =>
                      channelRow(
                        ch.id,
                        activeChannel?.slug === ch.slug,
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
                            className="h-full w-full bg-white object-contain p-0.5 dark:bg-neutral-950"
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
                        (e) => openRoomMenu(e, ch),
                        ch.accentColor || undefined,
                        (e) => openRoomMenu(e, ch, true),
                        deptMenu?.dept.id === ch.id,
                        ch,
                      ),
                    )
                  )}
                </div>
              )}
              {isReadOnlyManager && (
                <p className="mt-3 px-2 text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400">
                  Read-only monitoring across accessible centre rooms and department desks.
                </p>
              )}
            </>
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

  /* ---------- Message pieces ---------- */

  const renderAttachment = (msg: ChatMessage, insidePoll = false) => {
    const attachments = getMessageAttachments(msg);
    if (attachments.length === 0) return null;

    if (msg.pendingOffline || attachments.every((a) => !a.url)) {
      return (
        <div className={insidePoll ? 'flex flex-wrap gap-1.5' : 'mt-1.5 flex flex-wrap gap-1.5'}>
          {attachments.map((att, idx) => (
            <div
              key={`${att.name}-${idx}`}
              className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
            >
              <Paperclip className="h-3.5 w-3.5 shrink-0" />
              <span className="max-w-[200px] truncate">{att.name}</span>
              {att.size ? (
                <span className="font-mono text-[11px] tabular-nums opacity-80">
                  {formatBytes(att.size)}
                </span>
              ) : null}
              <span className="opacity-75">(pending upload)</span>
            </div>
          ))}
        </div>
      );
    }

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
      <div className={insidePoll ? 'space-y-2' : 'mt-1.5 space-y-2'}>
        {images.length === 1 && (
          <div
            className={
              insidePoll
                ? 'block w-full overflow-hidden rounded-lg border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950'
                : 'inline-block max-w-md overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900'
            }
          >
            <button
              type="button"
              onClick={() => openLightbox(galleryItems, 0)}
              className={`group/single block overflow-hidden ${insidePoll ? 'w-full' : ''}`}
            >
              <MediaImage
                src={images[0].url}
                alt={images[0].name || 'Image attachment'}
                referrerPolicy="no-referrer"
                streamMb={videoStreamChunkMb}
                sizeBytes={images[0].size}
                lazy
                wrapperClassName={insidePoll ? 'w-full' : undefined}
                loadingWrapperClassName={insidePoll ? 'h-44 w-full' : 'h-44 w-64 max-w-full'}
                placeholderContent={
                  <div className="relative flex h-full w-full items-center justify-center">
                    <Skeleton className="h-full w-full rounded-none" />
                    <ImageIcon className="pointer-events-none absolute h-6 w-6 text-neutral-400/70 dark:text-neutral-600/70" aria-hidden />
                    <span className="sr-only">Loading photo</span>
                  </div>
                }
                className={
                  insidePoll
                    ? 'max-h-64 w-full object-contain transition-transform duration-200 group-hover/single:scale-[1.015]'
                    : 'max-h-72 max-w-full object-contain transition-transform duration-200 group-hover/single:scale-[1.015]'
                }
              />
            </button>
          </div>
        )}

        {images.length > 1 && (() => {
          const visibleImages = images.length > 4 ? images.slice(0, 4) : images;
          const extraCount = Math.max(0, images.length - 4);
          const isThreeGrid = visibleImages.length === 3;
          return (
            <div
              className={`group/bundle overflow-hidden border border-neutral-200 bg-neutral-200 dark:border-neutral-800 dark:bg-neutral-800 ${
                insidePoll ? 'block w-full rounded-lg' : 'inline-block w-full max-w-[440px] rounded-xl'
              }`}
            >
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
                          <div className="absolute inset-0 z-[2] flex flex-col items-center justify-center bg-black/60 backdrop-blur-[1px] text-white transition-colors group-hover/tile:bg-black/50">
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
            accentColor={deptAccent || '#DC2626'}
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

  /* ---------- Right panel ---------- */

  const sidePanelBody = selectedInquiry ? (
    isSelectedInquiryLocked ? (
      <div className="space-y-4 p-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-neutral-200 bg-neutral-100 text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
          <Lock className="h-5 w-5" aria-hidden />
        </div>
        <div>
          <h2 className="font-display text-base font-bold text-black dark:text-white">
            {selectedInquiry.citizenName}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
            {selectedInquiry.assignedOfficerId
              ? `Assigned to ${selectedInquiry.assignedOfficerName || 'another officer'}. Profile details and messages are restricted to the assigned officer or centre managers.`
              : 'This inquiry is unassigned. Claim it first to inspect citizen details and respond.'}
          </p>
        </div>
        {!selectedInquiry.assignedOfficerId && !isReadOnlyManager && (
          <Button
            type="button"
            size="sm"
            disabled={triageBusy || !isOnline}
            onClick={() =>
              void handleTriageInquiry({claimForSelf: true}, 'Inquiry assigned to you.')
            }
            className="w-full"
          >
            <UserCheck className="h-3.5 w-3.5" aria-hidden />
            <span>Claim inquiry</span>
          </Button>
        )}
      </div>
    ) : (
    <div className="space-y-3 p-3.5">
      <div className="rounded-lg border border-neutral-200 bg-white p-3.5 text-center dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex justify-center">
          <UserAvatar
            name={selectedInquiry.citizenName}
            color={selectedInquiry.avatarColor}
            src={selectedInquiry.avatarUrl}
            size="lg"
            online={onlineUserIds.includes(selectedInquiry.citizenId)}
          />
        </div>
        <h2 className="mt-2.5 truncate font-display text-base font-bold text-black dark:text-white">
          {selectedInquiry.citizenName}
        </h2>
        <p className="mt-0.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
          <span>{selectedInquiry.status === 'resolved' ? 'Resolved' : 'Open inquiry'}</span>
          <span aria-hidden="true"> · </span>
          <span className={PRIORITY_TEXT_CLASS[selectedInquiry.priority || 'normal']}>
            {PRIORITY_LABELS[selectedInquiry.priority || 'normal']} priority
          </span>
        </p>
        {selectedInquiry.citizenBlocked && (
          <span className="mt-1.5 inline-block rounded-md bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300">
            Blocked user
          </span>
        )}
      </div>

      {(() => {
        const panelDataAccess = selectedInquiry.citizenDataAccess;
        const panelGrants = (panelDataAccess?.activeGrants || []).filter(
          (g) => new Date(g.expiresAt).getTime() > privacyNowMs,
        );
        if (panelDataAccess?.mode !== 'request_required' || panelGrants.length === 0) {
          return null;
        }
        const scopeNames: Record<DataAccessScope, string> = {
          national_id: 'National ID',
          face: 'Face Photos',
          contact: 'Contact Details',
          all: 'Full Record',
        };
        return (
          <div className="space-y-1.5 rounded-lg border border-emerald-200 bg-emerald-50/75 p-2.5 text-[11px] dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>Active temporary access</span>
            </div>
            {panelGrants.map((grant) => {
              const countdown = formatRemainingCountdown(grant.expiresAt, privacyNowMs);
              return (
                <div
                  key={grant.id}
                  className="flex items-center justify-between gap-2 text-[10px] text-emerald-900 dark:text-emerald-200"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-semibold">{scopeNames[grant.scope]}</span>
                    <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                      {' '}
                      ·{' '}
                      {grant.scope === 'face'
                        ? `1 view${countdown ? ` (${countdown.compactLabel})` : ''}`
                        : `${grant.scope === 'all' ? 'Face: 1 view · ' : ''}${
                            countdown
                              ? `${countdown.compactLabel} (${countdown.clockLabel})`
                              : ''
                          }`}
                    </span>
                  </div>
                  {!isReadOnlyManager && (
                    <button
                      type="button"
                      disabled={revokingGrantId === grant.id || !isOnline}
                      onClick={() => void handleRevokeDataAccessGrant(grant.id)}
                      className="shrink-0 font-semibold text-red-600 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-50 dark:text-red-400"
                    >
                      {revokingGrantId === grant.id ? 'Revoking…' : 'Revoke'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        );
      })()}

      <div className="rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => toggleSectionCollapsed('profile-queue')}
            aria-expanded={!isSectionCollapsed('profile-queue')}
            className={`flex min-w-0 flex-1 items-center gap-1.5 rounded text-left text-xs font-semibold text-neutral-600 transition hover:text-black dark:text-neutral-400 dark:hover:text-white ${FOCUS_RING}`}
          >
            <ChevronDown
              aria-hidden
              className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                isSectionCollapsed('profile-queue') ? '-rotate-90' : ''
              }`}
            />
            <span className="truncate">Queue &amp; Routing</span>
          </button>
          {!isReadOnlyManager &&
            (selectedInquiry.assignedOfficerId === user.id ? (
              <button
                type="button"
                disabled={triageBusy || !isOnline}
                onClick={() =>
                  void handleTriageInquiry(
                    {assignedOfficerId: null},
                    'Inquiry released back to the unassigned queue.',
                  )
                }
                className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-neutral-600 hover:text-black hover:underline disabled:opacity-50 dark:text-neutral-400 dark:hover:text-white"
              >
                <UserMinus className="h-3 w-3" />
                <span>Release</span>
              </button>
            ) : selectedInquiry.canClaim !== false ? (
              <button
                type="button"
                disabled={triageBusy || !isOnline}
                onClick={() =>
                  void handleTriageInquiry({claimForSelf: true}, 'Inquiry assigned to you.')
                }
                className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
              >
                <UserCheck className="h-3 w-3" />
                <span>{selectedInquiry.assignedOfficerId ? 'Take over' : 'Claim'}</span>
              </button>
            ) : null)}
        </div>

        {!isSectionCollapsed('profile-queue') && (
          <div className="mt-2.5 space-y-2.5 border-t border-neutral-100 pt-2.5 text-xs dark:border-neutral-800">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                  Assigned Officer
                </label>
                <Select
                  disabled={isReadOnlyManager || triageBusy || !isOnline}
                  value={selectedInquiry.assignedOfficerId ? String(selectedInquiry.assignedOfficerId) : ''}
                  onChange={(e) =>
                    void handleTriageInquiry(
                      {assignedOfficerId: e.target.value ? Number(e.target.value) : null},
                      'Officer assignment updated.',
                    )
                  }
                  className="px-2.5 py-1.5 text-xs"
                >
                  <option value="">Unassigned</option>
                  {deskOfficers.map((off) => (
                    <option key={off.id} value={String(off.id)}>
                      {off.name} ({roleLabel(off.role)})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                  Priority &amp; Queue Order
                </label>
                <div className="flex items-center gap-1.5">
                  <Select
                    disabled={isReadOnlyManager || triageBusy || !isOnline}
                    value={selectedInquiry.priority || 'normal'}
                    onChange={(e) =>
                      void handleTriageInquiry(
                        {priority: e.target.value as InquiryPriority},
                        'Priority updated.',
                      )
                    }
                    className="flex-1 px-2.5 py-1.5 text-xs"
                  >
                    {(Object.keys(PRIORITY_LABELS) as InquiryPriority[]).map((p) => (
                      <option key={p} value={p}>
                        {PRIORITY_LABELS[p]}
                      </option>
                    ))}
                  </Select>
                  {!isReadOnlyManager && (
                    <>
                      <button
                        type="button"
                        disabled={triageBusy || !isOnline}
                        onClick={() =>
                          void handleTriageInquiry({moveDirection: 'up'}, 'Moved up in queue.')
                        }
                        title="Move client higher in queue"
                        aria-label="Move client higher in queue"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={triageBusy || !isOnline}
                        onClick={() =>
                          void handleTriageInquiry({moveDirection: 'down'}, 'Moved down in queue.')
                        }
                        title="Move client lower in queue"
                        aria-label="Move client lower in queue"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                    Stage
                  </label>
                  <Select
                    disabled={isReadOnlyManager || triageBusy || !isOnline}
                    value={selectedInquiry.queueLane || 'intake'}
                    onChange={(e) =>
                      void handleTriageInquiry(
                        {queueLane: e.target.value as InquiryQueueLane},
                        'Queue stage updated.',
                      )
                    }
                    className="px-2 py-1.5 text-xs"
                  >
                    {(Object.keys(QUEUE_LANE_LABELS) as InquiryQueueLane[]).map((lane) => (
                      <option key={lane} value={lane}>
                        {QUEUE_LANE_LABELS[lane]}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                    Ticket State
                  </label>
                  <Select
                    disabled={isReadOnlyManager || triageBusy || !isOnline}
                    value={selectedInquiry.ticketStatus || selectedInquiry.status}
                    onChange={(e) =>
                      void handleTriageInquiry(
                        {ticketStatus: e.target.value as TicketStatus},
                        'Ticket status updated.',
                      )
                    }
                    className="px-2 py-1.5 text-xs"
                  >
                    {(Object.keys(TICKET_STATUS_LABELS) as TicketStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {TICKET_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {!isReadOnlyManager && transferDestinations.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!isOnline || triageBusy}
                  onClick={() => {
                    setTransferTargetSlug(transferDestinations[0]?.slug || '');
                    setTransferModalOpen(true);
                  }}
                  className="w-full"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  <span>Transfer to another desk</span>
                </Button>
              )}
            </div>
        )}
      </div>

          <div className="rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
            {(() => {
              const dataAccess = selectedInquiry.citizenDataAccess;
              const isRequestGatedFaceAccess = dataAccess?.mode === 'request_required';
              const canAccessFacePhotos = dataAccess ? dataAccess.hasFaceAccess : true;
              const faceRequestCooldownAt = dataAccess?.nextRequestAllowedAt || null;
              const faceCooldownCountdown = formatRemainingCountdown(
                faceRequestCooldownAt,
                privacyNowMs,
              );
              const isFaceRequestInCooldown = Boolean(
                faceCooldownCountdown && !faceCooldownCountdown.isExpired,
              );
              const faceCooldownTimeLabel = faceCooldownCountdown?.clockLabel || null;
              const hasExplicitFaceGrant = Boolean(
                dataAccess?.mode === 'admin_full' ||
                  dataAccess?.activeGrants?.some(
                    (g) =>
                      (g.scope === 'face' || g.scope === 'all') &&
                      new Date(g.expiresAt).getTime() > privacyNowMs,
                  ),
              );
              const enrolledUrl =
                inquiryFaceData?.citizenFaceReferenceUrl ||
                selectedInquiry.citizenFaceReferenceUrl ||
                null;
              const enrolledAngles = (
                (inquiryFaceData?.citizenFaceReferenceAngles?.length
                  ? inquiryFaceData.citizenFaceReferenceAngles
                  : selectedInquiry.citizenFaceReferenceAngles) || []
              ).filter((a) => Boolean(a.imageUrl));
              const idSelfieUrl =
                inquiryFaceData?.citizenNationalIdSelfieUrl ||
                selectedInquiry.citizenNationalIdSelfieUrl ||
                null;
              const hasIdSelfie = Boolean(
                idSelfieUrl ||
                  inquiryFaceData?.citizenHasNationalIdSelfie ||
                  selectedInquiry.citizenHasNationalIdSelfie,
              );
              const hasAccountFace = Boolean(
                enrolledUrl ||
                  enrolledAngles.length > 0 ||
                  inquiryFaceData?.citizenHasFaceReference ||
                  selectedInquiry.citizenHasFaceReference,
              );
              const capturedAt =
                inquiryFaceData?.citizenFaceCapturedAt ||
                selectedInquiry.citizenFaceCapturedAt ||
                null;
              const accountVerifiedBefore = Boolean(
                inquiryFaceData?.citizenHasVerifiedFaceCheck ||
                  selectedInquiry.citizenHasVerifiedFaceCheck,
              );
              const latestCheck =
                inquiryFaceData?.verifications?.[0] ||
                selectedInquiry.latestFaceVerification ||
                null;
              const latestCheckAtMs = latestCheck
                ? new Date(
                    latestCheck.completedAt || latestCheck.reviewedAt || latestCheck.createdAt,
                  ).getTime()
                : NaN;
              const capturedAtMs = capturedAt ? new Date(capturedAt).getTime() : NaN;
              const isStaleFromReenroll = Boolean(
                latestCheck?.status === 'verified' &&
                  capturedAt &&
                  Number.isFinite(capturedAtMs) &&
                  Number.isFinite(latestCheckAtMs) &&
                  capturedAtMs > latestCheckAtMs + 2000,
              );
              const isMatched = Boolean(latestCheck?.status === 'verified' && !isStaleFromReenroll);
              const shouldBlurMatched = isMatched && !hasExplicitFaceGrant;

              const openPreview = (
                url: string,
                title: string,
                subtitle?: string,
                oneTimeUse = isRequestGatedFaceAccess,
              ) => {
                if (oneTimeUse) {
                  setPendingOneTimePreview({
                    url,
                    title,
                    subtitle,
                    citizenId: selectedInquiry.citizenId,
                  });
                  return;
                }
                setVerificationPreview({
                  url,
                  title,
                  subtitle,
                  oneTimeUse: false,
                  citizenId: selectedInquiry.citizenId,
                  openedAtLabel: new Date().toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                });
              };

              const extraAngles = enrolledAngles.filter((a) => a.imageUrl !== enrolledUrl);

              return (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleSectionCollapsed('profile-face')}
                      aria-expanded={!isSectionCollapsed('profile-face')}
                      className={`flex min-w-0 flex-1 items-center gap-1.5 rounded text-left text-xs font-semibold text-neutral-600 transition hover:text-black dark:text-neutral-400 dark:hover:text-white ${FOCUS_RING}`}
                    >
                      <ChevronDown
                        aria-hidden
                        className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                          isSectionCollapsed('profile-face') ? '-rotate-90' : ''
                        }`}
                      />
                      <span className="truncate">Face Verification</span>
                      {deptRequiresFace && (
                        <span className="shrink-0 text-emerald-700 dark:text-emerald-400">
                          · Required
                        </span>
                      )}
                    </button>
                    {isMatched ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" aria-hidden />
                        <span>Matched</span>
                      </span>
                    ) : (
                      !isReadOnlyManager && (
                        <button
                          type="button"
                          disabled={requestingFaceCheck || !isOnline}
                          onClick={() => void handleRequestFaceCheck()}
                          title="Ask citizen to complete a live face check"
                          className={`inline-flex shrink-0 items-center gap-1 rounded text-[11px] font-semibold text-red-600 hover:underline disabled:opacity-50 dark:text-red-400 ${FOCUS_RING}`}
                        >
                          <ScanFace className="h-3 w-3" aria-hidden />
                          <span>{requestingFaceCheck ? 'Sending…' : 'Live check'}</span>
                        </button>
                      )
                    )}
                  </div>

                  {!isSectionCollapsed('profile-face') && (
                    <div className="mt-2.5 space-y-2.5 border-t border-neutral-100 pt-2.5 text-xs dark:border-neutral-800">
                      <div className="flex items-center justify-between gap-2 rounded-md bg-neutral-50 px-2.5 py-1.5 text-[11px] dark:bg-neutral-950">
                        <span
                          className={`font-semibold ${
                            hasAccountFace || hasIdSelfie || isMatched
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-neutral-600 dark:text-neutral-400'
                          }`}
                        >
                          {hasAccountFace
                            ? 'Account Face ID active'
                            : hasIdSelfie
                              ? 'ID selfie on file'
                              : isMatched
                                ? 'Identity matched'
                                : 'No Face ID on account'}
                        </span>
                        <span className="shrink-0 text-[10px] text-neutral-500 dark:text-neutral-400">
                          {hasAccountFace
                            ? capturedAt
                              ? `Set up ${new Date(capturedAt).toLocaleDateString()}`
                              : 'Enrolled'
                            : accountVerifiedBefore
                              ? 'Prior verified check'
                              : 'Auto-enrolls on check'}
                        </span>
                      </div>
                      {isRequestGatedFaceAccess &&
                        canAccessFacePhotos &&
                        (enrolledUrl ||
                          latestCheck?.snapshotUrl ||
                          idSelfieUrl ||
                          extraAngles.length > 0) && (
                          <div className="rounded-md border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[10px] font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-300">
                            Single-use protection: viewing 1 face photo automatically revokes access afterward.
                          </div>
                        )}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-md border border-neutral-200 bg-neutral-50 p-1.5 text-center dark:border-neutral-800 dark:bg-neutral-950">
                          {enrolledUrl ? (
                            isRequestGatedFaceAccess ? (
                              <button
                                type="button"
                                onClick={() =>
                                  openPreview(
                                    enrolledUrl,
                                    'Enrolled face portrait',
                                    `${selectedInquiry.citizenName}${capturedAt ? ` · Set up ${new Date(capturedAt).toLocaleDateString()}` : ''}`,
                                    true,
                                  )
                                }
                                aria-label="View enrolled face portrait once"
                                className={`flex h-20 w-full flex-col items-center justify-center gap-1 rounded bg-neutral-900 px-1.5 text-center text-white transition hover:bg-neutral-800 dark:bg-neutral-800 dark:hover:bg-neutral-700 ${FOCUS_RING}`}
                              >
                                <Eye className="h-4 w-4 text-emerald-400" aria-hidden />
                                <span className="text-[10px] font-semibold leading-tight">
                                  View once
                                </span>
                              </button>
                            ) : shouldBlurMatched ? (
                              <div
                                className="relative mx-auto h-20 w-full overflow-hidden rounded"
                                title="Blurred for security after match"
                              >
                                <MediaImage
                                  src={enrolledUrl}
                                  alt="Enrolled portrait (blurred for security)"
                                  loading="eager"
                                  lazy={false}
                                  draggable={false}
                                  wrapperClassName="pointer-events-none h-full w-full select-none"
                                  className="pointer-events-none h-full w-full scale-110 select-none object-cover blur-md"
                                />
                                <span
                                  aria-hidden
                                  className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 text-white/90"
                                >
                                  <Lock className="h-4 w-4 drop-shadow" />
                                </span>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  openPreview(
                                    enrolledUrl,
                                    'Enrolled face portrait',
                                    `${selectedInquiry.citizenName}${capturedAt ? ` · Set up ${new Date(capturedAt).toLocaleDateString()}` : ''}`,
                                  )
                                }
                                aria-label="View enrolled face portrait full size"
                                className={`group relative block h-20 w-full overflow-hidden rounded bg-neutral-950 ${FOCUS_RING}`}
                              >
                                <MediaImage
                                  src={enrolledUrl}
                                  alt="Enrolled portrait"
                                  loading="eager"
                                  lazy={false}
                                  wrapperClassName="h-full w-full"
                                  className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                                />
                              </button>
                            )
                          ) : hasAccountFace && !canAccessFacePhotos ? (
                            <div className="flex h-20 flex-col items-center justify-center gap-1 rounded bg-neutral-100 px-1 text-[10px] text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300">
                              <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
                              <span>Protected photo</span>
                            </div>
                          ) : (
                            <div className="flex h-20 items-center justify-center text-[10px] text-neutral-400">
                              No sign-up face
                            </div>
                          )}
                          <span className="mt-1 block text-[10px] font-semibold text-neutral-500 dark:text-neutral-400">
                            Enrolled
                          </span>
                        </div>

                        <div className="rounded-md border border-neutral-200 bg-neutral-50 p-1.5 text-center dark:border-neutral-800 dark:bg-neutral-950">
                          {latestCheck?.snapshotUrl ? (
                            isRequestGatedFaceAccess ? (
                              <button
                                type="button"
                                onClick={() =>
                                  openPreview(
                                    latestCheck.snapshotUrl!,
                                    'Live verification capture',
                                    `${selectedInquiry.citizenName} · ${FACE_STATUS_LABELS[latestCheck.status]}`,
                                    true,
                                  )
                                }
                                aria-label="View live verification capture once"
                                className={`flex h-20 w-full flex-col items-center justify-center gap-1 rounded bg-neutral-900 px-1.5 text-center text-white transition hover:bg-neutral-800 dark:bg-neutral-800 dark:hover:bg-neutral-700 ${FOCUS_RING}`}
                              >
                                <Eye className="h-4 w-4 text-emerald-400" aria-hidden />
                                <span className="text-[10px] font-semibold leading-tight">
                                  View once
                                </span>
                              </button>
                            ) : shouldBlurMatched ? (
                              <div
                                className="relative mx-auto h-20 w-full overflow-hidden rounded"
                                title="Blurred for security after match"
                              >
                                <MediaImage
                                  src={latestCheck.snapshotUrl}
                                  alt="Live verification capture (blurred for security)"
                                  loading="eager"
                                  lazy={false}
                                  draggable={false}
                                  wrapperClassName="pointer-events-none h-full w-full select-none"
                                  className="pointer-events-none h-full w-full scale-110 select-none object-cover blur-md"
                                />
                                <span
                                  aria-hidden
                                  className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 text-white/90"
                                >
                                  <Lock className="h-4 w-4 drop-shadow" />
                                </span>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  openPreview(
                                    latestCheck.snapshotUrl!,
                                    'Live verification capture',
                                    `${selectedInquiry.citizenName} · ${FACE_STATUS_LABELS[latestCheck.status]}`,
                                  )
                                }
                                aria-label="View live verification capture full size"
                                className={`group relative block h-20 w-full overflow-hidden rounded bg-neutral-950 ${FOCUS_RING}`}
                              >
                                <MediaImage
                                  src={latestCheck.snapshotUrl}
                                  alt="Live verification capture"
                                  loading="eager"
                                  lazy={false}
                                  wrapperClassName="h-full w-full"
                                  className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                                />
                              </button>
                            )
                          ) : latestCheck && latestCheck.status !== 'pending' && !canAccessFacePhotos ? (
                            <div className="flex h-20 flex-col items-center justify-center gap-1 rounded bg-neutral-100 px-1 text-[10px] text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300">
                              <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
                              <span>Capture protected</span>
                            </div>
                          ) : (
                            <div className="flex h-20 items-center justify-center text-[10px] text-neutral-400">
                              {latestCheck?.status === 'pending' ? 'Awaiting capture' : 'No live capture'}
                            </div>
                          )}
                          <span className="mt-1 block text-[10px] font-semibold text-neutral-500 dark:text-neutral-400">
                            Live check
                          </span>
                        </div>
                      </div>

                      {canAccessFacePhotos && (idSelfieUrl || extraAngles.length > 0) && (
                        <div className="grid grid-cols-2 gap-2">
                          {idSelfieUrl && (
                            <div className="rounded-md border border-neutral-200 bg-neutral-50 p-1.5 text-center dark:border-neutral-800 dark:bg-neutral-950">
                              {isRequestGatedFaceAccess ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openPreview(
                                      idSelfieUrl,
                                      'ID verification selfie',
                                      `${selectedInquiry.citizenName} · Captured during National ID setup`,
                                      !dataAccess?.hasNationalIdAccess,
                                    )
                                  }
                                  aria-label="View ID verification selfie once"
                                  className={`flex h-20 w-full flex-col items-center justify-center gap-1 rounded bg-neutral-900 px-1.5 text-center text-white transition hover:bg-neutral-800 dark:bg-neutral-800 dark:hover:bg-neutral-700 ${FOCUS_RING}`}
                                >
                                  <Eye className="h-4 w-4 text-emerald-400" aria-hidden />
                                  <span className="text-[10px] font-semibold leading-tight">
                                    {dataAccess?.hasNationalIdAccess ? 'View photo' : 'View once'}
                                  </span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openPreview(
                                      idSelfieUrl,
                                      'ID verification selfie',
                                      `${selectedInquiry.citizenName} · Captured during National ID setup`,
                                    )
                                  }
                                  aria-label="View ID verification selfie full size"
                                  className={`group block h-20 w-full overflow-hidden rounded bg-neutral-950 ${FOCUS_RING}`}
                                >
                                  <MediaImage
                                    src={idSelfieUrl}
                                    alt="ID verification selfie"
                                    loading="eager"
                                    lazy={false}
                                    wrapperClassName="h-full w-full"
                                    className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                                  />
                                </button>
                              )}
                              <span className="mt-1 block text-[10px] font-semibold text-neutral-500 dark:text-neutral-400">
                                ID selfie
                              </span>
                            </div>
                          )}
                          {extraAngles.map((angle) => {
                            const angleTitle = angle.angleKey
                              .replace(/[_-]+/g, ' ')
                              .replace(/\b\w/g, (c) => c.toUpperCase());
                            return (
                              <div
                                key={`${angle.angleKey}-${angle.imageUrl}`}
                                className="rounded-md border border-neutral-200 bg-neutral-50 p-1.5 text-center dark:border-neutral-800 dark:bg-neutral-950"
                              >
                                {isRequestGatedFaceAccess ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openPreview(
                                        angle.imageUrl,
                                        `Enrolled face (${angleTitle})`,
                                        selectedInquiry.citizenName,
                                        true,
                                      )
                                    }
                                    aria-label={`View enrolled ${angleTitle} face photo once`}
                                    className={`flex h-20 w-full flex-col items-center justify-center gap-1 rounded bg-neutral-900 px-1.5 text-center text-white transition hover:bg-neutral-800 dark:bg-neutral-800 dark:hover:bg-neutral-700 ${FOCUS_RING}`}
                                  >
                                    <Eye className="h-4 w-4 text-emerald-400" aria-hidden />
                                    <span className="text-[10px] font-semibold leading-tight">
                                      View once
                                    </span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openPreview(
                                        angle.imageUrl,
                                        `Enrolled face (${angleTitle})`,
                                        selectedInquiry.citizenName,
                                      )
                                    }
                                    aria-label={`View enrolled ${angleTitle} face photo full size`}
                                    className={`group block h-20 w-full overflow-hidden rounded bg-neutral-950 ${FOCUS_RING}`}
                                  >
                                    <MediaImage
                                      src={angle.imageUrl}
                                      alt={`Enrolled face (${angleTitle})`}
                                      loading="eager"
                                      lazy={false}
                                      wrapperClassName="h-full w-full"
                                      className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                                    />
                                  </button>
                                )}
                                <span className="mt-1 block truncate text-[10px] font-semibold text-neutral-500 dark:text-neutral-400">
                                  {angleTitle}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {!canAccessFacePhotos &&
                        !isReadOnlyManager &&
                        (hasAccountFace ||
                          hasIdSelfie ||
                          Boolean(latestCheck && latestCheck.status !== 'pending')) && (
                          <button
                            type="button"
                            disabled={isFaceRequestInCooldown}
                            onClick={() => openDataAccessDialog('face', 'verify_identity')}
                            className={`flex w-full items-center justify-center gap-1.5 rounded-md border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-700 transition hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:bg-neutral-800 ${FOCUS_RING}`}
                          >
                            <KeyRound className="h-3 w-3" aria-hidden />
                            <span className="tabular-nums">
                              {isFaceRequestInCooldown && faceCooldownCountdown
                                ? `Cooldown · ${faceCooldownCountdown.compactLabel} (${faceCooldownTimeLabel})`
                                : 'Request Face photo access'}
                            </span>
                          </button>
                        )}

                      {latestCheck && (
                        <div className="rounded-md bg-neutral-50 p-2 text-[11px] dark:bg-neutral-950">
                          <div className="flex items-center justify-between gap-2 font-semibold">
                            <span
                              className={`inline-flex items-center gap-1 ${
                                latestCheck.status === 'verified'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : latestCheck.status === 'mismatch'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {latestCheck.status === 'verified' && (
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                              )}
                              <span>{FACE_STATUS_LABELS[latestCheck.status]}</span>
                            </span>
                          </div>
                          {latestCheck.summary && (
                            <p className="mt-1 text-neutral-600 dark:text-neutral-400">
                              {latestCheck.summary}
                            </p>
                          )}
                          {!isReadOnlyManager &&
                            !isMatched &&
                            latestCheck.snapshotUrl &&
                            latestCheck.status !== 'pending' &&
                            latestCheck.status !== 'verified' && (
                              <div className="mt-2 flex gap-1.5">
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="primary"
                                  disabled={reviewingFaceId === latestCheck.id || !isOnline}
                                  onClick={() => void handleReviewFaceCheck(latestCheck.id, 'verified')}
                                  className="flex-1"
                                >
                                  <ShieldCheck className="h-3 w-3" aria-hidden />
                                  <span>Confirm</span>
                                </Button>
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  disabled={reviewingFaceId === latestCheck.id || !isOnline}
                                  onClick={() => void handleReviewFaceCheck(latestCheck.id, 'mismatch')}
                                  className="flex-1"
                                >
                                  <span>Mismatch</span>
                                </Button>
                              </div>
                            )}
                        </div>
                      )}
                    </div>
                  )}
                </>
              );
            })()}
          </div>

          <div className="rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => toggleSectionCollapsed('profile-notes')}
                aria-expanded={!isSectionCollapsed('profile-notes')}
                className={`flex min-w-0 flex-1 items-center gap-1.5 rounded text-left text-xs font-semibold text-neutral-600 transition hover:text-black dark:text-neutral-400 dark:hover:text-white ${FOCUS_RING}`}
              >
                <ChevronDown
                  aria-hidden
                  className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                    isSectionCollapsed('profile-notes') ? '-rotate-90' : ''
                  }`}
                />
                <span className="truncate">Officer Notes</span>
              </button>
              <span className="text-[10px] text-neutral-400">Staff only</span>
            </div>
            {!isSectionCollapsed('profile-notes') && (
              <div className="mt-2.5 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
                <Textarea
                  rows={3}
                  disabled={isReadOnlyManager || savingInternalNotes}
                  value={internalNotesDraft}
                  onChange={(e) => setInternalNotesDraft(e.target.value)}
                  placeholder="Private handoff notes for desk officers…"
                  className="px-2.5 py-1.5 text-xs"
                />
                {!isReadOnlyManager && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={
                      savingInternalNotes ||
                      !isOnline ||
                      internalNotesDraft === (selectedInquiry.internalNotes || '')
                    }
                    onClick={() => void handleSaveInternalNotes()}
                    className="mt-2 w-full"
                  >
                    {savingInternalNotes ? 'Saving…' : 'Save handoff notes'}
                  </Button>
                )}
              </div>
            )}
          </div>

          {(() => {
            const dataAccess = selectedInquiry.citizenDataAccess;
            const isRequestGatedAccess = dataAccess?.mode === 'request_required';
            const hasContactAccess = dataAccess ? dataAccess.hasContactAccess : true;
            const hasNationalIdAccess = dataAccess ? dataAccess.hasNationalIdAccess : true;
            const hasFaceAccess = dataAccess ? dataAccess.hasFaceAccess : true;
            const hasAllAccess = hasContactAccess && hasNationalIdAccess && hasFaceAccess;
            const requestCooldownAt = dataAccess?.nextRequestAllowedAt || null;
            const requestCooldownCountdown = formatRemainingCountdown(
              requestCooldownAt,
              privacyNowMs,
            );
            const isRequestCooldownActive = Boolean(
              requestCooldownCountdown && !requestCooldownCountdown.isExpired,
            );
            const requestCooldownTimeLabel = requestCooldownCountdown?.clockLabel || null;
            const nextRecommendedScope: DataAccessScope = !hasNationalIdAccess
              ? 'national_id'
              : !hasFaceAccess
                ? 'face'
                : !hasContactAccess
                  ? 'contact'
                  : 'all';
            const hasAnyUnlockedPii = Boolean(
              selectedInquiry.citizenEmail ||
                selectedInquiry.citizenPhone ||
                selectedInquiry.citizenNationalId ||
                selectedInquiry.citizenLocation,
            );

            const detailRows: Array<{
              key: 'email' | 'phone' | 'national_id' | 'location';
              label: string;
              value: string;
              isLocked: boolean;
              requestScope?: DataAccessScope;
              requestPurpose?: DataAccessPurpose;
            }> = [
              {
                key: 'email',
                label: 'Email',
                value: selectedInquiry.citizenEmail
                  ? revealClientContact
                    ? selectedInquiry.citizenEmail
                    : maskValue(selectedInquiry.citizenEmail, 'email')
                  : selectedInquiry.citizenEmailMasked || '',
                isLocked: isRequestGatedAccess && !hasContactAccess,
                requestScope: 'contact',
                requestPurpose: 'process_application',
              },
              {
                key: 'phone',
                label: 'Phone',
                value: selectedInquiry.citizenPhone
                  ? revealClientContact
                    ? selectedInquiry.citizenPhone
                    : maskValue(selectedInquiry.citizenPhone, 'phone')
                  : selectedInquiry.citizenPhoneMasked || '',
                isLocked: isRequestGatedAccess && !hasContactAccess,
                requestScope: 'contact',
                requestPurpose: 'process_application',
              },
              {
                key: 'national_id',
                label: 'National ID',
                value: selectedInquiry.citizenNationalId
                  ? revealClientContact
                    ? selectedInquiry.citizenNationalId
                    : maskValue(selectedInquiry.citizenNationalId, 'id')
                  : selectedInquiry.citizenNationalIdMasked ||
                    (selectedInquiry.citizenHasNationalId ? 'On file (locked)' : ''),
                isLocked: isRequestGatedAccess && !hasNationalIdAccess,
                requestScope: 'national_id',
                requestPurpose: 'verify_identity',
              },
              {
                key: 'location',
                label: 'Location',
                value: selectedInquiry.citizenLocation
                  ? selectedInquiry.citizenLocation
                  : isRequestGatedAccess && !hasContactAccess
                    ? 'Protected until contact access granted'
                    : '',
                isLocked: isRequestGatedAccess && !hasContactAccess,
                requestScope: 'contact',
                requestPurpose: 'service_record',
              },
            ];

            return (
              <div className="rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleSectionCollapsed('profile-identity')}
                    aria-expanded={!isSectionCollapsed('profile-identity')}
                    className={`flex min-w-0 flex-1 items-center gap-1.5 rounded text-left text-xs font-semibold text-neutral-600 transition hover:text-black dark:text-neutral-400 dark:hover:text-white ${FOCUS_RING}`}
                  >
                    <ChevronDown
                      aria-hidden
                      className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                        isSectionCollapsed('profile-identity') ? '-rotate-90' : ''
                      }`}
                    />
                    <span className="truncate">Identity &amp; Contact</span>
                  </button>
                  {hasAnyUnlockedPii && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextReveal = !revealClientContact;
                        setRevealClientContact(nextReveal);
                        if (nextReveal && activeChannel && selectedInquiry) {
                          void api
                            .logInquiryPiiReveal(activeChannel.slug, selectedInquiry.citizenId)
                            .catch(() => {});
                        }
                      }}
                      aria-label={revealClientContact ? 'Hide personal details' : 'Reveal personal details'}
                      className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                    >
                      {revealClientContact ? (
                        <>
                          <EyeOff className="h-3 w-3" />
                          <span>Hide</span>
                        </>
                      ) : (
                        <>
                          <Eye className="h-3 w-3" />
                          <span>Reveal</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {!isSectionCollapsed('profile-identity') && (
                <div className="mt-2.5 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">

                <dl className="space-y-3 text-xs">
                  {detailRows
                    .filter((item) => item.value)
                    .map((item) => (
                      <div key={item.key}>
                        <dt className="flex items-center justify-between gap-2 text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                          <span>{item.label}</span>
                          {item.isLocked && !isReadOnlyManager && item.requestScope && (
                            <button
                              type="button"
                              disabled={isRequestCooldownActive}
                              title={
                                isRequestCooldownActive && requestCooldownTimeLabel
                                  ? `4-hour cooldown between requests · Next request allowed at ${requestCooldownTimeLabel}`
                                  : undefined
                              }
                              onClick={() =>
                                openDataAccessDialog(item.requestScope, item.requestPurpose)
                              }
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-600 hover:underline disabled:cursor-not-allowed disabled:text-neutral-400 disabled:no-underline dark:text-red-400 dark:disabled:text-neutral-500"
                            >
                              <Lock className="h-2.5 w-2.5" />
                              <span>{isRequestCooldownActive ? 'Cooldown' : 'Request'}</span>
                            </button>
                          )}
                        </dt>
                        <dd className="mt-0.5 flex flex-wrap items-center gap-1.5 break-words font-medium text-black dark:text-neutral-100">
                          <span className={item.isLocked ? 'text-neutral-500 dark:text-neutral-400' : ''}>
                            {item.value}
                          </span>
                          {item.key === 'national_id' &&
                            selectedInquiry.citizenNationalIdStatus &&
                            selectedInquiry.citizenNationalIdStatus !== 'unverified' && (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  selectedInquiry.citizenNationalIdStatus === 'verified'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : selectedInquiry.citizenNationalIdStatus === 'pending_review'
                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                      : 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                }`}
                              >
                                {selectedInquiry.citizenNationalIdStatus === 'verified'
                                  ? 'ID Verified'
                                  : selectedInquiry.citizenNationalIdStatus === 'pending_review'
                                    ? 'Pending ID Review'
                                    : 'ID Unmatched'}
                              </span>
                            )}
                        </dd>
                      </div>
                    ))}
                </dl>

                {selectedInquiry.citizenNationalIdCardUrl ||
                selectedInquiry.citizenNationalIdSelfieUrl ? (
                  <div className="mt-3 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                      <span>ID verification photos</span>
                    </div>
                    <div
                      className={`grid gap-2 ${
                        selectedInquiry.citizenNationalIdCardUrl &&
                        selectedInquiry.citizenNationalIdSelfieUrl
                          ? 'grid-cols-2'
                          : 'grid-cols-1'
                      }`}
                    >
                      {selectedInquiry.citizenNationalIdCardUrl && (
                        <div className="rounded-md border border-neutral-200 bg-neutral-50 p-1.5 text-center dark:border-neutral-800 dark:bg-neutral-950">
                          <button
                            type="button"
                            onClick={() =>
                              setVerificationPreview({
                                url: selectedInquiry.citizenNationalIdCardUrl!,
                                title: 'National ID document',
                                subtitle: selectedInquiry.citizenName,
                                openedAtLabel: new Date().toLocaleString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                }),
                              })
                            }
                            aria-label="View National ID card full size"
                            className={`group block w-full overflow-hidden rounded bg-neutral-950 ${FOCUS_RING}`}
                          >
                            <MediaImage
                              src={selectedInquiry.citizenNationalIdCardUrl}
                              alt={`${selectedInquiry.citizenName} verified National ID front`}
                              loading="eager"
                              lazy={false}
                              wrapperClassName="aspect-[16/10] w-full"
                              className="h-full w-full object-contain transition-transform duration-150 group-hover:scale-105"
                            />
                          </button>
                          <span className="mt-1 block text-[10px] font-semibold text-neutral-500 dark:text-neutral-400">
                            ID document
                          </span>
                        </div>
                      )}
                      {selectedInquiry.citizenNationalIdSelfieUrl && (
                        <div className="rounded-md border border-neutral-200 bg-neutral-50 p-1.5 text-center dark:border-neutral-800 dark:bg-neutral-950">
                          {isRequestGatedAccess && !hasNationalIdAccess ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingOneTimePreview({
                                  url: selectedInquiry.citizenNationalIdSelfieUrl!,
                                  title: 'ID verification selfie',
                                  subtitle: `${selectedInquiry.citizenName} · Captured during ID setup`,
                                  citizenId: selectedInquiry.citizenId,
                                })
                              }
                              aria-label="View ID verification selfie once"
                              className={`flex aspect-[16/10] w-full flex-col items-center justify-center gap-1 rounded bg-neutral-900 px-1.5 text-center text-white transition hover:bg-neutral-800 dark:bg-neutral-800 dark:hover:bg-neutral-700 ${FOCUS_RING}`}
                            >
                              <Eye className="h-4 w-4 text-emerald-400" aria-hidden />
                              <span className="text-[10px] font-semibold leading-tight">
                                View once
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setVerificationPreview({
                                  url: selectedInquiry.citizenNationalIdSelfieUrl!,
                                  title: 'ID verification selfie',
                                  subtitle: `${selectedInquiry.citizenName} · Captured during ID setup`,
                                  openedAtLabel: new Date().toLocaleString([], {
                                    month: 'short',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  }),
                                })
                              }
                              aria-label="View ID verification selfie full size"
                              className={`group block w-full overflow-hidden rounded bg-neutral-950 ${FOCUS_RING}`}
                            >
                              <MediaImage
                                src={selectedInquiry.citizenNationalIdSelfieUrl}
                                alt={`${selectedInquiry.citizenName} ID verification selfie`}
                                loading="eager"
                                lazy={false}
                                wrapperClassName="aspect-[16/10] w-full"
                                className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                              />
                            </button>
                          )}
                          <span className="mt-1 block text-[10px] font-semibold text-neutral-500 dark:text-neutral-400">
                            ID selfie
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  isRequestGatedAccess &&
                  !hasNationalIdAccess &&
                  (selectedInquiry.citizenHasNationalIdCard ||
                    selectedInquiry.citizenHasNationalIdSelfie) && (
                    <div className="mt-3 rounded-lg border border-dashed border-neutral-300 bg-neutral-50 p-2.5 dark:border-neutral-700 dark:bg-neutral-950">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-800 dark:text-neutral-200">
                        <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
                        <span>
                          {selectedInquiry.citizenHasNationalIdCard &&
                          selectedInquiry.citizenHasNationalIdSelfie
                            ? 'ID card & selfie on file'
                            : selectedInquiry.citizenHasNationalIdCard
                              ? 'Encrypted ID card on file'
                              : 'ID verification selfie on file'}
                        </span>
                      </div>
                      <p className="mt-1 text-[10px] text-neutral-500 dark:text-neutral-400">
                        Protected until temporary access is approved. Submit an automated National ID access request to view verification photos.
                      </p>
                      {!isReadOnlyManager && (
                        <button
                          type="button"
                          disabled={isRequestCooldownActive}
                          onClick={() => openDataAccessDialog('national_id', 'verify_identity')}
                          className={`mt-2 inline-flex items-center gap-1 rounded text-[11px] font-semibold text-red-600 hover:underline disabled:cursor-not-allowed disabled:text-neutral-400 disabled:no-underline dark:text-red-400 dark:disabled:text-neutral-500 ${FOCUS_RING}`}
                        >
                          <KeyRound className="h-3 w-3" aria-hidden />
                          <span className="tabular-nums">
                            {isRequestCooldownActive && requestCooldownCountdown
                              ? `Cooldown · ${requestCooldownCountdown.compactLabel} (${requestCooldownTimeLabel})`
                              : 'Request National ID access'}
                          </span>
                        </button>
                      )}
                    </div>
                  )
                )}

                {!isReadOnlyManager && isRequestGatedAccess && !hasAllAccess && (
                  <div className="mt-3 space-y-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                    {isRequestCooldownActive && requestCooldownCountdown && (
                      <div className="rounded-md border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[10px] font-medium tabular-nums text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-300">
                        4-hour cooldown between data access requests · {requestCooldownCountdown.compactLabel} (until{' '}
                        {requestCooldownTimeLabel}).
                      </div>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!isOnline || isRequestCooldownActive}
                      onClick={() =>
                        openDataAccessDialog(
                          nextRecommendedScope,
                          nextRecommendedScope === 'contact' ? 'process_application' : 'verify_identity',
                        )
                      }
                      className="w-full"
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden />
                      <span className="tabular-nums">
                        {isRequestCooldownActive && requestCooldownCountdown
                          ? `Cooldown · ${requestCooldownCountdown.compactLabel}`
                          : 'Request citizen data access…'}
                      </span>
                    </Button>
                  </div>
                )}
                </div>
                )}
              </div>
            );
          })()}

          {!isReadOnlyManager && (
            <Button
              size="sm"
              variant={selectedInquiry.status === 'resolved' ? 'outline' : 'primary'}
              style={
                selectedInquiry.status !== 'resolved' && deptAccent
                  ? {backgroundColor: deptAccent, borderColor: deptAccent}
                  : undefined
              }
              className="w-full"
              onClick={() =>
                void handleUpdateInquiryStatus(
                  selectedInquiry.status === 'resolved' ? 'open' : 'resolved',
                )
              }
            >
              {selectedInquiry.status === 'resolved' ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reopen inquiry</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Mark resolved</span>
                </>
              )}
            </Button>
          )}
        </div>
    )
  ) : inDept && canManageInquiries && activeChannel ? (
    <div className="space-y-4 p-3.5">
      <div>
        <CategoryHeader
          label="Desk Officers"
          count={deskOfficers.length}
          collapsible
          collapsed={isSectionCollapsed('desk-officers')}
          onToggle={() => toggleSectionCollapsed('desk-officers')}
          controlsId="side-desk-officers"
        />
        {!isSectionCollapsed('desk-officers') && (
          <div id="side-desk-officers">
            {deskOfficers.length === 0 ? (
              <p className="px-2 py-2 text-xs text-neutral-500 dark:text-neutral-400">
                No officers assigned to {activeChannel.name} yet.
              </p>
            ) : (
              <ul className="space-y-1">
                {deskOfficers.map((officer) => {
                  const isOfficerOnline =
                    liveOnlineSet.has(officer.id) || officer.id === user.id;
                  return (
                    <li
                      key={officer.id}
                      className={`flex items-center gap-2.5 rounded-md px-2 py-1.5 ${
                        isOfficerOnline ? '' : 'opacity-60'
                      }`}
                    >
                      <UserAvatar
                        name={officer.name}
                        color={officer.avatarColor}
                        src={officer.avatarUrl}
                        size="sm"
                        online={isOfficerOnline}
                      />
                      <div className="min-w-0 leading-tight">
                        <div className="truncate text-[13px] font-medium text-black dark:text-neutral-100">
                          {officer.name}
                          {officer.id === user.id ? ' (you)' : ''}
                        </div>
                        <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                          {roleLabel(officer.role)} · {isOfficerOnline ? 'Online' : 'Offline'}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
            Desk summary
          </span>
          {canEditActiveDesk && (
            <Link
              to="/department-settings"
              search={{dept: activeChannel.slug}}
              className="text-[11px] font-semibold text-red-600 hover:underline dark:text-red-400"
            >
              Manage
            </Link>
          )}
        </div>
        <dl className="mt-2.5 space-y-2 border-t border-neutral-100 pt-2.5 text-xs dark:border-neutral-800">
          <div className="flex items-start justify-between gap-2">
            <dt className="text-neutral-500 dark:text-neutral-400">Counter</dt>
            <dd className="text-right font-medium text-black dark:text-white">
              {[activeChannel.counterNumber, activeChannel.floorWing]
                .filter((v) => Boolean(v && v.trim()))
                .join(' · ') || 'Not set'}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-2">
            <dt className="text-neutral-500 dark:text-neutral-400">Hours</dt>
            <dd className="text-right">
              <span className="block font-medium text-black dark:text-white">
                {activeChannel.serviceHours?.trim() || 'Not set'}
              </span>
              {(() => {
                const status = getDeskOpenStatus(activeChannel.serviceHours);
                if (status.isOpen === null) return null;
                return (
                  <span
                    className={`mt-0.5 block text-[11px] tabular-nums ${
                      status.isOpen
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-neutral-500 dark:text-neutral-400'
                    }`}
                  >
                    <span className="font-semibold">{status.label}</span>
                    {status.detail ? ` · ${status.detail}` : ''}
                  </span>
                );
              })()}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-2">
            <dt className="text-neutral-500 dark:text-neutral-400">Face ID</dt>
            <dd className="text-right font-medium text-black dark:text-white">
              {activeChannel.requiresFaceVerification ? 'Required' : 'Optional'}
            </dd>
          </div>
          {activeChannel.servicesOffered && activeChannel.servicesOffered.trim() && (
            <div className="border-t border-neutral-100 pt-2 dark:border-neutral-800">
              <dt className="text-neutral-500 dark:text-neutral-400">Services offered</dt>
              <dd className="mt-1 text-[11px] leading-relaxed text-neutral-700 dark:text-neutral-300">
                {activeChannel.servicesOffered
                  .split(/[\r\n,;]+/)
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .slice(0, 8)
                  .join(' · ')}
              </dd>
            </div>
          )}
        </dl>
      </div>
    </div>
  ) : (
    <div className="p-3">
      {departmentMentions.length > 0 && (
        <div className="mb-4">
          <CategoryHeader
            label="Department Accounts"
            count={departmentMentions.length}
            collapsible
            collapsed={isSectionCollapsed('dept-accounts')}
            onToggle={() => toggleSectionCollapsed('dept-accounts')}
            controlsId="side-dept-accounts"
          />
          {!isSectionCollapsed('dept-accounts') && (
            <ul id="side-dept-accounts" className="space-y-0.5">
              {departmentMentions.map((dept) => (
                <li key={`dept-${dept.id}`}>
                  <Link
                    to="/departments/$slug"
                    params={{slug: dept.slug}}
                    className="flex items-center gap-2.5 rounded-md px-2 py-1.5 transition hover:bg-neutral-200/60 dark:hover:bg-neutral-800/60"
                  >
                    {dept.logoUrl ? (
                      <MediaImage
                        src={dept.logoUrl}
                        alt={dept.name}
                        wrapperClassName="h-8 w-8 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-700"
                        placeholderContent={
                          <span className="text-[10px] font-bold">{dept.shortCode}</span>
                        }
                        fallback={
                          <div
                            style={{backgroundColor: dept.accentColor || '#059669'}}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold text-white"
                          >
                            {dept.shortCode}
                          </div>
                        }
                        className="h-full w-full bg-white object-contain p-0.5 dark:bg-neutral-950"
                      />
                    ) : (
                      <div
                        style={{backgroundColor: dept.accentColor || '#059669'}}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold text-white"
                      >
                        {dept.shortCode}
                      </div>
                    )}
                    <div className="min-w-0 leading-tight">
                      <div className="truncate text-[13px] font-semibold text-black dark:text-neutral-100">
                        {dept.name}
                      </div>
                      <div
                        className="truncate font-mono text-[11px] font-semibold"
                        style={{color: dept.accentColor || '#059669'}}
                      >
                        @{dept.shortCode} · Department
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {(['Online', 'Offline'] as const).map((group) => {
        const members = channelParticipants.filter((p) =>
          group === 'Online' ? p.isOnline : !p.isOnline,
        );
        if (members.length === 0) return null;
        const sectionKey = group === 'Online' ? 'members-online' : 'members-offline';
        const listId = `side-members-${group.toLowerCase()}`;
        return (
          <div key={group} className="mb-3">
            <CategoryHeader
              label={group}
              count={members.length}
              collapsible
              collapsed={isSectionCollapsed(sectionKey)}
              onToggle={() => toggleSectionCollapsed(sectionKey)}
              controlsId={listId}
            />
            {!isSectionCollapsed(sectionKey) && (
              <ul id={listId} className="space-y-0.5">
                {members.map((p) => (
                  <li
                    key={p.id}
                    className={`group flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60 ${
                      group === 'Offline' ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <UserAvatar
                        name={p.name}
                        color={p.avatarColor}
                        src={p.avatarUrl}
                        size="sm"
                        online={p.isOnline}
                      />
                      <div className="min-w-0 leading-tight">
                        <div className="truncate text-[13px] font-medium text-black dark:text-neutral-100">
                          {p.name}
                          {p.id === user.id ? ' (you)' : ''}
                        </div>
                        <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                          {roleLabel(p.role)}
                        </div>
                      </div>
                    </div>
                    {p.id !== user.id && !isReadOnlyManager && canMessagePeerRole(p.role) && (
                      <button
                        type="button"
                        onClick={() => void handleStartPrivateChat(p.id, p.role)}
                        aria-label={`Message ${p.name} privately`}
                        title={`Message ${p.name} privately`}
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-neutral-500 opacity-0 transition hover:bg-neutral-200 hover:text-black focus:opacity-100 group-hover:opacity-100 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-white [@media(hover:none)]:opacity-100 ${FOCUS_RING}`}
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      {channelParticipants.length === 0 && departmentMentions.length === 0 && (
        <p className="px-2 py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
          No members to show.
        </p>
      )}
    </div>
  );

  const desktopSidePanel = (
    <aside
      aria-label={selectedInquiry ? 'Client profile' : 'Members'}
      className={`hidden shrink-0 flex-col overflow-hidden border-l border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950 xl:flex ${
        selectedInquiry ? 'w-80' : 'w-60'
      }`}
    >
      {selectedInquiry && (
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-neutral-200 bg-neutral-50 px-3.5 dark:border-neutral-800 dark:bg-neutral-950">
          <span className="truncate font-display text-sm font-bold text-black dark:text-white">
            Client profile
          </span>
          <span
            className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
              selectedInquiry.status === 'resolved'
                ? 'bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
            }`}
          >
            {selectedInquiry.status === 'resolved' ? 'Resolved' : 'Open'}
          </span>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">{sidePanelBody}</div>
    </aside>
  );

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-white text-black dark:bg-neutral-950 dark:text-neutral-100">
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop sidebar */}
        <aside className="hidden h-full shrink-0 lg:flex">{sidebarContent}</aside>

        {/* Mobile left drawer (swipe left to close) */}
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
                aria-label="Rooms and navigation"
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

        {/* Mobile / tablet right drawer: Members or Client Profile (swipe right to close) */}
        <AnimatePresence>
          {mobileRightDrawerOpen && activeChannel && (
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
                aria-label={selectedInquiry ? 'Client profile' : 'Members'}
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
                    {selectedInquiry ? 'Client profile' : 'Members'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileRightDrawerOpen(false)}
                    aria-label={selectedInquiry ? 'Close client profile' : 'Close members panel'}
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

        {/* Chat column */}
        <main
          {...mainSwipe.handlers}
          onDragEnter={(e) => {
            if (isReadOnlyManager || isDeptBlocked) return;
            if (!e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
            dragDepthRef.current += 1;
            setIsDraggingFiles(true);
          }}
          onDragOver={(e) => {
            if (isReadOnlyManager || isDeptBlocked) return;
            if (!e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
          }}
          onDragLeave={(e) => {
            if (isReadOnlyManager || isDeptBlocked) return;
            if (!e.dataTransfer?.types?.includes('Files')) return;
            dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
            if (dragDepthRef.current === 0) {
              setIsDraggingFiles(false);
            }
          }}
          onDrop={(e) => {
            dragDepthRef.current = 0;
            setIsDraggingFiles(false);
            if (isReadOnlyManager || isDeptBlocked) return;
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
          {/* Channel header */}
          <header
            className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-neutral-200 bg-white px-2.5 shadow-[0_1px_0_rgb(0_0_0/0.02)] sm:gap-3 sm:px-3 dark:border-neutral-800 dark:bg-neutral-950"
          >
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                aria-label={
                  isAdminOrManager && adminAttentionCount > 0
                    ? `Open rooms and conversations (${adminAttentionCount} admin updates need attention)`
                    : 'Open rooms and conversations'
                }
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

              {activeChannel ? (
                selectedInquiry ? (
                  <div className="flex min-w-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => selectCitizen(null)}
                      title="Back to desk overview"
                      aria-label="Back to desk overview"
                      className={`hidden h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-neutral-200 bg-neutral-50 px-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 hover:text-black lg:inline-flex dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Desk</span>
                    </button>
                    <button
                      type="button"
                      data-inquiry-menu-toggle="true"
                      onClick={(e) => openInquiryMenu(e, selectedInquiry, true)}
                      onContextMenu={(e) => openInquiryMenu(e, selectedInquiry, false)}
                      aria-haspopup="menu"
                      aria-expanded={inquiryMenu?.inquiry.citizenId === selectedInquiry.citizenId}
                      aria-label={`${selectedInquiry.citizenName} actions`}
                      className={`flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-left transition hover:bg-neutral-100 dark:hover:bg-neutral-900 ${
                        inquiryMenu?.inquiry.citizenId === selectedInquiry.citizenId
                          ? 'bg-neutral-100 dark:bg-neutral-900'
                          : ''
                      } ${FOCUS_RING}`}
                    >
                      <UserAvatar
                        name={selectedInquiry.citizenName}
                        color={selectedInquiry.avatarColor}
                        src={selectedInquiry.avatarUrl}
                        size="xs"
                      />
                      <span className="truncate font-display text-[15px] font-bold text-black dark:text-white">
                        {selectedInquiry.citizenName}
                      </span>
                      <ChevronDown
                        aria-hidden
                        className={`h-3.5 w-3.5 shrink-0 text-neutral-500 transition-transform duration-150 dark:text-neutral-400 ${
                          inquiryMenu?.inquiry.citizenId === selectedInquiry.citizenId
                            ? 'rotate-180'
                            : ''
                        }`}
                      />
                    </button>
                    <span
                      className={`hidden shrink-0 text-xs font-semibold sm:inline ${
                        selectedInquiry.status === 'resolved'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {selectedInquiry.status === 'resolved' ? 'Resolved' : 'Open'}
                    </span>
                    <span className="mx-1 hidden h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-800 md:block" />
                    <p className="hidden min-w-0 truncate text-xs text-neutral-500 dark:text-neutral-400 md:block xl:hidden">
                      {[
                        selectedInquiry.citizenPhone
                          ? revealClientContact
                            ? selectedInquiry.citizenPhone
                            : maskValue(selectedInquiry.citizenPhone, 'phone')
                          : selectedInquiry.citizenPhoneMasked || '',
                        selectedInquiry.citizenNationalId
                          ? `ID ${revealClientContact ? selectedInquiry.citizenNationalId : maskValue(selectedInquiry.citizenNationalId, 'id')}`
                          : selectedInquiry.citizenNationalIdMasked
                            ? `ID ${selectedInquiry.citizenNationalIdMasked}`
                            : '',
                        selectedInquiry.citizenLocation,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <p className="hidden min-w-0 truncate text-xs text-neutral-500 dark:text-neutral-400 xl:block">
                      in {activeChannel.name}
                    </p>
                  </div>
                ) : (
                  <div
                    onContextMenu={(e) => openRoomMenu(e, activeChannel)}
                    className="group/header-room flex min-w-0 items-center gap-1.5 sm:gap-2"
                  >
                    <button
                      type="button"
                      data-room-menu-toggle="true"
                      onClick={(e) => openRoomMenu(e, activeChannel, true)}
                      aria-haspopup="menu"
                      aria-expanded={deptMenu?.dept.id === activeChannel.id}
                      aria-label={`${activeChannel.isGeneral ? '#general' : isCustomRoom ? `#${activeChannel.name}` : activeChannel.name} options`}
                      className={`flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-left transition hover:bg-neutral-100 dark:hover:bg-neutral-900 ${
                        deptMenu?.dept.id === activeChannel.id
                          ? 'bg-neutral-100 dark:bg-neutral-900'
                          : ''
                      } ${FOCUS_RING}`}
                    >
                      <h1 className="truncate font-display text-[15px] font-bold text-black dark:text-white">
                        {activeChannel.isGeneral ? 'general' : activeChannel.name}
                      </h1>
                      <ChevronDown
                        aria-hidden
                        className={`h-3.5 w-3.5 shrink-0 text-neutral-500 transition-transform duration-150 dark:text-neutral-400 ${
                          deptMenu?.dept.id === activeChannel.id ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {(activeChannel.isGeneral || isCustomRoom) &&
                      activeChannel.isPublic === false && (
                        <span
                          title="Private"
                          className="hidden shrink-0 items-center text-neutral-400 sm:inline-flex dark:text-neutral-500"
                        >
                          <Lock className="h-3.5 w-3.5" aria-label="Private" />
                        </span>
                      )}
                    {activeChannel.isBlocked && (
                      <span className="shrink-0 text-xs font-semibold text-red-600 dark:text-red-400">
                        Blocked
                      </span>
                    )}
                    <span className="mx-1 hidden h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-800 md:block" />
                    <button
                      type="button"
                      onClick={() => setRulesDrawerChannel(activeChannel)}
                      title={activeChannel.description || 'View rules & description'}
                      className={`hidden min-w-0 truncate rounded px-1 py-0.5 text-left text-xs text-neutral-500 transition hover:text-black md:block dark:text-neutral-400 dark:hover:text-white ${FOCUS_RING}`}
                    >
                      {canManageInquiries
                        ? `Desk overview · ${openInquiriesCount} open · ${inquiries.length} total`
                        : isCustomRoom
                          ? `${activeChannel.isPublic !== false ? 'Public chatroom' : `${activeChannel.memberCount ?? channelParticipants.length} members`}${activeChannel.description ? ` · ${activeChannel.description}` : ''}`
                          : user.role === 'citizen' && isDepartmentRoom
                            ? `Private chat with ${activeChannel.name} officers`
                            : activeChannel.isGeneral && activeChannel.isPublic === false
                              ? `Private reception · ${activeChannel.memberCount ?? channelParticipants.length} members`
                              : activeChannel.description || 'View rules & description'}
                    </button>
                  </div>
                )
              ) : (
                <h1 className="truncate font-display text-[15px] font-bold text-black dark:text-white">
                  {centreName}
                </h1>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {selectedCitizenId !== null && (
                <button
                  type="button"
                  aria-label="Back to desk overview"
                  onClick={() => selectCitizen(null)}
                  className={`flex h-9 w-9 items-center justify-center rounded-md text-neutral-600 transition hover:bg-neutral-100 hover:text-black lg:hidden dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white ${FOCUS_RING}`}
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}

              {canManageInquiries &&
                selectedInquiry &&
                !isReadOnlyManager &&
                isOnline &&
                !selectedInquiry.assignedOfficerId && (
                  <div className="hidden items-center gap-1 md:flex">
                    <button
                      type="button"
                      disabled={triageBusy}
                      onClick={() =>
                        void handleTriageInquiry({claimForSelf: true}, 'Inquiry assigned to you.')
                      }
                      className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-neutral-200 bg-white px-2.5 text-xs font-semibold text-neutral-700 transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white disabled:opacity-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black ${FOCUS_RING}`}
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      <span>Claim</span>
                    </button>
                  </div>
                )}

              {(() => {
                // Reuse the resolved voice call action so desktop button, mobile dropdown, and /call stay in sync.
                const mobileCallAction = workspaceVoiceCallAction;

                return (
                  <>
                    {mobileCallAction && (
                      <button
                        type="button"
                        onClick={mobileCallAction.onClick}
                        aria-label={mobileCallAction.label}
                        title={mobileCallAction.label}
                        className={`hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs font-semibold transition sm:inline-flex ${FOCUS_RING} ${
                          mobileCallAction.isActive
                            ? 'border-emerald-500/50 bg-emerald-600/15 text-emerald-700 hover:bg-emerald-600/25 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : 'border-neutral-200 bg-white text-neutral-700 hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black'
                        }`}
                      >
                        <Phone
                          className={`h-3.5 w-3.5 ${
                            mobileCallAction.isActive
                              ? 'animate-pulse text-emerald-600 dark:text-emerald-400'
                              : ''
                          }`}
                        />
                        <span>{mobileCallAction.label.startsWith('Join') ? 'Join' : mobileCallAction.label.startsWith('In ') ? 'In call' : 'Call'}</span>
                      </button>
                    )}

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

                    <button
                      type="button"
                      aria-label="Centre events"
                      onClick={() => openEventsHub(null)}
                      className={`hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold text-neutral-600 transition hover:bg-neutral-100 hover:text-black sm:inline-flex dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white ${FOCUS_RING}`}
                    >
                      <CalendarDays
                        className={`h-4 w-4 ${hasTodayEvent ? 'text-red-600 dark:text-red-400' : ''}`}
                      />
                      <span className="hidden lg:inline">Events</span>
                      {upcomingEvents.length > 0 && (
                        <span className="font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                          {upcomingEvents.length}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      aria-label={
                        sidePanelOpen
                          ? selectedInquiry
                            ? 'Hide client profile'
                            : 'Hide member list'
                          : selectedInquiry
                            ? 'Show client profile'
                            : 'Show member list'
                      }
                      aria-pressed={sidePanelOpen}
                      onClick={() => setSidePanelOpen((v) => !v)}
                      className={`hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold transition xl:flex ${
                        sidePanelOpen
                          ? 'bg-neutral-200/80 text-black dark:bg-neutral-800 dark:text-white'
                          : 'text-neutral-600 hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white'
                      } ${FOCUS_RING}`}
                    >
                      <Users className="h-4 w-4" />
                      <span className="font-mono tabular-nums">{onlineCount}</span>
                    </button>

                    {activeChannel && (
                      <button
                        type="button"
                        aria-label={selectedInquiry ? 'Open client profile' : 'Open room members'}
                        aria-expanded={mobileRightDrawerOpen}
                        onClick={() => setMobileRightDrawerOpen(true)}
                        className={`hidden h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-semibold transition sm:flex xl:hidden ${
                          mobileRightDrawerOpen
                            ? 'bg-neutral-200/80 text-black dark:bg-neutral-800 dark:text-white'
                            : 'text-neutral-600 hover:bg-neutral-100 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white'
                        } ${FOCUS_RING}`}
                      >
                        <Users className="h-4 w-4" />
                        <span className="font-mono tabular-nums">
                          {selectedInquiry ? 'Profile' : onlineCount}
                        </span>
                      </button>
                    )}

                    <div className="sm:hidden">
                      <DropdownMenu
                        align="right"
                        label="Navigation and workspace menu"
                        menuClassName="w-56"
                        trigger={({open, toggle}) => (
                          <button
                            type="button"
                            onClick={toggle}
                            aria-expanded={open}
                            aria-haspopup="menu"
                            aria-label="Open navigation menu"
                            className={`flex h-9 shrink-0 items-center gap-1 rounded-md px-2 text-neutral-600 transition hover:bg-neutral-100 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white ${
                              open ? 'bg-neutral-200/80 text-black dark:bg-neutral-800 dark:text-white' : ''
                            } ${FOCUS_RING}`}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                            {isAdminOrManager && adminAttentionCount > 0 && (
                              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                                {adminAttentionCount > 99 ? '99+' : adminAttentionCount}
                              </span>
                            )}
                            <ChevronDown
                              aria-hidden
                              className={`h-3 w-3 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
                            />
                          </button>
                        )}
                      >
                        {({close}) => (
                          <>
                            <DropdownMenuItem
                              icon={
                                <CalendarDays
                                  className={`h-3.5 w-3.5 ${hasTodayEvent ? 'text-red-600 dark:text-red-400' : ''}`}
                                />
                              }
                              trailing={
                                upcomingEvents.length > 0 ? (
                                  <span className="font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                                    {upcomingEvents.length}
                                  </span>
                                ) : undefined
                              }
                              onClick={() => {
                                close();
                                openEventsHub(null);
                              }}
                            >
                              Centre events
                            </DropdownMenuItem>

                            {activeChannel && (
                              <DropdownMenuItem
                                icon={<Users className="h-3.5 w-3.5" />}
                                trailing={
                                  <span className="font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                                    {selectedInquiry ? 'View' : onlineCount}
                                  </span>
                                }
                                onClick={() => {
                                  close();
                                  setMobileRightDrawerOpen(true);
                                }}
                              >
                                {selectedInquiry ? 'Client profile' : 'Room members'}
                              </DropdownMenuItem>
                            )}

                            {mobileCallAction && (
                              <DropdownMenuItem
                                icon={
                                  <Phone
                                    className={`h-3.5 w-3.5 ${
                                      mobileCallAction.isActive
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : ''
                                    }`}
                                  />
                                }
                                active={mobileCallAction.isActive}
                                onClick={() => {
                                  close();
                                  mobileCallAction.onClick();
                                }}
                              >
                                {mobileCallAction.label}
                              </DropdownMenuItem>
                            )}

                            {isAdminOrManager && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  icon={<Shield className="h-3.5 w-3.5" />}
                                  trailing={
                                    adminAttentionCount > 0 ? (
                                      <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                                        {adminAttentionCount > 99 ? '99+' : adminAttentionCount}
                                      </span>
                                    ) : undefined
                                  }
                                  onClick={() => {
                                    close();
                                    void navigate({to: '/admin'});
                                  }}
                                >
                                  Admin console
                                </DropdownMenuItem>
                              </>
                            )}

                            {canManageInquiries &&
                              selectedInquiry &&
                              !isReadOnlyManager &&
                              isOnline && (
                                <>
                                  <DropdownMenuSeparator />
                                  {!selectedInquiry.assignedOfficerId && (
                                    <DropdownMenuItem
                                      icon={<UserCheck className="h-3.5 w-3.5" />}
                                      disabled={triageBusy}
                                      onClick={() => {
                                        close();
                                        void handleTriageInquiry(
                                          {claimForSelf: true},
                                          'Inquiry assigned to you.',
                                        );
                                      }}
                                    >
                                      Claim inquiry
                                    </DropdownMenuItem>
                                  )}
                                  {hasOpenThreadControls &&
                                    transferDestinations.length > 0 && (
                                      <DropdownMenuItem
                                        icon={<ArrowRightLeft className="h-3.5 w-3.5" />}
                                        onClick={() => {
                                          close();
                                          setTransferTargetSlug(
                                            transferDestinations[0]?.slug || '',
                                          );
                                          setTransferModalOpen(true);
                                        }}
                                      >
                                        Transfer client inquiry…
                                      </DropdownMenuItem>
                                    )}
                                </>
                              )}
                          </>
                        )}
                      </DropdownMenu>
                    </div>
                  </>
                );
              })()}
            </div>
          </header>

          {mobileSearchOpen && (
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
              {activeChannel && (() => {
                const pinnedCall =
                  activeChannel.isGeneral || isCustomRoom
                    ? voiceCall.getCallForChannel(activeChannel.id)
                    : user.role === 'citizen'
                      ? voiceCall.getCallForInquiry(activeChannel.id, user.id)
                      : selectedInquiry
                        ? voiceCall.getCallForInquiry(activeChannel.id, selectedInquiry.citizenId)
                        : null;
                if (!pinnedCall) return null;
                return (
                  <div className="relative z-20 shrink-0">
                    <VoiceCallBanner call={pinnedCall} currentUserId={user.id} />
                  </div>
                );
              })()}
              {/* Contextual next-event spotlight bar inside #general or event-linked rooms */}
              {(() => {
                if (!activeChannel) return null;
                const linkedUpcoming = upcomingEvents.find(
                  (ev) => ev.linkedChannelId === activeChannel.id,
                );
                const spotlightEvent =
                  linkedUpcoming || (activeChannel.isGeneral ? upcomingEvents[0] : undefined);
                if (!spotlightEvent || dismissedBannerEventId === spotlightEvent.id) return null;
                const accent = spotlightEvent.accentColor || '#DC2626';
                const parts = getEventCalendarParts(spotlightEvent.eventDate);
                const isToday = spotlightEvent.eventDate === todayStr;
                const hasCapacity = Boolean(
                  spotlightEvent.capacity && spotlightEvent.capacity > 0,
                );
                const isFull = Boolean(
                  hasCapacity &&
                    spotlightEvent.rsvpCount >= (spotlightEvent.capacity || 0) &&
                    !spotlightEvent.isRsvped,
                );
                return (
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-white/92 px-4 py-2 text-xs backdrop-blur-xs dark:border-neutral-800 dark:bg-neutral-900/90">
                    <button
                      type="button"
                      onClick={() => openEventsHub(spotlightEvent.id)}
                      className={`flex min-w-0 flex-1 items-center gap-2.5 text-left transition hover:opacity-85 ${FOCUS_RING}`}
                    >
                      <span
                        className="flex h-7 w-7 shrink-0 flex-col items-center justify-center rounded-md border border-neutral-200 bg-white font-mono leading-none dark:border-neutral-700 dark:bg-neutral-950"
                      >
                        <span
                          className="text-[8px] font-bold"
                          style={{color: accent}}
                        >
                          {parts.monthShort}
                        </span>
                        <span className="text-[11px] font-bold text-black tabular-nums dark:text-white">
                          {parts.dayNum}
                        </span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span
                            className="font-semibold"
                            style={{color: isToday ? accent : undefined}}
                          >
                            {isToday ? 'Today' : parts.weekday || 'Upcoming'}
                          </span>
                          <span aria-hidden="true" className="text-neutral-400">
                            ·
                          </span>
                          <span className="truncate font-semibold text-black dark:text-white">
                            {spotlightEvent.title}
                          </span>
                          <span className="hidden text-neutral-500 sm:inline dark:text-neutral-400">
                            · {formatEventTimeWindow(spotlightEvent)}
                            {spotlightEvent.location ? ` · ${spotlightEvent.location}` : ''}
                          </span>
                        </span>
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!isOnline || isFull || rsvpBusyId === spotlightEvent.id}
                        onClick={() => void handleToggleEventRsvp(spotlightEvent)}
                        style={
                          !spotlightEvent.isRsvped && !isFull
                            ? {backgroundColor: accent}
                            : undefined
                        }
                        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${FOCUS_RING} ${
                          spotlightEvent.isRsvped
                            ? 'border border-neutral-300 bg-white text-emerald-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-950 dark:text-emerald-400 dark:hover:bg-neutral-800'
                            : isFull
                              ? 'bg-neutral-200 text-neutral-500 dark:bg-neutral-800'
                              : 'text-white hover:opacity-90'
                        }`}
                      >
                        {spotlightEvent.isRsvped ? (
                          <>
                            <Check className="h-3 w-3" />
                            <span>Going ({spotlightEvent.rsvpCount})</span>
                          </>
                        ) : isFull ? (
                          <span>Full</span>
                        ) : (
                          <>
                            <CalendarCheck2 className="h-3 w-3" />
                            <span>RSVP ({spotlightEvent.rsvpCount})</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEventsHub(spotlightEvent.id)}
                        className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold text-neutral-600 hover:bg-neutral-200/70 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
                      >
                        Details
                      </button>
                      <button
                        type="button"
                        onClick={() => setDismissedBannerEventId(spotlightEvent.id)}
                        aria-label="Dismiss event spotlight"
                        className="rounded p-1 text-neutral-400 hover:bg-neutral-200/70 hover:text-black dark:hover:bg-neutral-800 dark:hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Citizen live face verification prompt inside 1:1 department chat */}
              {isDepartmentRoom &&
                user.role === 'citizen' &&
                activeChannel &&
                (() => {
                  const latestCitizenFace = citizenLatestFaceCheck;
                  if (!latestCitizenFace && !deptRequiresFace) return null;
                  const isPending = latestCitizenFace?.status === 'pending';
                  const isVerified =
                    latestCitizenFace?.status === 'verified' ||
                    (citizenHasVerifiedForDept && !isPending);
                  const isMismatch = latestCitizenFace?.status === 'mismatch';
                  const isReviewRequired = latestCitizenFace?.status === 'review_required';
                  const needsRequiredCheck =
                    deptRequiresFace && !isVerified && !citizenHasManualSubmissionForDept;
                  const showActionBtn = Boolean(
                    isPending ||
                      isMismatch ||
                      needsRequiredCheck ||
                      (isReviewRequired && faceVerificationMode === 'auto'),
                  );

                  let headline = '';
                  let detailText = '';
                  if (isPending) {
                    headline = `${activeChannel.name} requested a live face check`;
                    detailText = citizenHasFaceSetup
                      ? 'Your Face ID is already set up — run a quick live match.'
                      : 'Complete a live portrait to set up Face ID and verify.';
                  } else if (isMismatch) {
                    headline = 'Live capture did not match';
                    detailText = latestCitizenFace?.summary || '';
                  } else if (isReviewRequired) {
                    headline = 'Live face capture queued for desk review';
                    detailText = latestCitizenFace?.summary || '';
                  } else if (isVerified) {
                    headline = `Identity matched for ${activeChannel.name}`;
                    detailText = citizenHasFaceSetup
                      ? `Account Face ID active${latestCitizenFace?.summary ? ` · ${latestCitizenFace.summary}` : ''}`
                      : latestCitizenFace?.summary || '';
                  } else if (needsRequiredCheck) {
                    headline = `${activeChannel.name} requires face verification`;
                    detailText = citizenHasFaceSetup
                      ? 'Face ID already set up on your account — verify live to unlock messaging.'
                      : 'Set up and verify your Face ID in one quick capture to start messaging.';
                  }

                  const bannerKey = `${activeChannel.id}:${latestCitizenFace?.id ?? 'none'}:${
                    isVerified
                      ? 'verified'
                      : isPending
                        ? 'pending'
                        : isMismatch
                          ? 'mismatch'
                          : isReviewRequired
                            ? 'review'
                            : 'required'
                  }`;
                  if (dismissedFaceBannerKeys[bannerKey]) return null;

                  return (
                    <div
                      className={`relative z-10 flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs backdrop-blur-xs ${
                        isPending || needsRequiredCheck || isMismatch
                          ? 'border-amber-200 bg-amber-50/95 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-100'
                          : isVerified
                            ? 'border-emerald-200 bg-emerald-50/90 text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/50 dark:text-emerald-100'
                            : 'border-neutral-200 bg-white/92 text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900/90 dark:text-neutral-200'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <ScanFace
                          className={`h-4 w-4 shrink-0 ${
                            isVerified
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        />
                        <div className="min-w-0">
                          <span className="font-semibold">{headline}</span>
                          {detailText && (
                            <span className="ml-1.5 text-neutral-600 dark:text-neutral-300">
                              · {detailText}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {showActionBtn && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={!isOnline}
                            onClick={handleOpenCitizenFaceCapture}
                            className="h-7 shrink-0 px-2.5 text-[11px]"
                          >
                            <Camera className="h-3.5 w-3.5" />
                            <span>
                              {!citizenHasFaceSetup
                                ? 'Set up & verify face'
                                : isPending || needsRequiredCheck
                                  ? 'Verify face now'
                                  : 'Retry face capture'}
                            </span>
                          </Button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setDismissedFaceBannerKeys((prev) => ({...prev, [bannerKey]: true}))
                          }
                          aria-label="Dismiss face verification banner"
                          title="Dismiss"
                          className={`rounded p-1 transition ${
                            isPending || needsRequiredCheck || isMismatch
                              ? 'text-amber-800/70 hover:bg-amber-200/60 hover:text-amber-950 dark:text-amber-200/70 dark:hover:bg-amber-900/60 dark:hover:text-white'
                              : isVerified
                                ? 'text-emerald-800/70 hover:bg-emerald-200/60 hover:text-emerald-950 dark:text-emerald-200/70 dark:hover:bg-emerald-900/60 dark:hover:text-white'
                                : 'text-neutral-500 hover:bg-neutral-200/70 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white'
                          } ${FOCUS_RING}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })()}

              {/* Citizen active temporary data-access banner inside department chat */}
              {isDepartmentRoom &&
                user.role === 'citizen' &&
                activeChannel &&
                citizenActiveDeptGrants.length > 0 &&
                (() => {
                  const scopeNames: Record<string, string> = {
                    national_id: 'National ID & document',
                    face: 'Face photo (1-time view)',
                    contact: 'Contact details',
                    all: 'Full record (1-time face)',
                  };
                  return (
                    <div className="relative z-10 border-b border-emerald-200 bg-emerald-50/95 px-4 py-2 text-xs text-emerald-950 backdrop-blur-xs dark:border-emerald-900/50 dark:bg-emerald-950/55 dark:text-emerald-100">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <ShieldCheck
                            className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400"
                            aria-hidden
                          />
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-semibold">
                              Temporary access active for {activeChannel.name}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-emerald-800 dark:text-emerald-300">
                              {citizenActiveDeptGrants.map((grant) => {
                                const cd = formatRemainingCountdown(grant.expiresAt, privacyNowMs);
                                return (
                                  <span
                                    key={grant.id}
                                    className="inline-flex flex-wrap items-center gap-1.5"
                                  >
                                    <span className="font-medium">
                                      {scopeNames[grant.scope] || grant.scope}
                                    </span>
                                    {cd && (
                                      <span className="tabular-nums opacity-85">
                                        · {cd.compactLabel}
                                      </span>
                                    )}
                                    {citizenConfirmRevokeGrantId === grant.id ? (
                                      <span className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={citizenRevokingGrantId === grant.id || !isOnline}
                                          onClick={() => void handleCitizenRevokeDeptGrant(grant.id)}
                                          className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                                        >
                                          {citizenRevokingGrantId === grant.id
                                            ? 'Revoking…'
                                            : 'Confirm revoke'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setCitizenConfirmRevokeGrantId(null)}
                                          className="text-[10px] font-semibold text-neutral-600 hover:underline dark:text-neutral-300"
                                        >
                                          Cancel
                                        </button>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={citizenRevokingGrantId !== null || !isOnline}
                                        onClick={() => setCitizenConfirmRevokeGrantId(grant.id)}
                                        className="font-semibold text-red-700 hover:underline disabled:opacity-50 dark:text-red-400"
                                      >
                                        Revoke access
                                      </button>
                                    )}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                        <Link
                          to="/settings"
                          hash="privacy"
                          className={`inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-300 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 transition hover:bg-white dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-900/60 ${FOCUS_RING}`}
                        >
                          <Lock className="h-3 w-3" aria-hidden />
                          <span>Privacy log</span>
                        </Link>
                      </div>
                    </div>
                  );
                })()}

              {/* Pinned messages strip (admin-pinned messages in #general, custom chatrooms, or threads) */}
              {pinnedMessages.length > 0 && (() => {
                const latestPin = pinnedMessages[0];
                const pinSender =
                  latestPin.sendAsDepartment && latestPin.senderDepartmentName
                    ? latestPin.senderDepartmentName
                    : latestPin.senderName;
                const pinEvent = matchEventFromMessage(latestPin.content || '');
                const pinPreview = pinEvent
                  ? `Event: ${pinEvent.title}`
                  : latestPin.poll
                    ? `Poll: ${latestPin.poll.question}`
                    : latestPin.content?.trim() ||
                      attachmentSummaryLabel(
                        latestPin.attachmentType,
                        latestPin.attachmentName,
                        getMessageAttachments(latestPin).length,
                      ) ||
                      'Pinned message';

                return (
                  <div className="relative z-10 border-b border-neutral-200 bg-white/92 backdrop-blur-xs dark:border-neutral-800 dark:bg-neutral-900/90">
                    <div className="flex items-center justify-between gap-2 px-4 py-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => scrollToMessage(latestPin.id)}
                        className={`flex min-w-0 flex-1 items-center gap-2 text-left transition hover:opacity-80 ${FOCUS_RING}`}
                      >
                        <Pin
                          className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                          aria-hidden
                        />
                        <span className="shrink-0 font-semibold text-neutral-700 dark:text-neutral-200">
                          {pinSender}
                        </span>
                        <span className="min-w-0 truncate text-neutral-600 dark:text-neutral-400">
                          {pinPreview}
                        </span>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        {pinnedMessages.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setPinnedDrawerOpen((o) => !o)}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-neutral-600 hover:bg-neutral-200/70 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
                          >
                            <span className="font-mono tabular-nums">
                              {pinnedMessages.length} pinned
                            </span>
                            <ChevronDown
                              className={`h-3 w-3 transition-transform ${
                                pinnedDrawerOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                        )}
                        {canModerateMessages && (
                          <button
                            type="button"
                            disabled={pinBusyMsgId === latestPin.id || !isOnline}
                            onClick={() => void handleTogglePinMessage(latestPin)}
                            aria-label="Unpin message"
                            title="Unpin message"
                            className={`rounded p-1 text-neutral-400 hover:bg-neutral-200/70 hover:text-black dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
                          >
                            <PinOff className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {pinnedDrawerOpen && pinnedMessages.length > 1 && (
                      <div className="max-h-56 divide-y divide-neutral-200 overflow-y-auto border-t border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950">
                        {pinnedMessages.map((pm) => {
                          const pSender =
                            pm.sendAsDepartment && pm.senderDepartmentName
                              ? pm.senderDepartmentName
                              : pm.senderName;
                          const pEvent = matchEventFromMessage(pm.content || '');
                          const pText = pEvent
                            ? `Event: ${pEvent.title}`
                            : pm.poll
                              ? `Poll: ${pm.poll.question}`
                              : pm.content?.trim() ||
                                attachmentSummaryLabel(
                                  pm.attachmentType,
                                  pm.attachmentName,
                                  getMessageAttachments(pm).length,
                                ) ||
                                'Pinned message';
                          return (
                            <div
                              key={pm.id}
                              className="flex items-center justify-between gap-3 px-4 py-2 text-xs hover:bg-neutral-50 dark:hover:bg-neutral-900/60"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setPinnedDrawerOpen(false);
                                  scrollToMessage(pm.id);
                                }}
                                className={`min-w-0 flex-1 text-left ${FOCUS_RING}`}
                              >
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-black dark:text-white">
                                    {pSender}
                                  </span>
                                  <span className="font-mono text-[10px] text-neutral-400 tabular-nums">
                                    {formatTime(pm.createdAt)}
                                  </span>
                                </div>
                                <p className="mt-0.5 truncate text-neutral-600 dark:text-neutral-400">
                                  {pText}
                                </p>
                              </button>
                              {canModerateMessages && (
                                <button
                                  type="button"
                                  disabled={pinBusyMsgId === pm.id || !isOnline}
                                  onClick={() => void handleTogglePinMessage(pm)}
                                  aria-label="Unpin message"
                                  className="shrink-0 rounded p-1 text-neutral-400 hover:bg-neutral-200 hover:text-black dark:hover:bg-neutral-800 dark:hover:text-white"
                                >
                                  <PinOff className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Time-aware sponsored partner banner (non-blocked chatrooms) */}
              {activeChannel && !isDeptBlocked && (
                <ChatroomSponsorBanner channelSlug={activeChannel.slug} />
              )}

              {/* Message feed */}
              <div className="relative z-10 flex min-h-0 flex-1 flex-col">
                <div
                  ref={feedRef}
                  role="log"
                  aria-live="polite"
                  aria-label="Messages"
                  onScroll={handleFeedScroll}
                  className="flex-1 overflow-y-auto pb-4"
                >
                <div ref={feedContentRef} className="flex min-h-full flex-col">
                {canManageInquiries &&
                activeChannel &&
                selectedCitizenId === null &&
                !searchQuery.trim() ? (
                  <DepartmentDeskWorkbench
                    channel={activeChannel}
                    currentUserId={user.id}
                    inquiries={inquiries}
                    filteredInquiries={filteredInquiries}
                    deskOfficers={deskOfficers}
                    onlineUserIds={onlineUserIds}
                    isReadOnlyManager={isReadOnlyManager}
                    isOnline={isOnline}
                    triageBusy={triageBusy}
                    canEditDesk={canEditActiveDesk}
                    canEditRoomRules={canEditActiveRoomRules}
                    canRequestPoster={canRequestPoster}
                    hasGeneralRoom={Boolean(generalChannel)}
                    activeStatusFilter={clientStatusFilter}
                    activeAssignFilter={clientAssignFilter}
                    activeLaneFilter={clientLaneFilter}
                    onSelectCitizen={(cid) => selectCitizen(cid)}
                    onClaimInquiry={(cid) =>
                      void handleTriageInquiry({claimForSelf: true}, 'Inquiry assigned to you.', cid)
                    }
                    onSetQuickFilter={(status, assign) => {
                      setClientStatusFilter(status);
                      setClientAssignFilter(assign);
                      setClientLaneFilter('all');
                    }}
                    onResetFilters={() => {
                      setClientStatusFilter('all');
                      setClientAssignFilter('all');
                      setClientLaneFilter('all');
                      setClientListSearch('');
                    }}
                    onOpenRules={() => setRulesDrawerChannel(activeChannel)}
                    onOpenGeneral={() => {
                      if (generalChannel) openChannel(generalChannel.slug);
                    }}
                    onCopyDeskLink={() => {
                      const shareUrl = `${window.location.origin}/departments/${activeChannel.slug}`;
                      if (navigator.clipboard?.writeText) {
                        void navigator.clipboard.writeText(shareUrl).then(
                          () => toast.success('Department desk link copied.'),
                          () => toast.warning('Could not copy desk link.'),
                        );
                      } else {
                        toast.info(shareUrl);
                      }
                    }}
                  />
                ) : isSelectedInquiryLocked && selectedInquiry ? (
                  <div className="flex flex-1 items-center justify-center px-6 py-16">
                    <div className="max-w-md rounded-xl border border-neutral-200 bg-white p-6 text-center shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-neutral-200 bg-neutral-100 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
                        {selectedInquiry.assignedOfficerId ? (
                          <Lock className="h-5 w-5" aria-hidden />
                        ) : (
                          <UserCheck className="h-5 w-5" aria-hidden />
                        )}
                      </div>
                      <h2 className="mt-4 font-display text-lg font-semibold text-neutral-950 dark:text-white">
                        {selectedInquiry.assignedOfficerId
                          ? `Assigned to ${selectedInquiry.assignedOfficerName || 'another officer'}`
                          : 'Claim this inquiry to view messages'}
                      </h2>
                      <p className="mt-1.5 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                        {selectedInquiry.assignedOfficerId
                          ? `Only ${selectedInquiry.assignedOfficerName || 'the assigned officer'} or a centre manager can open, reply to, or manage ${selectedInquiry.citizenName}’s thread.`
                          : `${selectedInquiry.citizenName}’s inquiry (${selectedInquiry.messageCount} ${selectedInquiry.messageCount === 1 ? 'message' : 'messages'}) is waiting in the unassigned queue. Claim it to unlock the thread exclusively for you.`}
                      </p>
                      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                        {!selectedInquiry.assignedOfficerId && !isReadOnlyManager && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={triageBusy || !isOnline}
                            onClick={() =>
                              void handleTriageInquiry(
                                {claimForSelf: true},
                                'Inquiry assigned to you.',
                                selectedInquiry.citizenId,
                              )
                            }
                          >
                            <UserCheck className="h-3.5 w-3.5" aria-hidden />
                            <span>Claim &amp; open thread</span>
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => selectCitizen(null)}
                        >
                          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                          <span>Back to desk queue</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : loadingMessages ? (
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
                ) : !activeChannel ? (
                  <div className="flex flex-1 flex-col justify-end px-4 pb-8 pt-16">
                    <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                      <CentreLogo
                        logoUrl={branding?.logoUrl}
                        centerName={centreName}
                        alt={centreName}
                        size="lg"
                        className="h-full w-full border-0"
                      />
                    </div>
                    <h2 className="mt-3 font-display text-3xl font-bold text-black dark:text-white">
                      Welcome to {centreName}
                    </h2>
                    <p className="mt-1.5 max-w-xl text-sm text-neutral-600 dark:text-neutral-400">
                      {canManageChatrooms
                        ? 'No #general chatroom or accessible centre room exists yet. Create #general or a centre chatroom with public or private access.'
                        : user.role === 'citizen'
                          ? 'No chatrooms are available for your account yet. Browse service departments to start a private conversation with a desk.'
                          : 'No chatrooms are currently available for your account. Your centre administrator can create public or private rooms for staff and citizens.'}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      {canManageChatrooms && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            void navigate({
                              to: '/admin/chatrooms/new',
                              search: {type: !generalChannel ? 'general' : 'room'},
                            })
                          }
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Create #general or chatroom</span>
                        </Button>
                      )}
                      {user.role === 'citizen' && (
                        <Button type="button" size="sm" onClick={openDiscover}>
                          <Plus className="h-3.5 w-3.5" />
                          <span>Browse departments</span>
                        </Button>
                      )}
                    </div>
                  </div>
                ) : filteredMessages.length === 0 ? (
                  <div className="flex flex-1 flex-col justify-end px-4 pb-6 pt-16">
                    <div
                      className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                      style={
                        inDept && !activeChannel.logoUrl && deptAccent
                          ? {backgroundColor: deptAccent, color: '#FFFFFF'}
                          : undefined
                      }
                    >
                      {activeChannel.isGeneral ? (
                        <CentreLogo
                          logoUrl={generalChannel?.logoUrl || branding?.logoUrl}
                          centerName={centreName}
                          alt={centreName}
                          size="lg"
                          className="h-full w-full border-0"
                        />
                      ) : isCustomRoom ? (
                        <Hash className="h-8 w-8" />
                      ) : activeChannel.logoUrl ? (
                        <MediaImage
                          src={activeChannel.logoUrl}
                          alt=""
                          wrapperClassName="h-full w-full"
                          placeholderContent={<DepartmentIcon name={activeChannel.iconName} className="h-6 w-6 opacity-50" />}
                          fallback={<DepartmentIcon name={activeChannel.iconName} className="h-8 w-8" />}
                          className="h-full w-full bg-white object-contain p-1.5 dark:bg-neutral-950"
                        />
                      ) : (
                        <DepartmentIcon name={activeChannel.iconName} className="h-8 w-8" />
                      )}
                    </div>
                    <h2 className="mt-3 font-display text-3xl font-bold text-black dark:text-white">
                      {selectedInquiry
                        ? selectedInquiry.citizenName
                        : activeChannel.isGeneral
                          ? 'Welcome to #general'
                          : isCustomRoom
                            ? `Welcome to #${activeChannel.name}`
                            : `Welcome to ${activeChannel.name}`}
                    </h2>
                    <p className="mt-1.5 max-w-xl text-sm text-neutral-600 dark:text-neutral-400">
                      {activeChannel.description?.trim()
                        ? activeChannel.description
                        : activeChannel.isGeneral
                          ? activeChannel.isPublic === false
                            ? 'This is the start of private #general. Only invited members and the administrator can see messages here.'
                            : 'This is the start of #general. Messages here are visible to all citizens, department officers and administrators.'
                          : isCustomRoom
                            ? activeChannel.isPublic !== false
                              ? 'This is the start of a public Huduma Centre chatroom open to all registered users.'
                              : 'This is the start of this private Huduma Centre chatroom. Only added members and the administrator can see messages here.'
                            : user.role === 'citizen'
                              ? 'This is the start of your private chat with this desk. Share documents, photos or voice notes anytime.'
                              : 'No messages in this conversation yet.'}
                    </p>
                    {!selectedInquiry && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setRulesDrawerChannel(activeChannel)}
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                          <span>View rules &amp; description</span>
                        </Button>
                        {canEditActiveRoomRules && (
                          <Link
                            to="/channels/$channelId/rules"
                            params={{channelId: activeChannel.slug}}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 hover:text-black dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit chatroom</span>
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  (() => {
                    const showInlineAd = Boolean(
                      activeChannel &&
                        !isDeptBlocked &&
                        selectedCitizenId === null &&
                        !searchQuery.trim() &&
                        (activeChannel.isGeneral || isCustomRoom || user.role === 'citizen'),
                    );
                    let inlineAdInsertAfterIdx = -1;
                    if (showInlineAd && messageRows.length >= 4) {
                      let candidate = Math.max(0, messageRows.length - 4);
                      while (candidate > 0 && messageRows[candidate + 1]?.grouped) {
                        candidate -= 1;
                      }
                      inlineAdInsertAfterIdx = candidate;
                    }
                    const showInlineAdAboveFeed = showInlineAd && messageRows.length > 0 && messageRows.length < 4;

                    return (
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
                    {showInlineAdAboveFeed && activeChannel && (
                      <ChatroomSponsoredCard channelSlug={activeChannel.slug} />
                    )}
                    {messageRows.map(({msg, newDay, grouped}, rowIdx) => {
                    const isOwn = msg.senderId === user.id;
                    const isHighlighted = highlightedMsgId === msg.id;
                    const officerShortCode =
                      msg.senderDepartmentShortCode ||
                      (isDepartmentRoom ? activeChannel?.shortCode : undefined);
                    const officerAccentColor =
                      msg.senderDepartmentAccentColor ||
                      (isDepartmentRoom ? activeChannel?.accentColor : undefined);
                    const asDept = Boolean(msg.sendAsDepartment && (msg.senderDepartmentName || officerShortCode));
                    const displaySenderName = asDept
                      ? msg.senderDepartmentName || officerShortCode || msg.senderName
                      : msg.senderName;
                    const canAct =
                      msg.id > 0 &&
                      (!isReadOnlyManager ||
                        Boolean(
                          canManageInquiries &&
                            msg.citizenId &&
                            selectedCitizenId !== msg.citizenId,
                        ));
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
                          id={msg.id > 0 ? `msg-${msg.id}` : undefined}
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
                            ) : asDept ? (
                              msg.senderDepartmentLogoUrl ? (
                                <MediaImage
                                  src={msg.senderDepartmentLogoUrl}
                                  alt={displaySenderName}
                                  referrerPolicy="no-referrer"
                                  wrapperClassName="mt-0.5 h-9 w-9 rounded-xl border border-neutral-200 dark:border-neutral-700"
                                  placeholderContent={
                                    <span className="text-[10px] font-bold">
                                      {officerShortCode || 'DEPT'}
                                    </span>
                                  }
                                  fallback={
                                    <div
                                      style={{backgroundColor: officerAccentColor || '#059669'}}
                                      className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl text-[11px] font-bold text-white"
                                    >
                                      {officerShortCode || 'DEPT'}
                                    </div>
                                  }
                                  className="h-full w-full bg-white object-contain p-0.5 dark:bg-neutral-950"
                                />
                              ) : (
                                <div
                                  style={{backgroundColor: officerAccentColor || '#059669'}}
                                  className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl text-[11px] font-bold text-white"
                                >
                                  {officerShortCode || 'DEPT'}
                                </div>
                              )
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
                                  {msg.replyTo.sendAsDepartment && msg.replyTo.senderDepartmentName
                                    ? msg.replyTo.senderDepartmentName
                                    : msg.replyTo.senderName}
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
                                  {displaySenderName}
                                </span>
                                <time
                                  dateTime={msg.createdAt}
                                  className="font-mono text-[11px] text-neutral-400 tabular-nums dark:text-neutral-500"
                                >
                                  {formatTime(msg.createdAt)}
                                </time>
                                {msg.isPinned && (
                                  <span
                                    title="Pinned"
                                    aria-label="Pinned"
                                    className="inline-flex items-center text-amber-600 dark:text-amber-400"
                                  >
                                    <Pin className="h-3 w-3" aria-hidden />
                                  </span>
                                )}
                                {msg.pendingOffline && (
                                  <span className="text-[11px] font-medium text-red-600 dark:text-red-400">
                                    Queued offline
                                  </span>
                                )}
                                {msg.citizenName &&
                                  !activeChannel?.isGeneral &&
                                  user.role !== 'citizen' &&
                                  selectedCitizenId === null &&
                                  msg.citizenId && (
                                    <button
                                      type="button"
                                      onClick={() => selectCitizen(msg.citizenId ?? null)}
                                      className="rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-700 hover:bg-neutral-200 hover:text-black dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700 dark:hover:text-white"
                                    >
                                      in {msg.citizenName}’s chat
                                    </button>
                                  )}
                              </div>
                            )}

                            {grouped && msg.isPinned && (
                              <div
                                title="Pinned"
                                aria-label="Pinned"
                                className="mb-0.5 inline-flex items-center text-amber-600 dark:text-amber-400"
                              >
                                <Pin className="h-3 w-3" aria-hidden />
                              </div>
                            )}

                            {(() => {
                              const linkedEvent = !msg.pendingOffline
                                ? matchEventFromMessage(msg.content || '')
                                : null;
                              const visibleText = linkedEvent
                                ? extractCustomTextFromEventMessage(msg.content || '', linkedEvent)
                                : msg.content || '';

                              const eventCardNode = (() => {
                                if (!linkedEvent) return null;
                                const accent = linkedEvent.accentColor || '#DC2626';
                                const parts = getEventCalendarParts(linkedEvent.eventDate);
                                const schedule = getEventScheduleState(linkedEvent);
                                const hasCapacity = Boolean(
                                  linkedEvent.capacity && linkedEvent.capacity > 0,
                                );
                                const isFull = Boolean(
                                  hasCapacity &&
                                    linkedEvent.rsvpCount >= (linkedEvent.capacity || 0) &&
                                    !linkedEvent.isRsvped,
                                );
                                const rsvpDisabled =
                                  !isOnline ||
                                  linkedEvent.isCancelled ||
                                  schedule === 'past' ||
                                  isFull ||
                                  rsvpBusyId === linkedEvent.id;

                                return (
                                  <div className="mt-1.5 max-w-md overflow-hidden rounded-xl border border-neutral-200 bg-white/95 shadow-xs dark:border-neutral-800 dark:bg-neutral-900/95">
                                    <div className="h-0.5 w-full" style={{backgroundColor: accent}} />

                                    {/* Event text & details sit cleanly above the cover image */}
                                    <div className="p-3.5">
                                      <div className="flex items-start gap-3">
                                        <div className="flex w-11 shrink-0 flex-col items-center rounded-lg border border-neutral-200 bg-white py-1.5 text-center dark:border-neutral-800 dark:bg-neutral-950">
                                          <span
                                            className="font-mono text-[9px] font-bold"
                                            style={{color: accent}}
                                          >
                                            {parts.monthShort}
                                          </span>
                                          <span className="font-display text-base font-bold leading-tight text-black tabular-nums dark:text-white">
                                            {parts.dayNum}
                                          </span>
                                        </div>

                                        <div className="min-w-0 flex-1">
                                          <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                            <span
                                              className="font-semibold"
                                              style={{
                                                color:
                                                  schedule === 'cancelled'
                                                    ? '#DC2626'
                                                    : schedule === 'today'
                                                      ? accent
                                                      : undefined,
                                              }}
                                            >
                                              {schedule === 'cancelled'
                                                ? 'Cancelled'
                                                : schedule === 'today'
                                                  ? 'Today'
                                                  : schedule === 'past'
                                                    ? 'Completed'
                                                    : linkedEvent.category}
                                            </span>
                                            <span aria-hidden="true">·</span>
                                            <span className="tabular-nums">
                                              {parts.weekday ? `${parts.weekday}, ` : ''}
                                              {formatEventTimeWindow(linkedEvent)}
                                            </span>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => openEventsHub(linkedEvent.id)}
                                            className={`mt-0.5 block text-left font-display text-sm font-bold text-black hover:underline dark:text-white ${
                                              linkedEvent.isCancelled ? 'line-through' : ''
                                            }`}
                                          >
                                            {linkedEvent.title}
                                          </button>
                                          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                                            {linkedEvent.location && (
                                              <span className="truncate">{linkedEvent.location}</span>
                                            )}
                                            {linkedEvent.location && <span aria-hidden="true">·</span>}
                                            <span className="font-mono font-semibold text-black tabular-nums dark:text-white">
                                              {linkedEvent.rsvpCount}
                                              {hasCapacity ? ` / ${linkedEvent.capacity}` : ''} going
                                            </span>
                                          </div>
                                        </div>
                                      </div>

                                      {linkedEvent.summary && (
                                        <p className="mt-2.5 line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                                          {linkedEvent.summary}
                                        </p>
                                      )}

                                      {linkedEvent.requirements && (
                                        <p className="mt-1.5 text-[11px] text-neutral-600 dark:text-neutral-400">
                                          <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                                            Bring:
                                          </span>{' '}
                                          {linkedEvent.requirements}
                                        </p>
                                      )}
                                    </div>

                                    {linkedEvent.coverImageUrl && (
                                      <button
                                        type="button"
                                        onClick={() => openEventsHub(linkedEvent.id)}
                                        className="block h-36 w-full overflow-hidden border-y border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900"
                                      >
                                        <MediaImage
                                          src={linkedEvent.coverImageUrl}
                                          alt={linkedEvent.title}
                                          referrerPolicy="no-referrer"
                                          wrapperClassName="h-full w-full"
                                          placeholderContent={
                                            <div className="relative flex h-full w-full items-center justify-center">
                                              <Skeleton className="h-full w-full rounded-none" />
                                              <CalendarDays className="pointer-events-none absolute h-5 w-5 text-neutral-400/70 dark:text-neutral-600/70" aria-hidden />
                                              <span className="sr-only">Loading event photo</span>
                                            </div>
                                          }
                                          className="h-full w-full object-cover transition duration-200 hover:scale-[1.02]"
                                        />
                                      </button>
                                    )}

                                    <div className="flex flex-wrap items-center gap-1.5 px-3.5 py-2.5">
                                      <Button
                                        size="sm"
                                        variant={linkedEvent.isRsvped ? 'outline' : 'primary'}
                                        disabled={rsvpDisabled}
                                        style={
                                          !linkedEvent.isRsvped && !rsvpDisabled
                                            ? {backgroundColor: accent, borderColor: accent}
                                            : undefined
                                        }
                                        onClick={() => void handleToggleEventRsvp(linkedEvent)}
                                      >
                                        {linkedEvent.isRsvped ? (
                                          <>
                                            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                            <span>Going</span>
                                          </>
                                        ) : isFull ? (
                                          <span>Full</span>
                                        ) : (
                                          <>
                                            <CalendarCheck2 className="h-3.5 w-3.5" />
                                            <span>RSVP Going</span>
                                          </>
                                        )}
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => downloadEventIcs(linkedEvent, centreName)}
                                      >
                                        <Download className="h-3.5 w-3.5" />
                                        <span>.ics</span>
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => openEventsHub(linkedEvent.id)}
                                      >
                                        <span>View details</span>
                                      </Button>
                                    </div>
                                  </div>
                                );
                              })();

                              return (
                                <>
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
                                          getMessageAttachments(msg).length > 0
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
                                  ) : visibleText ? (
                                    <div className="whitespace-pre-wrap break-words text-[15px] leading-[1.4] text-neutral-900 dark:text-neutral-100">
                                      {renderMessageText(
                                        visibleText,
                                        participantNames,
                                        departmentMentions,
                                        handleOpenLink,
                                        (slug) =>
                                          void navigate({
                                            to: '/departments/$slug',
                                            params: {slug},
                                          }),
                                        msg.editedAt || (grouped && msg.pendingOffline) ? (
                                          <>
                                            {msg.editedAt && (
                                              <span
                                                title={`Edited ${formatTime(msg.editedAt)}`}
                                                className="ml-1.5 select-none text-[11px] font-normal text-neutral-400 dark:text-neutral-500"
                                              >
                                                (edited)
                                              </span>
                                            )}
                                            {grouped && msg.pendingOffline && (
                                              <span className="ml-2 text-[11px] font-medium text-red-600 dark:text-red-400">
                                                Queued offline
                                              </span>
                                            )}
                                          </>
                                        ) : undefined,
                                      )}
                                    </div>
                                  ) : !linkedEvent && !msg.poll && msg.editedAt ? (
                                    <span
                                      title={`Edited ${formatTime(msg.editedAt)}`}
                                      className="select-none text-[11px] font-normal text-neutral-400 dark:text-neutral-500"
                                    >
                                      (edited)
                                    </span>
                                  ) : null}

                                  {!msg.poll && renderAttachment(msg)}

                                  {eventCardNode}

                                  {msg.poll && (
                                    <PollCard
                                      poll={msg.poll}
                                      editedAt={msg.editedAt}
                                      media={renderAttachment(msg, true)}
                                      accentColor={
                                        activeChannel && !activeChannel.isGeneral
                                          ? activeChannel.accentColor
                                          : officerAccentColor
                                      }
                                      disabled={!isOnline || isReadOnlyManager || isDeptBlocked}
                                      busy={pollBusyId === msg.poll.id}
                                      canManageStatus={Boolean(
                                        msg.senderId === user.id ||
                                          canModerateMessages ||
                                          (user.role === 'department' &&
                                            activeChannel &&
                                            !activeChannel.isGeneral &&
                                            !isCustomRoom &&
                                            user.departmentId === activeChannel.id),
                                      )}
                                      canEditPoll={Boolean(
                                        msg.senderId === user.id &&
                                          !isReadOnlyManager &&
                                          !isDeptBlocked &&
                                          msg.id > 0,
                                      )}
                                      onVote={(optionIds) => void handleVotePoll(msg.poll!, optionIds)}
                                      onToggleClosed={(closed) =>
                                        void handleTogglePollClosed(msg.poll!, closed)
                                      }
                                      onEditPoll={() => {
                                        if (!isOnline) {
                                          toast.warning('Reconnect to the internet to edit polls.');
                                          return;
                                        }
                                        setEditingPollTarget({message: msg, poll: msg.poll!});
                                      }}
                                    />
                                  )}
                                </>
                              );
                            })()}

                            {!msg.pendingOffline &&
                              extractUrls(msg.content || '')
                                .slice(0, 2)
                                .filter((u) => !dismissedPreviews.has(`${msg.id}:${u}`))
                                .map((u) => (
                                  <LinkPreviewCard
                                    key={u}
                                    url={u}
                                    online={isOnline}
                                    onOpen={handleOpenLink}
                                    onDismiss={() =>
                                      setDismissedPreviews((prev) => new Set(prev).add(`${msg.id}:${u}`))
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
                                      disabled={isReadOnlyManager || isDeptBlocked}
                                      onClick={() => void handleToggleReaction(msg.id, rx.emoji)}
                                      className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition disabled:cursor-default ${
                                        reacted
                                          ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300'
                                          : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-neutral-700'
                                      }`}
                                    >
                                      <span>{rx.emoji}</span>
                                      <span className="font-mono text-[11px] tabular-nums">{rx.count}</span>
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
                                  setActionsMsgId((current) => (current === msg.id ? null : msg.id))
                                }
                                aria-expanded={actionsMsgId === msg.id}
                                aria-label={`Actions for message from ${displaySenderName}`}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 [@media(hover:hover)]:sr-only"
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </button>
                              <div
                                className={`absolute -top-4 right-4 z-10 items-center gap-0.5 rounded-md border border-neutral-200 bg-white p-0.5 shadow-sm group-hover:flex dark:border-neutral-700 dark:bg-neutral-900 [@media(hover:hover)]:group-focus-within:flex ${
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
                                      onClick={() => handleStartReply(msg)}
                                    >
                                      <Reply className="h-4 w-4" />
                                    </IconButton>
                                    {isOwn && !msg.poll && (
                                      <IconButton
                                        label="Edit text"
                                        className="h-7 w-7"
                                        onClick={() => handleStartEdit(msg)}
                                      >
                                        <Pencil className="h-4 w-4" />
                                      </IconButton>
                                    )}
                                    {isOwn && msg.poll && msg.id > 0 && (
                                      <IconButton
                                        label="Edit poll"
                                        className="h-7 w-7"
                                        onClick={() => {
                                          if (!isOnline) {
                                            toast.warning('Reconnect to the internet to edit polls.');
                                            return;
                                          }
                                          setEditingPollTarget({message: msg, poll: msg.poll!});
                                        }}
                                      >
                                        <Pencil className="h-4 w-4" />
                                      </IconButton>
                                    )}
                                  </>
                                )}
                                {canModerateMessages && (
                                  <IconButton
                                    label={msg.isPinned ? 'Unpin message' : 'Pin message'}
                                    active={Boolean(msg.isPinned)}
                                    className="h-7 w-7"
                                    disabled={pinBusyMsgId === msg.id || !isOnline}
                                    onClick={() => void handleTogglePinMessage(msg)}
                                  >
                                    {msg.isPinned ? (
                                      <PinOff className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                                    ) : (
                                      <Pin className="h-4 w-4" />
                                    )}
                                  </IconButton>
                                )}
                                {canManageInquiries &&
                                  isReadOnlyManager &&
                                  msg.citizenId &&
                                  selectedCitizenId !== msg.citizenId && (
                                    <button
                                      type="button"
                                      onClick={() => selectCitizen(msg.citizenId ?? null)}
                                      className="rounded px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                                    >
                                      View thread
                                    </button>
                                  )}
                                {isOwn && !isReadOnlyManager && (
                                  <IconButton
                                    label={
                                      getMessageAttachments(msg).length > 0
                                        ? 'Delete message and uploaded media'
                                        : 'Delete message'
                                    }
                                    className="h-7 w-7 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                    onClick={() => setDeleteConfirm({msg, mode: 'message'})}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </IconButton>
                                )}
                                {!isOwn && canModerateMessages && getMessageAttachments(msg).length === 0 && (
                                  <IconButton
                                    label="Remove message"
                                    className="h-7 w-7 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                    onClick={() => setDeleteConfirm({msg, mode: 'moderate'})}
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
                        {showInlineAd && activeChannel && rowIdx === inlineAdInsertAfterIdx && (
                          <ChatroomSponsoredCard channelSlug={activeChannel.slug} />
                        )}
                      </React.Fragment>
                    );
                  })}
                  </>
                    );
                  })()
                )}

                {uploadingMessage &&
                  uploadingMessage.channelSlug === activeChannel?.slug &&
                  (selectedCitizenId === null || uploadingMessage.citizenId === selectedCitizenId) && (
                    <div
                      aria-live="polite"
                      className="mt-3.5 flex gap-4 bg-neutral-50/70 px-4 py-2 dark:bg-neutral-900/40"
                    >
                      <div className="w-10 shrink-0">
                        {uploadingMessage.sendAsDepartment &&
                        uploadingMessage.senderDepartmentName ? (
                          uploadingMessage.senderDepartmentLogoUrl ? (
                            <MediaImage
                              src={uploadingMessage.senderDepartmentLogoUrl}
                              alt=""
                              wrapperClassName="mt-0.5 h-9 w-9 rounded-xl border border-neutral-200 dark:border-neutral-700"
                              fallback={
                                <div
                                  style={{
                                    backgroundColor:
                                      uploadingMessage.senderDepartmentAccentColor || '#059669',
                                  }}
                                  className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl text-[11px] font-bold text-white"
                                >
                                  {uploadingMessage.senderDepartmentShortCode || 'DEPT'}
                                </div>
                              }
                              className="h-full w-full bg-white object-contain p-0.5 dark:bg-neutral-950"
                            />
                          ) : (
                            <div
                              style={{
                                backgroundColor:
                                  uploadingMessage.senderDepartmentAccentColor || '#059669',
                              }}
                              className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl text-[11px] font-bold text-white"
                            >
                              {uploadingMessage.senderDepartmentShortCode || 'DEPT'}
                            </div>
                          )
                        ) : (
                          <UserAvatar
                            name={user.name}
                            color={user.avatarColor}
                            src={user.avatarUrl}
                            size="md"
                            className="mt-0.5"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] font-semibold text-black dark:text-white">
                            {uploadingMessage.sendAsDepartment &&
                            uploadingMessage.senderDepartmentName
                              ? uploadingMessage.senderDepartmentName
                              : user.name}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            <span>
                              Uploading media · {uploadingMessage.percent}%
                            </span>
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
                              className="h-full rounded-full transition-[width] duration-150"
                              style={{
                                width: `${Math.max(4, uploadingMessage.percent)}%`,
                                backgroundColor: deptAccent || '#DC2626',
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                {activeChannel &&
                  !isDeptBlocked &&
                  selectedCitizenId === null &&
                  !searchQuery.trim() &&
                  messageRows.length === 0 &&
                  (activeChannel.isGeneral || isCustomRoom || user.role === 'citizen') && (
                    <ChatroomSponsoredCard channelSlug={activeChannel.slug} />
                  )}
                {activeChannel &&
                  isDepartmentRoom &&
                  user.role === 'citizen' &&
                  allMessages.length > 0 &&
                  allMessages[allMessages.length - 1]?.status === 'resolved' && (
                    <InquiryFeedbackCard
                      channelSlug={activeChannel.slug}
                      departmentName={activeChannel.name}
                      accentColor={deptAccent || '#059669'}
                    />
                  )}
                </div>
                </div>

                <AnimatePresence>
                  {showJumpToBottom && allMessages.length > 0 && !loadingMessages && (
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
                        <ArrowDown
                          className="h-3.5 w-3.5 text-red-600 dark:text-red-400"
                          aria-hidden
                        />
                        <span>
                          {unreadWhileScrolled > 0
                            ? `${unreadWhileScrolled} new · Jump to latest`
                            : restoredFromLastScroll
                              ? 'Last viewed · Jump to latest'
                              : 'Jump to latest'}
                        </span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Composer */}
              {activeChannel && !(canManageInquiries && selectedCitizenId === null) && (
                <div className="relative z-10 shrink-0 px-4 pb-1 pt-1">
                  {isDepartmentRoom &&
                    user.role === 'citizen' &&
                    !isDeptBlocked &&
                    (() => {
                      const status = getDeskOpenStatus(activeChannel.serviceHours);
                      if (status.isOpen !== false) return null;
                      return (
                        <div className="mb-1.5 flex flex-wrap items-center gap-x-1.5 px-1 text-[11px] text-neutral-600 dark:text-neutral-400">
                          <Clock className="h-3 w-3 shrink-0" aria-hidden />
                          <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                            Desk closed now
                          </span>
                          {status.detail && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">{status.detail}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>You can still leave a message and officers will reply when open.</span>
                        </div>
                      );
                    })()}
                  {isReadOnlyManager ? (
                    <div className="flex items-center gap-2 rounded-lg bg-neutral-100 px-4 py-3 text-sm text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300">
                      <Lock className="h-4 w-4 shrink-0 text-neutral-500" aria-hidden />
                      <span>You’re monitoring this room in read-only mode and can’t send messages.</span>
                    </div>
                  ) : isSelectedInquiryLocked && selectedInquiry ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-100 px-4 py-3 text-sm text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                      <span className="inline-flex items-center gap-2">
                        <Lock className="h-4 w-4 shrink-0 text-neutral-500" aria-hidden />
                        <span>
                          {selectedInquiry.assignedOfficerId
                            ? `This inquiry is locked and assigned to ${selectedInquiry.assignedOfficerName || 'another officer'}.`
                            : 'Claim this inquiry to view messages and send a reply.'}
                        </span>
                      </span>
                      {!selectedInquiry.assignedOfficerId && !isReadOnlyManager && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={triageBusy || !isOnline}
                          onClick={() =>
                            void handleTriageInquiry(
                              {claimForSelf: true},
                              'Inquiry assigned to you.',
                              selectedInquiry.citizenId,
                            )
                          }
                        >
                          <UserCheck className="h-3.5 w-3.5" aria-hidden />
                          <span>Claim inquiry</span>
                        </Button>
                      )}
                    </div>
                  ) : isDeptBlocked ? (
                    <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                      <Lock className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden />
                      <span>This room is blocked by the centre administrator. New messages are disabled.</span>
                    </div>
                  ) : isDepartmentRoom &&
                    user.role === 'citizen' &&
                    deptRequiresFace &&
                    loadingInquiryFaceData &&
                    isOnline ? (
                    <div className="flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
                      <span>Checking face verification requirement for {activeChannel.name}…</span>
                    </div>
                  ) : citizenBlockedByDeptFaceReq ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-100">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <ScanFace
                          className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400"
                          aria-hidden
                        />
                        <div className="min-w-0">
                          <div className="font-semibold">
                            {citizenHasFaceSetup
                              ? `Verify with your enrolled Face ID to message ${activeChannel.name}`
                              : `Set up & verify your Face ID to message ${activeChannel.name}`}
                          </div>
                          <div className="mt-0.5 text-neutral-700 dark:text-neutral-300">
                            {citizenHasFaceSetup
                              ? 'Your account already has a Face ID set up — complete a quick live match to start messaging.'
                              : 'Capture a quick live portrait to save your account Face ID and unlock messaging in one step.'}
                          </div>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={!isOnline}
                        onClick={handleOpenCitizenFaceCapture}
                        className="shrink-0"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        <span>
                          {citizenHasFaceSetup ? 'Verify face now' : 'Set up & verify face'}
                        </span>
                      </Button>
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

                      {canToggleReplyIdentity && myManagedDepartment && (
                        <div className="mb-2 flex flex-wrap items-center gap-2 px-1 text-xs">
                          <span className="shrink-0 font-medium text-neutral-500 dark:text-neutral-400">
                            Replying as
                          </span>
                          <div
                            role="radiogroup"
                            aria-label={`Reply identity in ${activeChannel.isGeneral ? '#general' : activeChannel.name}`}
                            onKeyDown={(e) => {
                            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                              e.preventDefault();
                              setReplyIdentity(effectiveReplyAsDept ? 'personal' : 'department');
                            }
                          }}
                          className="inline-flex max-w-full items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 dark:border-neutral-800 dark:bg-neutral-900"
                        >
                          <button
                            type="button"
                            role="radio"
                            aria-checked={effectiveReplyAsDept}
                            onClick={() => setReplyIdentity('department')}
                            className={`inline-flex min-h-[34px] min-w-0 items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-red-600 ${
                              effectiveReplyAsDept
                                ? 'bg-white text-black shadow-xs ring-1 ring-neutral-200/80 dark:bg-neutral-800 dark:text-white dark:ring-neutral-700'
                                : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                            }`}
                          >
                            {myManagedDepartment.logoUrl ? (
                              <MediaImage
                                src={myManagedDepartment.logoUrl}
                                alt=""
                                wrapperClassName="h-5 w-5 shrink-0 rounded"
                                fallback={
                                  <span
                                    aria-hidden
                                    style={{backgroundColor: myManagedDepartment.accentColor || '#059669'}}
                                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[9px] font-bold leading-none text-white"
                                  >
                                    {myManagedDepartment.shortCode.slice(0, 2)}
                                  </span>
                                }
                                className="h-full w-full bg-white object-contain p-0.5 dark:bg-neutral-950"
                              />
                            ) : (
                              <span
                                aria-hidden
                                style={{backgroundColor: myManagedDepartment.accentColor || '#059669'}}
                                className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[9px] font-bold leading-none text-white"
                              >
                                {myManagedDepartment.shortCode.slice(0, 2)}
                              </span>
                            )}
                            <span className="max-w-[160px] truncate sm:max-w-[220px]">
                              {myManagedDepartment.shortCode} · {myManagedDepartment.name}
                            </span>
                          </button>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={!effectiveReplyAsDept}
                            onClick={() => setReplyIdentity('personal')}
                            className={`inline-flex min-h-[34px] min-w-0 items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-red-600 ${
                              !effectiveReplyAsDept
                                ? 'bg-white text-black shadow-xs ring-1 ring-neutral-200/80 dark:bg-neutral-800 dark:text-white dark:ring-neutral-700'
                                : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                            }`}
                          >
                            <UserAvatar
                              name={user.name}
                              color={user.avatarColor}
                              src={user.avatarUrl}
                              size="2xs"
                            />
                            <span className="max-w-[160px] truncate sm:max-w-[200px]">
                              {user.name}{' '}
                              <span className="font-normal text-neutral-500 dark:text-neutral-400">
                                (Personal)
                              </span>
                            </span>
                          </button>
                        </div>
                      </div>
                    )}

                    {isOwnDepartmentRoom && myManagedDepartment && (
                      <div className="mb-1.5 flex items-center gap-1.5 px-1 text-xs text-neutral-500 dark:text-neutral-400">
                        <span>Replying as</span>
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                          {myManagedDepartment.name} ({myManagedDepartment.shortCode})
                        </span>
                      </div>
                    )}

                    {(() => {
                      const showComposerLinkPreview = Boolean(
                        composerPreviewUrl && !dismissedComposerUrls.has(composerPreviewUrl),
                      );
                      const hasComposerTray = Boolean(
                        replyToMessage || attachedFiles.length > 0 || showComposerLinkPreview,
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
                          {replyToMessage && (
                            <div className="flex items-center justify-between gap-3 rounded-t-lg border-b border-neutral-200/70 bg-neutral-200/70 px-3 py-1.5 text-xs text-neutral-600 dark:border-neutral-700/70 dark:bg-neutral-800 dark:text-neutral-300">
                              <span className="min-w-0 truncate">
                                Replying to{' '}
                                <span className="font-semibold text-black dark:text-white">
                                  {replyToMessage.sendAsDepartment && replyToMessage.senderDepartmentName
                                    ? replyToMessage.senderDepartmentName
                                    : replyToMessage.senderName}
                                </span>
                                <span className="ml-2 text-neutral-500 dark:text-neutral-400">
                                  {replyToMessage.content ||
                                    (replyToMessage.poll
                                      ? `Poll: ${replyToMessage.poll.question}`
                                      : attachmentSummaryLabel(
                                          replyToMessage.attachmentType,
                                          replyToMessage.attachmentName,
                                          getMessageAttachments(replyToMessage).length,
                                        ))}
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
                            <div className={replyToMessage ? '' : 'overflow-hidden rounded-t-lg'}>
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
                                replyToMessage || showComposerLinkPreview ? '' : 'rounded-t-lg'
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
                                        backgroundColor:
                                          capacityPct > 85 ? '#DC2626' : deptAccent || '#059669',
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
                                          accentColor={deptAccent || '#DC2626'}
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
                                  className="h-full transition-[width] duration-150"
                                  style={{
                                    width: `${Math.max(5, uploadingMessage.percent)}%`,
                                    backgroundColor: deptAccent || '#DC2626',
                                  }}
                                />
                              </div>
                            )}
                            <SlashCommandPalette
                              open={Boolean(slashTrigger)}
                              mode={slashTrigger?.mode || 'command'}
                              headerTitle={
                                slashTrigger?.mode === 'arg'
                                  ? slashTrigger.commandName === 'dm' ||
                                    slashTrigger.commandName === 'message' ||
                                    slashTrigger.commandName === 'pm'
                                    ? 'Open direct message'
                                    : slashTrigger.commandName === 'priority'
                                      ? 'Set inquiry priority'
                                      : slashTrigger.commandName === 'queue'
                                        ? 'Filter citizen queue'
                                        : slashTrigger.commandName === 'as'
                                          ? 'Choose reply identity'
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
                              commands={filteredSlashCommands}
                              argOptions={slashArgOptions}
                              highlightIdx={slashHighlightIdx}
                              emptyLabel={
                                slashTrigger?.mode === 'arg'
                                  ? 'No matching options.'
                                  : 'No matching command. Try /help.'
                              }
                              accentColor={deptAccent || '#DC2626'}
                              onSelectCommand={(cmd) =>
                                handleSelectSlashCommand(cmd, cmd.prefersArgFill ? 'fill' : 'run')
                              }
                              onSelectArgOption={(opt) => opt.onSelect()}
                            />

                            <AnimatePresence>
                              {mentionTrigger && !isDepartmentRoom && (
                                <motion.div
                                  initial={{opacity: 0, y: 6}}
                                  animate={{opacity: 1, y: 0}}
                                  exit={{opacity: 0, y: 4}}
                                  transition={FAST_TRANSITION}
                                  className="absolute bottom-full left-0 right-0 z-30 mb-2 overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-900"
                                >
                                  <div className="flex items-center justify-between border-b border-neutral-100 bg-neutral-50 px-3.5 py-2 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-400">
                                    <span>
                                      Mention Department or Member in{' '}
                                      {activeChannel?.isGeneral ? '#general' : activeChannel?.name}
                                    </span>
                                    <span className="hidden font-mono text-[10px] font-normal text-neutral-400 sm:inline">
                                      ↑↓ navigate · Enter select
                                    </span>
                                  </div>
                                  <div className="max-h-56 overflow-y-auto p-1">
                                    {filteredMentions.length === 0 ? (
                                      <div className="px-3 py-3 text-xs text-neutral-500 dark:text-neutral-400">
                                        No matching departments or users in this chat.
                                      </div>
                                    ) : (
                                      filteredMentions.map((option, idx) => {
                                        const isSelectedRow = idx === mentionHighlightIdx;
                                        if (option.kind === 'department') {
                                          const d = option.dept;
                                          return (
                                            <button
                                              key={`dept-${d.id}`}
                                              type="button"
                                              onMouseDown={(ev) => {
                                                ev.preventDefault();
                                                handleSelectMention(option);
                                              }}
                                              className={`flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left transition ${
                                                isSelectedRow
                                                  ? 'bg-neutral-100 dark:bg-neutral-800'
                                                  : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                                              }`}
                                            >
                                              <div className="flex min-w-0 items-center gap-2.5">
                                                {d.logoUrl ? (
                                                  <MediaImage
                                                    src={d.logoUrl}
                                                    alt={d.name}
                                                    wrapperClassName="h-6 w-6 shrink-0 rounded-md border border-neutral-200 dark:border-neutral-700"
                                                    fallback={
                                                      <div
                                                        style={{backgroundColor: d.accentColor || '#059669'}}
                                                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[9px] font-bold text-white"
                                                      >
                                                        {d.shortCode}
                                                      </div>
                                                    }
                                                    className="h-full w-full object-cover"
                                                  />
                                                ) : (
                                                  <div
                                                    style={{backgroundColor: d.accentColor || '#059669'}}
                                                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[9px] font-bold text-white"
                                                  >
                                                    {d.shortCode}
                                                  </div>
                                                )}
                                                <div className="min-w-0">
                                                  <span
                                                    className="mr-1.5 font-mono text-xs font-bold"
                                                    style={{color: d.accentColor || '#059669'}}
                                                  >
                                                    @{d.shortCode}
                                                  </span>
                                                  <span className="truncate text-sm font-semibold text-black dark:text-white">
                                                    {d.name}
                                                  </span>
                                                </div>
                                              </div>
                                              <span
                                                style={{color: d.accentColor || '#059669'}}
                                                className="shrink-0 text-[11px] font-semibold"
                                              >
                                                Department
                                              </span>
                                            </button>
                                          );
                                        }
                                        const participant = option.participant;
                                        return (
                                          <button
                                            key={`user-${participant.id}`}
                                            type="button"
                                            onMouseDown={(ev) => {
                                              ev.preventDefault();
                                              handleSelectMention(option);
                                            }}
                                            className={`flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left transition ${
                                              isSelectedRow
                                                ? 'bg-neutral-100 dark:bg-neutral-800'
                                                : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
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
                                              <span className="truncate text-sm font-semibold text-black dark:text-white">
                                                {participant.name}
                                                {participant.id === user.id ? ' (you)' : ''}
                                              </span>
                                            </div>
                                            <span className="shrink-0 text-xs text-neutral-500 dark:text-neutral-400">
                                              {roleLabel(participant.role)}
                                            </span>
                                          </button>
                                        );
                                      })
                                    )}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>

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
                                  detectMentionTrigger(val, caret);
                                  if (activeChannel) {
                                    const isGroupRoom = Boolean(
                                      activeChannel.isGeneral || isCustomRoom,
                                    );
                                    const targetCid = isGroupRoom
                                      ? null
                                      : user.role === 'citizen'
                                        ? user.id
                                        : selectedCitizenId;
                                    if (val.trim().length > 0) {
                                      sendTyping(activeChannel.id, isGroupRoom, targetCid);
                                    } else {
                                      stopTyping(activeChannel.id, isGroupRoom, targetCid);
                                    }
                                  }
                                }}
                                onKeyDown={(e) => {
                                  // Enter confirms text in input-method editors; it isn't "send".
                                  if (e.nativeEvent.isComposing) return;
                                  if (slashTrigger) {
                                    const activeLen =
                                      slashTrigger.mode === 'command'
                                        ? filteredSlashCommands.length
                                        : slashArgOptions.length;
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
                                            filteredSlashCommands[
                                              Math.min(slashHighlightIdx, activeLen - 1)
                                            ];
                                          if (picked) {
                                            handleSelectSlashCommand(
                                              picked,
                                              picked.prefersArgFill ? 'fill' : 'run',
                                            );
                                          }
                                        } else {
                                          const pickedOpt =
                                            slashArgOptions[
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
                                            filteredSlashCommands[
                                              Math.min(slashHighlightIdx, activeLen - 1)
                                            ];
                                          if (picked) {
                                            handleSelectSlashCommand(
                                              picked,
                                              picked.prefersArgFill ? 'fill' : 'run',
                                            );
                                          }
                                        } else {
                                          const pickedOpt =
                                            slashArgOptions[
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

                                  if (mentionTrigger && filteredMentions.length > 0) {
                                    if (e.key === 'ArrowDown') {
                                      e.preventDefault();
                                      setMentionHighlightIdx((idx) => (idx + 1) % filteredMentions.length);
                                      return;
                                    }
                                    if (e.key === 'ArrowUp') {
                                      e.preventDefault();
                                      setMentionHighlightIdx(
                                        (idx) => (idx - 1 + filteredMentions.length) % filteredMentions.length,
                                      );
                                      return;
                                    }
                                    if (e.key === 'Enter' || e.key === 'Tab') {
                                      e.preventDefault();
                                      // The list can shrink while open, so keep the index in range.
                                      handleSelectMention(
                                        filteredMentions[Math.min(mentionHighlightIdx, filteredMentions.length - 1)],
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
                                aria-label={composerPlaceholder}
                                placeholder={composerPlaceholder}
                                wrapperClassName="min-w-0 flex-1"
                                inputClassName="max-h-32 min-h-[36px] px-2 py-2 text-[15px] leading-[1.4]"
                              />
                            )}

                            {!recording && !isDepartmentRoom && (
                              <IconButton
                                label="Mention someone"
                                className="hidden h-9 w-9 sm:flex"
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
                              >
                                <AtSign className="h-5 w-5" />
                              </IconButton>
                            )}

                            {!recording && !isDepartmentRoom && (
                              <IconButton
                                label="Create poll"
                                disabled={!isOnline}
                                className="h-9 w-9"
                                onClick={() => setShowPollComposer(true)}
                              >
                                <BarChart3 className="h-5 w-5" />
                              </IconButton>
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
                              disabled={
                                sending ||
                                (!draft.trim() && attachedFiles.length === 0) ||
                                (Boolean(canManageInquiries && !selectedCitizenId) &&
                                  !matchSubmittedSlashCommand(draft, slashCommands))
                              }
                              onClick={() => void handleSendMessage()}
                              title="Send message"
                              aria-label="Send message"
                              style={
                                deptAccent
                                  ? {backgroundColor: deptAccent, borderColor: deptAccent}
                                  : undefined
                              }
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

                {/* Typing indicator sits under the composer, as in Discord */}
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
            </div>

            {sidePanelOpen && desktopSidePanel}
          </div>
        </main>
      </div>

      {/* Animated Image Lightbox Gallery */}
      <AnimatePresence>
        {lightboxImage && lightboxImage.items[lightboxImage.index] && (() => {
          const total = lightboxImage.items.length;
          const activeItem = lightboxImage.items[lightboxImage.index];
          return (
            <motion.div
              key="chat-lightbox"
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
                  <div className="truncate text-xs font-semibold text-white">
                    {activeItem.name}
                  </div>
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
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white/40"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openExternal(activeItem.url)}
                    aria-label="Open original in new tab"
                    title="Open original"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white/40"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={lightboxChrome.hide}
                    aria-label="Hide controls bar"
                    title="Hide controls bar"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white/40"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxImage(null)}
                    aria-label="Close gallery"
                    title="Close (Esc)"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white transition hover:border-red-500 hover:bg-red-600 focus:outline-none focus:ring-2 focus:ring-white/40"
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

              {/* Animated main media stage */}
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
                      className={`absolute left-2 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/85 focus:outline-none focus:ring-2 focus:ring-white/50 sm:left-3 ${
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
                      className={`absolute right-2 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/85 focus:outline-none focus:ring-2 focus:ring-white/50 sm:right-3 ${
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

              {/* Overlay thumbnail filmstrip for bundled photos */}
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
                          isCurrent
                            ? 'opacity-100'
                            : 'opacity-50 hover:opacity-85'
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
                            layoutId="lightbox-active-thumb"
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

      {/* Room context menu (#general, departments, and custom chatrooms) */}
      {deptMenu && (() => {
        const room = deptMenu.dept;
        const roomIsCustom = room.roomType === 'custom';
        const roomIsDept = !room.isGeneral && !roomIsCustom;
        const canEditThisRoom = canEditRoomRules(user, room);
        const canEditThisDesk =
          roomIsDept &&
          (canManageDepartments ||
            (user.role === 'department' && user.departmentId === room.id));
        const items: MenuEntry[] = [
          {
            id: 'open-room',
            label: room.isGeneral
              ? 'Open #general'
              : roomIsCustom
                ? `Open #${room.name}`
                : `Open ${room.shortCode} chat`,
            icon: <MessageSquare />,
            onSelect: () => openChannel(room.slug),
          },
          {
            id: 'view-rules',
            label: 'View rules & description',
            icon: <BookOpen />,
            onSelect: () => setRulesDrawerChannel(room),
          },
        ];

        if (canEditThisRoom) {
          items.push({
            id: 'edit-rules',
            label: 'Edit chatroom',
            icon: <Pencil />,
            onSelect: () =>
              void navigate({
                to: '/channels/$channelId/rules',
                params: {channelId: room.slug},
              }),
          });
        }

        if (
          (roomIsCustom || (room.isGeneral && room.isPublic === false)) &&
          canManageChatrooms
        ) {
          items.push({
            id: 'manage-custom-members',
            label: 'Manage room members',
            icon: <Users />,
            onSelect: () => openRoomMembersPage(room.id),
          });
        }

        if (roomIsDept) {
          items.push({
            id: 'public-dept',
            label: 'Public desk page',
            icon: <ExternalLink />,
            onSelect: () =>
              void navigate({
                to: '/departments/$slug',
                params: {slug: room.slug},
              }),
          });
        }

        if (canEditThisDesk) {
          items.push({
            id: 'desk-settings',
            label: 'Desk settings',
            icon: <Settings />,
            onSelect: () =>
              void navigate({
                to: '/department-settings',
                search: {dept: room.slug},
              }),
          });
        }

        if (roomIsDept && user.role === 'citizen') {
          items.push(
            {id: 'sep-dept', separator: true},
            {
              id: 'clear-my-chats',
              label: 'Delete my chats',
              danger: true,
              icon: <Trash2 />,
              onSelect: () => setDeptActionConfirm({dept: room, action: 'clear-chats'}),
            },
            {
              id: 'leave-dept',
              label: 'Remove & delete chats',
              danger: true,
              icon: <LogOut />,
              onSelect: () => setDeptActionConfirm({dept: room, action: 'leave'}),
            },
          );
        }

        return (
          <MessageContextMenu
            x={deptMenu.x}
            y={deptMenu.y}
            ariaLabel={`${room.isGeneral ? '#general' : roomIsCustom ? `#${room.name}` : room.name} options`}
            ignoreOutsideSelector="[data-room-menu-toggle]"
            items={items}
            onClose={() => setDeptMenu(null)}
          />
        );
      })()}

      {/* Private chat context menu */}
      {citizenToCitizenDmEnabled && dmMenu && (() => {
        const conv = dmConversations.find((c) => c.id === dmMenu.conv.id) || dmMenu.conv;
        return (
          <MessageContextMenu
            x={dmMenu.x}
            y={dmMenu.y}
            ariaLabel={`${conv.peer.name} private chat options`}
            ignoreOutsideSelector="[data-room-menu-toggle],[data-dm-menu-toggle]"
            items={buildDirectChatMenuEntries({
              conv,
              currentUserId: user.id,
              isActive: false,
              isOnline,
              onOpen: () => {
                setMobileDrawerOpen(false);
                setMobileRightDrawerOpen(false);
                void navigate({
                  to: '/dm/$conversationId',
                  params: {conversationId: String(conv.id)},
                });
              },
              onViewProfile: () => {
                setMobileDrawerOpen(false);
                setMobileRightDrawerOpen(false);
                void navigate({
                  to: '/dm/$conversationId',
                  params: {conversationId: String(conv.id)},
                  search: {profile: true},
                });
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

      {/* Client inquiry triage & queue context menu */}
      {inquiryMenu && (() => {
        const inq = inquiryMenu.inquiry;
        const isResolved = inq.status === 'resolved';
        const isMine = inq.assignedOfficerId === user.id;
        const isLockedRow = inq.canOpen === false;
        const isLockedByOther = isLockedRow && inq.accessState === 'assigned_other';
        const currentPriority = (inq.priority || 'normal') as InquiryPriority;
        const items: MenuEntry[] = [
          {id: 'inq-heading', heading: inq.citizenName},
          {
            id: 'inq-open',
            label: isLockedByOther
              ? `Assigned to ${inq.assignedOfficerName || 'another officer'}`
              : isLockedRow
                ? 'View claim prompt'
                : selectedCitizenId === inq.citizenId
                  ? 'Viewing conversation'
                  : 'Open conversation',
            icon: isLockedByOther ? <Lock /> : <MessageSquare />,
            disabled: isLockedByOther || selectedCitizenId === inq.citizenId,
            onSelect: () => {
              selectCitizen(inq.citizenId);
              setMobileDrawerOpen(false);
            },
          },
        ];

        if (!isLockedRow) {
          items.push({
            id: 'inq-profile',
            label: 'Client profile & verification',
            icon: <Users />,
            onSelect: () => {
              selectCitizen(inq.citizenId);
              setMobileDrawerOpen(false);
              if (window.matchMedia('(min-width: 1280px)').matches) {
                setSidePanelOpen(true);
              } else {
                setMobileRightDrawerOpen(true);
              }
            },
          });
        }

        if (!isReadOnlyManager) {
          if (!isMine && !isLockedByOther && !inq.assignedOfficerId && inq.canClaim !== false) {
            items.push(
              {id: 'inq-sep-1', separator: true},
              {
                id: 'inq-claim',
                label: 'Claim for me',
                icon: <UserCheck />,
                disabled: !isOnline,
                onSelect: () =>
                  void handleTriageInquiry(
                    {claimForSelf: true},
                    'Inquiry assigned to you.',
                    inq.citizenId,
                  ),
              },
            );
          }

          if (!isLockedRow) {
            items.push(
              {id: 'inq-sep-priority', heading: 'Priority'},
              ...((['urgent', 'high', 'normal', 'low'] as InquiryPriority[]).map((priorityLevel) => ({
                id: `inq-prio-${priorityLevel}`,
                label: PRIORITY_LABELS[priorityLevel],
                icon: currentPriority === priorityLevel ? <Check /> : undefined,
                active: currentPriority === priorityLevel,
                disabled: !isOnline || currentPriority === priorityLevel,
                onSelect: () =>
                  void handleTriageInquiry(
                    {priority: priorityLevel},
                    `Priority set to ${PRIORITY_LABELS[priorityLevel]}.`,
                    inq.citizenId,
                  ),
              })) as MenuEntry[]),
              {id: 'inq-sep-queue', heading: 'Queue order'},
              {
                id: 'inq-up',
                label: 'Move higher in queue',
                icon: <ArrowUp />,
                disabled: !isOnline,
                onSelect: () =>
                  void handleTriageInquiry({moveDirection: 'up'}, 'Moved up in queue.', inq.citizenId),
              },
              {
                id: 'inq-down',
                label: 'Move lower in queue',
                icon: <ArrowDown />,
                disabled: !isOnline,
                onSelect: () =>
                  void handleTriageInquiry(
                    {moveDirection: 'down'},
                    'Moved down in queue.',
                    inq.citizenId,
                  ),
              },
            );
            if (transferDestinations.length > 0) {
              items.push(
                {id: 'inq-sep-transfer', separator: true},
                {
                  id: 'inq-transfer',
                  label: 'Transfer to another desk…',
                  icon: <ArrowRightLeft />,
                  disabled: !isOnline,
                  onSelect: () => {
                    selectCitizen(inq.citizenId);
                    setMobileDrawerOpen(false);
                    setTransferTargetSlug(transferDestinations[0]?.slug || '');
                    setTransferModalOpen(true);
                  },
                },
              );
            }
          }
        }

        return (
          <MessageContextMenu
            x={inquiryMenu.x}
            y={inquiryMenu.y}
            ariaLabel={`${inq.citizenName} options`}
            ignoreOutsideSelector="[data-inquiry-menu-toggle]"
            items={items}
            onClose={() => setInquiryMenu(null)}
          />
        );
      })()}

      {/* Workspace / centre context menu (right-click header or click chevron down) */}
      {workspaceContextMenu && (
        <MessageContextMenu
          x={workspaceContextMenu.x}
          y={workspaceContextMenu.y}
          ariaLabel={`${inDept && activeChannel && canManageInquiries ? activeChannel.name : centreName} menu`}
          ignoreOutsideSelector="[data-workspace-menu-toggle]"
          items={buildWorkspaceContextMenuItems()}
          footer={<div className="px-2 pt-1 empty:hidden"><PWAInstallButton /></div>}
          onClose={() => setWorkspaceContextMenu(null)}
        />
      )}

      {/* Department queue filter context menu */}
      {queueFilterMenu && canManageInquiries && (() => {
        const view = queueFilterMenu.view ?? 'root';
        const mineCount = inquiries.filter((i) => i.assignedOfficerId === user.id).length;
        const unassignedCount = inquiries.filter((i) => !i.assignedOfficerId).length;

        if (view === 'stage') {
          const stageItems: MenuEntry[] = [
            {
              id: 'qf-back',
              label: 'Back to queue filters',
              icon: <ChevronLeft />,
              keepOpen: true,
              onSelect: () =>
                setQueueFilterMenu((prev) => (prev ? {...prev, view: 'root'} : null)),
            },
            {id: 'qf-stage-sep', separator: true},
            {id: 'qf-hdr-lane', heading: 'Queue stage'},
            {
              id: 'qf-lane-all',
              label: 'All stages',
              active: clientLaneFilter === 'all',
              icon: clientLaneFilter === 'all' ? <Check /> : undefined,
              onSelect: () => setClientLaneFilter('all'),
            },
            ...(Object.keys(QUEUE_LANE_LABELS) as InquiryQueueLane[]).map(
              (lane): MenuEntry => ({
                id: `qf-lane-${lane}`,
                label: QUEUE_LANE_LABELS[lane],
                active: clientLaneFilter === lane,
                icon: clientLaneFilter === lane ? <Check /> : undefined,
                onSelect: () => setClientLaneFilter(lane),
              }),
            ),
          ];

          return (
            <MessageContextMenu
              x={queueFilterMenu.x}
              y={queueFilterMenu.y}
              ariaLabel="Select queue stage"
              ignoreOutsideSelector="[data-queue-filter-menu-toggle]"
              items={stageItems}
              onClose={() => setQueueFilterMenu(null)}
            />
          );
        }

        const header = (
          <div className="px-2 pb-1.5">
            <div className="mb-1 px-1 text-[11px] font-semibold tracking-wide text-neutral-400 dark:text-neutral-500">
              Status
            </div>
            <div
              role="group"
              aria-label="Inquiry status filter"
              className="grid grid-cols-3 gap-0.5 rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800/80"
            >
              {(
                [
                  {id: 'all', label: 'All'},
                  {id: 'open', label: 'Open'},
                  {id: 'resolved', label: 'Resolved'},
                ] as const
              ).map((opt) => {
                const active = clientStatusFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setClientStatusFilter(opt.id);
                      setQueueFilterMenu(null);
                    }}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
                      active
                        ? 'bg-white text-black shadow-sm dark:bg-neutral-900 dark:text-white'
                        : 'text-neutral-600 hover:text-black dark:text-neutral-300 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        );

        const items: MenuEntry[] = [
          {id: 'qf-sep-top', separator: true},
          {id: 'qf-hdr-assign', heading: 'Assignment & priority'},
          {
            id: 'qf-assign-all',
            label: 'Entire queue',
            active: clientAssignFilter === 'all',
            icon: clientAssignFilter === 'all' ? <Check /> : undefined,
            onSelect: () => setClientAssignFilter('all'),
          },
          {
            id: 'qf-assign-mine',
            label: `Mine (${mineCount})`,
            active: clientAssignFilter === 'mine',
            icon: clientAssignFilter === 'mine' ? <Check /> : undefined,
            onSelect: () => setClientAssignFilter('mine'),
          },
          {
            id: 'qf-assign-unassigned',
            label: `Unassigned (${unassignedCount})`,
            active: clientAssignFilter === 'unassigned',
            icon: clientAssignFilter === 'unassigned' ? <Check /> : undefined,
            onSelect: () => setClientAssignFilter('unassigned'),
          },
          {
            id: 'qf-assign-priority',
            label: 'Urgent & high priority',
            active: clientAssignFilter === 'priority',
            icon: clientAssignFilter === 'priority' ? <Check /> : undefined,
            onSelect: () => setClientAssignFilter('priority'),
          },
          {id: 'qf-sep-lane', separator: true},
          {
            id: 'qf-stage-open',
            label:
              clientLaneFilter === 'all'
                ? 'Queue stage · All'
                : `Queue stage · ${QUEUE_LANE_LABELS[clientLaneFilter]}`,
            active: clientLaneFilter !== 'all',
            icon: <ChevronRight />,
            keepOpen: true,
            onSelect: () =>
              setQueueFilterMenu((prev) => (prev ? {...prev, view: 'stage'} : null)),
          },
        ];

        if (activeInquiryFilterCount > 0) {
          items.push(
            {id: 'qf-sep-reset', separator: true},
            {
              id: 'qf-reset',
              label: 'Reset all filters',
              danger: true,
              icon: <RotateCcw />,
              onSelect: () => {
                setClientStatusFilter('all');
                setClientAssignFilter('all');
                setClientLaneFilter('all');
              },
            },
          );
        }

        return (
          <MessageContextMenu
            x={queueFilterMenu.x}
            y={queueFilterMenu.y}
            ariaLabel="Filter conversations queue"
            ignoreOutsideSelector="[data-queue-filter-menu-toggle]"
            header={header}
            items={items}
            onClose={() => setQueueFilterMenu(null)}
          />
        );
      })()}

      {/* Room rules & description slide-over side panel */}
      <RoomRulesDrawer
        channel={liveRulesDrawerChannel}
        branding={branding}
        canEdit={canEditRoomRules(user, liveRulesDrawerChannel)}
        onClose={() => setRulesDrawerChannel(null)}
      />

      {/* Citizen department clear/leave confirmation dialog */}
      <Dialog
        open={Boolean(deptActionConfirm)}
        onOpenChange={(open) => {
          if (!open && !deptActionBusy) setDeptActionConfirm(null);
        }}
        maxWidthClassName="max-w-md"
      >
        {deptActionConfirm && (
          <>
            <DialogHeader onClose={() => !deptActionBusy && setDeptActionConfirm(null)}>
              <DialogTitle>
                {deptActionConfirm.action === 'clear-chats'
                  ? `Delete all your chats in ${deptActionConfirm.dept.name}?`
                  : `Remove yourself from ${deptActionConfirm.dept.name}?`}
              </DialogTitle>
              <DialogDescription>
                {deptActionConfirm.action === 'clear-chats'
                  ? 'This permanently deletes all personal messages and uploaded files you exchanged with this desk.'
                  : 'This removes the department from your chat list and permanently deletes all your personal messages and uploaded files in this room.'}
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
                disabled={deptActionBusy}
                onClick={() => setDeptActionConfirm(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={deptActionBusy || !isOnline}
                onClick={() => void handleConfirmDeptAction()}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>
                  {deptActionBusy
                    ? 'Working…'
                    : deptActionConfirm.action === 'clear-chats'
                      ? 'Delete My Chats'
                      : 'Remove & Delete Chats'}
                </span>
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>

      <DirectChatConfirmDialog
        target={citizenToCitizenDmEnabled ? dmConfirm : null}
        busy={dmActionBusy}
        isOnline={isOnline}
        onClose={() => setDmConfirm(null)}
        onConfirm={() => void handleConfirmDmAction()}
      />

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
                This link opens another website. Only continue if you trust it. Officers will never
                ask for your password or PIN on another site.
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
              <Button
                variant="outline"
                size="sm"
                onClick={() => void copyToClipboard(pendingLink, 'Link copied.')}
              >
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
                    : getMessageAttachments(deleteConfirm.msg).length > 1
                      ? 'Delete all uploaded media?'
                      : 'Delete uploaded media?'
                  : deleteConfirm.mode === 'moderate'
                    ? `Remove message from ${
                        deleteConfirm.msg.sendAsDepartment && deleteConfirm.msg.senderDepartmentName
                          ? deleteConfirm.msg.senderDepartmentName
                          : deleteConfirm.msg.senderName
                      }?`
                    : 'Delete your message?'}
              </DialogTitle>
              <DialogDescription>
                {deleteConfirm.mode === 'media'
                  ? deleteConfirm.assetId
                    ? 'This permanently deletes this attachment from storage. Only you, as the sender, can do this.'
                    : 'This permanently deletes the uploaded files from storage. Only you, as the sender, can do this.'
                  : deleteConfirm.mode === 'moderate'
                    ? 'This permanently removes the message from the chat for everyone.'
                    : 'This permanently deletes your message and any attached media from the chat and from storage.'}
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

      <Dialog
        open={transferModalOpen}
        onOpenChange={(open) => {
          if (!open && !transferBusy) setTransferModalOpen(false);
        }}
        maxWidthClassName="max-w-md"
      >
        <DialogHeader onClose={() => !transferBusy && setTransferModalOpen(false)}>
          <DialogTitle>Transfer client inquiry</DialogTitle>
          <DialogDescription>
            Move {selectedInquiry?.citizenName || 'this citizen'}’s inquiry to another Huduma
            service desk with handoff context.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleTransferInquiry(e)}>
          <DialogBody className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Destination service desk
              </label>
              <Select
                required
                value={transferTargetSlug}
                onChange={(e) => setTransferTargetSlug(e.target.value)}
              >
                {transferDestinations.map((dest) => (
                  <option key={dest.id} value={dest.slug}>
                    {dest.name} ({dest.shortCode})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Handoff note for receiving officers (optional)
              </label>
              <Textarea
                rows={3}
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                placeholder="Reason for transfer, documents checked, or next step required…"
              />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={transferBusy}
              onClick={() => setTransferModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={transferBusy || !transferTargetSlug || !isOnline}
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              <span>{transferBusy ? 'Transferring…' : 'Transfer client'}</span>
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      {dataAccessModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Request citizen data access"
            className="fixed inset-0 z-[60] overflow-y-auto bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100"
          >
            <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={requestingDataAccess}
                  onClick={() => setDataAccessModalOpen(false)}
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>
                    Back to{' '}
                    {selectedInquiry?.citizenName
                      ? `${selectedInquiry.citizenName}’s inquiry`
                      : 'inquiry'}
                  </span>
                </Button>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>Automated DPA access request</span>
                </span>
              </div>

              <header className="border-b border-neutral-200 pb-5 dark:border-neutral-800">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
                  <h1 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
                    Request citizen data access
                  </h1>
                </div>
                <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">
                  Automatically checked against desk association and logged for{' '}
                  <span className="font-semibold text-black dark:text-white">
                    {selectedInquiry?.citizenName || 'this citizen'}
                  </span>
                  . All approved grants are automatically revoked after 30 minutes (face photo access revokes immediately after 1 view), with a 4-hour timeout between requests.
                </p>
              </header>

              <form onSubmit={(e) => void handleSubmitDataAccessRequest(e)} className="space-y-5">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    Data scope requested
                  </span>
                  <Select
                    value={dataAccessScope}
                    onChange={(e) => setDataAccessScope(e.target.value as DataAccessScope)}
                  >
                    <option value="national_id">National ID number &amp; ID document</option>
                    <option value="face">Face ID portrait &amp; live captures (1-time view)</option>
                    <option value="contact">Contact details (email, phone, location)</option>
                    <option value="all">Full citizen record (ID, contact &amp; 1-time face view)</option>
                  </Select>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    Purpose
                  </span>
                  <Select
                    value={dataAccessPurpose}
                    onChange={(e) => {
                      const nextPurpose = e.target.value as DataAccessPurpose;
                      setDataAccessPurpose(nextPurpose);
                      if (
                        !dataAccessReason.trim() ||
                        Object.values(DATA_ACCESS_PURPOSE_REASON_DEFAULTS).includes(
                          dataAccessReason.trim(),
                        )
                      ) {
                        setDataAccessReason(DATA_ACCESS_PURPOSE_REASON_DEFAULTS[nextPurpose] || '');
                      }
                    }}
                  >
                    <option value="verify_identity">Verify citizen identity at desk</option>
                    <option value="process_application">Process active service application</option>
                    <option value="service_record">Review or update service record</option>
                    <option value="other">Other documented desk purpose</option>
                  </Select>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    Reason recorded in audit log
                  </span>
                  <Textarea
                    rows={4}
                    required
                    minLength={5}
                    maxLength={500}
                    value={dataAccessReason}
                    onChange={(e) => setDataAccessReason(e.target.value)}
                    placeholder="Describe why this citizen data is required for your desk task."
                  />
                </label>

                <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                  Every automated approval, denial, document view, and revocation is permanently logged for centre administrators and included in the citizen&apos;s personal data log.
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-5 dark:border-neutral-800">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={requestingDataAccess}
                    onClick={() => setDataAccessModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={
                      requestingDataAccess || dataAccessReason.trim().length < 5 || !isOnline
                    }
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>
                      {requestingDataAccess ? 'Evaluating…' : 'Submit automated request'}
                    </span>
                  </Button>
                </div>
              </form>
            </main>
          </div>,
          document.body,
        )}

      <Dialog
        open={Boolean(pendingOneTimePreview)}
        onOpenChange={(open) => {
          if (!open) setPendingOneTimePreview(null);
        }}
        maxWidthClassName="max-w-md"
      >
        <DialogHeader onClose={() => setPendingOneTimePreview(null)}>
          <DialogTitle className="text-base">
            Open single-use {pendingOneTimePreview?.title?.toLowerCase() || 'photo'}?
          </DialogTitle>
          {pendingOneTimePreview?.subtitle && (
            <DialogDescription>{pendingOneTimePreview.subtitle}</DialogDescription>
          )}
        </DialogHeader>
        <DialogBody className="space-y-3 text-xs text-neutral-600 dark:text-neutral-300">
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/90 p-3 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
            <div className="space-y-1">
              <p className="font-semibold">This uses your 1 allowed face view</p>
              <p className="text-[11px] leading-relaxed text-amber-900/90 dark:text-amber-200/90">
                As soon as the portrait opens, temporary face access is automatically revoked and a
                4-hour cooldown applies before another request can be submitted for this citizen.
              </p>
            </div>
          </div>
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            Once opened, only the explicit Close button closes the viewer so an accidental click outside does not waste your view.
          </p>
        </DialogBody>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPendingOneTimePreview(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              if (!pendingOneTimePreview) return;
              const next = pendingOneTimePreview;
              setPendingOneTimePreview(null);
              setVerificationPreview({
                url: next.url,
                title: next.title,
                subtitle: next.subtitle,
                oneTimeUse: true,
                citizenId: next.citizenId,
                openedAtLabel: new Date().toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                }),
              });
            }}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden />
            <span>Open 1-time view</span>
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog
        open={Boolean(verificationPreview)}
        dismissible={!verificationPreview?.oneTimeUse}
        onOpenChange={(open) => {
          if (!open) {
            const wasOneTime = Boolean(verificationPreview?.oneTimeUse);
            setVerificationPreview(null);
            if (wasOneTime) {
              void queryClient.invalidateQueries({queryKey: ['inquiries']});
              void queryClient.invalidateQueries({queryKey: ['face-verifications']});
              void queryClient.invalidateQueries({queryKey: ['admin-overview']});
            }
          }
        }}
        maxWidthClassName="max-w-2xl"
      >
        <DialogHeader
          onClose={() => {
            const wasOneTime = Boolean(verificationPreview?.oneTimeUse);
            setVerificationPreview(null);
            if (wasOneTime) {
              void queryClient.invalidateQueries({queryKey: ['inquiries']});
              void queryClient.invalidateQueries({queryKey: ['face-verifications']});
              void queryClient.invalidateQueries({queryKey: ['admin-overview']});
            }
          }}
        >
          <DialogTitle className="text-base">
            {verificationPreview?.title || 'Verification photo'}
          </DialogTitle>
          {verificationPreview?.subtitle && (
            <DialogDescription>{verificationPreview.subtitle}</DialogDescription>
          )}
        </DialogHeader>
        <DialogBody className="bg-neutral-950 p-3 sm:p-4">
          {verificationPreview && (
            <div
              onContextMenu={(e) => e.preventDefault()}
              className="relative select-none overflow-hidden rounded-lg bg-black"
            >
              <MediaImage
                src={verificationPreview.url}
                alt={verificationPreview.title}
                loading="eager"
                lazy={false}
                draggable={false}
                onLoad={() => {
                  if (verificationPreview.oneTimeUse) {
                    void queryClient.invalidateQueries({queryKey: ['inquiries']});
                    void queryClient.invalidateQueries({queryKey: ['face-verifications']});
                    void queryClient.invalidateQueries({queryKey: ['admin-overview']});
                  }
                }}
                onError={() => {
                  if (verificationPreview.oneTimeUse) {
                    void queryClient.invalidateQueries({queryKey: ['inquiries']});
                    void queryClient.invalidateQueries({queryKey: ['face-verifications']});
                    void queryClient.invalidateQueries({queryKey: ['admin-overview']});
                  }
                }}
                wrapperClassName="pointer-events-none max-h-[68vh] w-full select-none"
                className={`pointer-events-none max-h-[68vh] w-full select-none object-contain transition duration-150 ${
                  previewPrivacyVeil ? 'scale-105 opacity-25 blur-2xl' : ''
                }`}
              />
              {user && !previewPrivacyVeil && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 flex select-none flex-col justify-between p-3"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-white/75 drop-shadow">
                    <span className="rounded bg-black/45 px-2 py-0.5">
                      {user.name} · {activeChannel?.shortCode || roleLabel(user.role)}
                    </span>
                    <span className="rounded bg-black/45 px-2 py-0.5 tabular-nums">
                      {verificationPreview.openedAtLabel ||
                        new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}
                    </span>
                  </div>
                  <div className="flex items-center justify-center -rotate-12 opacity-25">
                    <span className="rounded border border-white/50 bg-black/30 px-3 py-1 text-center text-[11px] font-bold uppercase tracking-widest text-white">
                      {verificationPreview.oneTimeUse ? 'Single-use protected · ' : 'Protected · '}
                      {user.name}
                    </span>
                  </div>
                  <div className="flex justify-end text-[10px] font-medium text-white/70 drop-shadow">
                    <span className="rounded bg-black/45 px-2 py-0.5">
                      Confidential · Audit logged
                    </span>
                  </div>
                </div>
              )}
              {previewPrivacyVeil && (
                <button
                  type="button"
                  onClick={() => setPreviewPrivacyVeil(false)}
                  className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/65 px-4 text-center text-white backdrop-blur-md"
                >
                  <EyeOff className="h-6 w-6 text-amber-400" aria-hidden />
                  <span className="text-xs font-semibold">
                    Window unfocused · Portrait veiled for privacy
                  </span>
                  <span className="text-[11px] text-neutral-300">
                    Click here or refocus window to continue viewing
                  </span>
                </button>
              )}
            </div>
          )}
        </DialogBody>
        <DialogFooter className="justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden />
            <span>
              {verificationPreview?.oneTimeUse
                ? 'Viewed once · Face photo access automatically revoked'
                : 'Protected identity record · Logged for audit'}
            </span>
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const wasOneTime = Boolean(verificationPreview?.oneTimeUse);
              setVerificationPreview(null);
              if (wasOneTime) {
                void queryClient.invalidateQueries({queryKey: ['inquiries']});
                void queryClient.invalidateQueries({queryKey: ['face-verifications']});
                void queryClient.invalidateQueries({queryKey: ['admin-overview']});
              }
            }}
          >
            Close
          </Button>
        </DialogFooter>
      </Dialog>

      {activeChannel && !isDepartmentRoom && (
        <PollComposerDialog
          open={showPollComposer || Boolean(editingPollTarget)}
          onOpenChange={(next) => {
            if (!next) {
              setShowPollComposer(false);
              setEditingPollTarget(null);
            } else {
              setShowPollComposer(true);
            }
          }}
          channelSlug={activeChannel.slug}
          channelName={
            activeChannel.isGeneral
              ? '#general'
              : activeChannel.roomType === 'custom'
                ? `#${activeChannel.name}`
                : activeChannel.name
          }
          accentColor={activeChannel.isGeneral ? undefined : activeChannel.accentColor}
          citizenId={null}
          replyToMessageId={replyToMessage && replyToMessage.id > 0 ? replyToMessage.id : null}
          replyPreviewLabel={
            replyToMessage
              ? replyToMessage.sendAsDepartment && replyToMessage.senderDepartmentName
                ? replyToMessage.senderDepartmentName
                : replyToMessage.senderName
              : null
          }
          sendAsDepartment={
            user.role === 'department' && Boolean(user.departmentId)
              ? replyIdentity !== 'personal'
              : false
          }
          maxMessageMediaMb={maxMessageMediaMb}
          editTarget={editingPollTarget}
          onCreated={handlePollCreated}
          onUpdated={handlePollUpdated}
        />
      )}
      <VideoLightbox
        video={lightboxVideo}
        onClose={() => setLightboxVideo(null)}
        formatBytes={formatBytes}
      />
      <SlashCommandsHelpDialog
        open={showSlashHelp}
        onOpenChange={setShowSlashHelp}
        commands={slashCommands}
        accentColor={deptAccent || '#DC2626'}
        onRunOrFill={(cmd) =>
          handleSelectSlashCommand(cmd, cmd.prefersArgFill ? 'fill' : 'run')
        }
      />
      <QuickRepliesDialog
        open={showQuickReplies}
        onOpenChange={setShowQuickReplies}
        snippets={quickReplies}
        onChangeSnippets={(next) => {
          setQuickReplies(next);
          saveQuickReplies(user?.id, next);
        }}
        onInsertSnippet={(snippet) => {
          setDraft(snippet.body);
          window.setTimeout(() => composerRef.current?.focus(), 0);
        }}
        accentColor={deptAccent || '#DC2626'}
      />
    </div>
  );
};