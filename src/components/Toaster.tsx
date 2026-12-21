import {AlertCircle, AlertTriangle, Bell, CheckCircle2, X} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React from 'react';
import {useToast, type ToastType} from '../context/ToastContext.tsx';
import {FAST_TRANSITION} from '../lib/motion.ts';

const TOAST_STYLES: Record<
  ToastType,
  {
    container: string;
    iconWrap: string;
    title: string;
    Icon: React.ComponentType<{className?: string}>;
  }
> = {
  success: {
    container:
      'border-emerald-200 bg-white text-black shadow-lg dark:border-emerald-900/70 dark:bg-neutral-900 dark:text-neutral-100',
    iconWrap: 'text-emerald-600 dark:text-emerald-400',
    title: 'text-emerald-800 dark:text-emerald-300',
    Icon: CheckCircle2,
  },
  error: {
    container:
      'border-red-200 bg-white text-black shadow-lg dark:border-red-900/70 dark:bg-neutral-900 dark:text-neutral-100',
    iconWrap: 'text-red-600 dark:text-red-400',
    title: 'text-red-800 dark:text-red-300',
    Icon: AlertCircle,
  },
  warning: {
    container:
      'border-amber-200 bg-white text-black shadow-lg dark:border-amber-900/70 dark:bg-neutral-900 dark:text-neutral-100',
    iconWrap: 'text-amber-600 dark:text-amber-400',
    title: 'text-amber-800 dark:text-amber-300',
    Icon: AlertTriangle,
  },
  info: {
    container:
      'border-neutral-200 bg-white text-black shadow-lg dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100',
    iconWrap: 'text-red-600 dark:text-red-400',
    title: 'text-black dark:text-white',
    Icon: Bell,
  },
};

export const Toaster: React.FC = () => {
  const {toasts, dismiss} = useToast();

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed top-4 right-4 z-[100] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 print:hidden"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const style = TOAST_STYLES[toast.type];
          const Icon = style.Icon;
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{opacity: 0, y: -12, scale: 0.96}}
              animate={{opacity: 1, y: 0, scale: 1}}
              exit={{opacity: 0, y: -8, scale: 0.96}}
              transition={FAST_TRANSITION}
              role="status"
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 ${style.container}`}
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconWrap}`} />
              <div className="min-w-0 flex-1">
                <div className={`text-xs font-semibold ${style.title}`}>{toast.title}</div>
                <p className="mt-0.5 break-words text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                  {toast.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-400 transition hover:bg-neutral-100 hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-neutral-500 dark:hover:bg-neutral-800 dark:hover:text-white [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
