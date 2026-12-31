import {Download, Share2} from 'lucide-react';
import {motion} from 'motion/react';
import React, {useState} from 'react';
import {usePWAInstall} from '../lib/usePWAInstall.ts';
import {Button} from './ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog.tsx';

export const PWAInstallButton: React.FC<{compact?: boolean}> = ({compact = false}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <motion.button
        type="button"
        whileHover={{y: -1}}
        whileTap={{scale: 0.97}}
        onClick={() => void install()}
        title="Install Huduma Guide App"
        className={
          compact
            ? 'flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/35 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950/80 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10'
            : 'flex h-9 items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/35 whitespace-nowrap shrink-0 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950/80 [@media(pointer:coarse)]:min-h-[40px]'
        }
      >
        <Download className="h-4 w-4 shrink-0" aria-hidden />
        {!compact && <span>Install App</span>}
      </motion.button>
    );
  }

  if (isIOS) {
    return (
      <>
        <motion.button
          type="button"
          whileHover={{y: -1}}
          whileTap={{scale: 0.97}}
          onClick={() => setShowIOSGuide(true)}
          title="Install on iPhone or iPad"
          className={
            compact
              ? 'flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-800 transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/35 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10'
              : 'flex h-9 items-center justify-center gap-2 rounded-lg border border-neutral-300 bg-white px-3.5 text-xs font-semibold text-neutral-800 transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/35 whitespace-nowrap shrink-0 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black [@media(pointer:coarse)]:min-h-[40px]'
          }
        >
          <Share2 className="h-4 w-4 shrink-0" aria-hidden />
          {!compact && <span>Install App</span>}
        </motion.button>

        <Dialog open={showIOSGuide} onOpenChange={setShowIOSGuide} maxWidthClassName="max-w-sm">
          <DialogHeader onClose={() => setShowIOSGuide(false)}>
            <DialogTitle className="text-base">Install on iPhone / iPad</DialogTitle>
            <DialogDescription>Add Huduma Guide to your home screen from Safari.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <ol className="space-y-2 text-sm text-neutral-700 dark:text-neutral-300">
              <li>1. Tap the Share button in the Safari toolbar.</li>
              <li>2. Scroll down and select Add to Home Screen.</li>
              <li>3. Launch the app directly from your home screen.</li>
            </ol>
          </DialogBody>
          <DialogFooter>
            <Button type="button" onClick={() => setShowIOSGuide(false)} className="w-full sm:w-auto">
              Close
            </Button>
          </DialogFooter>
        </Dialog>
      </>
    );
  }

  return null;
};
