export const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

export const PAGE_TRANSITION = {
  duration: 0.2,
  ease: EASE_OUT_EXPO,
} as const;

export const FAST_TRANSITION = {
  duration: 0.16,
  ease: EASE_OUT_EXPO,
} as const;

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 32,
  mass: 0.8,
};

export const staggerContainer = {
  hidden: {opacity: 0},
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.04,
      delayChildren: 0.02,
    },
  },
};

export const staggerItem = {
  hidden: {opacity: 0, y: 8},
  visible: {
    opacity: 1,
    y: 0,
    transition: FAST_TRANSITION,
  },
};

export const bannerReveal = {
  initial: {opacity: 0, y: -6},
  animate: {opacity: 1, y: 0},
  exit: {opacity: 0, y: -6},
  transition: {duration: 0.16, ease: EASE_OUT_EXPO},
};
