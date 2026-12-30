// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';

const connectionString = process.env['AGI_LIVE_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString && !LOCAL_HOSTS.has(new URL(connectionString).hostname)) {
  throw new Error('The terms acceptance fixture runs only against a local database.');
}

let db: DatabaseAdapter;

vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({ after: (task: () => unknown) => void task() }));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => db }));
vi.mock('@/lib/server/shared-key-value-store', () => ({ sharedKeyValueStore: () => null }));

const PERSON = `terms_live_${Date.now().toString(36)}`;

async function stored() {
  const rows = await db.query<Record<string, string | null>>(
    `select terms_version, terms_accepted_surface, privacy_notice_version
       from public.profiles where id = $1`,
    [PERSON],
  );
  return rows[0];
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres; the case deletes the one row it made under an id of its own.
describe.skipIf(!connectionString)('an acceptance of the terms, against Postgres', () => {
  beforeAll(() => {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 2,
      statementTimeoutMs: 30_000,
    });
  });
  afterEach(async () => {
    await db.execute('delete from public.profiles where id = $1', [PERSON]);
  });
  afterAll(async () => {
    await db?.dispose();
  });

  it('keeps the privacy notice a new account was shown, as the customer role', async () => {
    const { recordTermsAcceptance } = await import('./terms');

    await recordTermsAcceptance(PERSON, 'web-signup');

    expect(await stored()).toEqual({
      terms_version: POLICY_LAST_UPDATED.terms,
      terms_accepted_surface: 'web-signup',
      privacy_notice_version: POLICY_LAST_UPDATED.privacy,
    });
  });

  it('claims nothing for an account that accepted before notices were kept, until it accepts again', async () => {
    const { recordTermsAcceptance } = await import('./terms');
    const accepted = (version: string) =>
      db.execute(
        `insert into public.profiles (id, terms_version, terms_accepted_at, terms_accepted_surface)
         values ($1, $2, now(), 'web-signup')
         on conflict (id) do update set terms_version = excluded.terms_version`,
        [PERSON, version],
      );

    await accepted(POLICY_LAST_UPDATED.terms);
    await recordTermsAcceptance(PERSON, 'web-login');
    expect(await stored()).toMatchObject({
      terms_accepted_surface: 'web-signup',
      privacy_notice_version: null,
    });

    await accepted('2026-01-01');
    await recordTermsAcceptance(PERSON, 'mobile-auth');
    expect(await stored()).toEqual({
      terms_version: POLICY_LAST_UPDATED.terms,
      terms_accepted_surface: 'mobile-auth',
      privacy_notice_version: POLICY_LAST_UPDATED.privacy,
    });
  });
});
