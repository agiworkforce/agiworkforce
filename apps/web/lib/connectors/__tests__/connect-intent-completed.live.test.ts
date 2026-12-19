import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type CustomConnectorCryptoModule = typeof import('@/lib/custom-connector-crypto');
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * The continuation's server answer, over the real store statements against a
 * local Postgres fixture: every case runs inside a transaction that rolls
 * back. Runs only when `AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL` names a
 * local database whose name ends in `_test`.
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
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => {
    if (!current.db) throw new Error('no fixture transaction');
    return current.db;
  },
}));
vi.mock('@/lib/custom-connector-crypto', async (importOriginal) => ({
  ...(await importOriginal<CustomConnectorCryptoModule>()),
  encryptConnectorToken: (value: string) => `enc:${value}`,
  decryptConnectorToken: (value: string) => value.replace(/^enc:/, ''),
}));

import {
  spendCompletedConnectIntent,
  consumePendingAuthorization,
  createPendingAuthorization,
  upsertConnectorOAuthGrant,
} from '../oauth-store';

const USER = 'connect_intent_fixture_user';
const CONNECTOR = 'notion';
const NONCE = '5e'.repeat(16);
const CARD_STATE = 'a'.repeat(64);
const SETTINGS_STATE = 'b'.repeat(64);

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

async function rolledBack(check: () => Promise<void>): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      current.db = tx;
      try {
        await check();
      } finally {
        current.db = null;
      }
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

function start(state: string, returnPath: string) {
  return createPendingAuthorization({
    userId: USER,
    connectorId: CONNECTOR,
    state,
    codeVerifier: 'verifier',
    codeChallengeMethod: 'S256',
    redirectUri: 'https://app.test/api/connectors/oauth/callback',
    requestedScopes: [],
    returnPath,
  });
}

function grant() {
  return upsertConnectorOAuthGrant(USER, CONNECTOR, {
    accessToken: 'token',
    refreshToken: null,
    tokenType: 'Bearer',
    grantedScopes: [],
    accessTokenExpiresAt: null,
    tokenEndpoint: 'https://api.notion.com/v1/oauth/token',
  });
}

// llm-guardrail-allow: requires a local disposable _test database; every case rolls back.
describe.skipIf(!connectionString)('spendCompletedConnectIntent over the real store', () => {
  it('is true once the card’s own authorization is consumed and its grant written', async () => {
    await rolledBack(async () => {
      await start(CARD_STATE, `/chat/c1?connect_intent=${NONCE}`);
      expect(await spendCompletedConnectIntent(USER, CONNECTOR, NONCE)).toBe(false);
      expect(await consumePendingAuthorization(CARD_STATE, USER)).not.toBeNull();
      await grant();
      expect(await spendCompletedConnectIntent(USER, CONNECTOR, NONCE)).toBe(true);
      expect(await spendCompletedConnectIntent(USER, CONNECTOR, NONCE)).toBe(false);
    });
  });

  it('is never true after a second start for the same connector removed the card’s row', async () => {
    await rolledBack(async () => {
      await start(CARD_STATE, `/chat/c1?connect_intent=${NONCE}`);
      await start(SETTINGS_STATE, '/connectors');
      expect(await consumePendingAuthorization(CARD_STATE, USER)).toBeNull();
      expect(await consumePendingAuthorization(SETTINGS_STATE, USER)).not.toBeNull();
      await grant();
      expect(await spendCompletedConnectIntent(USER, CONNECTOR, NONCE)).toBe(false);
    });
  });

  it('is false for another user holding the same nonce', async () => {
    await rolledBack(async () => {
      await start(CARD_STATE, `/chat/c1?connect_intent=${NONCE}`);
      await consumePendingAuthorization(CARD_STATE, USER);
      await grant();
      expect(await spendCompletedConnectIntent('someone_else', CONNECTOR, NONCE)).toBe(false);
    });
  });
});
