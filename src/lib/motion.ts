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

export const VIEWPORT_ONCE = {
  once: true,
  amount: 0.12,
} as const;

export const sectionReveal = {
  initial: {opacity: 0, y: 12},
  whileInView: {opacity: 1, y: 0},
  viewport: VIEWPORT_ONCE,
  transition: {duration: 0.22, ease: EASE_OUT_EXPO},
} as const;

export const staggerContainer = {
  hidden: {opacity: 0},
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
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

export const heroContainer = {
  hidden: {opacity: 0},
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.02,
    },
  },
};

export const heroItem = {
  hidden: {opacity: 0, y: 12},
  visible: {
    opacity: 1,
    y: 0,
    transition: {duration: 0.32, ease: EASE_OUT_EXPO},
  },
};

export const bentoContainer = {
  hidden: {opacity: 0},
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.02,
    },
  },
};

export const bentoCard = {
  hidden: {opacity: 0, y: 14},
  visible: {
    opacity: 1,
    y: 0,
    transition: {duration: 0.28, ease: EASE_OUT_EXPO},
  },
};

