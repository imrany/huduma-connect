import {WifiOff} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';

export const OfflineIndicator: React.FC = () => {
  const {t} = useLanguage();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[4.25rem] left-4 right-4 z-50 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950 shadow-sm md:bottom-4 md:right-auto print:hidden dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
      <span>
        {t(
          'Offline mode — checklists work from saved cache.',
          'Hali ya bila mtandao — orodha zinafanya kazi kutoka hifadhi.',
        )}
      </span>
    </div>
  );
};
