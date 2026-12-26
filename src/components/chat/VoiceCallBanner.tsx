import {Mic, MicOff, Phone, PhoneOff, Radio} from 'lucide-react';
import React from 'react';
import {UserAvatar} from '../ui/avatar.tsx';
import {
  formatCallDuration,
  useVoiceCall,
  type VoiceCallSnapshot,
} from '../../context/VoiceCallContext.tsx';
import {cn} from '../../lib/utils.ts';

interface VoiceCallBannerProps {
  call: VoiceCallSnapshot;
  currentUserId: number;
}

export const VoiceCallBanner: React.FC<VoiceCallBannerProps> = ({call, currentUserId}) => {
  const {currentCall, isMuted, isConnecting, elapsedSeconds, joinCall, leaveCall, toggleMute} =
    useVoiceCall();
  const isJoined = currentCall?.callId === call.callId;
  const shownParticipants = call.participants.slice(0, 5);
  const overflowCount = Math.max(0, call.participantCount - shownParticipants.length);
  const anySpeaking = call.participants.some((p) => p.speaking);
  const participantNames = call.participants
    .slice(0, 3)
    .map((p) => (p.userId === currentUserId ? 'You' : p.name.split(' ')[0]))
    .join(', ');

  return (
    <div
      role="region"
      aria-label="Active room voice call"
      className="flex flex-wrap items-center justify-between gap-2.5 border-b border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/95 px-3 py-2 text-neutral-900 dark:text-white sm:px-4"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
            anySpeaking && 'ring-2 ring-emerald-400/70',
          )}
        >
          <Radio className={cn('h-4 w-4', anySpeaking && 'animate-pulse')} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span className="truncate font-semibold text-neutral-900 dark:text-white">
              {call.startedByUserId === currentUserId
                ? 'You started a voice call'
                : `${call.startedByName} started a voice call`}
            </span>
            {isJoined && (
              <span className="font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                {formatCallDuration(elapsedSeconds)}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-2">
            <div className="flex -space-x-1.5">
              {shownParticipants.map((p) => (
                <UserAvatar
                  key={p.userId}
                  name={p.name}
                  color={p.avatarColor}
                  src={p.avatarUrl}
                  size="2xs"
                  className={cn(
                    'rounded-full ring-1 ring-emerald-200 dark:ring-emerald-950',
                    p.speaking && 'ring-2 ring-emerald-400',
                  )}
                />
              ))}
              {overflowCount > 0 && (
                <span className="flex h-5 w-5 items-center justify-center rounded-full border border-emerald-300 dark:border-emerald-950 bg-emerald-600 text-[9px] font-bold text-white">
                  +{overflowCount}
                </span>
              )}
            </div>
            <span className="truncate text-[11px] text-emerald-800 dark:text-emerald-200/90">
              {call.participantCount} joined
              {participantNames ? ` · ${participantNames}${call.participantCount > 3 ? '…' : ''}` : ''}
            </span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {isJoined ? (
          <>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition',
                isMuted
                  ? 'border-red-400/50 bg-red-50 dark:bg-red-600/30 text-red-700 dark:text-red-100 hover:bg-red-600 hover:text-white'
                  : 'border-emerald-300 dark:border-emerald-400/40 bg-white dark:bg-emerald-800/60 text-emerald-900 dark:text-white hover:bg-emerald-100 dark:hover:bg-emerald-700',
              )}
            >
              {isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isMuted ? 'Muted' : 'Mute'}</span>
            </button>
            <button
              type="button"
              onClick={leaveCall}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white transition hover:bg-red-500"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              Leave
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={isConnecting || (Boolean(currentCall) && !isJoined)}
            onClick={() => void joinCall(call.callId)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Phone className="h-3.5 w-3.5" />
            {currentCall && !isJoined ? 'In another call' : 'Join'}
          </button>
        )}
      </div>
    </div>
  );
};
