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
    container: 'border-emerald-200 bg-white text-black shadow-lg',
    iconWrap: 'text-emerald-600',
    title: 'text-emerald-800',
    Icon: CheckCircle2,
  },
  error: {
    container: 'border-red-200 bg-white text-black shadow-lg',
    iconWrap: 'text-red-600',
    title: 'text-red-800',
    Icon: AlertCircle,
  },
  warning: {
    container: 'border-amber-200 bg-white text-black shadow-lg',
    iconWrap: 'text-amber-600',
    title: 'text-amber-800',
    Icon: AlertTriangle,
  },
  info: {
    container: 'border-neutral-200 bg-white text-black shadow-lg',
    iconWrap: 'text-red-600',
    title: 'text-black',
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
                <p className="mt-0.5 text-xs leading-relaxed text-neutral-700 break-words">
                  {toast.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className="shrink-0 rounded-md p-1 text-neutral-400 transition hover:bg-neutral-100 hover:text-black"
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
