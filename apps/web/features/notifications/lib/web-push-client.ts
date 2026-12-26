import { addCsrfHeaders } from '@/lib/client/csrf';
import { isDesktopHost } from '@/features/desktop-host/lib/host';

const SERVICE_WORKER_PATH = '/sw.js';
const SUBSCRIPTION_ENDPOINT = '/api/web-push';
const BASE64_GROUP_CHARS = 4;
const CLAIMED_BY_ANOTHER_ACCOUNT_STATUS = 403;
const DISABLED_STORAGE_KEY = 'agi.web-push.disabled';

function markDisabled(disabled: boolean): void {
  try {
    if (disabled) window.localStorage.setItem(DISABLED_STORAGE_KEY, 'true');
    else window.localStorage.removeItem(DISABLED_STORAGE_KEY);
  } catch {
    // Blocked storage only loses the memory that the user turned this browser off.
  }
}

function wasDisabled(): boolean {
  try {
    return window.localStorage.getItem(DISABLED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * `denied` and `dismissed` are the person's answer, `unavailable` is the browser's,
 * `not_offered` a server without push keys and `failed` a server that did not answer.
 */
export type WebPushEnableResult =
  'enabled' | 'denied' | 'dismissed' | 'unavailable' | 'not_offered' | 'failed';

/**
 * False in the desktop shell: it exposes the Push API with no push service
 * behind it, so a subscription there always fails. The shell notifies through
 * the operating system instead.
 */
export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    !isDesktopHost() &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    typeof window.Notification !== 'undefined'
  );
}

export function readNotificationPermission(): NotificationPermission | null {
  return isWebPushSupported() ? Notification.permission : null;
}

export function readBrowserNotificationPermission(): NotificationPermission | null {
  return typeof window !== 'undefined' && typeof window.Notification !== 'undefined'
    ? Notification.permission
    : null;
}

export async function readNotificationWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!isWebPushSupported()) return null;
  try {
    return (await navigator.serviceWorker.getRegistration(SERVICE_WORKER_PATH)) ?? null;
  } catch {
    return null;
  }
}

export async function registerNotificationWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!isWebPushSupported()) return null;
  try {
    await navigator.serviceWorker.register(SERVICE_WORKER_PATH);
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

type PushKey = { kind: 'key'; publicKey: string } | { kind: 'not_offered' } | { kind: 'failed' };

async function readPushKey(): Promise<PushKey> {
  try {
    const response = await fetch(SUBSCRIPTION_ENDPOINT);
    if (!response.ok) return { kind: 'failed' };
    const { publicKey } = (await response.json()) as { publicKey?: unknown };
    return typeof publicKey === 'string' && publicKey.length > 0
      ? { kind: 'key', publicKey }
      : { kind: 'not_offered' };
  } catch {
    return { kind: 'failed' };
  }
}

/** Null whenever the server has no VAPID key pair, which is how a deployment without one stays silent instead of offering something it cannot deliver. */
export async function fetchVapidPublicKey(): Promise<string | null> {
  const read = await readPushKey();
  return read.kind === 'key' ? read.publicKey : null;
}

function decodeVapidKey(value: string): Uint8Array<ArrayBuffer> {
  const padding = (BASE64_GROUP_CHARS - (value.length % BASE64_GROUP_CHARS)) % BASE64_GROUP_CHARS;
  const binary = atob(
    value
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(value.length + padding, '='),
  );
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

type StoreOutcome = 'stored' | 'claimed' | 'failed';

async function storeSubscription(subscription: PushSubscription): Promise<StoreOutcome> {
  try {
    const response = await fetch(SUBSCRIPTION_ENDPOINT, {
      method: 'POST',
      headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(subscription.toJSON()),
    });
    if (response.ok) return 'stored';
    return response.status === CLAIMED_BY_ANOTHER_ACCOUNT_STATUS ? 'claimed' : 'failed';
  } catch {
    return 'failed';
  }
}

function subscribe(
  registration: ServiceWorkerRegistration,
  publicKey: string,
): Promise<PushSubscription> {
  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: decodeVapidKey(publicKey),
  });
}

/**
 * A push service hands out one endpoint per browser profile, so after a second
 * account signs in here the browser still holds the first account's
 * registration. The server refuses to move a registration between accounts, so
 * the held one is dropped and a fresh endpoint is taken out for this account.
 * without that, the second person to use a shared browser could never turn
 * notifications on at all.
 */
async function registerSubscription(
  registration: ServiceWorkerRegistration,
  publicKey: string,
): Promise<boolean> {
  const held = await registration.pushManager.getSubscription();
  const outcome = await storeSubscription(held ?? (await subscribe(registration, publicKey)));
  if (outcome === 'stored') return true;
  if (outcome === 'failed' || !held) return false;

  await held.unsubscribe();
  return (await storeSubscription(await subscribe(registration, publicKey))) === 'stored';
}

/**
 * Re-registers a subscription the browser already holds.
 *
 * Delivery prunes an endpoint the push service reports as gone, and a browser
 * that still holds that subscription would otherwise never be heard from again.
 */
export async function syncExistingSubscription(): Promise<void> {
  const publicKey = await fetchVapidPublicKey();
  if (!publicKey) return;

  const registration = await registerNotificationWorker();
  if (!registration) return;
  if (!(await registration.pushManager.getSubscription())) return;
  if (wasDisabled()) return;

  try {
    await registerSubscription(registration, publicKey);
  } catch {
    // A browser that refuses to re-subscribe keeps whatever it already had.
  }
}

/** Must be called from a user gesture: it is what raises the browser permission prompt. */
export async function enableWebPush(): Promise<WebPushEnableResult> {
  if (!isWebPushSupported()) return 'unavailable';

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'dismissed';
  return subscribeThisBrowser();
}

async function subscribeThisBrowser(): Promise<WebPushEnableResult> {
  markDisabled(false);

  const [registration, key] = await Promise.all([registerNotificationWorker(), readPushKey()]);
  if (key.kind !== 'key') return key.kind;
  if (!registration) return 'unavailable';

  try {
    return (await registerSubscription(registration, key.publicKey)) ? 'enabled' : 'failed';
  } catch {
    return 'unavailable';
  }
}

/** Whether this browser takes notifications for the account that is signed in. */
export async function holdsWebPushSubscription(): Promise<boolean> {
  const registration = await readNotificationWorker();
  return ((await registration?.pushManager.getSubscription()) ?? null) !== null;
}

/** Puts back what `disableWebPush` took away. It asks nothing: the permission was given before. */
export async function resumeWebPush(): Promise<void> {
  if (readNotificationPermission() === 'granted') await subscribeThisBrowser();
}

export async function disableWebPush(): Promise<boolean> {
  if (!isWebPushSupported()) return false;
  const registration = await registerNotificationWorker();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return true;
  markDisabled(true);

  let removedOnServer = false;
  try {
    const response = await fetch(SUBSCRIPTION_ENDPOINT, {
      method: 'DELETE',
      headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
    removedOnServer = response.ok;
  } catch {
    removedOnServer = false;
  }

  // The endpoint belongs to the browser profile, not to the session, so it is
  // dropped whatever the server said: a kept one delivers the signed-out
  // account's notifications to whoever signs in next. A row left behind is
  // pruned on its first failed delivery.
  try {
    await subscription.unsubscribe();
  } catch {
    return false;
  }
  return removedOnServer;
}
