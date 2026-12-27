import {X} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {createContext, useContext, useEffect, useId} from 'react';
import {cn} from '../../lib/utils.ts';

const DialogTitleIdContext = createContext<string | undefined>(undefined);

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
  maxWidthClassName?: string;
  fullScreen?: boolean;
  dismissible?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const Dialog: React.FC<DialogProps> = ({
  open,
  onOpenChange,
  children,
  maxWidthClassName = 'max-w-lg',
  fullScreen = false,
  dismissible = true,
  className,
  style,
}) => {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onOpenChange, dismissible]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{opacity: 0}}
          animate={{opacity: 1}}
          exit={{opacity: 0}}
          transition={{duration: 0.14}}
          onClick={() => {
            if (dismissible) onOpenChange(false);
          }}
          className={cn(
            'fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs',
            fullScreen ? 'p-0' : 'p-3 sm:p-4',
          )}
        >
          <DialogTitleIdContext.Provider value={titleId}>
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              initial={fullScreen ? {opacity: 0, y: 12} : {scale: 0.96, opacity: 0, y: 6}}
              animate={fullScreen ? {opacity: 1, y: 0} : {scale: 1, opacity: 1, y: 0}}
              exit={fullScreen ? {opacity: 0, y: 12} : {scale: 0.96, opacity: 0, y: 6}}
              transition={{duration: 0.16, ease: [0.22, 1, 0.36, 1]}}
              onClick={(e) => e.stopPropagation()}
              style={style}
              className={cn(
                'flex w-full flex-col overflow-hidden bg-white text-black dark:bg-neutral-900 dark:text-neutral-100',
                fullScreen
                  ? 'h-dvh max-h-none max-w-none rounded-none border-0 shadow-none'
                  : 'max-h-[90vh] rounded-2xl border border-neutral-200 shadow-2xl dark:border-neutral-800',
                !fullScreen && maxWidthClassName,
                className,
              )}
            >
              {children}
            </motion.div>
          </DialogTitleIdContext.Provider>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export const DialogHeader: React.FC<{
  children: React.ReactNode;
  onClose?: () => void;
  className?: string;
  style?: React.CSSProperties;
}> = ({children, onClose, className, style}) => (
  <div
    style={style}
    className={cn(
      'flex items-start justify-between gap-4 border-b border-neutral-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-neutral-800',
      className,
    )}
  >
    <div className="min-w-0 flex-1">{children}</div>
    {onClose && (
      <button
        type="button"
        onClick={onClose}
        aria-label="Close modal"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-500 transition hover:bg-neutral-100 hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10"
      >
        <X className="h-4 w-4" />
      </button>
    )}
  </div>
);

export const DialogTitle: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({children, className}) => {
  const titleId = useContext(DialogTitleIdContext);
  return (
    <h2
      id={titleId}
      className={cn('font-display text-lg font-bold tracking-tight text-black dark:text-white', className)}
    >
      {children}
    </h2>
  );
};

export const DialogDescription: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({children, className}) => (
  <p className={cn('mt-0.5 text-xs text-neutral-600 dark:text-neutral-400', className)}>{children}</p>
);

export const DialogBody: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({children, className}) => (
  <div className={cn('flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5', className)}>{children}</div>
);

export const DialogFooter: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({children, className}) => (
  <div
    className={cn(
      'flex flex-wrap items-center justify-end gap-2.5 border-t border-neutral-200 bg-neutral-50 px-4 py-3 sm:px-6 sm:py-3.5 dark:border-neutral-800 dark:bg-neutral-950/60',
      className,
    )}
  >
    {children}
  </div>
);
