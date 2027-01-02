export type AdvisorySeverity = 'info' | 'warning' | 'urgent';

export interface CentreAdvisory {
  id: string;
  title: string;
  detail: string;
  severity: AdvisorySeverity;
  updatedAt: string;
}

export type ChecklistFeedbackRating = 'accurate' | 'missing' | 'outdated';

export interface ChecklistFeedbackEntry {
  id: string;
  scopeKey: string;
  rating: ChecklistFeedbackRating;
  note?: string;
  createdAt: string;
}

const ADVISORIES_KEY = 'huduma-centre-advisories:v1';
const FEEDBACK_KEY = 'huduma-checklist-feedback:v1';
const ADVISORIES_EVENT = 'huduma-advisories-changed';
const FEEDBACK_EVENT = 'huduma-feedback-changed';

export function readCentreAdvisories(): CentreAdvisory[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ADVISORIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as CentreAdvisory[]) : [];
  } catch {
    return [];
  }
}

export function writeCentreAdvisories(next: CentreAdvisory[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ADVISORIES_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(ADVISORIES_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function subscribeCentreAdvisories(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => onChange();
  window.addEventListener(ADVISORIES_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(ADVISORIES_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export function readChecklistFeedback(): ChecklistFeedbackEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FEEDBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ChecklistFeedbackEntry[]) : [];
  } catch {
    return [];
  }
}

export function appendChecklistFeedback(
  entry: Omit<ChecklistFeedbackEntry, 'id' | 'createdAt'>,
): ChecklistFeedbackEntry {
  const created: ChecklistFeedbackEntry = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  };
  const next = [created, ...readChecklistFeedback()].slice(0, 250);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(FEEDBACK_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(FEEDBACK_EVENT));
    } catch {
      // ignore storage errors
    }
  }
  return created;
}

export function clearChecklistFeedback(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FEEDBACK_KEY, '[]');
    window.dispatchEvent(new CustomEvent(FEEDBACK_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function summarizeChecklistFeedback(scopeKey?: string): {
  total: number;
  accurate: number;
  missing: number;
  outdated: number;
} {
  const all = readChecklistFeedback();
  const filtered = scopeKey ? all.filter((e) => e.scopeKey === scopeKey) : all;
  return filtered.reduce(
    (acc, item) => {
      acc.total += 1;
      acc[item.rating] += 1;
      return acc;
    },
    {total: 0, accurate: 0, missing: 0, outdated: 0},
  );
}

export function subscribeChecklistFeedback(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => onChange();
  window.addEventListener(FEEDBACK_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(FEEDBACK_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}
