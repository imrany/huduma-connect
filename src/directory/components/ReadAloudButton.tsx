import {Square, Volume2} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {useLanguage} from '../../context/LanguageContext.tsx';

interface ReadAloudButtonProps {
  text: string;
  className?: string;
}

export const ReadAloudButton: React.FC<ReadAloudButtonProps> = ({text, className = ''}) => {
  const {lang, t} = useLanguage();
  const [speaking, setSpeaking] = useState(false);

  const supported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined';

  useEffect(() => {
    return () => {
      if (supported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [supported, text]);

  if (!supported) return null;

  const handleToggle = () => {
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const preferredPrefix = lang === 'sw' ? 'sw' : 'en-KE';
    const fallbackPrefix = lang === 'sw' ? 'sw' : 'en';
    const matched =
      voices.find((v) => v.lang.toLowerCase().startsWith(preferredPrefix.toLowerCase())) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(fallbackPrefix));
    if (matched) {
      utterance.voice = matched;
      utterance.lang = matched.lang;
    } else {
      utterance.lang = lang === 'sw' ? 'sw-KE' : 'en-KE';
    }
    utterance.rate = 0.96;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-pressed={speaking}
      className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
        speaking
          ? 'border-red-600 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-500 dark:bg-red-950/40 dark:text-red-300'
          : 'border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800'
      } ${className}`}
    >
      {speaking ? (
        <>
          <Square className="h-3 w-3 fill-current" aria-hidden />
          <span>{t('Stop', 'Acha')}</span>
        </>
      ) : (
        <>
          <Volume2 className="h-3.5 w-3.5" aria-hidden />
          <span>{t('Read Aloud', 'Soma Kwa Sauti')}</span>
        </>
      )}
    </button>
  );
};
