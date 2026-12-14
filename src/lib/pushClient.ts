import {api} from './api.ts';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function keysMatch(
  existingKey: ArrayBuffer | null | undefined,
  expectedBytes: Uint8Array<ArrayBuffer>,
): boolean {
  if (!existingKey) return false;
  const existingBytes = new Uint8Array(existingKey);
  if (existingBytes.length !== expectedBytes.length) return false;
  for (let i = 0; i < existingBytes.length; i++) {
    if (existingBytes[i] !== expectedBytes[i]) return false;
  }
  return true;
}

export function getWebPushSupportState(): {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  inIframe: boolean;
  reason?: string;
} {
  if (typeof window === 'undefined') {
    return {supported: false, permission: 'unsupported', inIframe: false};
  }
  const inIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  if (!window.isSecureContext) {
    return {
      supported: false,
      permission: 'unsupported',
      inIframe,
      reason: 'Web Push requires HTTPS or localhost.',
    };
  }

  if (
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return {
      supported: false,
      permission: 'unsupported',
      inIframe,
      reason: 'Web Push notifications are not supported in this browser.',
    };
  }

  return {
    supported: true,
    permission: Notification.permission,
    inIframe,
  };
}

async function getReadyServiceWorkerRegistration(
  timeoutMs = 8000,
): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Service workers are not supported in this browser.');
  }

  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing?.active) {
    return existing;
  }

  let timer: number | undefined;
  try {
    const ready = await Promise.race<ServiceWorkerRegistration>([
      navigator.serviceWorker.ready,
      new Promise<ServiceWorkerRegistration>((_, reject) => {
        timer = window.setTimeout(() => {
          reject(
            new Error(
              'Notification service worker is still starting up. Reload the page and try again.',
            ),
          );
        }, timeoutMs);
      }),
    ]);
    return ready;
  } finally {
    if (timer !== undefined) {
      window.clearTimeout(timer);
    }
  }
}

export async function isPushSubscribed(): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  try {
    const reg = await getReadyServiceWorkerRegistration(3000);
    const sub = await reg.pushManager.getSubscription();
    return Boolean(sub);
  } catch {
    return false;
  }
}

async function ensureSubscribedWithServerKey(
  reg: ServiceWorkerRegistration,
): Promise<PushSubscription> {
  const {publicKey} = await api.getVapidPublicKey();
  const expectedKeyBytes = urlBase64ToUint8Array(publicKey);

  let sub = await reg.pushManager.getSubscription();
  if (sub && !keysMatch(sub.options?.applicationServerKey, expectedKeyBytes)) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }

  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: expectedKeyBytes,
    });
  }

  await api.subscribePush(sub.toJSON());
  return sub;
}

export async function subscribeToWebPush(): Promise<boolean> {
  const support = getWebPushSupportState();
  if (!support.supported) {
    throw new Error(
      support.reason || 'Web Push notifications are not supported in this browser.',
    );
  }

  if (Notification.permission === 'denied') {
    throw new Error(
      support.inIframe
        ? 'Notifications are blocked or restricted in this embedded view. Open the app in its own browser tab and allow notifications in site settings.'
        : 'Browser notifications are blocked for this site. Allow notifications in your browser site settings and try again.',
    );
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (permission !== 'granted') {
    throw new Error(
      support.inIframe && permission === 'denied'
        ? 'Notifications could not be enabled inside this embedded frame. Open the app in a new browser tab to enable Web Push.'
        : 'Notification permission was declined.',
    );
  }

  const reg = await getReadyServiceWorkerRegistration(10_000);
  await ensureSubscribedWithServerKey(reg);
  return true;
}

export async function syncWebPushSubscriptionIfPermitted(): Promise<boolean> {
  const support = getWebPushSupportState();
  if (!support.supported || Notification.permission !== 'granted') {
    return false;
  }
  const reg = await getReadyServiceWorkerRegistration(5000);
  await ensureSubscribedWithServerKey(reg);
  return true;
}

export async function unsubscribeFromWebPush(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return;
  }
  try {
    const reg = await getReadyServiceWorkerRegistration(4000);
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await api.unsubscribePush(sub.endpoint).catch(() => {});
      await sub.unsubscribe();
    }
  } catch {
    // Ignore errors when unsubscribing a stale/inactive service worker
  }
}
