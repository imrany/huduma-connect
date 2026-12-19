import {and, eq} from 'drizzle-orm';
import type {IncomingMessage, Server as HttpServer} from 'http';
import type {Duplex} from 'stream';
import {WebSocket, WebSocketServer} from 'ws';
import {db, getAppConfigMap} from '../src/db/index.ts';
import {
  departments,
  directConversations,
  inquiryTickets,
  roomMembers,
  type RoomType,
} from '../src/db/schema.ts';
import {hasAdminRight} from '../src/lib/permissions.ts';
import {
  hashSessionToken,
  isDepartmentApprovedForUser,
  loadUserById,
  parseCookies,
  SESSION_COOKIE_NAME,
  verifyAccessToken,
  type AuthUser,
} from './auth.ts';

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

export interface HydratedMessage {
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
  recipientId: number | null;
  citizenId: number | null;
  citizenName?: string | null;
  replyToMessageId: number | null;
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
  reactions: Array<{
    emoji: string;
    count: number;
    userIds: number[];
  }>;
  poll?: ChatPoll | null;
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

export interface HydratedDirectMessage {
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
  reactions: Array<{
    emoji: string;
    count: number;
    userIds: number[];
  }>;
}

interface ClientConnection {
  ws: WebSocket;
  user: AuthUser;
  tokenHash: string | null;
  isAlive: boolean;
  isForegroundActive: boolean;
}

interface CachedRoomMeta {
  roomType: RoomType;
  isPublic: boolean;
  isBlocked: boolean;
  expiresAt: number;
}

interface CachedRoomMembers {
  memberIds: Set<number>;
  expiresAt: number;
}

const ROOM_CACHE_TTL_MS = 60_000;
const WS_HEARTBEAT_INTERVAL_MS = 30_000;
const WS_MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MB backpressure limit per socket
const PRESENCE_DEBOUNCE_MS = 150;
const MAX_WS_CONNECTIONS = Math.max(100, Number(process.env.MAX_WS_CONNECTIONS) || 5000);

const clients = new Set<ClientConnection>();
const userSocketCounts = new Map<number, number>();
const pendingJoinedUserIds = new Set<number>();
const pendingLeftUserIds = new Set<number>();
interface CachedDmPair {
  userOneId: number;
  userTwoId: number;
  expiresAt: number;
}

const roomAccessCache = new Map<number, CachedRoomMeta>();
const roomMembersCache = new Map<number, CachedRoomMembers>();
const dmPairCache = new Map<number, CachedDmPair>();
let activeWss: WebSocketServer | null = null;
let activeHttpServer: HttpServer | null = null;
let activeUpgradeHandler:
  | ((req: IncomingMessage, socket: Duplex, head: Buffer) => void)
  | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;
let presenceTimer: NodeJS.Timeout | null = null;

export function invalidateWsRoomCache(channelId?: number): void {
  if (typeof channelId === 'number') {
    roomAccessCache.delete(channelId);
    roomMembersCache.delete(channelId);
    return;
  }
  roomAccessCache.clear();
  roomMembersCache.clear();
}

export function invalidateWsDmCache(conversationId?: number): void {
  if (typeof conversationId === 'number') {
    dmPairCache.delete(conversationId);
    return;
  }
  dmPairCache.clear();
}

async function ensureDmPairCache(
  conversationId: number,
): Promise<{userOneId: number; userTwoId: number} | null> {
  const now = Date.now();
  const cached = dmPairCache.get(conversationId);
  if (cached && cached.expiresAt > now) {
    return {userOneId: cached.userOneId, userTwoId: cached.userTwoId};
  }
  const [row] = await db
    .select({
      userOneId: directConversations.userOneId,
      userTwoId: directConversations.userTwoId,
    })
    .from(directConversations)
    .where(eq(directConversations.id, conversationId))
    .limit(1);
  if (!row) return null;
  dmPairCache.set(conversationId, {
    userOneId: row.userOneId,
    userTwoId: row.userTwoId,
    expiresAt: now + ROOM_CACHE_TTL_MS,
  });
  return row;
}

function safeWsSend(ws: WebSocket, payload: string): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  if (ws.bufferedAmount > WS_MAX_BUFFERED_BYTES) {
    return;
  }
  try {
    ws.send(payload);
  } catch {
    // ignore send error on closing socket
  }
}

export function getOnlineUserIds(): number[] {
  return Array.from(userSocketCounts.keys());
}

export function isUserActivelyUsingApp(userId: number): boolean {
  for (const c of clients) {
    if (c.user.id === userId && c.ws.readyState === WebSocket.OPEN && c.isForegroundActive) {
      return true;
    }
  }
  return false;
}

function flushPresenceDeltasNow() {
  if (pendingJoinedUserIds.size === 0 && pendingLeftUserIds.size === 0) return;
  const joined = Array.from(pendingJoinedUserIds);
  const left = Array.from(pendingLeftUserIds);
  pendingJoinedUserIds.clear();
  pendingLeftUserIds.clear();
  if (clients.size === 0) return;
  const payload = JSON.stringify({type: 'presence:delta', joined, left});
  for (const c of clients) {
    safeWsSend(c.ws, payload);
  }
}

function schedulePresenceDeltaBroadcast() {
  if (presenceTimer) return;
  presenceTimer = setTimeout(() => {
    presenceTimer = null;
    flushPresenceDeltasNow();
  }, PRESENCE_DEBOUNCE_MS);
  presenceTimer.unref();
}

function registerClientSocket(clientConn: ClientConnection) {
  clients.add(clientConn);
  const prevCount = userSocketCounts.get(clientConn.user.id) || 0;
  userSocketCounts.set(clientConn.user.id, prevCount + 1);
  if (prevCount === 0) {
    pendingLeftUserIds.delete(clientConn.user.id);
    pendingJoinedUserIds.add(clientConn.user.id);
    schedulePresenceDeltaBroadcast();
  }
}

function unregisterClientSocket(clientConn: ClientConnection): number {
  if (!clients.delete(clientConn)) {
    return userSocketCounts.get(clientConn.user.id) || 0;
  }
  const prevCount = userSocketCounts.get(clientConn.user.id) || 0;
  const nextCount = Math.max(0, prevCount - 1);
  if (nextCount === 0) {
    userSocketCounts.delete(clientConn.user.id);
    pendingJoinedUserIds.delete(clientConn.user.id);
    pendingLeftUserIds.add(clientConn.user.id);
    schedulePresenceDeltaBroadcast();
  } else {
    userSocketCounts.set(clientConn.user.id, nextCount);
  }
  return nextCount;
}

async function ensureRoomCache(
  channelId: number,
  channelIsGeneral: boolean,
  roomTypeHint?: RoomType,
): Promise<{meta: CachedRoomMeta; members: Set<number>}> {
  const now = Date.now();
  let meta = roomAccessCache.get(channelId);

  if (!meta || meta.expiresAt <= now) {
    const [row] = await db
      .select({
        isGeneral: departments.isGeneral,
        roomType: departments.roomType,
        isPublic: departments.isPublic,
        isBlocked: departments.isBlocked,
      })
      .from(departments)
      .where(eq(departments.id, channelId))
      .limit(1);

    if (!row) {
      meta = {
        roomType: roomTypeHint ?? (channelIsGeneral ? 'general' : 'department'),
        isPublic: Boolean(channelIsGeneral),
        isBlocked: false,
        expiresAt: now + ROOM_CACHE_TTL_MS,
      };
    } else {
      const roomType: RoomType =
        row.isGeneral || row.roomType === 'general'
          ? 'general'
          : row.roomType === 'custom'
            ? 'custom'
            : 'department';
      meta = {
        roomType,
        isPublic: Boolean(row.isPublic),
        isBlocked: Boolean(row.isBlocked),
        expiresAt: now + ROOM_CACHE_TTL_MS,
      };
    }
    roomAccessCache.set(channelId, meta);
  }

  let membersEntry = roomMembersCache.get(channelId);
  if (
    (meta.roomType === 'general' || meta.roomType === 'custom') &&
    !meta.isPublic &&
    (!membersEntry || membersEntry.expiresAt <= now)
  ) {
    const rows = await db
      .select({userId: roomMembers.userId})
      .from(roomMembers)
      .where(eq(roomMembers.channelId, channelId));
    membersEntry = {
      memberIds: new Set(rows.map((r) => r.userId)),
      expiresAt: now + ROOM_CACHE_TTL_MS,
    };
    roomMembersCache.set(channelId, membersEntry);
  }

  return {
    meta,
    members: membersEntry ? membersEntry.memberIds : new Set<number>(),
  };
}

function canUserReceiveFromCachedRoom(
  user: AuthUser,
  meta: CachedRoomMeta,
  members: Set<number>,
  channelId: number,
  citizenId: number | null,
): boolean {
  if (user.isBlocked) {
    return false;
  }
  if (meta.roomType === 'general' || meta.roomType === 'custom') {
    if (user.role === 'admin' || hasAdminRight(user, 'canManageChatrooms')) return true;
    if (meta.isBlocked) return false;
    if (meta.isPublic) return true;
    return members.has(user.id);
  }
  if (user.role === 'admin' || user.role === 'manager') {
    return true;
  }
  if (user.role === 'department') {
    return user.departmentId === channelId;
  }
  if (user.role === 'citizen') {
    return citizenId === user.id;
  }
  return false;
}

async function getAssignedOfficerIdForThread(
  meta: CachedRoomMeta,
  channelId: number,
  citizenId: number | null,
): Promise<number | null> {
  if (meta.roomType !== 'department' || typeof citizenId !== 'number' || !Number.isFinite(citizenId)) {
    return null;
  }
  const [ticket] = await db
    .select({assignedOfficerId: inquiryTickets.assignedOfficerId})
    .from(inquiryTickets)
    .where(and(eq(inquiryTickets.channelId, channelId), eq(inquiryTickets.citizenId, citizenId)))
    .limit(1);
  return ticket?.assignedOfficerId ?? null;
}

function canUserReceiveThreadContent(
  user: AuthUser,
  meta: CachedRoomMeta,
  members: Set<number>,
  channelId: number,
  citizenId: number | null,
  assignedOfficerId: number | null,
): boolean {
  if (!canUserReceiveFromCachedRoom(user, meta, members, channelId, citizenId)) {
    return false;
  }
  if (meta.roomType === 'department' && user.role === 'department') {
    return (
      typeof citizenId === 'number' &&
      assignedOfficerId !== null &&
      assignedOfficerId === user.id
    );
  }
  return true;
}

export async function isUserCustomRoomMember(
  channelId: number,
  userId: number,
): Promise<boolean> {
  const {members} = await ensureRoomCache(channelId, false, 'custom');
  return members.has(userId);
}

export async function canUserReceiveChannelMessage(
  user: AuthUser,
  channelIsGeneral: boolean,
  channelId: number,
  citizenId: number | null,
  roomTypeHint?: RoomType,
): Promise<boolean> {
  if (user.isBlocked) {
    return false;
  }
  const {meta, members} = await ensureRoomCache(channelId, channelIsGeneral, roomTypeHint);
  if (!canUserReceiveFromCachedRoom(user, meta, members, channelId, citizenId)) {
    return false;
  }
  if (meta.roomType === 'department' && user.role === 'department') {
    if (typeof citizenId !== 'number' || !Number.isFinite(citizenId)) {
      return false;
    }
    const assignedOfficerId = await getAssignedOfficerIdForThread(meta, channelId, citizenId);
    return assignedOfficerId !== null && assignedOfficerId === user.id;
  }
  return true;
}

function canUserEmitTypingFromCachedRoom(
  user: AuthUser,
  meta: CachedRoomMeta,
  members: Set<number>,
  channelId: number,
): boolean {
  if (user.isBlocked || (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat'))) {
    return false;
  }
  if (meta.isBlocked) {
    return false;
  }
  if (meta.roomType === 'general' || meta.roomType === 'custom') {
    return (
      user.role === 'admin' ||
      hasAdminRight(user, 'canManageChatrooms') ||
      meta.isPublic ||
      members.has(user.id)
    );
  }
  if (
    user.role === 'admin' ||
    user.role === 'citizen' ||
    (user.role === 'manager' && hasAdminRight(user, 'canParticipateInChat'))
  ) {
    return true;
  }
  if (user.role === 'department') {
    return user.departmentId === channelId;
  }
  return false;
}

export async function broadcastNewMessage(
  message: HydratedMessage,
  channelIsGeneral: boolean,
) {
  if (clients.size === 0) return;
  const {meta, members} = await ensureRoomCache(message.channelId, channelIsGeneral);
  const assignedOfficerId = await getAssignedOfficerIdForThread(
    meta,
    message.channelId,
    message.citizenId,
  );
  const payload = JSON.stringify({type: 'message:created', message});
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (
      canUserReceiveThreadContent(
        c.user,
        meta,
        members,
        message.channelId,
        message.citizenId,
        assignedOfficerId,
      )
    ) {
      safeWsSend(c.ws, payload);
    }
  }
}

export async function broadcastReactionUpdate(params: {
  messageId: number;
  channelId: number;
  channelIsGeneral: boolean;
  citizenId: number | null;
  reactions: HydratedMessage['reactions'];
}) {
  if (clients.size === 0) return;
  const {meta, members} = await ensureRoomCache(params.channelId, params.channelIsGeneral);
  const assignedOfficerId = await getAssignedOfficerIdForThread(
    meta,
    params.channelId,
    params.citizenId,
  );
  const payload = JSON.stringify({
    type: 'reaction:updated',
    messageId: params.messageId,
    channelId: params.channelId,
    reactions: params.reactions,
  });

  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (
      canUserReceiveThreadContent(
        c.user,
        meta,
        members,
        params.channelId,
        params.citizenId,
        assignedOfficerId,
      )
    ) {
      safeWsSend(c.ws, payload);
    }
  }
}

export async function broadcastPollUpdated(params: {
  channelId: number;
  channelIsGeneral: boolean;
  citizenId: number | null;
  poll: ChatPoll;
  actorUserId?: number;
  actorOptionIds?: number[];
}) {
  if (clients.size === 0) return;
  const {meta, members} = await ensureRoomCache(params.channelId, params.channelIsGeneral);
  const assignedOfficerId = await getAssignedOfficerIdForThread(
    meta,
    params.channelId,
    params.citizenId,
  );
  const sharedPoll: ChatPoll = {
    ...params.poll,
    myOptionIds: [],
  };
  const sharedPayload = JSON.stringify({
    type: 'poll:updated',
    channelId: params.channelId,
    citizenId: params.citizenId,
    poll: sharedPoll,
  });

  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (
      !canUserReceiveThreadContent(
        c.user,
        meta,
        members,
        params.channelId,
        params.citizenId,
        assignedOfficerId,
      )
    ) {
      continue;
    }
    if (!sharedPoll.isAnonymous) {
      const myOptionIds = sharedPoll.options
        .filter((opt) => opt.voters?.some((v) => v.id === c.user.id))
        .map((opt) => opt.id);
      safeWsSend(
        c.ws,
        JSON.stringify({
          type: 'poll:updated',
          channelId: params.channelId,
          citizenId: params.citizenId,
          poll: {...sharedPoll, myOptionIds},
        }),
      );
      continue;
    }
    if (
      typeof params.actorUserId === 'number' &&
      c.user.id === params.actorUserId &&
      Array.isArray(params.actorOptionIds)
    ) {
      safeWsSend(
        c.ws,
        JSON.stringify({
          type: 'poll:updated',
          channelId: params.channelId,
          citizenId: params.citizenId,
          actorUserId: params.actorUserId,
          poll: {...sharedPoll, myOptionIds: params.actorOptionIds},
        }),
      );
      continue;
    }
    safeWsSend(c.ws, sharedPayload);
  }
}

export async function broadcastInquiryStatus(params: {
  channelId: number;
  citizenId: number;
  status: 'open' | 'resolved';
}) {
  if (clients.size === 0) return;
  const {meta, members} = await ensureRoomCache(params.channelId, false);
  const payload = JSON.stringify({
    type: 'inquiry:status',
    channelId: params.channelId,
    citizenId: params.citizenId,
    status: params.status,
  });

  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (canUserReceiveFromCachedRoom(c.user, meta, members, params.channelId, params.citizenId)) {
      safeWsSend(c.ws, payload);
    }
  }
}

export async function broadcastMessageUpdated(
  message: HydratedMessage,
  channelIsGeneral: boolean,
  options?: {actorUserId?: number},
) {
  if (clients.size === 0) return;
  const {meta, members} = await ensureRoomCache(message.channelId, channelIsGeneral);
  const assignedOfficerId = await getAssignedOfficerIdForThread(
    meta,
    message.channelId,
    message.citizenId,
  );
  if (!message.poll) {
    const payload = JSON.stringify({type: 'message:updated', message});
    for (const c of clients) {
      if (c.ws.readyState !== WebSocket.OPEN) continue;
      if (
        canUserReceiveThreadContent(
          c.user,
          meta,
          members,
          message.channelId,
          message.citizenId,
          assignedOfficerId,
        )
      ) {
        safeWsSend(c.ws, payload);
      }
    }
    return;
  }

  const poll = message.poll;
  const baseMessage: HydratedMessage = {
    ...message,
    poll: {
      ...poll,
      myOptionIds: [],
    },
  };
  const sharedPayload = JSON.stringify({type: 'message:updated', message: baseMessage});

  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (
      !canUserReceiveThreadContent(
        c.user,
        meta,
        members,
        message.channelId,
        message.citizenId,
        assignedOfficerId,
      )
    ) {
      continue;
    }
    if (!poll.isAnonymous) {
      const myOptionIds = poll.options
        .filter((opt) => opt.voters?.some((v) => v.id === c.user.id))
        .map((opt) => opt.id);
      safeWsSend(
        c.ws,
        JSON.stringify({
          type: 'message:updated',
          message: {
            ...message,
            poll: {...poll, myOptionIds},
          },
        }),
      );
      continue;
    }
    if (typeof options?.actorUserId === 'number' && c.user.id === options.actorUserId) {
      safeWsSend(
        c.ws,
        JSON.stringify({
          type: 'message:updated',
          actorUserId: options.actorUserId,
          message,
        }),
      );
      continue;
    }
    safeWsSend(c.ws, sharedPayload);
  }
}

export async function broadcastMessageDeleted(params: {
  messageId: number;
  channelId: number;
  channelIsGeneral: boolean;
  citizenId: number | null;
}) {
  if (clients.size === 0) return;
  const {meta, members} = await ensureRoomCache(params.channelId, params.channelIsGeneral);
  const assignedOfficerId = await getAssignedOfficerIdForThread(
    meta,
    params.channelId,
    params.citizenId,
  );
  const payload = JSON.stringify({
    type: 'message:deleted',
    messageId: params.messageId,
    channelId: params.channelId,
  });
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (
      canUserReceiveThreadContent(
        c.user,
        meta,
        members,
        params.channelId,
        params.citizenId,
        assignedOfficerId,
      )
    ) {
      safeWsSend(c.ws, payload);
    }
  }
}

export function broadcastDirectMessageCreated(
  userOneId: number,
  userTwoId: number,
  message: HydratedDirectMessage,
) {
  if (clients.size === 0) return;
  const payload = JSON.stringify({
    type: 'dm:message:created',
    conversationId: message.conversationId,
    message,
  });
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN || c.user.isBlocked) continue;
    if (c.user.id === userOneId || c.user.id === userTwoId) {
      safeWsSend(c.ws, payload);
    }
  }
}

export function broadcastDirectMessageUpdated(
  userOneId: number,
  userTwoId: number,
  message: HydratedDirectMessage,
) {
  if (clients.size === 0) return;
  const payload = JSON.stringify({
    type: 'dm:message:updated',
    conversationId: message.conversationId,
    message,
  });
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN || c.user.isBlocked) continue;
    if (c.user.id === userOneId || c.user.id === userTwoId) {
      safeWsSend(c.ws, payload);
    }
  }
}

export function broadcastDirectMessageDeleted(
  userOneId: number,
  userTwoId: number,
  conversationId: number,
  messageId: number,
) {
  if (clients.size === 0) return;
  const payload = JSON.stringify({
    type: 'dm:message:deleted',
    conversationId,
    messageId,
  });
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN || c.user.isBlocked) continue;
    if (c.user.id === userOneId || c.user.id === userTwoId) {
      safeWsSend(c.ws, payload);
    }
  }
}

export function broadcastDirectReactionUpdate(
  userOneId: number,
  userTwoId: number,
  conversationId: number,
  messageId: number,
  reactions: HydratedDirectMessage['reactions'],
) {
  if (clients.size === 0) return;
  const payload = JSON.stringify({
    type: 'dm:reaction:updated',
    conversationId,
    messageId,
    reactions,
  });
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN || c.user.isBlocked) continue;
    if (c.user.id === userOneId || c.user.id === userTwoId) {
      safeWsSend(c.ws, payload);
    }
  }
}

export function broadcastDepartmentUpdated(departmentId: number) {
  invalidateWsRoomCache(departmentId);
  if (clients.size === 0) return;
  const payload = JSON.stringify({
    type: 'department:updated',
    departmentId,
  });
  for (const c of clients) {
    safeWsSend(c.ws, payload);
  }
}

let citizenDmEnabledCache: {value: boolean; expiresAt: number} | null = null;

async function isCitizenToCitizenDmEnabledWs(): Promise<boolean> {
  const now = Date.now();
  if (citizenDmEnabledCache && citizenDmEnabledCache.expiresAt > now) {
    return citizenDmEnabledCache.value;
  }
  const cfg = await getAppConfigMap();
  const value = cfg.citizen_to_citizen_dm_enabled === 'true';
  citizenDmEnabledCache = {value, expiresAt: now + ROOM_CACHE_TTL_MS};
  return value;
}

export function broadcastConfigUpdated() {
  citizenDmEnabledCache = null;
  if (clients.size === 0) return;
  const payload = JSON.stringify({
    type: 'config:updated',
  });
  for (const c of clients) {
    safeWsSend(c.ws, payload);
  }
}

export function broadcastEventUpdated(eventId?: number) {
  if (clients.size === 0) return;
  const payload = JSON.stringify({
    type: 'event:updated',
    ...(typeof eventId === 'number' ? {eventId} : {}),
  });
  for (const c of clients) {
    safeWsSend(c.ws, payload);
  }
}

export function broadcastPhoneChangeUpdated(userId: number) {
  if (clients.size === 0) return;
  const payload = JSON.stringify({
    type: 'phone-change:updated',
    userId,
  });
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (c.user.id === userId || c.user.role === 'admin' || c.user.role === 'manager') {
      safeWsSend(c.ws, payload);
    }
  }
}

export function broadcastNationalIdVerificationUpdated(userId: number) {
  if (clients.size === 0) return;
  const payload = JSON.stringify({
    type: 'national-id:updated',
    userId,
  });
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (c.user.id === userId || c.user.role === 'admin' || c.user.role === 'manager') {
      safeWsSend(c.ws, payload);
    }
  }
}

export function broadcastDataExportUpdated(userId: number) {
  if (clients.size === 0) return;
  const payload = JSON.stringify({
    type: 'data-export:updated',
    userId,
  });
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (c.user.id === userId || c.user.role === 'admin' || c.user.role === 'manager') {
      safeWsSend(c.ws, payload);
    }
  }
}

export function broadcastDepartmentDataAccessUpdated(params: {
  channelId: number;
  citizenId: number;
  requestId?: number;
}) {
  if (clients.size === 0) return;
  const payload = JSON.stringify({
    type: 'dept-data-access:updated',
    channelId: params.channelId,
    citizenId: params.citizenId,
    ...(typeof params.requestId === 'number' ? {requestId: params.requestId} : {}),
  });
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (
      c.user.role === 'admin' ||
      c.user.role === 'manager' ||
      (c.user.role === 'department' && c.user.departmentId === params.channelId) ||
      c.user.id === params.citizenId
    ) {
      safeWsSend(c.ws, payload);
    }
  }
}

export function broadcastAdminAttentionUpdated(reason?: string) {
  if (clients.size === 0) return;
  const payload = JSON.stringify({
    type: 'admin:attention',
    reason: reason || 'updated',
  });
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (c.user.role === 'admin' || c.user.role === 'manager') {
      safeWsSend(c.ws, payload);
    }
  }
}

export async function broadcastInquiryTriage(params: {
  channelId: number;
  citizenId: number;
  priority?: string;
  queueLane?: string;
  ticketStatus?: string;
  assignedOfficerId?: number | null;
}) {
  if (clients.size === 0) return;
  const {meta, members} = await ensureRoomCache(params.channelId, false);
  const staffPayload = JSON.stringify({
    type: 'inquiry:triage',
    channelId: params.channelId,
    citizenId: params.citizenId,
    priority: params.priority,
    queueLane: params.queueLane,
    ticketStatus: params.ticketStatus,
    assignedOfficerId: params.assignedOfficerId ?? null,
  });
  const citizenPayload = JSON.stringify({
    type: 'inquiry:triage',
    channelId: params.channelId,
    citizenId: params.citizenId,
    priority: params.priority,
    queueLane: params.queueLane,
    ticketStatus: params.ticketStatus,
  });

  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (!canUserReceiveFromCachedRoom(c.user, meta, members, params.channelId, params.citizenId)) {
      continue;
    }
    safeWsSend(c.ws, c.user.role === 'citizen' ? citizenPayload : staffPayload);
  }
}

export function broadcastFaceVerificationUpdated(params: {
  userId: number;
  channelId?: number | null;
  verificationId?: number;
}) {
  if (clients.size === 0) return;
  const payload = JSON.stringify({
    type: 'face-verification:updated',
    userId: params.userId,
    channelId: params.channelId ?? null,
    ...(typeof params.verificationId === 'number' ? {verificationId: params.verificationId} : {}),
  });
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (
      c.user.id === params.userId ||
      c.user.role === 'admin' ||
      c.user.role === 'manager' ||
      (typeof params.channelId === 'number' &&
        c.user.role === 'department' &&
        c.user.departmentId === params.channelId)
    ) {
      safeWsSend(c.ws, payload);
    }
  }
}

export function disconnectUserSockets(
  userId: number,
  reason = 'Account blocked',
  options?: {exceptTokenHash?: string; onlyTokenHash?: string},
) {
  for (const c of Array.from(clients)) {
    if (c.user.id !== userId) continue;
    if (options?.exceptTokenHash && c.tokenHash === options.exceptTokenHash) continue;
    if (options?.onlyTokenHash && c.tokenHash !== options.onlyTokenHash) continue;
    unregisterClientSocket(c);
    try {
      c.ws.close(4003, reason);
    } catch {
      // ignore close error
    }
  }
}

export function disconnectDepartmentSockets(
  departmentId: number,
  reason = 'Department desk unavailable',
) {
  invalidateWsRoomCache(departmentId);
  for (const c of Array.from(clients)) {
    if (c.user.role === 'department' && c.user.departmentId === departmentId) {
      unregisterClientSocket(c);
      try {
        c.ws.close(4003, reason);
      } catch {
        // ignore close error
      }
    }
  }
}

export function attachWebSocketServer(httpServer: HttpServer) {
  if (activeHttpServer && activeUpgradeHandler) {
    activeHttpServer.off('upgrade', activeUpgradeHandler);
  }
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 64 * 1024,
    perMessageDeflate: false,
  });
  activeWss = wss;
  activeHttpServer = httpServer;

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    try {
      const pathname = new URL(req.url || '/', 'http://localhost').pathname;
      if (pathname !== '/ws') return;
      const originHeader = req.headers.origin;
      if (typeof originHeader === 'string' && originHeader.length > 0) {
        const forwardedHost = req.headers['x-forwarded-host'];
        const rawTargetHost =
          (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.headers.host;
        const targetHost =
          typeof rawTargetHost === 'string' ? rawTargetHost.split(',')[0]?.trim() || '' : '';
        let originHost = '';
        try {
          originHost = new URL(originHeader).host;
        } catch {
          originHost = '';
        }
        if (!targetHost || !originHost || originHost !== targetHost) {
          socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
          socket.destroy();
          return;
        }
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  };
  activeUpgradeHandler = onUpgrade;
  httpServer.on('upgrade', onUpgrade);

  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
  }
  heartbeatTimer = setInterval(() => {
    for (const c of Array.from(clients)) {
      if (c.ws.readyState !== WebSocket.OPEN) {
        unregisterClientSocket(c);
        continue;
      }
      if (!c.isAlive) {
        unregisterClientSocket(c);
        try {
          c.ws.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      c.isAlive = false;
      try {
        c.ws.ping();
      } catch {
        // ignore ping failure
      }
    }
  }, WS_HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref();

  wss.on('connection', async (ws, req) => {
    let socketClosed = false;
    let registeredClient: ClientConnection | null = null;

    ws.on('error', () => {
      socketClosed = true;
      if (registeredClient) {
        unregisterClientSocket(registeredClient);
        registeredClient = null;
      }
    });

    ws.on('close', () => {
      socketClosed = true;
      if (registeredClient) {
        const userId = registeredClient.user.id;
        const userRole = registeredClient.user.role;
        const remainingSockets = unregisterClientSocket(registeredClient);
        registeredClient = null;
        console.log(
          `[WS] ${new Date().toISOString()} DISCONNECT user=${userId}(${userRole}) remaining=${remainingSockets}`,
        );
        if (remainingSockets === 0 && clients.size > 0) {
          const stopPayload = JSON.stringify({
            type: 'typing:stop',
            userId,
          });
          const dmStopPayload = JSON.stringify({
            type: 'dm:typing:stop',
            userId,
          });
          for (const c of clients) {
            safeWsSend(c.ws, stopPayload);
            safeWsSend(c.ws, dmStopPayload);
          }
        }
      }
    });

    if (clients.size >= MAX_WS_CONNECTIONS) {
      ws.close(1013, 'Server busy');
      return;
    }

    try {
      const reqUrl = new URL(req.url || '/ws', 'http://localhost');
      const queryToken = reqUrl.searchParams.get('token') || '';
      const cookies = parseCookies(req.headers.cookie);
      const token = queryToken || cookies[SESSION_COOKIE_NAME] || '';
      const payload = await verifyAccessToken(token);

      if (socketClosed) return;
      if (!payload) {
        ws.close(4001, 'Unauthorized');
        return;
      }

      const user = await loadUserById(payload.uid);
      if (socketClosed) return;
      if (!user) {
        ws.close(4001, 'Account not found');
        return;
      }
      if (user.isBlocked) {
        ws.close(4003, 'Account blocked');
        return;
      }
      if (user.isLocked) {
        ws.close(4003, 'Account locked');
        return;
      }
      if (!(await isDepartmentApprovedForUser(user))) {
        if (!socketClosed) {
          ws.close(4003, 'Department pending approval');
        }
        return;
      }
      if (socketClosed || ws.readyState !== WebSocket.OPEN) {
        return;
      }

      const activeParam = reqUrl.searchParams.get('active');
      const clientConn: ClientConnection = {
        ws,
        user,
        tokenHash: token.startsWith('hs_') ? hashSessionToken(token) : null,
        isAlive: true,
        isForegroundActive: activeParam !== '0',
      };
      registeredClient = clientConn;
      registerClientSocket(clientConn);
      console.log(
        `[WS] ${new Date().toISOString()} CONNECT user=${user.id}(${user.role}) sockets=${clients.size}`,
      );
      safeWsSend(
        ws,
        JSON.stringify({
          type: 'presence:update',
          onlineUserIds: getOnlineUserIds(),
        }),
      );

      ws.on('pong', () => {
        clientConn.isAlive = true;
      });

      ws.on('message', async (raw) => {
        try {
          clientConn.isAlive = true;
          const data = JSON.parse(raw.toString()) as {
            type?: string;
            active?: boolean;
            channelId?: number;
            channelIsGeneral?: boolean;
            citizenId?: number | null;
            conversationId?: number;
          };

          if (data.type === 'presence:state' && typeof data.active === 'boolean') {
            clientConn.isForegroundActive = data.active;
            return;
          }

          if (
            (data.type === 'dm:typing:start' || data.type === 'dm:typing:stop') &&
            typeof data.conversationId === 'number' &&
            Number.isFinite(data.conversationId) &&
            data.conversationId > 0
          ) {
            if (
              user.isBlocked ||
              (user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat'))
            ) {
              return;
            }
            if (!(await isCitizenToCitizenDmEnabledWs())) {
              return;
            }
            const pair = await ensureDmPairCache(data.conversationId);
            if (!pair || (user.id !== pair.userOneId && user.id !== pair.userTwoId)) {
              return;
            }
            const peerId = pair.userOneId === user.id ? pair.userTwoId : pair.userOneId;
            const peerSockets: ClientConnection[] = [];
            for (const c of clients) {
              if (c.ws.readyState !== WebSocket.OPEN || c.user.isBlocked) continue;
              if (c.user.id === peerId) {
                peerSockets.push(c);
              }
            }
            if (peerSockets.length === 0) return;
            const dmTypingPayload = JSON.stringify({
              type: data.type,
              conversationId: data.conversationId,
              userId: user.id,
              userName: user.name,
              userRole: user.role,
            });
            for (const c of peerSockets) {
              safeWsSend(c.ws, dmTypingPayload);
            }
            return;
          }

          if (
            (data.type === 'typing:start' || data.type === 'typing:stop') &&
            typeof data.channelId === 'number'
          ) {
            const isGeneral = Boolean(data.channelIsGeneral);
            const {meta, members} = await ensureRoomCache(data.channelId, isGeneral);
            if (!canUserEmitTypingFromCachedRoom(user, meta, members, data.channelId)) {
              return;
            }
            const targetCitizenId =
              meta.roomType === 'general' || meta.roomType === 'custom'
                ? null
                : user.role === 'citizen'
                  ? user.id
                  : data.citizenId ?? null;
            const assignedOfficerId = await getAssignedOfficerIdForThread(
              meta,
              data.channelId,
              targetCitizenId,
            );
            if (
              meta.roomType === 'department' &&
              user.role === 'department' &&
              (typeof targetCitizenId !== 'number' || assignedOfficerId !== user.id)
            ) {
              return;
            }

            const typingPayload = JSON.stringify({
              type: data.type,
              channelId: data.channelId,
              userId: user.id,
              userName: user.name,
              userRole: user.role,
              citizenId: targetCitizenId,
            });
            for (const c of clients) {
              if (c.ws.readyState !== WebSocket.OPEN || c.user.id === user.id) continue;
              if (
                canUserReceiveThreadContent(
                  c.user,
                  meta,
                  members,
                  data.channelId,
                  targetCitizenId,
                  assignedOfficerId,
                )
              ) {
                safeWsSend(c.ws, typingPayload);
              }
            }
          }
        } catch {
          // Ignore malformed client frames
        }
      });
    } catch {
      try {
        ws.close(1011, 'Authentication error');
      } catch {
        // ignore close failure
      }
    }
  });

  return wss;
}

export async function closeWebSocketServer(): Promise<void> {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (presenceTimer) {
    clearTimeout(presenceTimer);
    presenceTimer = null;
  }
  for (const c of Array.from(clients)) {
    clients.delete(c);
    try {
      c.ws.close(1001, 'Server shutting down');
    } catch {
      // ignore
    }
  }
  userSocketCounts.clear();
  pendingJoinedUserIds.clear();
  pendingLeftUserIds.clear();
  if (activeHttpServer && activeUpgradeHandler) {
    activeHttpServer.off('upgrade', activeUpgradeHandler);
  }
  activeHttpServer = null;
  activeUpgradeHandler = null;
  if (activeWss) {
    const wss = activeWss;
    activeWss = null;
    await new Promise<void>((resolve) => {
      wss.close(() => resolve());
    });
  }
}
