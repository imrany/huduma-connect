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
  | 'login_unlock'
  | 'login_recovery'
  | 'login_device_challenge';

export interface FaceCaptureContextMeta {
  identifier?: string;
  acceptedTerms?: boolean;
  challengeToken?: string;
  channelSlug?: string;
  userId?: number;
  verificationId?: number;
  enrollIfMissing?: boolean;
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
      purpose: 'login_face' | 'login_device_challenge';
      status: 'signed_in';
      token: string;
      user: UserProfile;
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
      purpose: 'login_face' | 'login_device_challenge';
      status: 'auth_error';
      error: unknown;
      identifierHint: string;
    };

// Pure in-memory stores: never persisted to localStorage or sessionStorage so sensitive
// biometric images, credentials, or verification drafts stay strictly in active RAM.
let activeCaptureRequest: FaceCaptureRequest | null = null;
const captureResults = new Map<FaceCapturePurposeKey, FaceCaptureResultPayload>();
const routeDrafts = new Map<string, unknown>();

export function setPendingFaceCaptureRequest(req: FaceCaptureRequest): void {
  activeCaptureRequest = req;
}

export function getPendingFaceCaptureRequest(): FaceCaptureRequest | null {
  return activeCaptureRequest;
}

export function clearPendingFaceCaptureRequest(): void {
  activeCaptureRequest = null;
}

export function storeFaceCaptureResult(result: FaceCaptureResultPayload): void {
  captureResults.set(result.purpose, result);
}

export function consumeFaceCaptureResult(
  purpose: FaceCapturePurposeKey,
): FaceCaptureResultPayload | null {
  const hit = captureResults.get(purpose) ?? null;
  if (hit) {
    captureResults.delete(purpose);
  }
  return hit;
}

export function consumeAnyFaceCaptureResult(
  purposes: FaceCapturePurposeKey[],
): FaceCaptureResultPayload | null {
  for (const purpose of purposes) {
    const hit = captureResults.get(purpose);
    if (hit) {
      captureResults.delete(purpose);
      return hit;
    }
  }
  return null;
}

export function saveRouteDraft<T>(draftKey: string, payload: T): void {
  routeDrafts.set(draftKey, payload);
}

export function consumeRouteDraft<T>(draftKey: string): T | null {
  if (!routeDrafts.has(draftKey)) return null;
  const val = routeDrafts.get(draftKey) as T;
  routeDrafts.delete(draftKey);
  return val;
}
