import { addCsrfHeaders } from '@/lib/client/csrf';
import { isDesktopHost } from '@/features/desktop-host/lib/host';

const SERVICE_WORKER_PATH = '/sw.js';
const SUBSCRIPTION_ENDPOINT = '/api/web-push';
const BASE64_GROUP_CHARS = 4;
const CLAIMED_BY_ANOTHER_ACCOUNT_STATUS = 403;
const SERVER_ANSWER_LIMIT_MS = 10_000;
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

async function readPushKey(signal?: AbortSignal): Promise<PushKey> {
  try {
    const response = await fetch(SUBSCRIPTION_ENDPOINT, signal ? { signal } : undefined);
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

async function storeSubscription(
  subscription: PushSubscription,
  signal?: AbortSignal,
): Promise<StoreOutcome> {
  try {
    const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
    signal?.throwIfAborted();
    const response = await fetch(SUBSCRIPTION_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify(subscription.toJSON()),
      ...(signal ? { signal } : {}),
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
  signal?: AbortSignal,
): Promise<boolean> {
  const held = await registration.pushManager.getSubscription();
  signal?.throwIfAborted();
  const outcome = await storeSubscription(
    held ?? (await subscribe(registration, publicKey)),
    signal,
  );
  if (outcome === 'stored') return true;
  if (outcome === 'failed' || !held) return false;

  await held.unsubscribe();
  signal?.throwIfAborted();
  return (await storeSubscription(await subscribe(registration, publicKey), signal)) === 'stored';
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

async function subscribeThisBrowser(signal?: AbortSignal): Promise<WebPushEnableResult> {
  markDisabled(false);

  const [registration, key] = await Promise.all([
    registerNotificationWorker(),
    readPushKey(signal),
  ]);
  if (key.kind !== 'key') return key.kind;
  if (!registration) return 'unavailable';

  try {
    return (await registerSubscription(registration, key.publicKey, signal)) ? 'enabled' : 'failed';
  } catch {
    return 'unavailable';
  }
}

/** Whether this browser takes notifications for the account that is signed in. */
export async function holdsWebPushSubscription(): Promise<boolean> {
  const registration = await readNotificationWorker();
  return ((await registration?.pushManager.getSubscription()) ?? null) !== null;
}

/**
 * Puts back what `disableWebPush` took away. It asks nothing: the permission was given before. False
 * when it can work on another try.
 */
export async function resumeWebPush(signal?: AbortSignal): Promise<boolean> {
  if (readNotificationPermission() !== 'granted') return true;
  return (await subscribeThisBrowser(signal)) !== 'failed' && signal?.aborted !== true;
}

async function removeOnServer(endpoint: string, limitMs: number): Promise<boolean> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unanswered = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(false);
    }, limitMs);
  });
  const answered = (async () => {
    const response = await fetch(SUBSCRIPTION_ENDPOINT, {
      method: 'DELETE',
      headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ endpoint }),
      signal: controller.signal,
    });
    return response.ok;
  })().catch(() => false);
  try {
    return await Promise.race([answered, unanswered]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The endpoint belongs to the browser profile, not to the session, so it is dropped whatever our
 * server says and without waiting for it: a kept one delivers the signed-out account's
 * notifications to whoever signs in next, and the page may be gone before the server answers. A row
 * left behind is pruned on its first failed delivery.
 */
export async function disableWebPush(serverLimitMs = SERVER_ANSWER_LIMIT_MS): Promise<boolean> {
  const registration = await readNotificationWorker();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return isWebPushSupported();
  markDisabled(true);

  const [removedOnServer, dropped] = await Promise.all([
    removeOnServer(subscription.endpoint, serverLimitMs),
    subscription.unsubscribe().then(
      () => true,
      () => false,
    ),
  ]);
  return dropped && removedOnServer;
}
