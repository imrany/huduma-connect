import {
  ChevronDown,
  ChevronUp,
  Crown,
  Mic,
  MicOff,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Radio,
  Users,
  Volume2,
} from 'lucide-react';
import React, {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {getAuthToken} from '../lib/api.ts';
import {cn} from '../lib/utils.ts';
import {useHuduma} from './HudumaContext.tsx';
import {useToast} from './ToastContext.tsx';

export type VoiceCallScope = 'channel' | 'dm' | 'inquiry';

export interface VoiceCallParticipant {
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
  participants: VoiceCallParticipant[];
  participantCount: number;
  maxParticipants: number;
}

interface VoiceCallContextValue {
  activeCalls: VoiceCallSnapshot[];
  currentCall: VoiceCallSnapshot | null;
  incomingCall: VoiceCallSnapshot | null;
  isMuted: boolean;
  isConnecting: boolean;
  elapsedSeconds: number;
  startChannelCall: (channelId: number) => Promise<void>;
  startDmCall: (conversationId: number) => Promise<void>;
  startInquiryCall: (channelId: number, citizenId: number) => Promise<void>;
  joinCall: (callId: string) => Promise<void>;
  leaveCall: () => void;
  endCall: (callId?: string) => void;
  declineCall: (callId: string) => void;
  toggleMute: () => void;
  getCallForChannel: (channelId: number | null | undefined) => VoiceCallSnapshot | null;
  getCallForDm: (conversationId: number | null | undefined) => VoiceCallSnapshot | null;
  getCallForInquiry: (
    channelId: number | null | undefined,
    citizenId: number | null | undefined,
  ) => VoiceCallSnapshot | null;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    {urls: 'stun:stun.l.google.com:19302'},
    {urls: 'stun:stun1.l.google.com:19302'},
  ],
};

const VoiceCallContext = createContext<VoiceCallContextValue | null>(null);

export function formatCallDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const VoiceCallProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const {user, wsConnected, sendWsMessage, subscribeWsEvents} = useHuduma();
  const toast = useToast();

  const [activeCalls, setActiveCalls] = useState<VoiceCallSnapshot[]>([]);
  const [currentCallId, setCurrentCallId] = useState<string | null>(null);
  const [incomingCallId, setIncomingCallId] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [nowTs, setNowTs] = useState(() => Date.now());

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<number, RTCPeerConnection>>(new Map());
  const pendingCandidatesRef = useRef<Map<number, RTCIceCandidateInit[]>>(new Map());
  const remoteAudioRefs = useRef<Map<number, HTMLAudioElement>>(new Map());
  const audioContainerRef = useRef<HTMLDivElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const lastSpeakingSentRef = useRef<boolean>(false);
  const lastSpeakingAtRef = useRef<number>(0);
  const currentCallIdRef = useRef<string | null>(null);
  const userIdRef = useRef<number | null>(user?.id ?? null);
  const ringIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    currentCallIdRef.current = currentCallId;
  }, [currentCallId]);

  useEffect(() => {
    userIdRef.current = user?.id ?? null;
  }, [user?.id]);

  const currentCall = useMemo(
    () => (currentCallId ? activeCalls.find((c) => c.callId === currentCallId) ?? null : null),
    [activeCalls, currentCallId],
  );

  const incomingCall = useMemo(
    () =>
      incomingCallId && incomingCallId !== currentCallId
        ? activeCalls.find((c) => c.callId === incomingCallId && c.status === 'ringing') ?? null
        : null,
    [activeCalls, incomingCallId, currentCallId],
  );

  const elapsedSeconds = useMemo(() => {
    if (!currentCall) return 0;
    const started = Date.parse(currentCall.startedAt);
    if (!Number.isFinite(started)) return 0;
    return Math.max(0, Math.floor((nowTs - started) / 1000));
  }, [currentCall, nowTs]);

  // Live timer while in a call
  useEffect(() => {
    if (!currentCall) return;
    setNowTs(Date.now());
    const id = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [currentCall?.callId]);

  // Gentle incoming call ringtone
  useEffect(() => {
    if (!incomingCall) {
      if (ringIntervalRef.current) {
        window.clearInterval(ringIntervalRef.current);
        ringIntervalRef.current = null;
      }
      return;
    }
    const playChime = () => {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, ctx.currentTime);
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.14);
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.42);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.44);
        window.setTimeout(() => void ctx.close().catch(() => {}), 600);
      } catch {
        // Ignore autoplay restrictions
      }
    };
    playChime();
    ringIntervalRef.current = window.setInterval(playChime, 2600);
    return () => {
      if (ringIntervalRef.current) {
        window.clearInterval(ringIntervalRef.current);
        ringIntervalRef.current = null;
      }
    };
  }, [incomingCall?.callId]);

  const removePeer = useCallback((peerId: number) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      try {
        pc.close();
      } catch {
        // ignore
      }
      peersRef.current.delete(peerId);
    }
    pendingCandidatesRef.current.delete(peerId);
    const audioEl = remoteAudioRefs.current.get(peerId);
    if (audioEl) {
      audioEl.srcObject = null;
      audioEl.remove();
      remoteAudioRefs.current.delete(peerId);
    }
  }, []);

  const teardownMedia = useCallback(() => {
    if (analyserRafRef.current) {
      window.clearInterval(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    for (const peerId of Array.from(peersRef.current.keys())) {
      removePeer(peerId);
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      localStreamRef.current = null;
    }
    lastSpeakingSentRef.current = false;
    setIsMuted(false);
    setIsConnecting(false);
    setIsExpanded(false);
  }, [removePeer]);

  const ensureLocalAudioStream = useCallback(async (): Promise<MediaStream | null> => {
    if (localStreamRef.current && localStreamRef.current.active) {
      return localStreamRef.current;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error('Your browser does not support microphone voice calls.', {title: 'Microphone Unavailable'});
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      localStreamRef.current = stream;

      // Start throttled voice-activity detection using Web Audio AnalyserNode
      try {
        const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          analyserRafRef.current = window.setInterval(() => {
            const callId = currentCallIdRef.current;
            if (!callId || !localStreamRef.current) return;
            const audioTrack = localStreamRef.current.getAudioTracks()[0];
            if (!audioTrack || !audioTrack.enabled) {
              if (lastSpeakingSentRef.current) {
                lastSpeakingSentRef.current = false;
                sendWsMessage({type: 'call:speaking', callId, speaking: false});
              }
              return;
            }
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) sum += data[i];
            const avg = sum / data.length;
            const speaking = avg > 14;
            const now = Date.now();
            if (speaking !== lastSpeakingSentRef.current && now - lastSpeakingAtRef.current > 180) {
              lastSpeakingSentRef.current = speaking;
              lastSpeakingAtRef.current = now;
              sendWsMessage({type: 'call:speaking', callId, speaking});
            }
          }, 160);
        }
      } catch {
        // Speaking detection is optional; call still works cleanly
      }
      return stream;
    } catch {
      toast.error('Please allow microphone access to join the voice call.', {
        title: 'Microphone Permission Needed',
      });
      return null;
    }
  }, [sendWsMessage, toast]);

  const attachRemoteStream = useCallback((peerId: number, stream: MediaStream) => {
    let audioEl = remoteAudioRefs.current.get(peerId);
    if (!audioEl) {
      audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      audioEl.setAttribute('playsinline', 'true');
      audioEl.dataset.peerId = String(peerId);
      audioContainerRef.current?.appendChild(audioEl);
      remoteAudioRefs.current.set(peerId, audioEl);
    }
    if (audioEl.srcObject !== stream) {
      audioEl.srcObject = stream;
      void audioEl.play().catch(() => {
        // Mobile Safari may require another user gesture
      });
    }
  }, []);

  const createPeerConnection = useCallback(
    (peerId: number, callId: string): RTCPeerConnection => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peersRef.current.set(peerId, pc);

      const stream = localStreamRef.current;
      if (stream) {
        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream);
        }
      }

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        sendWsMessage({
          type: 'call:signal',
          callId,
          toUserId: peerId,
          signal: {
            type: 'candidate',
            candidate: {
              candidate: ev.candidate.candidate,
              sdpMid: ev.candidate.sdpMid,
              sdpMLineIndex: ev.candidate.sdpMLineIndex,
              usernameFragment: ev.candidate.usernameFragment,
            },
          },
        });
      };

      pc.ontrack = (ev) => {
        const remoteStream = ev.streams[0];
        if (remoteStream) {
          attachRemoteStream(peerId, remoteStream);
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          pc.restartIce?.();
        }
      };

      return pc;
    },
    [attachRemoteStream, sendWsMessage],
  );

  const flushPendingCandidates = useCallback(async (peerId: number, pc: RTCPeerConnection) => {
    const queue = pendingCandidatesRef.current.get(peerId);
    if (!queue || queue.length === 0) return;
    pendingCandidatesRef.current.delete(peerId);
    for (const cand of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  }, []);

  const connectToPeerAsOfferer = useCallback(
    async (peerId: number, callId: string) => {
      const myId = userIdRef.current;
      if (!myId || peerId === myId) return;
      const pc = createPeerConnection(peerId, callId);
      // Deterministic offerer rule prevents SDP glare: higher userId initiates the offer
      if (myId < peerId) return;
      try {
        const offer = await pc.createOffer({offerToReceiveAudio: true, offerToReceiveVideo: false});
        await pc.setLocalDescription(offer);
        sendWsMessage({
          type: 'call:signal',
          callId,
          toUserId: peerId,
          signal: {type: 'offer', sdp: offer.sdp || ''},
        });
      } catch {
        // Ignore renegotiation failures
      }
    },
    [createPeerConnection, sendWsMessage],
  );

  const handleIncomingSignal = useCallback(
    async (callId: string, fromUserId: number, signal: Record<string, unknown>) => {
      if (callId !== currentCallIdRef.current) return;
      const stream = await ensureLocalAudioStream();
      if (!stream) return;
      const pc = createPeerConnection(fromUserId, callId);

      if (signal.type === 'offer' && typeof signal.sdp === 'string') {
        try {
          if (pc.signalingState !== 'stable') {
            await pc.setLocalDescription({type: 'rollback'});
          }
          await pc.setRemoteDescription(new RTCSessionDescription({type: 'offer', sdp: signal.sdp}));
          await flushPendingCandidates(fromUserId, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendWsMessage({
            type: 'call:signal',
            callId,
            toUserId: fromUserId,
            signal: {type: 'answer', sdp: answer.sdp || ''},
          });
        } catch {
          // ignore transient offer error
        }
        return;
      }

      if (signal.type === 'answer' && typeof signal.sdp === 'string') {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription({type: 'answer', sdp: signal.sdp}));
          await flushPendingCandidates(fromUserId, pc);
        } catch {
          // ignore transient answer error
        }
        return;
      }

      if (signal.type === 'candidate' && signal.candidate && typeof signal.candidate === 'object') {
        const cand = signal.candidate as RTCIceCandidateInit;
        if (pc.remoteDescription && pc.remoteDescription.type) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(cand));
          } catch {
            // ignore stale candidate
          }
        } else {
          const queue = pendingCandidatesRef.current.get(fromUserId) || [];
          queue.push(cand);
          pendingCandidatesRef.current.set(fromUserId, queue);
        }
      }
    },
    [createPeerConnection, ensureLocalAudioStream, flushPendingCandidates, sendWsMessage],
  );

  // Sync active calls initially via REST so banners appear immediately
  useEffect(() => {
    if (!user) {
      setActiveCalls([]);
      setCurrentCallId(null);
      setIncomingCallId(null);
      teardownMedia();
      return;
    }
    let cancelled = false;
    const token = getAuthToken();
    void fetch('/api/calls/active', {
      credentials: 'include',
      headers: token ? {Authorization: `Bearer ${token}`} : undefined,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: {calls?: VoiceCallSnapshot[]} | null) => {
        if (!cancelled && data && Array.isArray(data.calls)) {
          setActiveCalls(data.calls);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, teardownMedia]);

  // Subscribe to shared WS call:* events
  useEffect(() => {
    if (!user) return;
    const upsertCall = (snap: VoiceCallSnapshot) => {
      setActiveCalls((prev) => {
        const idx = prev.findIndex((c) => c.callId === snap.callId);
        if (idx === -1) return [...prev, snap];
        const next = prev.slice();
        next[idx] = snap;
        return next;
      });
    };

    const unsub = subscribeWsEvents((payload) => {
      const type = String(payload.type || '');
      const call = payload.call as VoiceCallSnapshot | undefined;

      if (type === 'call:state' && Array.isArray(payload.calls)) {
        setActiveCalls(payload.calls as VoiceCallSnapshot[]);
        return;
      }

      if (type === 'call:error' && typeof payload.error === 'string') {
        setIsConnecting(false);
        toast.warning(payload.error, {title: 'Voice Call'});
        return;
      }

      if (type === 'call:started' && call) {
        upsertCall(call);
        if (call.participants.some((p) => p.userId === user.id)) {
          setCurrentCallId(call.callId);
          setIsConnecting(false);
        }
        return;
      }

      if (type === 'call:incoming' && call) {
        upsertCall(call);
        setIncomingCallId(call.callId);
        return;
      }

      if (type === 'call:participant:joined' && call) {
        upsertCall(call);
        const amIn = call.participants.some((p) => p.userId === user.id);
        if (amIn) {
          setCurrentCallId(call.callId);
          setIncomingCallId((cur) => (cur === call.callId ? null : cur));
          setIsConnecting(false);
          for (const p of call.participants) {
            if (p.userId !== user.id && !peersRef.current.has(p.userId)) {
              void connectToPeerAsOfferer(p.userId, call.callId);
            }
          }
        }
        return;
      }

      if (type === 'call:participant:left' && call) {
        upsertCall(call);
        const leftUserId = Number(payload.userId);
        if (Number.isFinite(leftUserId)) {
          removePeer(leftUserId);
        }
        if (leftUserId === user.id && currentCallIdRef.current === call.callId) {
          setCurrentCallId(null);
          teardownMedia();
        }
        return;
      }

      if (type === 'call:participant:updated' && call) {
        upsertCall(call);
        return;
      }

      if ((type === 'call:ended' || type === 'call:declined') && (call || typeof payload.callId === 'string')) {
        const endedId = call?.callId || String(payload.callId);
        setActiveCalls((prev) => prev.filter((c) => c.callId !== endedId));
        setIncomingCallId((cur) => (cur === endedId ? null : cur));
        if (currentCallIdRef.current === endedId) {
          setCurrentCallId(null);
          teardownMedia();
          if (type === 'call:declined') {
            toast.info('The call was declined.', {title: 'Voice Call'});
          } else if (payload.reason === 'missed') {
            toast.info('No answer — voice call ended.', {title: 'Missed Call'});
          } else if (payload.reason === 'ended_by_host') {
            toast.info('The host ended the voice call.', {title: 'Call Ended'});
          }
        }
        return;
      }

      if (type === 'call:signal' && typeof payload.callId === 'string' && typeof payload.fromUserId === 'number' && payload.signal) {
        void handleIncomingSignal(
          payload.callId,
          payload.fromUserId,
          payload.signal as Record<string, unknown>,
        );
      }
    });

    return unsub;
  }, [
    user,
    subscribeWsEvents,
    connectToPeerAsOfferer,
    handleIncomingSignal,
    removePeer,
    teardownMedia,
    toast,
  ]);

  // Ensure teardown on unmount
  useEffect(() => () => teardownMedia(), [teardownMedia]);

  const startChannelCall = useCallback(
    async (channelId: number) => {
      if (!wsConnected) {
        toast.warning('Reconnecting to live server. Try again in a moment.', {title: 'Voice Call'});
        return;
      }
      setIsConnecting(true);
      const stream = await ensureLocalAudioStream();
      if (!stream) {
        setIsConnecting(false);
        return;
      }
      sendWsMessage({type: 'call:start', scope: 'channel', channelId});
    },
    [ensureLocalAudioStream, sendWsMessage, toast, wsConnected],
  );

  const startDmCall = useCallback(
    async (conversationId: number) => {
      if (!wsConnected) {
        toast.warning('Reconnecting to live server. Try again in a moment.', {title: 'Voice Call'});
        return;
      }
      setIsConnecting(true);
      const stream = await ensureLocalAudioStream();
      if (!stream) {
        setIsConnecting(false);
        return;
      }
      sendWsMessage({type: 'call:start', scope: 'dm', conversationId});
    },
    [ensureLocalAudioStream, sendWsMessage, toast, wsConnected],
  );

  const startInquiryCall = useCallback(
    async (channelId: number, citizenId: number) => {
      if (!wsConnected) {
        toast.warning('Reconnecting to live server. Try again in a moment.', {title: 'Voice Call'});
        return;
      }
      setIsConnecting(true);
      const stream = await ensureLocalAudioStream();
      if (!stream) {
        setIsConnecting(false);
        return;
      }
      sendWsMessage({type: 'call:start', scope: 'inquiry', channelId, citizenId});
    },
    [ensureLocalAudioStream, sendWsMessage, toast, wsConnected],
  );

  const joinCall = useCallback(
    async (callId: string) => {
      if (!wsConnected) {
        toast.warning('Reconnecting to live server. Try again in a moment.', {title: 'Voice Call'});
        return;
      }
      setIsConnecting(true);
      const stream = await ensureLocalAudioStream();
      if (!stream) {
        setIsConnecting(false);
        return;
      }
      setIncomingCallId((cur) => (cur === callId ? null : cur));
      sendWsMessage({type: 'call:join', callId});
    },
    [ensureLocalAudioStream, sendWsMessage, toast, wsConnected],
  );

  const leaveCall = useCallback(() => {
    const id = currentCallIdRef.current;
    if (id) {
      sendWsMessage({type: 'call:leave', callId: id});
    }
    setCurrentCallId(null);
    teardownMedia();
  }, [sendWsMessage, teardownMedia]);

  const endCall = useCallback(
    (callId?: string) => {
      const target = callId || currentCallIdRef.current;
      if (!target) return;
      sendWsMessage({type: 'call:end', callId: target});
    },
    [sendWsMessage],
  );

  const declineCall = useCallback(
    (callId: string) => {
      sendWsMessage({type: 'call:decline', callId});
      setIncomingCallId((cur) => (cur === callId ? null : cur));
    },
    [sendWsMessage],
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getAudioTracks()) {
          track.enabled = !next;
        }
      }
      const id = currentCallIdRef.current;
      if (id) {
        sendWsMessage({type: 'call:mute', callId: id, muted: next});
      }
      return next;
    });
  }, [sendWsMessage]);

  const getCallForChannel = useCallback(
    (channelId: number | null | undefined) => {
      if (typeof channelId !== 'number') return null;
      return activeCalls.find((c) => c.scope === 'channel' && c.channelId === channelId) ?? null;
    },
    [activeCalls],
  );

  const getCallForDm = useCallback(
    (conversationId: number | null | undefined) => {
      if (typeof conversationId !== 'number') return null;
      return activeCalls.find((c) => c.scope === 'dm' && c.conversationId === conversationId) ?? null;
    },
    [activeCalls],
  );

  const getCallForInquiry = useCallback(
    (channelId: number | null | undefined, citizenId: number | null | undefined) => {
      if (typeof channelId !== 'number' || typeof citizenId !== 'number') return null;
      return (
        activeCalls.find(
          (c) => c.scope === 'inquiry' && c.channelId === channelId && c.citizenId === citizenId,
        ) ?? null
      );
    },
    [activeCalls],
  );

  const canEndCurrent = Boolean(
    currentCall &&
      user &&
      (currentCall.startedByUserId === user.id ||
        user.role === 'admin' ||
        currentCall.scope !== 'channel' ||
        user.role === 'manager'),
  );

  return (
    <VoiceCallContext.Provider
      value={{
        activeCalls,
        currentCall,
        incomingCall,
        isMuted,
        isConnecting,
        elapsedSeconds,
        startChannelCall,
        startDmCall,
        startInquiryCall,
        joinCall,
        leaveCall,
        endCall,
        declineCall,
        toggleMute,
        getCallForChannel,
        getCallForDm,
        getCallForInquiry,
      }}
    >
      {children}

      {/* Hidden container for peer WebRTC audio streams */}
      <div ref={audioContainerRef} className="hidden" aria-hidden="true" />

      {/* Incoming 1:1 Voice Call Alert */}
      {incomingCall && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Incoming voice call"
          className="fixed bottom-4 right-4 left-4 z-[130] mx-auto max-w-sm rounded-xl border border-emerald-500/40 bg-white dark:bg-neutral-950 p-4 text-neutral-900 dark:text-white shadow-2xl sm:left-auto"
        >
          <div className="flex items-center gap-3">
            <div className="relative shrink-0">
              <UserAvatar
                name={incomingCall.startedByName}
                color={incomingCall.participants[0]?.avatarColor || '#059669'}
                src={incomingCall.participants[0]?.avatarUrl}
                size="lg"
                className="rounded-full ring-2 ring-emerald-500"
              />
              <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white">
                <PhoneIncoming className="h-3 w-3" />
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{incomingCall.startedByName}</div>
              <div className="text-xs text-emerald-600 dark:text-emerald-300 font-medium">
                {incomingCall.scope === 'inquiry'
                  ? `${incomingCall.channelName || 'Department'} voice call`
                  : 'Incoming direct voice call'}
              </div>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => declineCall(incomingCall.callId)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-50 dark:bg-red-600/20 px-3.5 text-xs font-semibold text-red-700 dark:text-red-200 transition hover:bg-red-600 hover:text-white"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              Decline
            </button>
            <button
              type="button"
              onClick={() => void joinCall(incomingCall.callId)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white transition hover:bg-emerald-500"
            >
              <Phone className="h-3.5 w-3.5" />
              Answer
            </button>
          </div>
        </div>
      )}

      {/* Docked Active Voice Call Bar (persists across pages) */}
      {currentCall && (
        <div
          aria-label="Active voice call controls"
          className="fixed bottom-4 right-4 z-[125] w-[calc(100%-2rem)] max-w-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950/95 text-neutral-900 dark:text-white shadow-2xl backdrop-blur-md"
        >
          {isExpanded && (
            <div className="max-h-60 overflow-y-auto border-b border-neutral-200 dark:border-white/10 p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" />
                  Participants ({currentCall.participantCount})
                </span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400">
                  {currentCall.status === 'ringing' ? 'Ringing…' : formatCallDuration(elapsedSeconds)}
                </span>
              </div>
              <div className="space-y-2">
                {currentCall.participants.map((p) => {
                  const isHost = p.userId === currentCall.startedByUserId;
                  return (
                    <div
                      key={p.userId}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition',
                        p.speaking
                          ? 'border-emerald-500/60 bg-emerald-500/10'
                          : 'border-neutral-200 dark:border-white/5 bg-neutral-50 dark:bg-white/5',
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="relative">
                          <UserAvatar
                            name={p.name}
                            color={p.avatarColor}
                            src={p.avatarUrl}
                            size="sm"
                            className={cn(
                              'rounded-full',
                              p.speaking && 'ring-2 ring-emerald-400',
                            )}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 truncate text-xs font-semibold text-neutral-900 dark:text-white">
                            <span className="truncate">{p.userId === user?.id ? `${p.name} (You)` : p.name}</span>
                            {isHost && <Crown className="h-3 w-3 shrink-0 text-amber-500 dark:text-amber-400" />}
                          </div>
                          <div className="text-[10px] capitalize text-neutral-500 dark:text-neutral-400">
                            {p.speaking ? 'Speaking' : p.muted ? 'Muted' : p.role}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 text-neutral-500 dark:text-neutral-300">
                        {p.muted ? (
                          <MicOff className="h-3.5 w-3.5 text-red-500 dark:text-red-400" />
                        ) : p.speaking ? (
                          <Volume2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Mic className="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {canEndCurrent && currentCall.scope === 'channel' && (
                <button
                  type="button"
                  onClick={() => endCall(currentCall.callId)}
                  className="mt-3 w-full rounded-lg border border-red-500/40 bg-red-50 dark:bg-red-600/15 py-1.5 text-xs font-semibold text-red-700 dark:text-red-200 transition hover:bg-red-600 hover:text-white"
                >
                  End call for everyone
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 px-3 py-2.5">
            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              aria-label={isExpanded ? 'Collapse call panel' : 'Expand call participants'}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600/15 text-emerald-600 dark:text-emerald-400">
                <Radio className={cn('h-4 w-4', currentCall.status === 'active' && 'animate-pulse')} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-neutral-900 dark:text-white">
                  {currentCall.scope === 'channel'
                    ? `${currentCall.channelName || 'Room'} Voice`
                    : currentCall.scope === 'inquiry'
                      ? `${currentCall.channelName || 'Inquiry'} Call`
                      : 'Direct Voice Call'}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span className="font-mono text-emerald-600 dark:text-emerald-400">
                    {currentCall.status === 'ringing' ? 'Calling…' : formatCallDuration(elapsedSeconds)}
                  </span>
                  <span>·</span>
                  <span>{currentCall.participantCount} joined</span>
                </div>
              </div>
              {isExpanded ? (
                <ChevronDown className="h-4 w-4 shrink-0 text-neutral-500 dark:text-neutral-400" />
              ) : (
                <ChevronUp className="h-4 w-4 shrink-0 text-neutral-500 dark:text-neutral-400" />
              )}
            </button>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                title={isMuted ? 'Unmute' : 'Mute'}
                className={cn(
                  'inline-flex h-8 w-8 items-center justify-center rounded-lg border transition',
                  isMuted
                    ? 'border-red-500/50 bg-red-50 dark:bg-red-600/25 text-red-700 dark:text-red-200 hover:bg-red-600 hover:text-white'
                    : 'border-neutral-300 dark:border-white/15 bg-neutral-100 dark:bg-white/10 text-neutral-800 dark:text-white hover:bg-neutral-200 dark:hover:bg-white/20',
                )}
              >
                {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={leaveCall}
                aria-label="Leave voice call"
                title="Leave call"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-red-600 text-white transition hover:bg-red-500"
              >
                <PhoneOff className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </VoiceCallContext.Provider>
  );
};

export function useVoiceCall(): VoiceCallContextValue {
  const ctx = useContext(VoiceCallContext);
  if (!ctx) {
    throw new Error('useVoiceCall must be used inside VoiceCallProvider');
  }
  return ctx;
}
