import {useCallback, useEffect, useRef, useState} from 'react';

interface PersistedFieldOptions {
  storageKey: string;
  debounceMs?: number;
  clearOnUnmount?: boolean;
}

export function usePersistedInput(
  initial: string,
  {storageKey, debounceMs = 300, clearOnUnmount = false}: PersistedFieldOptions,
) {
  const [value, setValue] = useState<string>(() => {
    if (typeof window === 'undefined') return initial;
    try {
      const stored = window.sessionStorage.getItem(storageKey);
      return stored ?? initial;
    } catch {
      return initial;
    }
  });

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(storageKey, value);
      } catch {
        // ignore quota / privacy errors
      }
    }, debounceMs);
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [value, storageKey, debounceMs]);

  useEffect(() => {
    return () => {
      if (clearOnUnmount) {
        try {
          window.sessionStorage.removeItem(storageKey);
        } catch {
          // ignore
        }
      }
    };
  }, [clearOnUnmount, storageKey]);

  const clear = useCallback(() => {
    setValue('');
    try {
      window.sessionStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  }, [storageKey]);

  return [value, setValue, clear] as const;
}

export function usePasswordVisibility(initial = false) {
  const [visible, setVisible] = useState(initial);
  const toggle = useCallback(() => setVisible((v) => !v), []);
  const type = visible ? 'text' : 'password';
  return {visible, toggle, type} as const;
}
