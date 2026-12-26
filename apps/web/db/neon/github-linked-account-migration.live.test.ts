import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

type NeonDbModule = typeof import('@/lib/server/neon-db');

/**
 * 0498 against PostgreSQL, through the statement that links an installation.
 * The fixture database holds the full chain and every case rolls back.
 */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error('This fixture runs only against a local database whose name ends in _test.');
  }
}

const current = vi.hoisted(() => ({ db: null as DatabaseAdapter | null }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => {
    if (!current.db) throw new Error('no fixture transaction');
    return current.db;
  },
}));

import { linkVerifiedGitHubInstallation } from '@/lib/github-install-app-return';

const INSTALLATION_ID = 990_499;
const PROOF = {
  installationId: INSTALLATION_ID,
  accountLogin: 'fixture-org',
  accountType: 'Organization' as const,
  verifiedRepositories: ['fixture-org/app'],
  writableRepositories: [],
};

class RolledBack extends Error {}

let db: DatabaseAdapter;

beforeAll(() => {
  if (connectionString) {
    db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 1 });
  }
});
afterAll(async () => {
  await db?.dispose();
});

async function linkedAccount(tx: DatabaseAdapter) {
  const [row] = await tx.query<Record<string, unknown>>(
    `select user_id, linked_github_user_id::text as id, linked_github_login as login
       from public.github_installations where installation_id = $1`,
    [INSTALLATION_ID],
  );
  return row;
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('a GitHub link names the account that made it (0498)', () => {
  it('records the account, and replaces it when the installation changes hands', async () => {
    await expect(
      db.transaction(async (tx) => {
        current.db = tx;
        try {
          await linkVerifiedGitHubInstallation('gh_linked_member', {
            ...PROOF,
            installationAuthority: 'none',
            linkedUser: { id: 4_294_967_297, login: 'member' },
          });
          expect(await linkedAccount(tx)).toEqual({
            user_id: 'gh_linked_member',
            id: '4294967297',
            login: 'member',
          });

          await linkVerifiedGitHubInstallation('gh_linked_admin', {
            ...PROOF,
            installationAuthority: 'org_admin',
            linkedUser: { id: 7, login: 'admin' },
          });
          expect(await linkedAccount(tx)).toEqual({
            user_id: 'gh_linked_admin',
            id: '7',
            login: 'admin',
          });
        } finally {
          current.db = null;
        }
        throw new RolledBack();
      }),
    ).rejects.toBeInstanceOf(RolledBack);
  });
});
