export type NotificationSoundKind = 'success' | 'error' | 'warning' | 'info';

const SOUND_PREF_KEY = 'huduma_sound_enabled';

let audioCtx: AudioContext | null = null;
let audioUnlocked = false;
let fallbackAudio: HTMLAudioElement | null = null;
let lastPlayedAt = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  return audioCtx;
}

export function isNotificationSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const val = window.localStorage.getItem(SOUND_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, String(enabled));
  } catch {
    // ignore storage quota errors
  }
}

export function initNotificationAudioUnlock(): void {
  if (typeof window === 'undefined' || audioUnlocked) return;
  const unlock = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    audioUnlocked = true;
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, {once: true, passive: true});
  window.addEventListener('keydown', unlock, {once: true, passive: true});
}

function playFallbackWav(): void {
  if (typeof window === 'undefined') return;
  try {
    if (!fallbackAudio) {
      fallbackAudio = new Audio('/notification.wav');
      fallbackAudio.volume = 0.55;
    }
    fallbackAudio.currentTime = 0;
    void fallbackAudio.play().catch(() => {});
  } catch {
    // ignore playback errors when autoplay is blocked
  }
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType = 'sine',
) {
  const startTime = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(gainPeak, startTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

export function playNotificationSound(
  kind: NotificationSoundKind = 'info',
  force = false,
): void {
  if (typeof window === 'undefined') return;
  if (!force && !isNotificationSoundEnabled()) return;

  const now = Date.now();
  if (!force && now - lastPlayedAt < 180) return;
  lastPlayedAt = now;

  try {
    const ctx = getAudioContext();
    if (!ctx) {
      playFallbackWav();
      return;
    }

    const trigger = () => {
      if (kind === 'success') {
        scheduleTone(ctx, 783.99, 0, 0.14, 0.09, 'sine');
        scheduleTone(ctx, 1046.5, 0.09, 0.2, 0.1, 'sine');
      } else if (kind === 'warning') {
        scheduleTone(ctx, 659.25, 0, 0.13, 0.09, 'triangle');
        scheduleTone(ctx, 523.25, 0.12, 0.16, 0.08, 'triangle');
      } else if (kind === 'error') {
        scheduleTone(ctx, 392.0, 0, 0.14, 0.1, 'triangle');
        scheduleTone(ctx, 311.13, 0.13, 0.18, 0.1, 'triangle');
      } else {
        // 'info' and incoming chat/push chime
        scheduleTone(ctx, 880.0, 0, 0.14, 0.09, 'sine');
        scheduleTone(ctx, 1174.66, 0.1, 0.22, 0.1, 'sine');
      }
    };

    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(trigger)
        .catch(() => playFallbackWav());
    } else {
      trigger();
    }
  } catch {
    playFallbackWav();
  }
}
