import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hostBridgeStub } from '@/test/host-bridge-stub';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), addCsrfHeaders: vi.fn() }));

vi.mock('@/lib/client/csrf', () => ({ addCsrfHeaders: mocks.addCsrfHeaders }));

const {
  disableWebPush,
  enableWebPush,
  fetchVapidPublicKey,
  isWebPushSupported,
  readNotificationWorker,
  readBrowserNotificationPermission,
  syncExistingSubscription,
} = await import('../web-push-client');

const ENDPOINT = 'https://push.example.test/push/abc';
const NEXT_ENDPOINT = 'https://push.example.test/push/xyz';
const PUBLIC_KEY =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';

function subscription(overrides: Partial<PushSubscription> = {}) {
  return {
    endpoint: ENDPOINT,
    toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'p', auth: 'a' } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
    ...overrides,
  } as unknown as PushSubscription;
}

function installBrowser(options: {
  permission?: NotificationPermission;
  existing?: PushSubscription | null;
  subscribe?: ReturnType<typeof vi.fn>;
}) {
  const pushManager = {
    getSubscription: vi.fn().mockResolvedValue(options.existing ?? null),
    subscribe: options.subscribe ?? vi.fn().mockResolvedValue(subscription()),
  };
  const registration = { pushManager } as unknown as ServiceWorkerRegistration;

  vi.stubGlobal('navigator', {
    serviceWorker: {
      register: vi.fn().mockResolvedValue(registration),
      getRegistration: vi.fn().mockResolvedValue(registration),
      ready: Promise.resolve(registration),
    },
  });
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', {
    permission: options.permission ?? 'default',
    requestPermission: vi.fn().mockResolvedValue(options.permission ?? 'granted'),
  });
  return pushManager;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  mocks.addCsrfHeaders.mockImplementation(async (headers: Record<string, string>) => ({
    ...headers,
    'x-csrf-token': 'token',
  }));
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ publicKey: PUBLIC_KEY }) });
  vi.stubGlobal('fetch', mocks.fetch);
});

describe('support detection', () => {
  it('reads existing notification registration without permission, subscription or service changes', async () => {
    const push = installBrowser({ permission: 'granted' });
    expect(await readNotificationWorker()).not.toBeNull();
    expect(navigator.serviceWorker.getRegistration).toHaveBeenCalledWith('/sw.js');
    expect(navigator.serviceWorker.register).not.toHaveBeenCalled();
    expect(Notification.requestPermission).not.toHaveBeenCalled();
    expect(push.subscribe).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('distinguishes local popup permission from push capability', () => {
    installBrowser({ permission: 'granted' });
    vi.stubGlobal('navigator', {});
    expect(isWebPushSupported()).toBe(false);
    expect(readBrowserNotificationPermission()).toBe('granted');
  });
  it('reports no support when the browser has no PushManager', () => {
    vi.stubGlobal('navigator', {});
    expect(isWebPushSupported()).toBe(false);
  });

  it('reports support only when worker, push and notification APIs are all present', () => {
    installBrowser({});
    expect(isWebPushSupported()).toBe(true);
  });

  it('reports no support in the desktop shell, whose Push API has no push service behind it', () => {
    installBrowser({});
    window.agiHost = hostBridgeStub();
    try {
      expect(isWebPushSupported()).toBe(false);
    } finally {
      delete window.agiHost;
    }
  });
});

describe('server configuration', () => {
  it('returns null when the deployment publishes no key', async () => {
    mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ publicKey: null }) });
    await expect(fetchVapidPublicKey()).resolves.toBeNull();
  });

  it('returns null instead of throwing when the endpoint is unreachable', async () => {
    mocks.fetch.mockRejectedValue(new Error('offline'));
    await expect(fetchVapidPublicKey()).resolves.toBeNull();
  });
});

describe('enableWebPush', () => {
  it('asks for permission, subscribes with the server key, and registers the result', async () => {
    const pushManager = installBrowser({ permission: 'granted' });

    await expect(enableWebPush()).resolves.toBe('enabled');

    const key = pushManager.subscribe.mock.calls[0]![0].applicationServerKey as Uint8Array;
    expect(key).toBeInstanceOf(Uint8Array);
    expect(key.length).toBe(65);
    expect(pushManager.subscribe.mock.calls[0]![0].userVisibleOnly).toBe(true);

    const post = mocks.fetch.mock.calls.find((call) => call[1]?.method === 'POST')!;
    expect(post[0]).toBe('/api/web-push');
    expect(JSON.parse(post[1].body)).toEqual({
      endpoint: ENDPOINT,
      keys: { p256dh: 'p', auth: 'a' },
    });
    expect(post[1].headers['x-csrf-token']).toBe('token');
  });

  it('does not subscribe when the user denies the prompt', async () => {
    const pushManager = installBrowser({ permission: 'denied' });

    await expect(enableWebPush()).resolves.toBe('denied');
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });

  it('tells a closed question from a refusal', async () => {
    installBrowser({ permission: 'default' });
    await expect(enableWebPush()).resolves.toBe('dismissed');
  });

  it('tells a server without push keys from one that did not answer', async () => {
    installBrowser({ permission: 'granted' });
    mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ publicKey: null }) });
    await expect(enableWebPush()).resolves.toBe('not_offered');
    mocks.fetch.mockResolvedValue({ ok: false, status: 503 });
    await expect(enableWebPush()).resolves.toBe('failed');
    mocks.fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(enableWebPush()).resolves.toBe('failed');
  });

  it('reuses a subscription the browser already holds', async () => {
    const pushManager = installBrowser({ permission: 'granted', existing: subscription() });

    await expect(enableWebPush()).resolves.toBe('enabled');
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });

  it('takes out a fresh endpoint when the held one belongs to the previous account', async () => {
    const stale = subscription();
    const pushManager = installBrowser({ permission: 'granted', existing: stale });
    let posts = 0;
    mocks.fetch.mockImplementation(async (_url: string, init?: { method?: string }) => {
      if (init?.method !== 'POST')
        return { ok: true, json: async () => ({ publicKey: PUBLIC_KEY }) };
      posts += 1;
      return posts === 1 ? { ok: false, status: 403 } : { ok: true, status: 200 };
    });

    await expect(enableWebPush()).resolves.toBe('enabled');
    expect(stale.unsubscribe).toHaveBeenCalled();
    expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
    expect(posts).toBe(2);
  });

  it('does not retry a refusal that is not a claimed endpoint', async () => {
    const stale = subscription();
    const pushManager = installBrowser({ permission: 'granted', existing: stale });
    mocks.fetch.mockImplementation(async (_url: string, init?: { method?: string }) =>
      init?.method === 'POST'
        ? { ok: false, status: 500 }
        : { ok: true, json: async () => ({ publicKey: PUBLIC_KEY }) },
    );

    await expect(enableWebPush()).resolves.toBe('failed');
    expect(stale.unsubscribe).not.toHaveBeenCalled();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });
});

describe('syncExistingSubscription', () => {
  it('re-registers a live subscription so a pruned row comes back', async () => {
    installBrowser({ permission: 'granted', existing: subscription() });

    await syncExistingSubscription();

    expect(mocks.fetch.mock.calls.some((call) => call[1]?.method === 'POST')).toBe(true);
  });

  it('does not re-register a subscription the user turned off but the browser could not drop', async () => {
    const live = subscription({
      unsubscribe: vi.fn().mockRejectedValue(new Error('refused')),
    } as Partial<PushSubscription>);
    installBrowser({ permission: 'granted', existing: live });

    await expect(disableWebPush()).resolves.toBe(false);
    mocks.fetch.mockClear();
    await syncExistingSubscription();

    expect(mocks.fetch.mock.calls.some((call) => call[1]?.method === 'POST')).toBe(false);
  });

  it('resumes re-registering once the user turns notifications back on', async () => {
    const live = subscription({
      unsubscribe: vi.fn().mockRejectedValue(new Error('refused')),
    } as Partial<PushSubscription>);
    installBrowser({ permission: 'granted', existing: live });
    await disableWebPush();

    await expect(enableWebPush()).resolves.toBe('enabled');
    mocks.fetch.mockClear();
    await syncExistingSubscription();

    expect(mocks.fetch.mock.calls.some((call) => call[1]?.method === 'POST')).toBe(true);
  });

  it('registers no worker when the deployment publishes no VAPID key', async () => {
    installBrowser({ permission: 'granted', existing: subscription() });
    mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({}) });

    await syncExistingSubscription();

    expect(navigator.serviceWorker.register).not.toHaveBeenCalled();
  });

  it('posts nothing when the browser holds no subscription', async () => {
    installBrowser({ permission: 'default' });

    await syncExistingSubscription();

    expect(mocks.fetch.mock.calls.some((call) => call[1]?.method === 'POST')).toBe(false);
  });
});

describe('disableWebPush', () => {
  it('tells the server before unsubscribing locally', async () => {
    const live = subscription();
    installBrowser({ permission: 'granted', existing: live });

    await expect(disableWebPush()).resolves.toBe(true);

    const remove = mocks.fetch.mock.calls.find((call) => call[1]?.method === 'DELETE')!;
    expect(JSON.parse(remove[1].body)).toEqual({ endpoint: ENDPOINT });
    expect(live.unsubscribe).toHaveBeenCalled();
  });

  it('drops the browser endpoint even when the removal call throws', async () => {
    const live = subscription();
    installBrowser({ permission: 'granted', existing: live });
    mocks.fetch.mockImplementation(async (_url: string, init?: { method?: string }) => {
      if (init?.method === 'DELETE') throw new Error('offline');
      return { ok: true, json: async () => ({ publicKey: PUBLIC_KEY }) };
    });

    await expect(disableWebPush()).resolves.toBe(false);
    expect(live.unsubscribe).toHaveBeenCalled();
  });

  it('drops the browser endpoint even when the server refuses the removal', async () => {
    const live = subscription();
    installBrowser({ permission: 'granted', existing: live });
    mocks.fetch.mockImplementation(async (_url: string, init?: { method?: string }) =>
      init?.method === 'DELETE'
        ? { ok: false, status: 500 }
        : { ok: true, json: async () => ({ publicKey: PUBLIC_KEY }) },
    );

    await expect(disableWebPush()).resolves.toBe(false);
    expect(live.unsubscribe).toHaveBeenCalled();
  });

  it('never hands the signed out endpoint to the next account on this browser', async () => {
    const previous = subscription();
    const fresh = subscription({
      endpoint: NEXT_ENDPOINT,
      toJSON: () => ({ endpoint: NEXT_ENDPOINT, keys: { p256dh: 'p', auth: 'a' } }),
    } as Partial<PushSubscription>);
    let held: PushSubscription | null = previous;
    (previous.unsubscribe as unknown as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      held = null;
      return true;
    });
    const pushManager = installBrowser({
      permission: 'granted',
      existing: previous,
      subscribe: vi.fn().mockResolvedValue(fresh),
    });
    pushManager.getSubscription.mockImplementation(async () => held);
    mocks.fetch.mockImplementation(async (_url: string, init?: { method?: string }) => {
      if (init?.method === 'DELETE') throw new Error('offline');
      return { ok: true, status: 200, json: async () => ({ publicKey: PUBLIC_KEY }) };
    });

    await disableWebPush();
    await expect(enableWebPush()).resolves.toBe('enabled');

    const posted = mocks.fetch.mock.calls
      .filter((call) => call[1]?.method === 'POST')
      .map((call) => JSON.parse(call[1].body).endpoint);
    expect(posted).toEqual([NEXT_ENDPOINT]);
  });
});
