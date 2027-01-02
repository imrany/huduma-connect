import type {
  AdvisorySeverity,
  CentreAdvisory,
  ChecklistFeedbackEntry,
  ChecklistFeedbackRating,
} from '../lib/directoryLocalState.ts';
import type {CounterOverride} from './catalog.ts';
import type {CentreProfile} from './store.ts';

export type CmAuthMode = 'env' | 'claimed' | 'setup';

export interface PublicDirectorySyncPayload {
  centreProfile: CentreProfile | null;
  counterOverrides: Record<string, CounterOverride>;
  advisories: CentreAdvisory[];
  feedbackSummary: {
    total: number;
    accurate: number;
    missing: number;
    outdated: number;
  };
  updatedAt: string | null;
  cmMode: CmAuthMode;
}

// Keep CM Bearer token purely in JS memory (never localStorage/sessionStorage)
let inMemoryCmToken: string | null = null;
const CM_TOKEN_EVENT = 'huduma-cm-auth-changed';

export function getCmToken(): string | null {
  return inMemoryCmToken;
}

export function setCmToken(token: string | null): void {
  inMemoryCmToken = token;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CM_TOKEN_EVENT));
  }
}

export function subscribeCmToken(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => onChange();
  window.addEventListener(CM_TOKEN_EVENT, handler);
  return () => window.removeEventListener(CM_TOKEN_EVENT, handler);
}

async function safeJson<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchPublicDirectorySync(): Promise<PublicDirectorySyncPayload | null> {
  try {
    const res = await fetch('/api/directory/public', {headers: {Accept: 'application/json'}});
    if (!res.ok) return null;
    return await safeJson<PublicDirectorySyncPayload>(res);
  } catch {
    return null;
  }
}

export async function submitPublicFeedback(input: {
  scopeKey: string;
  rating: ChecklistFeedbackRating;
  note?: string;
}): Promise<boolean> {
  try {
    const res = await fetch('/api/directory/feedback', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(input),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchCmStatus(): Promise<CmAuthMode | null> {
  try {
    const res = await fetch('/api/directory/cm/status');
    if (!res.ok) return null;
    const data = await safeJson<{mode: CmAuthMode}>(res);
    return data?.mode ?? null;
  } catch {
    return null;
  }
}

export async function claimCmPasscode(
  passcode: string,
): Promise<{ok: true; mode: CmAuthMode} | {ok: false; error: string}> {
  try {
    const res = await fetch('/api/directory/cm/claim', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({passcode}),
    });
    const data = await safeJson<{token?: string; mode?: CmAuthMode; error?: string}>(res);
    if (!res.ok || !data?.token) {
      return {ok: false, error: data?.error || 'Could not set passcode.'};
    }
    setCmToken(data.token);
    return {ok: true, mode: data.mode || 'claimed'};
  } catch {
    return {ok: false, error: 'Network error. Are you online?'};
  }
}

export async function loginCmPasscode(
  passcode: string,
): Promise<{ok: true; mode: CmAuthMode} | {ok: false; error: string}> {
  try {
    const res = await fetch('/api/directory/cm/login', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({passcode}),
    });
    const data = await safeJson<{token?: string; mode?: CmAuthMode; error?: string}>(res);
    if (!res.ok || !data?.token) {
      return {ok: false, error: data?.error || 'Incorrect passcode.'};
    }
    setCmToken(data.token);
    return {ok: true, mode: data.mode || 'claimed'};
  } catch {
    return {ok: false, error: 'Network error. Are you online?'};
  }
}

function authHeaders(): Record<string, string> {
  const token = getCmToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? {Authorization: `Bearer ${token}`} : {}),
  };
}

export async function pushCmProfile(
  profile: CentreProfile,
): Promise<{ok: true; updatedAt: string} | {ok: false; error: string; unauthorized?: boolean}> {
  try {
    const res = await fetch('/api/directory/cm/profile', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify(profile),
    });
    const data = await safeJson<{updatedAt?: string; error?: string}>(res);
    if (res.status === 401) {
      setCmToken(null);
      return {ok: false, error: 'Session expired. Please sign in again.', unauthorized: true};
    }
    if (!res.ok) return {ok: false, error: data?.error || 'Could not publish profile.'};
    return {ok: true, updatedAt: data?.updatedAt || new Date().toISOString()};
  } catch {
    return {ok: false, error: 'Network error while saving to server.'};
  }
}

export async function pushCmCounters(
  counterOverrides: Record<string, CounterOverride>,
): Promise<{ok: true; updatedAt: string} | {ok: false; error: string; unauthorized?: boolean}> {
  try {
    const res = await fetch('/api/directory/cm/counters', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({counterOverrides}),
    });
    const data = await safeJson<{updatedAt?: string; error?: string}>(res);
    if (res.status === 401) {
      setCmToken(null);
      return {ok: false, error: 'Session expired. Please sign in again.', unauthorized: true};
    }
    if (!res.ok) return {ok: false, error: data?.error || 'Could not publish counter numbers.'};
    return {ok: true, updatedAt: data?.updatedAt || new Date().toISOString()};
  } catch {
    return {ok: false, error: 'Network error while saving counters.'};
  }
}

export async function pushCmAdvisory(input: {
  title: string;
  detail: string;
  severity: AdvisorySeverity;
}): Promise<
  | {ok: true; advisories: CentreAdvisory[]; updatedAt: string}
  | {ok: false; error: string; unauthorized?: boolean}
> {
  try {
    const res = await fetch('/api/directory/cm/advisories', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(input),
    });
    const data = await safeJson<{
      advisories?: CentreAdvisory[];
      updatedAt?: string;
      error?: string;
    }>(res);
    if (res.status === 401) {
      setCmToken(null);
      return {ok: false, error: 'Session expired. Please sign in again.', unauthorized: true};
    }
    if (!res.ok || !data?.advisories) {
      return {ok: false, error: data?.error || 'Could not publish notice.'};
    }
    return {ok: true, advisories: data.advisories, updatedAt: data.updatedAt || ''};
  } catch {
    return {ok: false, error: 'Network error while publishing notice.'};
  }
}

export async function deleteCmAdvisory(
  id: string,
): Promise<
  | {ok: true; advisories: CentreAdvisory[]; updatedAt: string}
  | {ok: false; error: string; unauthorized?: boolean}
> {
  try {
    const res = await fetch(`/api/directory/cm/advisories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    const data = await safeJson<{
      advisories?: CentreAdvisory[];
      updatedAt?: string;
      error?: string;
    }>(res);
    if (res.status === 401) {
      setCmToken(null);
      return {ok: false, error: 'Session expired. Please sign in again.', unauthorized: true};
    }
    if (!res.ok || !data?.advisories) {
      return {ok: false, error: data?.error || 'Could not remove notice.'};
    }
    return {ok: true, advisories: data.advisories, updatedAt: data.updatedAt || ''};
  } catch {
    return {ok: false, error: 'Network error while removing notice.'};
  }
}

export async function fetchCmFeedback(): Promise<ChecklistFeedbackEntry[] | null> {
  try {
    const res = await fetch('/api/directory/cm/feedback', {headers: authHeaders()});
    if (res.status === 401) {
      setCmToken(null);
      return null;
    }
    if (!res.ok) return null;
    const data = await safeJson<{feedback?: ChecklistFeedbackEntry[]}>(res);
    return Array.isArray(data?.feedback) ? data.feedback : [];
  } catch {
    return null;
  }
}

export async function clearCmFeedback(): Promise<
  {ok: true} | {ok: false; error: string; unauthorized?: boolean}
> {
  try {
    const res = await fetch('/api/directory/cm/feedback', {
      method: 'DELETE',
      headers: authHeaders(),
    });
    const data = await safeJson<{error?: string}>(res);
    if (res.status === 401) {
      setCmToken(null);
      return {ok: false, error: 'Session expired. Please sign in again.', unauthorized: true};
    }
    if (!res.ok) {
      return {ok: false, error: data?.error || 'Could not clear server feedback.'};
    }
    return {ok: true};
  } catch {
    return {ok: false, error: 'Network error while clearing feedback.'};
  }
}

export async function rotateCmPasscode(
  currentPasscode: string,
  newPasscode: string,
): Promise<{ok: true} | {ok: false; error: string; unauthorized?: boolean}> {
  try {
    const res = await fetch('/api/directory/cm/passcode', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({currentPasscode, newPasscode}),
    });
    const data = await safeJson<{token?: string; error?: string}>(res);
    if (res.status === 401 && !data?.error?.toLowerCase().includes('current passcode')) {
      setCmToken(null);
      return {ok: false, error: 'Session expired. Please sign in again.', unauthorized: true};
    }
    if (!res.ok) {
      return {ok: false, error: data?.error || 'Could not update passcode.'};
    }
    if (data?.token) setCmToken(data.token);
    return {ok: true};
  } catch {
    return {ok: false, error: 'Network error while updating passcode.'};
  }
}
