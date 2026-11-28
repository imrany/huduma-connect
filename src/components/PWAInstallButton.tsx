import {Download, Share2, X} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useState} from 'react';
import {usePWAInstall} from '../lib/usePWAInstall.ts';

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
        title="Install Huduma Hub App"
        className={
          compact
            ? 'flex h-10 w-10 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100'
            : 'flex items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 whitespace-nowrap shrink-0'
        }
      >
        <Download className="h-4 w-4 shrink-0" />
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
              ? 'flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-700 transition hover:bg-neutral-100'
              : 'flex items-center justify-center gap-2 rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50 whitespace-nowrap shrink-0'
          }
        >
          <Share2 className="h-4 w-4 shrink-0" />
          {!compact && <span>Install App</span>}
        </motion.button>

        <AnimatePresence>
          {showIOSGuide && (
            <motion.div
              initial={{opacity: 0}}
              animate={{opacity: 1}}
              exit={{opacity: 0}}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
            >
              <motion.div
                initial={{scale: 0.96, opacity: 0}}
                animate={{scale: 1, opacity: 1}}
                exit={{scale: 0.96, opacity: 0}}
                className="w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-6 shadow-xl"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold text-black">
                    Install on iPhone / iPad
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowIOSGuide(false)}
                    className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-black"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <ol className="mt-3 space-y-2 text-sm text-neutral-600">
                  <li>1. Tap the Share button in the Safari toolbar.</li>
                  <li>2. Scroll down and select Add to Home Screen.</li>
                  <li>3. Launch the app directly from your home screen.</li>
                </ol>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="mt-5 w-full rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
                >
                  Close
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  }

  return null;
};
