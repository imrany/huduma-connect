import {useEffect, useRef} from 'react';
import type {FaceVerificationItem, UserProfile} from './api.ts';

export type FaceCapturePurposeKey =
  | 'national_id_selfie'
  | 'register_face'
  | 'settings_enroll'
  | 'settings_self_check'
  | 'settings_phone_change'
  | 'settings_link_device'
  | 'chat_inquiry'
  | 'login_face'
  | 'login_face_2fa'
  | 'login_unlock'
  | 'login_recovery'
  | 'login_device_challenge'
  | 'dept_verify_2fa';

export type FaceEnrollAngleKey = 'front' | 'left' | 'right' | 'up' | 'down' | 'alt_light';

export interface FaceCaptureContextMeta {
  identifier?: string;
  acceptedTerms?: boolean;
  challengeToken?: string;
  channelSlug?: string;
  userId?: number;
  verificationId?: number;
  enrollIfMissing?: boolean;
  enrolledAngles?: FaceEnrollAngleKey[];
  initialCaptured?: Partial<Record<FaceEnrollAngleKey, string>>;
}

export interface FaceCaptureRequest {
  purpose: FaceCapturePurposeKey;
  returnTo: string;
  returnLabel: string;
  title: string;
  description: string;
  confirmLabel: string;
  busyLabel?: string;
  autoCapture?: boolean;
  autoConfirm?: boolean;
  meta?: FaceCaptureContextMeta;
}

export type FaceCaptureResultPayload =
  | {
      purpose: FaceCapturePurposeKey;
      status: 'captured';
      dataUrl: string;
      extraSamples?: Array<{
        angleKey: 'left' | 'right' | 'up' | 'down' | 'alt_light';
        imageDataUrl: string;
      }>;
    }
  | {
      purpose: 'settings_enroll';
      status: 'completed';
      user: UserProfile;
    }
  | {
      purpose: 'settings_self_check' | 'settings_phone_change';
      status: 'completed';
      verification: FaceVerificationItem;
    }
  | {
      purpose: 'settings_link_device';
      status: 'completed';
      message: string;
    }
  | {
      purpose: 'chat_inquiry';
      status: 'completed';
      verification: FaceVerificationItem;
    }
  | {
      purpose: 'login_face' | 'login_face_2fa' | 'login_device_challenge';
      status: 'signed_in';
      token: string;
      user: UserProfile;
    }
  | {
      purpose: 'dept_verify_2fa';
      status: 'dept_verified';
      user: UserProfile;
      linkToken: string;
    }
  | {
      purpose: 'login_unlock';
      status: 'unlocked';
      message: string;
    }
  | {
      purpose: 'login_recovery';
      status: 'recovery_verified';
      resetToken: string;
      email: string;
      message: string;
    }
  | {
      purpose: 'login_face' | 'login_face_2fa' | 'login_device_challenge' | 'dept_verify_2fa';
      status: 'auth_error';
      error: unknown;
      identifierHint: string;
    };

const CAPTURE_REQ_STORAGE_KEY = 'huduma_face_capture_request';
const CAPTURE_RES_STORAGE_PREFIX = 'huduma_face_capture_result:';
const ROUTE_DRAFT_STORAGE_PREFIX = 'huduma-route-draft:';

// In-memory store backed by per-tab sessionStorage so state survives mobile camera switches
// and accidental tab refreshes while staying isolated to this browser tab and wiped on logout.
// Hydrated from storage so a mid-capture reload reopens the capture modal.
let activeCaptureRequest: FaceCaptureRequest | null =
  readSessionJson<FaceCaptureRequest>(CAPTURE_REQ_STORAGE_KEY);
const captureResults = new Map<FaceCapturePurposeKey, FaceCaptureResultPayload>();
const routeDrafts = new Map<string, unknown>();

function writeSessionJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota/privacy storage errors — in-memory store still holds the data
  }
}

function readSessionJson<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function removeSessionKey(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

const requestListeners = new Set<() => void>();
const resultListeners = new Set<() => void>();

function notifyListeners(listeners: Set<() => void>): void {
  for (const listener of listeners) {
    listener();
  }
}

export function setPendingFaceCaptureRequest(req: FaceCaptureRequest): void {
  activeCaptureRequest = req;
  writeSessionJson(CAPTURE_REQ_STORAGE_KEY, req);
  notifyListeners(requestListeners);
}

export function getActiveFaceCaptureRequest(): FaceCaptureRequest | null {
  return activeCaptureRequest;
}

export function subscribeFaceCaptureRequest(listener: () => void): () => void {
  requestListeners.add(listener);
  return () => {
    requestListeners.delete(listener);
  };
}

export function clearPendingFaceCaptureRequest(): void {
  activeCaptureRequest = null;
  removeSessionKey(CAPTURE_REQ_STORAGE_KEY);
  notifyListeners(requestListeners);
}

export function storeFaceCaptureResult(result: FaceCaptureResultPayload): void {
  captureResults.set(result.purpose, result);
  if (result.status !== 'auth_error') {
    writeSessionJson(`${CAPTURE_RES_STORAGE_PREFIX}${result.purpose}`, result);
  }
  notifyListeners(resultListeners);
}

export function consumeFaceCaptureResult(
  purpose: FaceCapturePurposeKey,
): FaceCaptureResultPayload | null {
  const memHit = captureResults.get(purpose) ?? null;
  if (memHit) {
    captureResults.delete(purpose);
    removeSessionKey(`${CAPTURE_RES_STORAGE_PREFIX}${purpose}`);
    return memHit;
  }
  const storageKey = `${CAPTURE_RES_STORAGE_PREFIX}${purpose}`;
  const stored = readSessionJson<FaceCaptureResultPayload>(storageKey);
  if (stored) {
    removeSessionKey(storageKey);
    return stored;
  }
  return null;
}

export function subscribeFaceCaptureResults(listener: () => void): () => void {
  resultListeners.add(listener);
  return () => {
    resultListeners.delete(listener);
  };
}

/**
 * Consumes capture results for the given purposes as they arrive and hands them
 * to the handler. Lets a mounted page react to captures without remounting.
 */
export function useConsumeFaceCaptureResults(
  purposes: FaceCapturePurposeKey[],
  onResult: (result: FaceCaptureResultPayload) => void,
): void {
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const purposeKey = purposes.join(',');
  useEffect(() => {
    const purposeList = purposeKey.split(',').filter(Boolean) as FaceCapturePurposeKey[];
    const check = () => {
      const hit = consumeAnyFaceCaptureResult(purposeList);
      if (hit) onResultRef.current(hit);
    };
    check();
    return subscribeFaceCaptureResults(check);
  }, [purposeKey]);
}

export function consumeAnyFaceCaptureResult(
  purposes: FaceCapturePurposeKey[],
): FaceCaptureResultPayload | null {
  for (const purpose of purposes) {
    const hit = consumeFaceCaptureResult(purpose);
    if (hit) return hit;
  }
  return null;
}

export function saveRouteDraft<T>(draftKey: string, payload: T): void {
  routeDrafts.set(draftKey, payload);
  writeSessionJson(`${ROUTE_DRAFT_STORAGE_PREFIX}${draftKey}`, payload);
}

export function peekRouteDraft<T>(draftKey: string): T | null {
  if (routeDrafts.has(draftKey)) {
    return routeDrafts.get(draftKey) as T;
  }
  const restored = readSessionJson<T>(`${ROUTE_DRAFT_STORAGE_PREFIX}${draftKey}`);
  if (restored !== null) {
    routeDrafts.set(draftKey, restored);
  }
  return restored;
}

export function clearRouteDraft(draftKey: string): void {
  routeDrafts.delete(draftKey);
  removeSessionKey(`${ROUTE_DRAFT_STORAGE_PREFIX}${draftKey}`);
}

export function consumeRouteDraft<T>(draftKey: string): T | null {
  const val = peekRouteDraft<T>(draftKey);
  if (val !== null) {
    clearRouteDraft(draftKey);
  }
  return val;
}

export function clearAllFaceCaptureBridgeState(): void {
  activeCaptureRequest = null;
  captureResults.clear();
  routeDrafts.clear();
  if (typeof window !== 'undefined') {
    try {
      for (const key of Object.keys(window.sessionStorage)) {
        if (
          key === CAPTURE_REQ_STORAGE_KEY ||
          key.startsWith('huduma_face_capture_') ||
          key.startsWith(ROUTE_DRAFT_STORAGE_PREFIX)
        ) {
          window.sessionStorage.removeItem(key);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
}
