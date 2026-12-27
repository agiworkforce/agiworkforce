import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Logging out against the real sign-in SDK, with only the network, the cookies and extension
 * storage faked: what the SDK reports after a failed request is the thing these cases rest on.
 */

const FIRST = { accountId: 'user_a', authIncarnation: 'sess_a' };
const NEXT = { accountId: 'user_b', authIncarnation: 'sess_b' };
const EXPIRY = Math.floor(Date.now() / 1000) + 3600;
const SERVICE = 'clerk.example.com';
const PROFILE = { firstName: 'Ada' };

type Owner = typeof FIRST;
type Answer = 'answers' | 'refuses' | 'hangs' | 'loses the reply';

const network = {
  online: true,
  service: 'answers' as Answer,
  site: 'answers' as Answer,
  signedIn: [] as Owner[],
  asked: [] as string[],
};
let local: Record<string, unknown>;
let messages: Array<Record<string, unknown>>;
let worker: () => unknown;

function sessionToken({ accountId, authIncarnation }: Owner): string {
  const claims = {
    sub: accountId,
    sid: authIncarnation,
    azp: 'chrome-extension://ext',
    exp: EXPIRY,
  };
  return `header.${btoa(JSON.stringify(claims))}.signature`;
}

function sessionJson({ accountId, authIncarnation }: Owner): Record<string, unknown> {
  const user = {
    object: 'user',
    id: accountId,
    email_addresses: [],
    phone_numbers: [],
    web3_wallets: [],
    external_accounts: [],
    enterprise_accounts: [],
    passkeys: [],
    organization_memberships: [],
    public_metadata: {},
    unsafe_metadata: {},
    created_at: 1,
    updated_at: 1,
  };
  return {
    object: 'session',
    id: authIncarnation,
    status: 'active',
    user,
    last_active_token: null,
    public_user_data: { user_id: accountId },
    expire_at: Date.now() + 1e9,
    abandon_at: Date.now() + 1e9,
    last_active_at: Date.now(),
    created_at: 1,
    updated_at: 1,
    factor_verification_age: [0, 0],
  };
}

function clientJson(): Record<string, unknown> {
  return {
    object: 'client',
    id: 'client_1',
    sessions: network.signedIn.map(sessionJson),
    sign_in: null,
    sign_up: null,
    last_active_session_id: network.signedIn[0]?.authIncarnation ?? null,
    created_at: 1,
    updated_at: 2,
  };
}

const ENVIRONMENT = {
  object: 'environment',
  auth_config: { single_session_mode: true },
  display_config: { instance_environment_type: 'production' },
  user_settings: {
    attributes: {},
    social: {},
    sign_in: {},
    sign_up: {},
    password_settings: {},
    actions: {},
    saml: {},
    enterprise_sso: {},
  },
  organization_settings: {},
  commerce_settings: {
    billing: {
      stripe_publishable_key: null,
      organization: { enabled: false, has_paid_plans: false },
      user: { enabled: false, has_paid_plans: false },
    },
  },
};

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

function end(sessionId: string): void {
  network.signedIn = network.signedIn.filter((owner) => owner.authIncarnation !== sessionId);
}

async function fakeFetch(input: URL | string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(String(input));
  const method = url.searchParams.get('_method') ?? init.method ?? 'GET';
  network.asked.push(`${method} ${url.hostname}${url.pathname}`);
  const atService = url.hostname === SERVICE;
  const answer = atService ? network.service : network.site;
  if (!network.online || answer === 'refuses') throw new TypeError('Failed to fetch');
  if (answer === 'hangs')
    return new Promise((_resolve, reject) =>
      init.signal?.addEventListener('abort', () => reject(init.signal!.reason)),
    );
  const sessionId = /sessions\/([^/]+)/u.exec(url.pathname)?.[1];
  if (!atService) {
    if (url.pathname === '/api/csrf') return json({ token: 'csrf' });
    if (method === 'DELETE') end(sessionId!);
    return json({});
  }
  if (url.pathname.endsWith('/remove')) {
    end(sessionId!);
    if (answer === 'loses the reply') {
      network.service = 'answers';
      throw new TypeError('Failed to fetch');
    }
  }
  if (url.pathname.endsWith('/environment')) return json(ENVIRONMENT);
  return json({ response: method === 'GET' ? clientJson() : null, client: clientJson() });
}

beforeEach(() => {
  vi.resetModules();
  Object.assign(network, {
    online: true,
    service: 'answers',
    site: 'answers',
    signedIn: [FIRST],
    asked: [],
  });
  local = { [`${SERVICE}|__clerk_client_jwt|v2`]: 'jwt', agi_autofill_profile: PROFILE };
  messages = [];
  worker = () => ({ success: true, token: sessionToken(FIRST), owner: FIRST });
  vi.stubEnv('CLERK_PUBLISHABLE_KEY', `pk_live_${btoa(`${SERVICE}$`)}`);
  vi.stubEnv('CLERK_SYNC_HOST', 'https://example.com');
  vi.stubEnv('VITE_AGI_WEB_API_BASE_URL', 'http://localhost:3000');
  vi.spyOn(window.navigator, 'onLine', 'get').mockImplementation(() => network.online);
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(
    'Mozilla/5.0 Chrome/140.0.0.0 Safari/537.36',
  );
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  // The platform's own timer does not follow the clock of the test.
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException('Timed out', 'TimeoutError')), ms);
    return controller.signal;
  });
  const area = {
    get: async (keys: string | string[]) =>
      Object.fromEntries([keys].flat().flatMap((key) => (key in local ? [[key, local[key]]] : []))),
    set: async (items: object) => void Object.assign(local, items),
    remove: async (keys: string | string[]) => {
      for (const key of [keys].flat()) delete local[key];
    },
  };
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'ext',
      getURL: (path: string) => `chrome-extension://ext/${path}`,
      getManifest: () => ({
        version: '1',
        permissions: ['storage', 'cookies'],
        background: {},
        host_permissions: [],
      }),
      sendMessage: async (message: Record<string, unknown>) => {
        messages.push(message);
        return message['type'] === 'GET_CLOUD_AUTH_TOKEN' ? worker() : { success: true };
      },
    },
    cookies: {
      get: async () => null,
      getAll: async () => [{ name: '__client_uat', value: '17', domain: 'example.com' }],
      onChanged: { addListener: () => undefined, removeListener: () => undefined },
    },
    storage: { local: area, session: area, sync: area },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const client = () => import('../src/features/cloud-bridge/freeTrialClient');
const told = (): unknown[] =>
  messages.filter(({ type }) => type !== 'GET_CLOUD_AUTH_TOKEN').map(({ type }) => type);

/** Settles the log out with the clock run forward, so no case waits for a real time limit. */
async function logOut(
  shown = FIRST,
): Promise<{ outcome: 'ended' | 'failed' | 'open'; reported?: unknown }> {
  const { signOutOfAccount } = await client();
  await import('@clerk/chrome-extension/client');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  let result: { outcome: 'ended' | 'failed' | 'open'; reported?: unknown } = { outcome: 'open' };
  void signOutOfAccount(shown).then(
    (reported) => (result = { outcome: 'ended', reported }),
    () => (result = { outcome: 'failed' }),
  );
  for (let ms = 0; ms < 60_000 && result.outcome === 'open'; ms += 500)
    await vi.advanceTimersByTimeAsync(500);
  return result;
}

/** First in the file: the SDK shares one client per process, and these start without any answer. */
describe('a sign-in the worker cannot read', () => {
  beforeEach(() => vi.stubGlobal('document', undefined));

  async function read(): Promise<string> {
    const { getFreshClerkAuthContext } = await import('../src/features/cloud-bridge/clerkAuth');
    await import('@clerk/chrome-extension/client');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let answer = 'open';
    void getFreshClerkAuthContext().then(
      (context) => (answer = context ? context.owner.accountId : 'nobody'),
      () => (answer = 'unreadable'),
    );
    for (let ms = 0; ms < 300_000 && answer === 'open'; ms += 500)
      await vi.advanceTimersByTimeAsync(500);
    vi.useRealTimers();
    return answer;
  }

  it('is not a log out when the worker started without a network, and is read again after', async () => {
    network.online = false;
    expect(await read()).toBe('unreadable');
    network.online = true;
    network.signedIn = [];
    expect(await read()).toBe('nobody');
  });

  it('is not a log out either when an earlier answer named nobody', async () => {
    network.online = false;
    expect(await read()).toBe('unreadable');
  });
});

describe('a log out ends the session it was asked to end, and only then clears', () => {
  it('ends exactly that session and tells the worker afterwards', async () => {
    network.signedIn = [FIRST, NEXT];
    network.site = 'refuses';
    expect((await logOut()).outcome).toBe('ended');
    expect(network.signedIn).toEqual([NEXT]);
    expect(told()).toEqual(['MANAGED_CLOUD_AUTH_CHANGED']);
  });

  it.each([
    ['there is no network', () => void (network.online = false)],
    [
      'neither service can be reached',
      () => Object.assign(network, { service: 'refuses', site: 'refuses' }),
    ],
    [
      'neither service ever answers',
      () => Object.assign(network, { service: 'hangs', site: 'hangs' }),
    ],
    ['the sign-in cannot be read', () => void (worker = () => ({ success: false, error: 'x' }))],
  ])('changes nothing and fails when %s', async (_case, arrange) => {
    arrange();
    expect((await logOut()).outcome).toBe('failed');
    expect(network.signedIn).toEqual([FIRST]);
    expect(told()).toEqual([]);
    expect(local['agi_autofill_profile']).toEqual(PROFILE);
  });

  it('does not take an earlier empty answer for the end of a session it cannot reach', async () => {
    network.signedIn = [];
    const { observeClerkAuth } = await import('../src/features/cloud-bridge/clerkAuth');
    await observeClerkAuth(() => undefined);
    network.signedIn = [FIRST];
    network.online = false;
    expect((await logOut()).outcome).toBe('failed');
    expect(told()).toEqual([]);
  });

  it('counts as done when only our own server can be reached', async () => {
    network.service = 'refuses';
    expect((await logOut()).outcome).toBe('ended');
    expect(network.signedIn).toEqual([]);
  });

  it('does not wait for our own server once the sign-in service has confirmed', async () => {
    network.site = 'hangs';
    expect((await logOut()).outcome).toBe('ended');
    expect(network.signedIn).toEqual([]);
  });

  it('counts as done when the session ended and only the reply was lost', async () => {
    Object.assign(network, { service: 'loses the reply', site: 'refuses' });
    expect((await logOut()).outcome).toBe('ended');
  });

  it('leaves another account alone when the one that was shown has already gone', async () => {
    network.signedIn = [NEXT];
    worker = () => ({ success: true, token: sessionToken(NEXT), owner: NEXT });
    expect((await logOut()).outcome).toBe('failed');
    expect(network.signedIn).toEqual([NEXT]);
    expect(told()).toEqual([]);
    expect(local['agi_autofill_profile']).toEqual(PROFILE);
  });

  it('never clears the profile itself: only the worker knows whose it is by then', async () => {
    const { clearAuthToken } = await client();
    await clearAuthToken();
    expect(told()).toEqual([]);
    expect((await logOut()).outcome).toBe('ended');
    expect(local['agi_autofill_profile']).toEqual(PROFILE);
  });
});
