import {useSyncExternalStore} from 'react';

export type SavedItemKind = 'department' | 'event';

export interface SavedItem {
  key: string;
  kind: SavedItemKind;
  id: string;
  title: string;
  subtitle: string;
  href: string;
  accentColor?: string;
  savedAt: number;
}

const STORAGE_KEY = 'huduma-saved-items:v1';
const MAX_SAVED_ITEMS = 20;

let cachedItems: SavedItem[] | null = null;
const listeners = new Set<() => void>();
let storageListenerBound = false;

function readFromStorage(): SavedItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedItem =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as SavedItem).key === 'string' &&
          ((item as SavedItem).kind === 'department' || (item as SavedItem).kind === 'event') &&
          typeof (item as SavedItem).id === 'string' &&
          typeof (item as SavedItem).title === 'string' &&
          typeof (item as SavedItem).href === 'string' &&
          (item as SavedItem).href.startsWith('/'),
      )
      .slice(0, MAX_SAVED_ITEMS);
  } catch {
    return [];
  }
}

function getSnapshot(): SavedItem[] {
  if (cachedItems === null) {
    cachedItems = readFromStorage();
  }
  return cachedItems;
}

const SERVER_SNAPSHOT: SavedItem[] = [];

function emit() {
  listeners.forEach((listener) => listener());
}

function persist(next: SavedItem[]) {
  cachedItems = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota or private mode failures
    }
  }
  emit();
}

function bindStorageListener() {
  if (storageListenerBound || typeof window === 'undefined') return;
  storageListenerBound = true;
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      cachedItems = readFromStorage();
      emit();
    }
  });
}

function subscribe(listener: () => void): () => void {
  bindStorageListener();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function makeSavedKey(kind: SavedItemKind, id: string | number): string {
  return `${kind}:${String(id)}`;
}

export function toggleSavedItem(input: {
  kind: SavedItemKind;
  id: string | number;
  title: string;
  subtitle?: string;
  href: string;
  accentColor?: string;
}): boolean {
  const idStr = String(input.id);
  const key = makeSavedKey(input.kind, idStr);
  const current = getSnapshot();
  const exists = current.some((item) => item.key === key);
  if (exists) {
    persist(current.filter((item) => item.key !== key));
    return false;
  }
  const safeHref = input.href.startsWith('/') && !input.href.startsWith('//') ? input.href : '/';
  const next: SavedItem[] = [
    {
      key,
      kind: input.kind,
      id: idStr,
      title: input.title.trim().slice(0, 120),
      subtitle: (input.subtitle || '').trim().slice(0, 80),
      href: safeHref,
      accentColor: input.accentColor,
      savedAt: Date.now(),
    },
    ...current,
  ].slice(0, MAX_SAVED_ITEMS);
  persist(next);
  return true;
}

export function removeSavedItem(key: string): void {
  const current = getSnapshot();
  const next = current.filter((item) => item.key !== key);
  if (next.length !== current.length) {
    persist(next);
  }
}

export function useSavedItems(): SavedItem[] {
  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER_SNAPSHOT);
}

export function useIsItemSaved(kind: SavedItemKind, id: string | number | null | undefined): boolean {
  const items = useSavedItems();
  if (id === null || id === undefined || id === '') return false;
  const key = makeSavedKey(kind, id);
  return items.some((item) => item.key === key);
}
