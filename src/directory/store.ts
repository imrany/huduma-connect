import {useEffect, useState} from 'react';
import type {CounterOverride} from './catalog.ts';
import {HUDUMA_CONTACT_CHANNELS} from './catalog.ts';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface CentreProfile {
  centreId?: string;
  centerName: string;
  centerLocation: string;
  serviceHours: string;
  supportPhone: string;
  supportEmail: string;
}

export interface SavedTrip {
  id: string;
  label: string;
  serviceIds: string[];
  savedAt: string;
}

export interface DirectoryStateSnapshot {
  visitBag: string[];
  checkedDocs: Record<string, string[]>;
  recentSearches: string[];
  savedTrips: SavedTrip[];
  centreProfile: CentreProfile;
  counterOverrides: Record<string, CounterOverride>;
  themeMode: ThemePreference;
}

const STORAGE_KEY = 'huduma-guide-directory:v1';
const STATE_EVENT = 'huduma-guide-state-changed';

export const DEFAULT_CENTRE_PROFILE: CentreProfile = {
  centreId: 'nairobi-gpo',
  centerName: 'Huduma Centre Nairobi (GPO)',
  centerLocation: 'GPO Building, Kenyatta Avenue, Nairobi CBD',
  serviceHours: HUDUMA_CONTACT_CHANNELS.hours,
  supportPhone: HUDUMA_CONTACT_CHANNELS.helpline,
  supportEmail: '',
};

export const DEFAULT_SNAPSHOT: DirectoryStateSnapshot = {
  visitBag: [],
  checkedDocs: {},
  recentSearches: [],
  savedTrips: [],
  centreProfile: DEFAULT_CENTRE_PROFILE,
  counterOverrides: {},
  themeMode: 'system',
};

export function readDirectoryState(): DirectoryStateSnapshot {
  if (typeof window === 'undefined') return DEFAULT_SNAPSHOT;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SNAPSHOT;
    const parsed = JSON.parse(raw) as Partial<DirectoryStateSnapshot>;
    return {
      visitBag: Array.isArray(parsed.visitBag) ? parsed.visitBag.filter((x) => typeof x === 'string') : [],
      checkedDocs:
        parsed.checkedDocs && typeof parsed.checkedDocs === 'object' ? parsed.checkedDocs : {},
      recentSearches: Array.isArray(parsed.recentSearches)
        ? parsed.recentSearches.filter((x) => typeof x === 'string').slice(0, 6)
        : [],
      savedTrips: Array.isArray(parsed.savedTrips) ? parsed.savedTrips.slice(0, 20) : [],
      centreProfile: {
        ...DEFAULT_CENTRE_PROFILE,
        ...(parsed.centreProfile && typeof parsed.centreProfile === 'object'
          ? parsed.centreProfile
          : {}),
      },
      counterOverrides:
        parsed.counterOverrides && typeof parsed.counterOverrides === 'object'
          ? parsed.counterOverrides
          : {},
      themeMode:
        parsed.themeMode === 'light' || parsed.themeMode === 'dark' || parsed.themeMode === 'system'
          ? parsed.themeMode
          : 'system',
    };
  } catch {
    return DEFAULT_SNAPSHOT;
  }
}

export function writeDirectoryState(
  updater: (prev: DirectoryStateSnapshot) => DirectoryStateSnapshot,
): DirectoryStateSnapshot {
  const next = updater(readDirectoryState());
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(STATE_EVENT));
    } catch {
      // ignore storage quota errors
    }
  }
  applyThemeToDocument(next.themeMode);
  return next;
}

export function applyThemeToDocument(mode: ThemePreference): void {
  if (typeof document === 'undefined') return;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const shouldDark = mode === 'dark' || (mode === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', shouldDark);
}

export function useDirectoryState() {
  const [state, setState] = useState<DirectoryStateSnapshot>(() => readDirectoryState());

  useEffect(() => {
    applyThemeToDocument(state.themeMode);
    const handler = () => setState(readDirectoryState());
    window.addEventListener(STATE_EVENT, handler);
    window.addEventListener('storage', handler);
    const mql = window.matchMedia?.('(prefers-color-scheme: dark)');
    const mediaHandler = () => applyThemeToDocument(readDirectoryState().themeMode);
    mql?.addEventListener?.('change', mediaHandler);
    return () => {
      window.removeEventListener(STATE_EVENT, handler);
      window.removeEventListener('storage', handler);
      mql?.removeEventListener?.('change', mediaHandler);
    };
  }, [state.themeMode]);

  const toggleBagService = (serviceId: string) => {
    writeDirectoryState((prev) => {
      const exists = prev.visitBag.includes(serviceId);
      return {
        ...prev,
        visitBag: exists
          ? prev.visitBag.filter((id) => id !== serviceId)
          : [...prev.visitBag, serviceId],
      };
    });
  };

  const setBagServices = (serviceIds: string[]) => {
    writeDirectoryState((prev) => ({
      ...prev,
      visitBag: [...new Set(serviceIds)],
    }));
  };

  const addBagServices = (serviceIds: string[]) => {
    writeDirectoryState((prev) => ({
      ...prev,
      visitBag: [...new Set([...prev.visitBag, ...serviceIds])],
    }));
  };

  const clearBag = () => {
    writeDirectoryState((prev) => ({...prev, visitBag: []}));
  };

  const toggleDocChecked = (scopeKey: string, docKey: string) => {
    writeDirectoryState((prev) => {
      const current = prev.checkedDocs[scopeKey] ?? [];
      const next = current.includes(docKey)
        ? current.filter((k) => k !== docKey)
        : [...current, docKey];
      return {
        ...prev,
        checkedDocs: {...prev.checkedDocs, [scopeKey]: next},
      };
    });
  };

  const clearCheckedScope = (scopeKey: string) => {
    writeDirectoryState((prev) => {
      const copy = {...prev.checkedDocs};
      delete copy[scopeKey];
      return {...prev, checkedDocs: copy};
    });
  };

  const recordSearch = (query: string) => {
    const clean = query.trim();
    if (clean.length < 2) return;
    writeDirectoryState((prev) => ({
      ...prev,
      recentSearches: [
        clean,
        ...prev.recentSearches.filter((q) => q.toLowerCase() !== clean.toLowerCase()),
      ].slice(0, 6),
    }));
  };

  const saveTrip = (label: string, serviceIds: string[]) => {
    const clean = label.trim() || `Visit plan (${serviceIds.length} services)`;
    const trip: SavedTrip = {
      id: `${Date.now()}`,
      label: clean,
      serviceIds: [...new Set(serviceIds)],
      savedAt: new Date().toISOString(),
    };
    writeDirectoryState((prev) => ({
      ...prev,
      savedTrips: [trip, ...prev.savedTrips].slice(0, 20),
    }));
    return trip;
  };

  const deleteTrip = (tripId: string) => {
    writeDirectoryState((prev) => ({
      ...prev,
      savedTrips: prev.savedTrips.filter((t) => t.id !== tripId),
    }));
  };

  const updateCentreProfile = (patch: Partial<CentreProfile>) => {
    writeDirectoryState((prev) => ({
      ...prev,
      centreProfile: {...prev.centreProfile, ...patch},
    }));
  };

  const updateCounterOverride = (agencyId: string, override: CounterOverride) => {
    writeDirectoryState((prev) => ({
      ...prev,
      counterOverrides: {
        ...prev.counterOverrides,
        [agencyId]: override,
      },
    }));
  };

  const setThemeMode = (themeMode: ThemePreference) => {
    writeDirectoryState((prev) => ({...prev, themeMode}));
  };

  const resetAllDirectoryData = () => {
    writeDirectoryState(() => DEFAULT_SNAPSHOT);
  };

  const importDirectorySnapshot = (incoming: Partial<DirectoryStateSnapshot>) => {
    writeDirectoryState((prev) => ({
      ...prev,
      ...incoming,
      centreProfile: {
        ...prev.centreProfile,
        ...(incoming.centreProfile || {}),
      },
    }));
  };

  return {
    state,
    toggleBagService,
    setBagServices,
    addBagServices,
    clearBag,
    toggleDocChecked,
    clearCheckedScope,
    recordSearch,
    saveTrip,
    deleteTrip,
    updateCentreProfile,
    updateCounterOverride,
    setThemeMode,
    resetAllDirectoryData,
    importDirectorySnapshot,
  };
}
