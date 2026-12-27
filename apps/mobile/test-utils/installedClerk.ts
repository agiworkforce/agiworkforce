import path from 'path';

/**
 * The Clerk SDK that `@clerk/expo` resolves to on a phone (clerk-js `dist/clerk.native.js`), run
 * against a sign-in service held in memory, so a log out is tested on what the installed version
 * does and not on what a hand-written copy says it does.
 */
export type ServiceMode =
  | 'answers'
  /** Nothing leaves the phone. */
  | 'offline'
  /** The request arrives, its answer is lost, and the next request is answered. */
  | 'loses-one-answer'
  /** The request arrives, its answer is lost, and so is everything after it. */
  | 'loses-answers'
  /** The request arrives and its answer comes when `answerNow` is called. */
  | 'answers-late'
  /** The service refuses with a server fault and ends nothing. */
  | 'fails';

type Listener = (resources: { session?: { id: string } | null }) => void;

export interface InstalledClerk {
  session: { id: string; user: { id: string } } | null | undefined;
  user: { id: string } | null | undefined;
  client: {
    signedInSessions: { id: string; user: { id: string } }[];
    reload: () => Promise<unknown>;
  };
  setActive: (params: { session: string | null }) => Promise<void>;
  addListener: (listener: Listener) => () => void;
  load: (options: unknown) => Promise<void>;
}

const HOUR_MS = 60 * 60 * 1000;

const base64Url = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

export function fakeSignInService() {
  let sessions: { id: string; userId: string; status?: 'active' | 'pending' }[] = [];
  let mode: ServiceMode = 'answers';
  let release: (() => void)[] = [];
  let opened: string | null = null;
  const requests: string[] = [];

  const jwt = (sessionId: string, userId: string) => {
    const now = Math.floor(Date.now() / 1000);
    return `${base64Url({ alg: 'none' })}.${base64Url({ sid: sessionId, sub: userId, iat: now, exp: now + 60 })}.c2ln`;
  };
  const session = ({ id, userId, status = 'active' }: (typeof sessions)[number]) => {
    const now = Date.now();
    const email = `${userId}@example.com`;
    return {
      id,
      object: 'session',
      status,
      user: {
        id: userId,
        object: 'user',
        email_addresses: [
          { id: `email_${userId}`, object: 'email_address', email_address: email, linked_to: [] },
        ],
        primary_email_address_id: `email_${userId}`,
        phone_numbers: [],
        web3_wallets: [],
        external_accounts: [],
        enterprise_accounts: [],
        passkeys: [],
        organization_memberships: [],
        created_at: now,
        updated_at: now,
      },
      public_user_data: { user_id: userId, identifier: email },
      last_active_token: { object: 'token', jwt: jwt(id, userId) },
      expire_at: now + HOUR_MS,
      abandon_at: now + HOUR_MS,
      last_active_at: now,
      created_at: now,
      updated_at: now,
    };
  };
  const client = () => ({
    object: 'client',
    id: 'client_1',
    sessions: sessions.map(session),
    sign_in: null,
    sign_up: null,
    last_active_session_id: (sessions.find(({ id }) => id === opened) ?? sessions[0])?.id ?? null,
    created_at: Date.now(),
    updated_at: Date.now(),
  });
  const environment = {
    object: 'environment',
    auth_config: { object: 'auth_config', id: 'auth_config_1', single_session_mode: false },
    display_config: {
      object: 'display_config',
      id: 'display_config_1',
      instance_environment_type: 'production',
    },
    user_settings: { attributes: {}, social: {}, sign_in: {}, sign_up: {}, password_settings: {} },
    organization_settings: {},
    commerce_settings: { billing: { organization: {}, user: {} } },
    api_keys_settings: {},
    protect_config: {},
  };

  /** What the phone shows to be known again. */
  const phoneToken = `${base64Url({ alg: 'none' })}.${base64Url({ id: 'client_1' })}.c2ln`;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { authorization: phoneToken } });
  const lost = () => new TypeError('Network request failed');
  const dropped = (signal: RequestInit['signal']) =>
    new Promise<never>((_, reject) => {
      if (signal?.aborted) reject(lost());
      signal?.addEventListener('abort', () => reject(lost()));
    });

  async function fetchFromService(input: unknown, init?: RequestInit): Promise<Response> {
    const url = new URL(String(input));
    const method = url.searchParams.get('_method') ?? init?.method ?? 'GET';
    const { pathname } = url;
    requests.push(`${method} ${pathname}`);
    if (mode === 'offline') throw lost();

    const [, sessionId, action] = /\/sessions\/([^/]+)\/([^/]+)/.exec(pathname) ?? [];
    const ends = action === 'remove' || (method === 'DELETE' && pathname.endsWith('/sessions'));
    if (ends) {
      if (mode === 'fails') return json({ errors: [{ code: 'internal', message: 'fault' }] }, 500);
      sessions = action === 'remove' ? sessions.filter(({ id }) => id !== sessionId) : [];
      if (mode === 'loses-one-answer') {
        mode = 'answers';
        throw lost();
      }
      if (mode === 'loses-answers') {
        mode = 'offline';
        throw lost();
      }
      const answer = { response: { object: 'session', id: sessionId }, client: client() };
      if (mode === 'answers-late') {
        const answered = new Promise<void>((resolve) => release.push(resolve));
        await Promise.race([answered, dropped(init?.signal)]);
      }
      return json(answer);
    }
    if (pathname.endsWith('/environment')) return json(environment);
    const owner = sessions.find(({ id }) => id === sessionId);
    if (action === 'tokens' && owner)
      return json({ object: 'token', jwt: jwt(owner.id, owner.userId) });
    if (action === 'touch' && owner) {
      opened = owner.id;
      return json({ response: session(owner), client: client() });
    }
    if (sessionId) return json({ errors: [{ code: 'resource_not_found', message: 'gone' }] }, 404);
    return json({ response: client(), client: null });
  }

  return {
    fetch: fetchFromService,
    requests,
    signIn: (...accounts: { id: string; userId: string; status?: 'active' | 'pending' }[]) => {
      sessions = accounts;
      opened = null;
    },
    be: (next: ServiceMode) => {
      mode = next;
    },
    /** Another device, or our own server, ends a session. */
    revoke: (sessionId: string) => {
      sessions = sessions.filter(({ id }) => id !== sessionId);
    },
    answerNow: () => {
      mode = 'answers';
      for (const resolve of release) resolve();
      release = [];
    },
    alive: () => sessions.map(({ id }) => id),
  };
}

export type SignInService = ReturnType<typeof fakeSignInService>;

const PUBLISHABLE_KEY = `pk_live_${Buffer.from('clerk.example.com$').toString('base64')}`;

/**
 * Loads the SDK the way ClerkProvider of `@clerk/expo` does on a phone, and anew every time: it keeps
 * the session tokens for as long as the app runs, and those of the phone before would be used again.
 */
export async function loadInstalledClerk(service: SignInService): Promise<InstalledClerk> {
  const scope = globalThis as unknown as { window?: unknown; fetch: unknown };
  scope.window ??= globalThis;
  scope.fetch = service.fetch;
  const expoRoot = path.dirname(require.resolve('@clerk/expo/package.json'));
  let Clerk!: new (key: string) => InstalledClerk;
  jest.isolateModules(() => {
    ({ Clerk } = jest.requireActual<{ Clerk: typeof Clerk }>(
      path.join(expoRoot, '..', 'clerk-js', 'dist', 'clerk.native.js'),
    ));
  });
  const clerk = new Clerk(PUBLISHABLE_KEY);
  await clerk.load({
    standardBrowser: false,
    telemetry: false,
    experimental: { rethrowOfflineNetworkErrors: true, runtimeEnvironment: 'headless' },
  });
  return clerk;
}
