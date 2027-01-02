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

  const hasPushApis =
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    'ServiceWorkerRegistration' in window &&
    'showNotification' in ServiceWorkerRegistration.prototype &&
    typeof Notification.requestPermission === 'function';

  if (!hasPushApis) {
    const isIos =
      typeof navigator !== 'undefined' &&
      /iphone|ipad|ipod/i.test(navigator.userAgent || '');
    const isStandalone =
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches) ||
      Boolean((navigator as {standalone?: boolean}).standalone);

    return {
      supported: false,
      permission: 'unsupported',
      inIframe,
      reason:
        isIos && !isStandalone
          ? 'On iPhone and iPad, install Huduma Guide to your Home Screen to enable Web Push notifications.'
          : 'Web Push notifications are not supported in this browser.',
    };
  }

  return {
    supported: true,
    permission: Notification.permission,
    inIframe,
  };
}

let pendingSwReadyPromise: Promise<ServiceWorkerRegistration> | null = null;

async function findExistingRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  const rootReg = await navigator.serviceWorker.getRegistration('/');
  if (rootReg) return rootReg;
  const all = await navigator.serviceWorker.getRegistrations();
  return all.find((reg) => Boolean(reg.active)) || all[0];
}

function waitForRegistrationActive(
  reg: ServiceWorkerRegistration,
  timeoutMs: number,
): Promise<ServiceWorkerRegistration> {
  if (reg.active) {
    return Promise.resolve(reg);
  }

  return new Promise<ServiceWorkerRegistration>((resolve, reject) => {
    let settled = false;
    const cleanups: Array<() => void> = [];

    const finish = (err?: Error, resolvedReg?: ServiceWorkerRegistration) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      for (const cleanup of cleanups) {
        try {
          cleanup();
        } catch {
          // ignore cleanup errors
        }
      }
      if (err) reject(err);
      else if (resolvedReg) resolve(resolvedReg);
    };

    const timer = window.setTimeout(() => {
      if (reg.active) {
        finish(undefined, reg);
        return;
      }
      finish(
        new Error(
          'Notification service worker is still starting up. Wait a moment and try again.',
        ),
      );
    }, timeoutMs);

    const watchWorker = (worker: ServiceWorker | null) => {
      if (!worker) return;
      if (worker.state === 'activated' || reg.active) {
        finish(undefined, reg);
        return;
      }
      if (worker.state === 'redundant' && !reg.active) {
        finish(new Error('REDUNDANT_SW'));
        return;
      }
      const onStateChange = () => {
        if (reg.active || worker.state === 'activated') {
          finish(undefined, reg);
        } else if (worker.state === 'redundant' && !reg.active) {
          finish(new Error('REDUNDANT_SW'));
        }
      };
      worker.addEventListener('statechange', onStateChange);
      cleanups.push(() => worker.removeEventListener('statechange', onStateChange));
    };

    if (reg.waiting) {
      try {
        reg.waiting.postMessage({type: 'SKIP_WAITING'});
      } catch {
        // ignore postMessage errors on waiting worker
      }
    }

    watchWorker(reg.waiting || reg.installing);

    const onUpdateFound = () => {
      watchWorker(reg.installing);
    };
    reg.addEventListener('updatefound', onUpdateFound);
    cleanups.push(() => reg.removeEventListener('updatefound', onUpdateFound));

    const onControllerChange = () => {
      if (reg.active) {
        finish(undefined, reg);
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    cleanups.push(() =>
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange),
    );

    void navigator.serviceWorker.ready
      .then((readyReg) => {
        if (readyReg.active) {
          finish(undefined, readyReg);
        }
      })
      .catch(() => {
        // Handled by worker statechange / timeout
      });
  });
}

async function resolveReadyServiceWorkerRegistration(
  timeoutMs: number,
  allowRegister: boolean,
): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Service workers are not supported in this browser.');
  }

  const existing = await findExistingRegistration();
  if (existing?.active) {
    return existing;
  }

  if (existing && (existing.installing || existing.waiting)) {
    try {
      const waitBudget = allowRegister ? Math.min(3500, timeoutMs) : timeoutMs;
      return await waitForRegistrationActive(existing, waitBudget);
    } catch (err) {
      if (!allowRegister) {
        throw err;
      }
      // Fall through to explicit classic /sw.js registration if existing registration stalled or became redundant
    }
  }

  if (!allowRegister) {
    throw new Error(
      'Notification service worker is still starting up. Reload the page and try again.',
    );
  }

  const support = getWebPushSupportState();
  let registered: ServiceWorkerRegistration;
  try {
    registered = await navigator.serviceWorker.register('/sw.js', {scope: '/'});
  } catch (err) {
    if (support.inIframe) {
      throw new Error(
        'Push notifications could not start the service worker inside this embedded view. Open the app in its own browser tab and try again.',
      );
    }
    const detail = err instanceof Error ? err.message : '';
    throw new Error(
      detail
        ? `Could not start notification service worker (${detail}).`
        : 'Could not start the notification service worker in this browser.',
    );
  }

  try {
    return await waitForRegistrationActive(registered, timeoutMs);
  } catch (err) {
    if (err instanceof Error && err.message === 'REDUNDANT_SW') {
      throw new Error(
        'Notification service worker could not activate in this browser session. Reload the page and try again.',
      );
    }
    throw err;
  }
}

async function getReadyServiceWorkerRegistration(
  timeoutMs = 10_000,
  allowRegister = true,
): Promise<ServiceWorkerRegistration> {
  if (!allowRegister) {
    return resolveReadyServiceWorkerRegistration(timeoutMs, false);
  }
  if (!pendingSwReadyPromise) {
    pendingSwReadyPromise = resolveReadyServiceWorkerRegistration(timeoutMs, true).finally(() => {
      pendingSwReadyPromise = null;
    });
  }
  return pendingSwReadyPromise;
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
    const reg = await getReadyServiceWorkerRegistration(4000, true);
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
    const reg = await getReadyServiceWorkerRegistration(4000, false);
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await api.unsubscribePush(sub.endpoint).catch(() => {});
      await sub.unsubscribe();
    }
  } catch {
    // Ignore errors when unsubscribing a stale/inactive service worker
  }
}
