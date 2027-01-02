import confetti from 'canvas-confetti';

export function fireCelebrationConfetti() {
  if (typeof window === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }

  const colors = ['#059669', '#10B981', '#D97706', '#0284C7', '#0F172A'];

  void confetti({
    particleCount: 75,
    spread: 68,
    origin: {y: 0.62},
    colors,
    disableForReducedMotion: true,
  });

  window.setTimeout(() => {
    void confetti({
      particleCount: 45,
      angle: 60,
      spread: 55,
      origin: {x: 0.15, y: 0.68},
      colors,
      disableForReducedMotion: true,
    });
    void confetti({
      particleCount: 45,
      angle: 120,
      spread: 55,
      origin: {x: 0.85, y: 0.68},
      colors,
      disableForReducedMotion: true,
    });
  }, 180);
}
