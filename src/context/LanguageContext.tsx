import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from 'react';

export type AppLanguage = 'en' | 'sw';

const STORAGE_KEY = 'huduma-lang';

function readInitialLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === 'sw' ? 'sw' : 'en';
  } catch {
    return 'en';
  }
}

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (next: AppLanguage) => void;
  toggleLang: () => void;
  /** Return English or Kiswahili string based on active language. */
  t: (en: string, sw: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => {},
  toggleLang: () => {},
  t: (en) => en,
});

export const LanguageProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [lang, setLangState] = useState<AppLanguage>(readInitialLanguage);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore storage failures
      }
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'en' ? 'sw' : 'en');
  }, [lang, setLang]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const t = useCallback((en: string, sw: string) => (lang === 'sw' ? sw : en), [lang]);

  const value = useMemo(() => ({lang, setLang, toggleLang, t}), [lang, setLang, toggleLang, t]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
