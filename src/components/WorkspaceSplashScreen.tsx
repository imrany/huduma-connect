import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {useMemo} from 'react';
import {HudumaLogoMark, HudumaWordmark} from './HudumaLogo.tsx';

interface WorkspaceSplashScreenProps {
  visible: boolean;
  stage?: string;
  progress?: number;
  centerName?: string | null;
}

const WORKSPACE_TIPS = [
  'Offline messages queue safely and sync the moment your connection returns.',
  'Department desk rooms stay private between you and authorized agency officers.',
  'Department officers can switch between official desk and personal handles inside #general.',
  'Use the search bar inside any channel to jump directly to earlier decisions or attachments.',
  'Pin essential announcements in #general or custom chatrooms so citizens always find them.',
] as const;

export const WorkspaceSplashScreen: React.FC<WorkspaceSplashScreenProps> = ({
  visible,
  stage = 'Preparing your workspace…',
  progress = 0.35,
  centerName,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const clampedProgress = Math.max(0.08, Math.min(1, progress));

  const tip = useMemo(() => {
    const idx = Math.floor(Math.random() * WORKSPACE_TIPS.length);
    return WORKSPACE_TIPS[idx];
  }, []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="huduma-workspace-splash"
          role="status"
          aria-live="polite"
          aria-label="Loading Huduma Hub workspace"
          initial={{opacity: 1}}
          animate={{opacity: 1}}
          exit={{opacity: 0, scale: prefersReducedMotion ? 1 : 1.015}}
          transition={{duration: 0.28, ease: [0.16, 1, 0.3, 1]}}
          className="fixed inset-0 z-50 flex flex-col items-center justify-between overflow-hidden bg-[#f7f8fa] px-6 py-10 text-neutral-900 select-none dark:bg-[#1e1f22] dark:text-neutral-100 print:hidden"
        >
          {/* Subtle civic ambient backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-br from-emerald-600/[0.05] via-transparent to-red-600/[0.05] dark:from-emerald-500/[0.07] dark:via-transparent dark:to-red-500/[0.07]"
          />

          <div aria-hidden="true" className="h-6" />

          {/* Center Discord-inspired emblem & loader */}
          <div className="relative z-10 flex w-full max-w-sm flex-col items-center text-center">
            <motion.div
              initial={prefersReducedMotion ? {opacity: 1} : {opacity: 0, scale: 0.9, y: 8}}
              animate={
                prefersReducedMotion
                  ? {opacity: 1}
                  : {
                      opacity: 1,
                      scale: 1,
                      y: [0, -6, 0],
                    }
              }
              transition={
                prefersReducedMotion
                  ? {duration: 0.15}
                  : {
                      opacity: {duration: 0.28, ease: [0.16, 1, 0.3, 1]},
                      scale: {duration: 0.32, ease: [0.16, 1, 0.3, 1]},
                      y: {
                        duration: 2.8,
                        repeat: Infinity,
                        ease: 'easeInOut',
                        delay: 0.25,
                      },
                    }
              }
              className="mb-6 flex h-24 w-24 items-center justify-center rounded-3xl border border-neutral-200/90 bg-white p-3.5 shadow-xl shadow-black/5 dark:border-white/10 dark:bg-[#2b2d31] dark:shadow-black/40"
            >
              <HudumaLogoMark className="h-full w-full" />
            </motion.div>

            <HudumaWordmark className="text-2xl sm:text-3xl" />

            {centerName ? (
              <p className="mt-1.5 text-sm font-medium text-neutral-600 dark:text-neutral-400">
                {centerName}
              </p>
            ) : null}

            {/* Progress track */}
            <div className="mt-7 w-56 sm:w-64">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-[#2b2d31]">
                <motion.div
                  className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#15803D] via-[#DC2626] to-[#15803D]"
                  initial={{scaleX: 0.12}}
                  animate={{scaleX: clampedProgress}}
                  transition={{duration: 0.35, ease: [0.16, 1, 0.3, 1]}}
                />
              </div>

              <p className="mt-3 text-xs font-medium tracking-normal text-neutral-600 dark:text-neutral-400">
                {stage}
              </p>
            </div>
          </div>

          {/* Bottom Discord-style tip */}
          <div className="relative z-10 max-w-md text-center">
            <p className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
              Did you know
            </p>
            <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
              {tip}
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
