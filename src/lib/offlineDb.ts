import {openDB, type IDBPDatabase} from 'idb';

export interface CachedChannel {
  id: number;
  slug: string;
  name: string;
  shortCode: string;
  description: string;
  rules?: string;
  companyEmail?: string | null;
  companyPhone?: string | null;
  registrationNumber?: string | null;
  officeLocation?: string | null;
  counterNumber?: string;
  floorWing?: string;
  serviceHours?: string;
  servicesOffered?: string;
  logoUrl?: string | null;
  iconName: string;
  accentColor: string;
  isGeneral: boolean;
  isPublic?: boolean;
  roomType?: 'general' | 'department' | 'custom';
  isApproved?: boolean;
  isBlocked?: boolean;
  requiresFaceVerification?: boolean;
  messageCount: number;
  openInquiries: number;
  clientCount?: number;
  memberCount?: number;
}

export interface ChatReaction {
  emoji: string;
  count: number;
  userIds: number[];
}

export interface MessageAttachment {
  id?: number;
  url: string;
  name: string;
  type: string;
  size: number | null;
  mimeType?: string;
}

export interface ReplyPreview {
  id: number;
  senderId: number;
  senderName: string;
  senderRole: string;
  sendAsDepartment?: boolean;
  senderDepartmentName?: string | null;
  senderDepartmentShortCode?: string | null;
  content: string;
  attachmentName: string | null;
  attachmentType: string | null;
  attachmentCount?: number;
}

export interface PollVoterSummary {
  id: number;
  name: string;
  avatarColor: string;
  avatarUrl?: string | null;
}

export interface ChatPollOption {
  id: number;
  label: string;
  position: number;
  voteCount: number;
  voters?: PollVoterSummary[];
}

export interface ChatPoll {
  id: number;
  messageId: number;
  question: string;
  allowMultiple: boolean;
  isAnonymous: boolean;
  isClosed: boolean;
  closesAt: string | null;
  closedAt: string | null;
  editedAt?: string | null;
  totalVotes: number;
  uniqueVoters: number;
  myOptionIds: number[];
  options: ChatPollOption[];
}

export interface ChatMessage {
  id: number;
  channelId: number;
  channelSlug?: string;
  senderId: number;
  senderName: string;
  senderRole: string;
  senderAvatarColor: string;
  senderAvatarUrl?: string | null;
  sendAsDepartment?: boolean;
  senderDepartmentId?: number | null;
  senderDepartmentName?: string | null;
  senderDepartmentShortCode?: string | null;
  senderDepartmentLogoUrl?: string | null;
  senderDepartmentAccentColor?: string | null;
  recipientId?: number | null;
  citizenId: number | null;
  citizenName?: string | null;
  replyToMessageId?: number | null;
  replyTo?: ReplyPreview | null;
  content: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentType: string | null;
  attachmentSize: number | null;
  attachments?: MessageAttachment[];
  clientTempId: string | null;
  status: 'open' | 'resolved';
  isPinned?: boolean;
  pinnedAt?: string | null;
  pinnedById?: number | null;
  pinnedByName?: string | null;
  createdAt: string;
  editedAt?: string | null;
  reactions: ChatReaction[];
  poll?: ChatPoll | null;
  pendingOffline?: boolean;
}

export interface DirectPeerSummary {
  id: number;
  name: string;
  role: string;
  avatarColor: string;
  avatarUrl?: string | null;
  isOnline: boolean;
  departmentId?: number | null;
  departmentShortCode?: string | null;
}

export interface DirectConversation {
  id: number;
  peer: DirectPeerSummary;
  lastMessageAt: string | null;
  unreadCount: number;
  lastMessage: {
    id: number;
    senderId: number;
    content: string;
    attachmentName: string | null;
    attachmentType: string | null;
    hasAttachment: boolean;
    createdAt: string;
  } | null;
  isMuted?: boolean;
  isPinned?: boolean;
  createdAt: string;
}

export interface DirectReplyPreview {
  id: number;
  senderId: number;
  senderName: string;
  senderRole: string;
  content: string;
  attachmentName: string | null;
  attachmentType: string | null;
  attachmentCount?: number;
}

export interface DirectQuotedRoomPreview {
  roomMessageId: number;
  roomSlug: string;
  roomName: string;
  senderName: string;
  content: string;
}

export interface DirectMessage {
  id: number;
  conversationId: number;
  senderId: number;
  senderName: string;
  senderRole: string;
  senderAvatarColor: string;
  senderAvatarUrl?: string | null;
  senderDepartmentShortCode?: string | null;
  recipientId: number;
  replyToMessageId: number | null;
  replyTo?: DirectReplyPreview | null;
  quotedRoomMessage?: DirectQuotedRoomPreview | null;
  content: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentType: string | null;
  attachmentSize: number | null;
  attachments?: MessageAttachment[];
  clientTempId: string | null;
  createdAt: string;
  editedAt?: string | null;
  reactions: ChatReaction[];
}

export interface OutboxFileEntry {
  blob: Blob;
  name: string;
  type: string;
}

export interface OutboxItem {
  clientTempId: string;
  channelSlug: string;
  channelId: number;
  citizenId: number | null;
  recipientId?: number | null;
  replyToMessageId?: number | null;
  replyToPreview?: ReplyPreview | null;
  sendAsDepartment?: boolean;
  senderDepartmentId?: number | null;
  senderDepartmentName?: string | null;
  senderDepartmentShortCode?: string | null;
  senderDepartmentLogoUrl?: string | null;
  senderDepartmentAccentColor?: string | null;
  content: string;
  files?: OutboxFileEntry[];
  fileBlob?: Blob;
  fileName?: string;
  fileType?: string;
  senderId: number;
  senderName: string;
  senderRole: string;
  senderAvatarColor: string;
  senderAvatarUrl?: string | null;
  createdAt: string;
}

export interface SharedMediaFileEntry {
  blob: Blob;
  name: string;
  type: string;
}

export interface SharedTargetPayload {
  id: 'pending';
  title: string;
  text: string;
  url: string;
  files: SharedMediaFileEntry[];
  createdAt: number;
}

const DB_NAME = 'huduma-offline-db';
const DB_VERSION = 3;
const REQUIRED_STORES = ['channels', 'messages', 'outbox', 'sharedMedia'] as const;

let dbPromise: Promise<IDBPDatabase> | null = null;

function ensureObjectStores(db: IDBPDatabase) {
  if (!db.objectStoreNames.contains('channels')) {
    db.createObjectStore('channels', {keyPath: 'key'});
  }
  if (!db.objectStoreNames.contains('messages')) {
    db.createObjectStore('messages', {keyPath: 'key'});
  }
  if (!db.objectStoreNames.contains('outbox')) {
    db.createObjectStore('outbox', {keyPath: 'clientTempId'});
  }
  if (!db.objectStoreNames.contains('sharedMedia')) {
    db.createObjectStore('sharedMedia', {keyPath: 'id'});
  }
}

function hasMissingStores(db: IDBPDatabase): boolean {
  return REQUIRED_STORES.some((store) => !db.objectStoreNames.contains(store));
}

function attachVersionChangeHandler(db: IDBPDatabase): IDBPDatabase {
  db.addEventListener('versionchange', () => {
    db.close();
    dbPromise = null;
  });
  return db;
}

async function openOfflineDb(): Promise<IDBPDatabase> {
  let db: IDBPDatabase;
  try {
    db = await openDB(DB_NAME, DB_VERSION, {
      upgrade(upgradeDb) {
        ensureObjectStores(upgradeDb);
      },
      terminated() {
        dbPromise = null;
      },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'VersionError') {
      db = await openDB(DB_NAME, undefined, {
        terminated() {
          dbPromise = null;
        },
      });
    } else {
      throw err;
    }
  }

  if (hasMissingStores(db)) {
    const nextVersion = db.version + 1;
    db.close();
    db = await openDB(DB_NAME, nextVersion, {
      upgrade(upgradeDb) {
        ensureObjectStores(upgradeDb);
      },
      terminated() {
        dbPromise = null;
      },
    });
  }

  return attachVersionChangeHandler(db);
}

function getOfflineDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openOfflineDb().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

export async function cacheChannels(userId: number, channels: CachedChannel[]) {
  try {
    const db = await getOfflineDb();
    await db.put('channels', {key: `user:${userId}`, channels, updatedAt: Date.now()});
  } catch {
    // Ignore IDB failures when caching channels
  }
}

export async function getCachedChannels(userId: number): Promise<CachedChannel[]> {
  try {
    const db = await getOfflineDb();
    const row = (await db.get('channels', `user:${userId}`)) as
      | {channels: CachedChannel[]}
      | undefined;
    return row?.channels || [];
  } catch {
    return [];
  }
}

export interface OfflineMessageSnapshot {
  messages: ChatMessage[];
  pinnedMessages: ChatMessage[];
  pagination?: {hasMore: boolean; nextBeforeId: number | null; limit: number};
}

export async function cacheChannelMessages(
  userId: number,
  slug: string,
  citizenId: number | null,
  msgs: ChatMessage[],
  pinnedMessages: ChatMessage[] = [],
  pagination?: {hasMore: boolean; nextBeforeId: number | null; limit: number},
) {
  try {
    const db = await getOfflineDb();
    const key = `u:${userId}:c:${slug}:t:${citizenId ?? 'all'}`;
    await db.put('messages', {
      key,
      messages: msgs.slice(-150),
      pinnedMessages: pinnedMessages.slice(0, 30),
      pagination,
      updatedAt: Date.now(),
    });
  } catch {
    // Ignore IDB failures when caching messages
  }
}

export async function getCachedChannelMessageSnapshot(
  userId: number,
  slug: string,
  citizenId: number | null,
): Promise<OfflineMessageSnapshot> {
  try {
    const db = await getOfflineDb();
    const key = `u:${userId}:c:${slug}:t:${citizenId ?? 'all'}`;
    const row = (await db.get('messages', key)) as
      | {
          messages?: ChatMessage[];
          pinnedMessages?: ChatMessage[];
          pagination?: {hasMore: boolean; nextBeforeId: number | null; limit: number};
        }
      | undefined;
    return {
      messages: row?.messages || [],
      pinnedMessages: row?.pinnedMessages || [],
      pagination: row?.pagination,
    };
  } catch {
    return {messages: [], pinnedMessages: []};
  }
}

export async function getCachedChannelMessages(
  userId: number,
  slug: string,
  citizenId: number | null,
): Promise<ChatMessage[]> {
  const snap = await getCachedChannelMessageSnapshot(userId, slug, citizenId);
  return snap.messages;
}

export async function enqueueOutboxMessage(item: OutboxItem) {
  const db = await getOfflineDb();
  await db.put('outbox', item);
}

export async function getOutboxMessages(senderId?: number): Promise<OutboxItem[]> {
  try {
    const db = await getOfflineDb();
    const all = (await db.getAll('outbox')) as OutboxItem[];
    const sorted = all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return typeof senderId === 'number'
      ? sorted.filter((i) => i.senderId === senderId)
      : sorted;
  } catch {
    return [];
  }
}

export async function removeOutboxMessage(clientTempId: string) {
  const db = await getOfflineDb();
  await db.delete('outbox', clientTempId);
}

export async function clearUserOutbox(senderId: number) {
  try {
    const db = await getOfflineDb();
    const all = (await db.getAll('outbox')) as OutboxItem[];
    await Promise.all(
      all
        .filter((item) => item.senderId === senderId)
        .map((item) => db.delete('outbox', item.clientTempId)),
    );
  } catch {
    // Ignore IDB failures when clearing outbox
  }
}

export async function clearAllOfflineCache() {
  try {
    const db = await getOfflineDb();
    await db.clear('channels');
    await db.clear('messages');
  } catch {
    // Ignore IDB failures when clearing offline cache
  }
}

export async function saveSharedTargetPayload(
  payload: Omit<SharedTargetPayload, 'id' | 'createdAt'>,
): Promise<void> {
  const db = await getOfflineDb();
  await db.put('sharedMedia', {
    id: 'pending',
    title: payload.title,
    text: payload.text,
    url: payload.url,
    files: payload.files,
    createdAt: Date.now(),
  } satisfies SharedTargetPayload);
}

export async function getLatestSharedTargetPayload(): Promise<SharedTargetPayload | null> {
  try {
    const db = await getOfflineDb();
    const row = (await db.get('sharedMedia', 'pending')) as SharedTargetPayload | undefined;
    if (!row) return null;
    // Expire stale unconsumed payloads older than 2 hours
    if (Date.now() - row.createdAt > 2 * 60 * 60 * 1000) {
      await db.delete('sharedMedia', 'pending');
      return null;
    }
    return row;
  } catch {
    return null;
  }
}

export async function clearSharedTargetPayload(): Promise<void> {
  try {
    const db = await getOfflineDb();
    await db.delete('sharedMedia', 'pending');
  } catch {
    // Ignore IDB cleanup failures
  }
}
