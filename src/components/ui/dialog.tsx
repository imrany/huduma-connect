import {X} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useEffect} from 'react';
import {cn} from '../../lib/utils.ts';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
  maxWidthClassName?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const Dialog: React.FC<DialogProps> = ({
  open,
  onOpenChange,
  children,
  maxWidthClassName = 'max-w-lg',
  className,
  style,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{opacity: 0}}
          animate={{opacity: 1}}
          exit={{opacity: 0}}
          transition={{duration: 0.14}}
          onClick={() => onOpenChange(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{scale: 0.96, opacity: 0, y: 6}}
            animate={{scale: 1, opacity: 1, y: 0}}
            exit={{scale: 0.96, opacity: 0, y: 6}}
            transition={{duration: 0.16, ease: [0.22, 1, 0.36, 1]}}
            onClick={(e) => e.stopPropagation()}
            style={style}
            className={cn(
              'flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white text-black shadow-2xl dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100',
              maxWidthClassName,
              className,
            )}
          >
            {children}
          </motion.div>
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
      'flex items-start justify-between gap-4 border-b border-neutral-200 px-6 py-4 dark:border-neutral-800',
      className,
    )}
  >
    <div className="min-w-0 flex-1">{children}</div>
    {onClose && (
      <button
        type="button"
        onClick={onClose}
        aria-label="Close modal"
        className="rounded-lg p-1.5 text-neutral-500 transition hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>
    )}
  </div>
);

export const DialogTitle: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({children, className}) => (
  <h2 className={cn('font-display text-lg font-bold tracking-tight text-black dark:text-white', className)}>
    {children}
  </h2>
);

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
  <div className={cn('flex-1 overflow-y-auto px-6 py-5', className)}>{children}</div>
);

export const DialogFooter: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({children, className}) => (
  <div
    className={cn(
      'flex flex-wrap items-center justify-end gap-2.5 border-t border-neutral-200 bg-neutral-50 px-6 py-3.5 dark:border-neutral-800 dark:bg-neutral-950/60',
      className,
    )}
  >
    {children}
  </div>
);
