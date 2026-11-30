import {and, eq} from 'drizzle-orm';
import type {Server as HttpServer} from 'http';
import {WebSocket, WebSocketServer} from 'ws';
import {db} from '../src/db/index.ts';
import {departments, roomMembers, type RoomType} from '../src/db/schema.ts';
import {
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
}

interface ClientConnection {
  ws: WebSocket;
  user: AuthUser;
}

const clients = new Set<ClientConnection>();

export function getOnlineUserIds(): number[] {
  const ids = new Set<number>();
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN) {
      ids.add(c.user.id);
    }
  }
  return Array.from(ids);
}

function broadcastPresence() {
  const onlineIds = getOnlineUserIds();
  const payload = JSON.stringify({type: 'presence:update', onlineUserIds: onlineIds});
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

function resolveChannelRoomType(channelId: number, channelIsGeneral: boolean): RoomType {
  if (channelIsGeneral) return 'general';
  const row = db
    .select({isGeneral: departments.isGeneral, roomType: departments.roomType})
    .from(departments)
    .where(eq(departments.id, channelId))
    .get();
  if (!row) return 'department';
  if (row.isGeneral || row.roomType === 'general') return 'general';
  if (row.roomType === 'custom') return 'custom';
  return 'department';
}

export function isUserCustomRoomMember(channelId: number, userId: number): boolean {
  const row = db
    .select({id: roomMembers.id})
    .from(roomMembers)
    .where(and(eq(roomMembers.channelId, channelId), eq(roomMembers.userId, userId)))
    .get();
  return Boolean(row);
}

export function canUserReceiveChannelMessage(
  user: AuthUser,
  channelIsGeneral: boolean,
  channelId: number,
  citizenId: number | null,
  roomTypeHint?: RoomType,
): boolean {
  if (user.isBlocked) {
    return false;
  }
  if (channelIsGeneral || roomTypeHint === 'general') {
    return true;
  }
  const roomType = roomTypeHint ?? resolveChannelRoomType(channelId, channelIsGeneral);
  if (roomType === 'general') {
    return true;
  }
  if (roomType === 'custom') {
    return user.role === 'admin' || isUserCustomRoomMember(channelId, user.id);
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

export function broadcastNewMessage(
  message: HydratedMessage,
  channelIsGeneral: boolean,
) {
  const payload = JSON.stringify({type: 'message:created', message});
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (
      canUserReceiveChannelMessage(
        c.user,
        channelIsGeneral,
        message.channelId,
        message.citizenId,
      )
    ) {
      c.ws.send(payload);
    }
  }
}

export function broadcastReactionUpdate(params: {
  messageId: number;
  channelId: number;
  channelIsGeneral: boolean;
  citizenId: number | null;
  reactions: HydratedMessage['reactions'];
}) {
  const payload = JSON.stringify({
    type: 'reaction:updated',
    messageId: params.messageId,
    channelId: params.channelId,
    reactions: params.reactions,
  });

  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (
      canUserReceiveChannelMessage(
        c.user,
        params.channelIsGeneral,
        params.channelId,
        params.citizenId,
      )
    ) {
      c.ws.send(payload);
    }
  }
}

export function broadcastInquiryStatus(params: {
  channelId: number;
  citizenId: number;
  status: 'open' | 'resolved';
}) {
  const payload = JSON.stringify({
    type: 'inquiry:status',
    channelId: params.channelId,
    citizenId: params.citizenId,
    status: params.status,
  });

  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (
      canUserReceiveChannelMessage(c.user, false, params.channelId, params.citizenId)
    ) {
      c.ws.send(payload);
    }
  }
}

export function broadcastMessageUpdated(
  message: HydratedMessage,
  channelIsGeneral: boolean,
) {
  const payload = JSON.stringify({type: 'message:updated', message});
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (
      canUserReceiveChannelMessage(
        c.user,
        channelIsGeneral,
        message.channelId,
        message.citizenId,
      )
    ) {
      c.ws.send(payload);
    }
  }
}

export function broadcastMessageDeleted(params: {
  messageId: number;
  channelId: number;
  channelIsGeneral: boolean;
  citizenId: number | null;
}) {
  const payload = JSON.stringify({
    type: 'message:deleted',
    messageId: params.messageId,
    channelId: params.channelId,
  });
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (
      canUserReceiveChannelMessage(
        c.user,
        params.channelIsGeneral,
        params.channelId,
        params.citizenId,
      )
    ) {
      c.ws.send(payload);
    }
  }
}

export function broadcastDepartmentUpdated(departmentId: number) {
  const payload = JSON.stringify({
    type: 'department:updated',
    departmentId,
  });
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

export function broadcastConfigUpdated() {
  const payload = JSON.stringify({
    type: 'config:updated',
  });
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

export function broadcastEventUpdated(eventId?: number) {
  const payload = JSON.stringify({
    type: 'event:updated',
    ...(typeof eventId === 'number' ? {eventId} : {}),
  });
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

export function broadcastPhoneChangeUpdated(userId: number) {
  const payload = JSON.stringify({
    type: 'phone-change:updated',
    userId,
  });
  for (const c of clients) {
    if (c.ws.readyState !== WebSocket.OPEN) continue;
    if (c.user.id === userId || c.user.role === 'admin' || c.user.role === 'manager') {
      c.ws.send(payload);
    }
  }
}

export function disconnectUserSockets(userId: number, reason = 'Account blocked') {
  let removed = false;
  for (const c of Array.from(clients)) {
    if (c.user.id === userId) {
      clients.delete(c);
      try {
        c.ws.close(4003, reason);
      } catch {
        // ignore close error
      }
      removed = true;
    }
  }
  if (removed) {
    broadcastPresence();
  }
}

export function disconnectDepartmentSockets(
  departmentId: number,
  reason = 'Department desk unavailable',
) {
  let removed = false;
  for (const c of Array.from(clients)) {
    if (c.user.role === 'department' && c.user.departmentId === departmentId) {
      clients.delete(c);
      try {
        c.ws.close(4003, reason);
      } catch {
        // ignore close error
      }
      removed = true;
    }
  }
  if (removed) {
    broadcastPresence();
  }
}

function canUserEmitTyping(
  user: AuthUser,
  channelIsGeneral: boolean,
  channelId: number,
  roomType: RoomType,
): boolean {
  if (user.isBlocked || user.role === 'manager') return false;
  if (channelIsGeneral || roomType === 'general') return true;
  if (roomType === 'custom') {
    return user.role === 'admin' || isUserCustomRoomMember(channelId, user.id);
  }
  if (user.role === 'admin' || user.role === 'citizen') return true;
  if (user.role === 'department') return user.departmentId === channelId;
  return false;
}

export function attachWebSocketServer(httpServer: HttpServer) {
  const wss = new WebSocketServer({server: httpServer, path: '/ws'});

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url || '/ws', 'http://localhost');
    const queryToken = reqUrl.searchParams.get('token') || '';
    const cookies = parseCookies(req.headers.cookie);
    const token = queryToken || cookies[SESSION_COOKIE_NAME] || '';
    const payload = verifyAccessToken(token);

    if (!payload) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const user = loadUserById(payload.uid);
    if (!user) {
      ws.close(4001, 'Account not found');
      return;
    }
    if (user.isBlocked) {
      ws.close(4003, 'Account blocked');
      return;
    }
    if (!isDepartmentApprovedForUser(user)) {
      ws.close(4003, 'Department pending approval');
      return;
    }

    const clientConn: ClientConnection = {ws, user};
    clients.add(clientConn);
    broadcastPresence();

    ws.on('message', (raw) => {
      try {
        const data = JSON.parse(raw.toString()) as {
          type?: string;
          channelId?: number;
          channelIsGeneral?: boolean;
          citizenId?: number | null;
        };

        if (
          (data.type === 'typing:start' || data.type === 'typing:stop') &&
          typeof data.channelId === 'number'
        ) {
          const isGeneral = Boolean(data.channelIsGeneral);
          const roomType = resolveChannelRoomType(data.channelId, isGeneral);
          if (!canUserEmitTyping(user, isGeneral, data.channelId, roomType)) {
            return;
          }
          const targetCitizenId =
            isGeneral || roomType === 'custom'
              ? null
              : user.role === 'citizen'
                ? user.id
                : data.citizenId ?? null;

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
              canUserReceiveChannelMessage(
                c.user,
                isGeneral,
                data.channelId,
                targetCitizenId,
              )
            ) {
              c.ws.send(typingPayload);
            }
          }
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      clients.delete(clientConn);
      const stopPayload = JSON.stringify({
        type: 'typing:stop',
        userId: user.id,
      });
      for (const c of clients) {
        if (c.ws.readyState === WebSocket.OPEN) {
          c.ws.send(stopPayload);
        }
      }
      broadcastPresence();
    });
  });

  return wss;
}
