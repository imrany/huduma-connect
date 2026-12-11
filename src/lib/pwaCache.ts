import type {QueryClient} from '@tanstack/react-query';
import type {
  AppBranding,
  AvailableDepartment,
  BootstrapStatus,
  CentreEvent,
  ChatParticipant,
  DepartmentMentionTarget,
  DepartmentOfficerItem,
  InquirySummary,
  UserProfile,
} from './api.ts';
import type {CachedChannel, ChatMessage} from './offlineDb.ts';

export type EventsListResponse = {events: CentreEvent[]};

const PREFIX = 'huduma-pwa-v1:';
const SESSION_USER_KEY = `${PREFIX}session-user`;
const BOOTSTRAP_KEY = `${PREFIX}bootstrap`;
const MSG_LRU_KEY = `${PREFIX}msg-lru`;
const MAX_CACHED_MESSAGE_BUCKETS = 8;
const MAX_SYNC_MESSAGES = 40;
const MAX_SYNC_PINNED = 20;
const MAX_SYNC_PARTICIPANTS = 120;
const MAX_SYNC_INQUIRIES = 60;
const MAX_SYNC_EVENTS = 60;

export interface CachedChannelsPayload {
  channels: CachedChannel[];
  availableDepartments: AvailableDepartment[];
  branding?: AppBranding;
  onlineUserIds: number[];
}

export interface CachedMessagesPayload {
  channel: unknown;
  messages: ChatMessage[];
  pinnedMessages?: ChatMessage[];
  pagination?: {hasMore: boolean; nextBeforeId: number | null; limit: number};
}

export interface CachedParticipantsPayload {
  participants: ChatParticipant[];
  departmentMentions: DepartmentMentionTarget[];
}

export interface CachedInquiriesPayload {
  inquiries: InquirySummary[];
}

export interface CachedOfficersPayload {
  officers: DepartmentOfficerItem[];
}

function hasStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function safeReadJson<T>(key: string): T | undefined {
  if (!hasStorage()) return undefined;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return undefined;
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

function evictOldestMessageBucket(): boolean {
  if (!hasStorage()) return false;
  try {
    const lru = safeReadJson<string[]>(MSG_LRU_KEY) || [];
    const oldest = lru.shift();
    if (oldest) {
      window.localStorage.removeItem(oldest);
      window.localStorage.setItem(MSG_LRU_KEY, JSON.stringify(lru));
      return true;
    }
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(`${PREFIX}messages:`)) {
        window.localStorage.removeItem(k);
        return true;
      }
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

function safeWriteJson(key: string, value: unknown): void {
  if (!hasStorage()) return;
  const serialized = JSON.stringify(value);
  try {
    window.localStorage.setItem(key, serialized);
  } catch {
    if (evictOldestMessageBucket()) {
      try {
        window.localStorage.setItem(key, serialized);
      } catch {
        // ignore if still over quota
      }
    }
  }
}

function sanitizeUserForSyncCache(user: UserProfile): UserProfile {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    hasPasscode: user.hasPasscode,
    hasFaceReference: user.hasFaceReference,
    faceReferenceUrl: user.faceReferenceUrl ?? null,
    faceCapturedAt: user.faceCapturedAt ?? null,
    phone: '',
    nationalId: '',
    nationalIdStatus: user.nationalIdStatus,
    nationalIdKind: user.nationalIdKind,
    nationalIdVerifiedAt: user.nationalIdVerifiedAt ?? null,
    nationalIdVerifiedMethod: user.nationalIdVerifiedMethod ?? null,
    nationalIdCardUrl: null,
    location: user.location,
    role: user.role,
    departmentId: user.departmentId,
    permissions: user.permissions,
    isPrimaryAdmin: user.isPrimaryAdmin,
    avatarColor: user.avatarColor,
    avatarUrl: user.avatarUrl ?? null,
    emailNotifications: user.emailNotifications,
    pushNotifications: user.pushNotifications,
    isBlocked: user.isBlocked,
    isLocked: user.isLocked,
    lockedUntil: user.lockedUntil ?? null,
    lockReason: user.lockReason,
    termsAcceptedAt: user.termsAcceptedAt ?? null,
    privacyAcceptedAt: user.privacyAcceptedAt ?? null,
    biometricConsentAt: user.biometricConsentAt ?? null,
    consentVersion: user.consentVersion,
    createdAt: user.createdAt,
  };
}

export function readCachedSessionUser(): UserProfile | null {
  const cached = safeReadJson<UserProfile>(SESSION_USER_KEY);
  if (!cached || typeof cached.id !== 'number' || typeof cached.name !== 'string') {
    return null;
  }
  return cached;
}

export function writeCachedSessionUser(user: UserProfile | null): void {
  if (!hasStorage()) return;
  if (!user) {
    clearAllPwaCache();
    return;
  }
  const previous = readCachedSessionUser();
  if (previous && previous.id !== user.id) {
    clearAllPwaCache();
  }
  safeWriteJson(SESSION_USER_KEY, sanitizeUserForSyncCache(user));
}

export function readCachedBootstrap(): BootstrapStatus | undefined {
  const cached = safeReadJson<BootstrapStatus>(BOOTSTRAP_KEY);
  if (!cached || typeof cached.hasAdmin !== 'boolean') return undefined;
  return cached;
}

export function writeCachedBootstrap(data: BootstrapStatus): void {
  safeWriteJson(BOOTSTRAP_KEY, data);
}

function channelsKey(userId: number): string {
  return `${PREFIX}channels:${userId}`;
}

export function readCachedChannelsPayload(userId?: number | null): CachedChannelsPayload | undefined {
  if (!userId) return undefined;
  const cached = safeReadJson<CachedChannelsPayload>(channelsKey(userId));
  if (!cached || !Array.isArray(cached.channels)) return undefined;
  return cached;
}

export function writeCachedChannelsPayload(
  userId: number,
  payload: CachedChannelsPayload,
): void {
  safeWriteJson(channelsKey(userId), payload);
}

function eventsKey(userId: number | string): string {
  return `${PREFIX}events:${userId}`;
}

export function readCachedEventsPayload(
  userId?: number | string | null,
): EventsListResponse | undefined {
  const keyId = userId ?? 'anon';
  const cached = safeReadJson<EventsListResponse>(eventsKey(keyId));
  if (!cached || !Array.isArray(cached.events)) return undefined;
  return cached;
}

export function writeCachedEventsPayload(
  userId: number | string | null | undefined,
  payload: EventsListResponse,
): void {
  const keyId = userId ?? 'anon';
  safeWriteJson(eventsKey(keyId), {
    events: payload.events.slice(0, MAX_SYNC_EVENTS),
  });
}

function messagesKey(userId: number, slug: string, citizenId: number | null): string {
  return `${PREFIX}messages:${userId}:${slug}:${citizenId ?? 'all'}`;
}

function touchMessageLru(key: string): void {
  if (!hasStorage()) return;
  try {
    const lru = (safeReadJson<string[]>(MSG_LRU_KEY) || []).filter((k) => k !== key);
    lru.push(key);
    while (lru.length > MAX_CACHED_MESSAGE_BUCKETS) {
      const stale = lru.shift();
      if (stale) window.localStorage.removeItem(stale);
    }
    window.localStorage.setItem(MSG_LRU_KEY, JSON.stringify(lru));
  } catch {
    // ignore storage errors
  }
}

export function readCachedMessagesPayload(
  userId?: number | null,
  slug?: string | null,
  citizenId: number | null = null,
): CachedMessagesPayload | undefined {
  if (!userId || !slug) return undefined;
  const cached = safeReadJson<CachedMessagesPayload>(messagesKey(userId, slug, citizenId));
  if (!cached || !Array.isArray(cached.messages)) return undefined;
  return cached;
}

export function writeCachedMessagesPayload(
  userId: number,
  slug: string,
  citizenId: number | null,
  payload: CachedMessagesPayload,
): void {
  const key = messagesKey(userId, slug, citizenId);
  touchMessageLru(key);
  const trimmed: CachedMessagesPayload = {
    channel: payload.channel,
    messages: payload.messages.slice(-MAX_SYNC_MESSAGES),
    pinnedMessages: payload.pinnedMessages
      ? payload.pinnedMessages.slice(0, MAX_SYNC_PINNED)
      : undefined,
    pagination: payload.pagination,
  };
  safeWriteJson(key, trimmed);
}

function participantsKey(userId: number, slug: string, citizenId: number | null): string {
  return `${PREFIX}participants:${userId}:${slug}:${citizenId ?? 'all'}`;
}

export function readCachedParticipantsPayload(
  userId?: number | null,
  slug?: string | null,
  citizenId: number | null = null,
): CachedParticipantsPayload | undefined {
  if (!userId || !slug) return undefined;
  const cached = safeReadJson<CachedParticipantsPayload>(
    participantsKey(userId, slug, citizenId),
  );
  if (!cached || !Array.isArray(cached.participants)) return undefined;
  return cached;
}

export function writeCachedParticipantsPayload(
  userId: number,
  slug: string,
  citizenId: number | null,
  payload: CachedParticipantsPayload,
): void {
  safeWriteJson(participantsKey(userId, slug, citizenId), {
    participants: payload.participants.slice(0, MAX_SYNC_PARTICIPANTS),
    departmentMentions: payload.departmentMentions,
  });
}

function inquiriesKey(userId: number, slug: string): string {
  return `${PREFIX}inquiries:${userId}:${slug}`;
}

export function readCachedInquiriesPayload(
  userId?: number | null,
  slug?: string | null,
): CachedInquiriesPayload | undefined {
  if (!userId || !slug) return undefined;
  const cached = safeReadJson<CachedInquiriesPayload>(inquiriesKey(userId, slug));
  if (!cached || !Array.isArray(cached.inquiries)) return undefined;
  return cached;
}

export function writeCachedInquiriesPayload(
  userId: number,
  slug: string,
  payload: CachedInquiriesPayload,
): void {
  safeWriteJson(inquiriesKey(userId, slug), {
    inquiries: payload.inquiries.slice(0, MAX_SYNC_INQUIRIES),
  });
}

function officersKey(slug: string): string {
  return `${PREFIX}officers:${slug}`;
}

export function readCachedOfficersPayload(slug?: string | null): CachedOfficersPayload | undefined {
  if (!slug) return undefined;
  const cached = safeReadJson<CachedOfficersPayload>(officersKey(slug));
  if (!cached || !Array.isArray(cached.officers)) return undefined;
  return cached;
}

export function writeCachedOfficersPayload(slug: string, payload: CachedOfficersPayload): void {
  safeWriteJson(officersKey(slug), payload);
}

export function clearAllPwaCache(): void {
  if (!hasStorage()) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(PREFIX) && k !== BOOTSTRAP_KEY) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Synchronously pre-populates TanStack Query from the persisted PWA cache before the first paint
 * so reloading routes like /channels/general renders cached UI immediately with zero skeleton flash,
 * while keeping updatedAt at 0 so fresh data still syncs in the background when online.
 */
export function hydrateQueryClientFromPwaCache(queryClient: QueryClient): void {
  const bootstrap = readCachedBootstrap();
  if (bootstrap) {
    queryClient.setQueryData(['bootstrap-status'], bootstrap, {updatedAt: 0});
  }

  const cachedUser = readCachedSessionUser();
  if (!cachedUser) return;

  const channelsPayload = readCachedChannelsPayload(cachedUser.id);
  if (channelsPayload) {
    queryClient.setQueryData(['channels', cachedUser.id], channelsPayload, {updatedAt: 0});
  }

  const eventsPayload = readCachedEventsPayload(cachedUser.id);
  if (eventsPayload) {
    queryClient.setQueryData(['events', cachedUser.id], eventsPayload, {updatedAt: 0});
  }

  if (typeof window !== 'undefined') {
    const match = window.location.pathname.match(/^\/channels\/([^/]+)/);
    const activeSlug = match ? decodeURIComponent(match[1]) : 'general';

    const messagesPayload = readCachedMessagesPayload(cachedUser.id, activeSlug, null);
    if (messagesPayload) {
      queryClient.setQueryData(['messages', activeSlug, null, cachedUser.id], messagesPayload, {
        updatedAt: 0,
      });
    }

    const participantsPayload = readCachedParticipantsPayload(cachedUser.id, activeSlug, null);
    if (participantsPayload) {
      queryClient.setQueryData(
        ['participants', activeSlug, null, cachedUser.id],
        participantsPayload,
        {updatedAt: 0},
      );
    }

    const inquiriesPayload = readCachedInquiriesPayload(cachedUser.id, activeSlug);
    if (inquiriesPayload) {
      queryClient.setQueryData(['inquiries', activeSlug, cachedUser.id], inquiriesPayload, {
        updatedAt: 0,
      });
    }

    const officersPayload = readCachedOfficersPayload(activeSlug);
    if (officersPayload) {
      queryClient.setQueryData(['channel-officers', activeSlug], officersPayload, {updatedAt: 0});
    }
  }
}
