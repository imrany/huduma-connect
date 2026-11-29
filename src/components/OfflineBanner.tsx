import {RefreshCw, WifiOff} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';

export const OfflineBanner: React.FC = () => {
  const {isOnline, outboxCount, isSyncingOutbox, syncOutbox} = useHuduma();

  if (isOnline && outboxCount === 0) {
    return null;
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{opacity: 0, y: -12}}
        animate={{opacity: 1, y: 0}}
        exit={{opacity: 0, y: -12}}
        transition={{duration: 0.18}}
        className={`flex items-center justify-between gap-3 border-b px-4 py-2 text-xs font-medium ${
          !isOnline
            ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-200'
            : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-200'
        }`}
      >
        <div className="flex items-center gap-2">
          {!isOnline ? (
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
          ) : (
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400 ${
                isSyncingOutbox ? 'animate-spin' : ''
              }`}
            />
          )}
          <span>
            {!isOnline
              ? 'Offline Mode — Viewing cached messages. New messages will queue and auto-sync.'
              : `${outboxCount} queued offline message${outboxCount === 1 ? '' : 's'} ready to sync.`}
          </span>
        </div>
        {isOnline && outboxCount > 0 && (
          <button
            type="button"
            onClick={() => void syncOutbox()}
            disabled={isSyncingOutbox}
            className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isSyncingOutbox ? 'Syncing...' : 'Sync Now'}
          </button>
        )}
      </motion.div>
    </AnimatePresence>
  );
};
