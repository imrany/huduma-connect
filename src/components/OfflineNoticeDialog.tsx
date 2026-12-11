import {WifiOff} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import {Button} from './ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog.tsx';

export const OfflineNoticeDialog: React.FC = () => {
  const {isOnline, outboxCount} = useHuduma();
  const [dismissed, setDismissed] = useState(false);

  // Reset dismissal once connectivity returns so a future offline drop notifies the user again.
  useEffect(() => {
    if (isOnline) {
      setDismissed(false);
    }
  }, [isOnline]);

  const handleDismiss = () => setDismissed(true);

  return (
    <Dialog
      open={!isOnline && !dismissed}
      onOpenChange={(open) => {
        if (!open) handleDismiss();
      }}
      maxWidthClassName="max-w-md"
      className="print:hidden"
    >
      <DialogHeader onClose={handleDismiss}>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
            <WifiOff className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <DialogTitle>You are offline</DialogTitle>
            <DialogDescription>No internet connection detected</DialogDescription>
          </div>
        </div>
      </DialogHeader>

      <DialogBody className="space-y-2.5 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
        <p>
          You can continue browsing cached conversations and workspace details. Any messages you
          send while offline will sync automatically in the background once you are back online.
        </p>
        {outboxCount > 0 && (
          <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
            {outboxCount} queued message{outboxCount === 1 ? '' : 's'} waiting to send automatically.
          </p>
        )}
      </DialogBody>

      <DialogFooter>
        <Button type="button" onClick={handleDismiss}>
          Dismiss
        </Button>
      </DialogFooter>
    </Dialog>
  );
};
