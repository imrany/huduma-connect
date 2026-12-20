import crypto from 'crypto';
import type {AuthUser} from './auth.ts';

export type VoiceCallScope = 'channel' | 'dm' | 'inquiry';

export interface VoiceCallParticipantSnapshot {
  userId: number;
  name: string;
  role: string;
  avatarColor: string;
  avatarUrl: string | null;
  muted: boolean;
  speaking: boolean;
  joinedAt: string;
}

export interface VoiceCallSnapshot {
  callId: string;
  scope: VoiceCallScope;
  roomKey: string;
  channelId: number | null;
  channelSlug: string | null;
  channelName: string | null;
  conversationId: number | null;
  citizenId: number | null;
  targetUserId: number | null;
  startedByUserId: number;
  startedByName: string;
  startedAt: string;
  status: 'ringing' | 'active';
  participants: VoiceCallParticipantSnapshot[];
  participantCount: number;
  maxParticipants: number;
}

interface InternalParticipant {
  userId: number;
  name: string;
  role: string;
  avatarColor: string;
  avatarUrl: string | null;
  muted: boolean;
  speaking: boolean;
  joinedAt: string;
}

interface InternalCall {
  callId: string;
  scope: VoiceCallScope;
  roomKey: string;
  channelId: number | null;
  channelSlug: string | null;
  channelName: string | null;
  conversationId: number | null;
  citizenId: number | null;
  targetUserId: number | null; // For 1:1 DM or inquiry calls
  allowedUserIds: Set<number> | null; // Strictly set for 1:1 DM / inquiry calls
  startedByUserId: number;
  startedByName: string;
  startedAt: string;
  status: 'ringing' | 'active';
  participants: Map<number, InternalParticipant>;
  ringTimer: NodeJS.Timeout | null;
}

export const MAX_ROOM_CALL_PARTICIPANTS = 12;
const RING_TIMEOUT_MS = 45_000;
const MAX_SDP_BYTES = 32 * 1024;
const MAX_CANDIDATE_BYTES = 4 * 1024;

const activeCallsByKey = new Map<string, InternalCall>();
const activeCallsById = new Map<string, InternalCall>();
const userActiveCallId = new Map<number, string>();

function makeRoomKey(params: {
  scope: VoiceCallScope;
  channelId?: number | null;
  conversationId?: number | null;
  citizenId?: number | null;
}): string {
  if (params.scope === 'dm') {
    return `dm:${params.conversationId}`;
  }
  if (params.scope === 'inquiry') {
    return `inquiry:${params.channelId}:${params.citizenId}`;
  }
  return `channel:${params.channelId}`;
}

export function toCallSnapshot(call: InternalCall): VoiceCallSnapshot {
  const participants: VoiceCallParticipantSnapshot[] = Array.from(call.participants.values()).map(
    (p) => ({
      userId: p.userId,
      name: p.name,
      role: p.role,
      avatarColor: p.avatarColor,
      avatarUrl: p.avatarUrl,
      muted: p.muted,
      speaking: p.speaking,
      joinedAt: p.joinedAt,
    }),
  );
  return {
    callId: call.callId,
    scope: call.scope,
    roomKey: call.roomKey,
    channelId: call.channelId,
    channelSlug: call.channelSlug,
    channelName: call.channelName,
    conversationId: call.conversationId,
    citizenId: call.citizenId,
    targetUserId: call.targetUserId,
    startedByUserId: call.startedByUserId,
    startedByName: call.startedByName,
    startedAt: call.startedAt,
    status: call.status,
    participants,
    participantCount: participants.length,
    maxParticipants: call.scope === 'channel' ? MAX_ROOM_CALL_PARTICIPANTS : 2,
  };
}

function makeParticipant(user: AuthUser): InternalParticipant {
  return {
    userId: user.id,
    name: user.name,
    role: user.role,
    avatarColor: user.avatarColor || '#dc2626',
    avatarUrl: user.avatarUrl ?? null,
    muted: false,
    speaking: false,
    joinedAt: new Date().toISOString(),
  };
}

function cleanupCall(call: InternalCall): void {
  if (call.ringTimer) {
    clearTimeout(call.ringTimer);
    call.ringTimer = null;
  }
  activeCallsByKey.delete(call.roomKey);
  activeCallsById.delete(call.callId);
  for (const uid of call.participants.keys()) {
    if (userActiveCallId.get(uid) === call.callId) {
      userActiveCallId.delete(uid);
    }
  }
}

export function getCallById(callId: string): InternalCall | undefined {
  return activeCallsById.get(callId);
}

export function getCallByKey(roomKey: string): InternalCall | undefined {
  return activeCallsByKey.get(roomKey);
}

export function getAllActiveCalls(): InternalCall[] {
  return Array.from(activeCallsById.values());
}

export function getUserActiveCall(userId: number): InternalCall | undefined {
  const id = userActiveCallId.get(userId);
  if (!id) return undefined;
  return activeCallsById.get(id);
}

export function canUserSeeCall(call: InternalCall, userId: number, hasChannelAccess: (channelId: number) => boolean): boolean {
  if (call.scope === 'dm' || call.scope === 'inquiry') {
    return call.allowedUserIds ? call.allowedUserIds.has(userId) : false;
  }
  if (typeof call.channelId === 'number') {
    return hasChannelAccess(call.channelId);
  }
  return false;
}

export function startVoiceCall(params: {
  scope: VoiceCallScope;
  caller: AuthUser;
  channelId?: number | null;
  channelSlug?: string | null;
  channelName?: string | null;
  conversationId?: number | null;
  citizenId?: number | null;
  targetUserId?: number | null;
  allowedUserIds?: number[] | null;
  onRingTimeout?: (call: VoiceCallSnapshot, affectedUserIds: number[]) => void;
}): {ok: true; call: VoiceCallSnapshot; joinedExisting: boolean} | {ok: false; error: string} {
  const roomKey = makeRoomKey({
    scope: params.scope,
    channelId: params.channelId,
    conversationId: params.conversationId,
    citizenId: params.citizenId,
  });

  // Check if user is already in a different call
  const existingUserCall = getUserActiveCall(params.caller.id);
  if (existingUserCall && existingUserCall.roomKey !== roomKey) {
    return {
      ok: false,
      error: 'You are already in another voice call. Leave it before starting a new one.',
    };
  }

  // If a call already exists in this room/DM/inquiry, join it cleanly instead of duplicating
  const existing = activeCallsByKey.get(roomKey);
  if (existing) {
    if (existing.scope !== 'channel' && existing.allowedUserIds && !existing.allowedUserIds.has(params.caller.id)) {
      return {ok: false, error: 'You are not allowed to join this call.'};
    }
    const maxP = existing.scope === 'channel' ? MAX_ROOM_CALL_PARTICIPANTS : 2;
    if (!existing.participants.has(params.caller.id) && existing.participants.size >= maxP) {
      return {ok: false, error: `This voice call has reached the limit of ${maxP} participants.`};
    }
    if (!existing.participants.has(params.caller.id)) {
      existing.participants.set(params.caller.id, makeParticipant(params.caller));
      userActiveCallId.set(params.caller.id, existing.callId);
    }
    if (existing.participants.size >= 2 && existing.status === 'ringing') {
      existing.status = 'active';
      if (existing.ringTimer) {
        clearTimeout(existing.ringTimer);
        existing.ringTimer = null;
      }
    }
    return {ok: true, call: toCallSnapshot(existing), joinedExisting: true};
  }

  const callId = `vc_${crypto.randomBytes(12).toString('hex')}`;
  const isOneToOne = params.scope === 'dm' || params.scope === 'inquiry';
  const call: InternalCall = {
    callId,
    scope: params.scope,
    roomKey,
    channelId: params.channelId ?? null,
    channelSlug: params.channelSlug ?? null,
    channelName: params.channelName ?? null,
    conversationId: params.conversationId ?? null,
    citizenId: params.citizenId ?? null,
    targetUserId: params.targetUserId ?? null,
    allowedUserIds: params.allowedUserIds ? new Set(params.allowedUserIds) : null,
    startedByUserId: params.caller.id,
    startedByName: params.caller.name,
    startedAt: new Date().toISOString(),
    status: isOneToOne ? 'ringing' : 'active',
    participants: new Map([[params.caller.id, makeParticipant(params.caller)]]),
    ringTimer: null,
  };

  if (isOneToOne && params.onRingTimeout) {
    call.ringTimer = setTimeout(() => {
      const live = activeCallsById.get(callId);
      if (!live || live.status !== 'ringing') return;
      const snap = toCallSnapshot(live);
      const notifyIds = live.allowedUserIds ? Array.from(live.allowedUserIds) : Array.from(live.participants.keys());
      cleanupCall(live);
      params.onRingTimeout?.(snap, notifyIds);
    }, RING_TIMEOUT_MS);
    call.ringTimer.unref();
  }

  activeCallsByKey.set(roomKey, call);
  activeCallsById.set(callId, call);
  userActiveCallId.set(params.caller.id, callId);

  return {ok: true, call: toCallSnapshot(call), joinedExisting: false};
}

export function joinVoiceCall(callId: string, user: AuthUser): {
  ok: true;
  call: VoiceCallSnapshot;
  isNewParticipant: boolean;
} | {ok: false; error: string} {
  const call = activeCallsById.get(callId);
  if (!call) return {ok: false, error: 'This voice call has already ended.'};

  const existingUserCall = getUserActiveCall(user.id);
  if (existingUserCall && existingUserCall.callId !== callId) {
    return {
      ok: false,
      error: 'You are already in another voice call. Leave it before joining this one.',
    };
  }

  if (call.scope !== 'channel' && call.allowedUserIds && !call.allowedUserIds.has(user.id)) {
    return {ok: false, error: 'You are not allowed to join this call.'};
  }

  const maxP = call.scope === 'channel' ? MAX_ROOM_CALL_PARTICIPANTS : 2;
  const alreadyIn = call.participants.has(user.id);
  if (!alreadyIn && call.participants.size >= maxP) {
    return {ok: false, error: `This voice call is full (${maxP} participants max).`};
  }

  if (!alreadyIn) {
    call.participants.set(user.id, makeParticipant(user));
    userActiveCallId.set(user.id, callId);
  }
  if (call.status === 'ringing' && call.participants.size >= 2) {
    call.status = 'active';
    if (call.ringTimer) {
      clearTimeout(call.ringTimer);
      call.ringTimer = null;
    }
  }
  return {ok: true, call: toCallSnapshot(call), isNewParticipant: !alreadyIn};
}

export function leaveVoiceCall(userId: number, callId?: string): {
  call: VoiceCallSnapshot;
  ended: boolean;
  reason: 'empty' | 'peer_left' | 'left';
  allowedUserIds: number[] | null;
} | null {
  const targetId = callId || userActiveCallId.get(userId);
  if (!targetId) return null;
  const call = activeCallsById.get(targetId);
  if (!call || !call.participants.has(userId)) return null;

  const allowedUserIds = call.allowedUserIds ? Array.from(call.allowedUserIds) : null;
  call.participants.delete(userId);
  if (userActiveCallId.get(userId) === call.callId) {
    userActiveCallId.delete(userId);
  }

  // 1:1 calls end as soon as either person leaves.
  if (call.scope !== 'channel') {
    const snap = toCallSnapshot(call);
    cleanupCall(call);
    return {call: snap, ended: true, reason: 'peer_left', allowedUserIds};
  }

  // Room calls end when the last participant leaves.
  if (call.participants.size === 0) {
    const snap = toCallSnapshot(call);
    cleanupCall(call);
    return {call: snap, ended: true, reason: 'empty', allowedUserIds};
  }

  return {call: toCallSnapshot(call), ended: false, reason: 'left', allowedUserIds};
}

export function endVoiceCall(callId: string, actor: AuthUser): {
  ok: true;
  call: VoiceCallSnapshot;
  allowedUserIds: number[] | null;
} | {ok: false; error: string} {
  const call = activeCallsById.get(callId);
  if (!call) return {ok: false, error: 'Voice call not found.'};

  const canEnd =
    call.startedByUserId === actor.id ||
    actor.role === 'admin' ||
    (call.scope !== 'channel' && call.allowedUserIds?.has(actor.id)) ||
    (call.scope === 'channel' && call.participants.has(actor.id) && actor.role === 'manager');

  if (!canEnd) {
    return {ok: false, error: 'Only the host or an administrator can end this call for everyone.'};
  }

  const allowedUserIds = call.allowedUserIds ? Array.from(call.allowedUserIds) : null;
  const snap = toCallSnapshot(call);
  cleanupCall(call);
  return {ok: true, call: snap, allowedUserIds};
}

export function declineVoiceCall(callId: string, userId: number): {
  ok: true;
  call: VoiceCallSnapshot;
  allowedUserIds: number[];
} | {ok: false; error: string} {
  const call = activeCallsById.get(callId);
  if (!call) return {ok: false, error: 'Voice call already ended.'};
  if (call.scope === 'channel') return {ok: false, error: 'Cannot decline a group room call.'};
  if (!call.allowedUserIds || !call.allowedUserIds.has(userId)) {
    return {ok: false, error: 'Not a participant in this call.'};
  }
  const allowedUserIds = Array.from(call.allowedUserIds);
  const snap = toCallSnapshot(call);
  cleanupCall(call);
  return {ok: true, call: snap, allowedUserIds};
}

export function updateCallParticipantState(params: {
  callId: string;
  userId: number;
  muted?: boolean;
  speaking?: boolean;
}): VoiceCallSnapshot | null {
  const call = activeCallsById.get(params.callId);
  if (!call) return null;
  const participant = call.participants.get(params.userId);
  if (!participant) return null;

  let changed = false;
  if (typeof params.muted === 'boolean' && participant.muted !== params.muted) {
    participant.muted = params.muted;
    if (params.muted) participant.speaking = false;
    changed = true;
  }
  if (typeof params.speaking === 'boolean') {
    const nextSpeaking = participant.muted ? false : params.speaking;
    if (participant.speaking !== nextSpeaking) {
      participant.speaking = nextSpeaking;
      changed = true;
    }
  }
  return changed ? toCallSnapshot(call) : null;
}

export type ValidatedRtcSignal =
  | {type: 'offer' | 'answer'; sdp: string}
  | {type: 'candidate'; candidate: {candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null; usernameFragment?: string | null}};

export function validateRtcSignal(raw: unknown): ValidatedRtcSignal | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.type === 'offer' || obj.type === 'answer') {
    if (typeof obj.sdp !== 'string' || obj.sdp.length === 0 || obj.sdp.length > MAX_SDP_BYTES) {
      return null;
    }
    return {type: obj.type, sdp: obj.sdp};
  }
  if (obj.type === 'candidate' && obj.candidate && typeof obj.candidate === 'object') {
    const cand = obj.candidate as Record<string, unknown>;
    if (typeof cand.candidate !== 'string' || cand.candidate.length > MAX_CANDIDATE_BYTES) {
      return null;
    }
    return {
      type: 'candidate',
      candidate: {
        candidate: cand.candidate,
        sdpMid: typeof cand.sdpMid === 'string' || cand.sdpMid === null ? cand.sdpMid : undefined,
        sdpMLineIndex:
          typeof cand.sdpMLineIndex === 'number' && Number.isFinite(cand.sdpMLineIndex)
            ? cand.sdpMLineIndex
            : cand.sdpMLineIndex === null
              ? null
              : undefined,
        usernameFragment:
          typeof cand.usernameFragment === 'string' || cand.usernameFragment === null
            ? cand.usernameFragment
            : undefined,
      },
    };
  }
  return null;
}

export function clearAllVoiceCalls(): void {
  for (const call of Array.from(activeCallsById.values())) {
    if (call.ringTimer) clearTimeout(call.ringTimer);
  }
  activeCallsByKey.clear();
  activeCallsById.clear();
  userActiveCallId.clear();
}
