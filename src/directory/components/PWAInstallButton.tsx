import {Download, Share, X} from 'lucide-react';
import React, {useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';
import {usePWAInstall} from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = '',
}) => {
  const {t} = useLanguage();
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-900 transition-colors hover:border-neutral-950 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:border-neutral-400 dark:hover:bg-neutral-800 ${className}`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>{compact ? t('Install', 'Sakinisha') : t('Install Offline App', 'Sakinisha Bila Mtandao')}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-900 transition-colors hover:border-neutral-950 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:border-neutral-400 ${className}`}
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>{compact ? t('Install', 'Sakinisha') : t('Install on iPhone', 'Sakinisha kwa iPhone')}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('Install Huduma Guide on iOS', 'Sakinisha Huduma Guide kwa iPhone')}
          >
            <div className="w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-5 shadow-xl dark:border-neutral-800 dark:bg-neutral-950">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                  {t('Save for offline use', 'Hifadhi kwa matumizi bila mtandao')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label={t('Close', 'Funga')}
                  className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-neutral-700 dark:text-neutral-300">
                <li className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-neutral-500">1.</span>
                  <span>
                    {t('Tap the Safari', 'Bonyeza kitufe cha')}{' '}
                    <Share className="inline h-3.5 w-3.5" aria-hidden />{' '}
                    <strong>{t('Share', 'Shiriki')}</strong> {t('button.', 'kwenye Safari.')}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-xs font-bold text-neutral-500">2.</span>
                  <span>
                    {t('Choose', 'Chagua')}{' '}
                    <strong>{t('Add to Home Screen', 'Ongeza kwenye Skrini ya Nyumbani')}</strong>.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 h-9 w-full rounded-lg bg-neutral-950 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
              >
                {t('Got it', 'Sawa')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
