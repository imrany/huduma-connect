import {useCallback, useEffect, useRef, useState} from 'react';

interface PersistedFieldOptions {
  storageKey: string;
  debounceMs?: number;
  clearOnUnmount?: boolean;
}

export function usePersistedInput<T extends string>(
  initial: T,
  {storageKey, debounceMs = 300, clearOnUnmount = false}: PersistedFieldOptions,
) {
  const [value, setValue] = useState<T>(() => {
    if (typeof window === 'undefined') return initial;
    try {
      const stored = window.sessionStorage.getItem(storageKey);
      return (stored as T) ?? initial;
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
    setValue('' as T);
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
