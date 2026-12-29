// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * The image pipeline's plan gate for a Free account held in PostgreSQL. The
 * database must hold the migration chain and be a local disposable one whose
 * name ends in _test.
 */
const connectionString = process.env['AGI_EARLY_ACCESS_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error('The image fixture runs only against a local database ending in _test.');
  }
}

type NeonDbModule = typeof import('@/lib/server/neon-db');
let serviceDb: DatabaseAdapter;
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => serviceDb,
  getNeonChatDb: () => serviceDb,
}));

const { generateManagedImage } = await import('./managed-image-generation');
const { createClaimedUserScopedDb } = await import('@/lib/server/claimed-user-scope-db');

const FREE_ACCOUNT = 'image-free-0001';

// llm-guardrail-allow: needs AGI_EARLY_ACCESS_TEST_DATABASE_URL at a disposable local Postgres holding the migration chain; it commits a Free account row.
describe.skipIf(!connectionString)('an image asked for by a Free account', () => {
  const providerCall = vi.fn();

  beforeAll(async () => {
    serviceDb = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 2,
    });
    vi.stubGlobal('fetch', providerCall);
    await serviceDb.execute(
      'insert into public.profiles (id) values ($1) on conflict (id) do nothing',
      [FREE_ACCOUNT],
    );
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await serviceDb.execute('delete from public.profiles where id = $1', [FREE_ACCOUNT]);
    await serviceDb.dispose();
  });

  it('is refused by the server, before the prompt is read or a provider is called', async () => {
    const readBody = vi.fn(async () => ({ prompt: 'a red kite over a hill' }));

    const response = await generateManagedImage({
      userId: FREE_ACCOUNT,
      startTime: Date.now(),
      headers: {},
      scope: async () => ({
        db: createClaimedUserScopedDb(serviceDb, { userId: FREE_ACCOUNT, organizationId: null }),
        userId: FREE_ACCOUNT,
        organizationId: null,
      }),
      readBody,
      idempotencyKey: 'image-free-0001-first',
      surface: 'web',
      modelPolicyRefusal: async () => null,
    });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'plan_upgrade_required', current_plan: 'free' },
    });
    expect(readBody).not.toHaveBeenCalled();
    expect(providerCall).not.toHaveBeenCalled();
    const [held] = await serviceDb.query<{ holds: string }>(
      'select count(*) as holds from public.managed_usage_requests where user_id = $1',
      [FREE_ACCOUNT],
    );
    expect(Number(held?.holds)).toBe(0);
  });
});
