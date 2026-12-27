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
  listConnectorAccounts,
  upsertConnectorOAuthGrant,
} from '../oauth-store';
import { clearReplacedAccountApprovals } from '../mcp-custom-connections';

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
      // The store opens its own transaction, which joins the one rolled back here.
      current.db = Object.create(tx, {
        transaction: { value: (run: (inner: DatabaseAdapter) => Promise<unknown>) => run(tx) },
      }) as DatabaseAdapter;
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

  it('hands back the credential a sign-in with another account overwrote, once', async () => {
    const signIn = async (state: string, accountLabel: string) => {
      await start(state, '/connectors');
      const pending = await consumePendingAuthorization(state, USER);
      return upsertConnectorOAuthGrant(
        USER,
        CONNECTOR,
        {
          accessToken: `access-${accountLabel}`,
          refreshToken: `refresh-${accountLabel}`,
          tokenType: 'Bearer',
          grantedScopes: [],
          accessTokenExpiresAt: null,
          tokenEndpoint: 'https://api.notion.com/v1/oauth/token',
        },
        { accountLabel },
        pending?.authorizationId,
      );
    };
    await rolledBack(async () => {
      expect(await signIn(CARD_STATE, 'work')).toEqual({ stored: true, replaced: null });
      expect(await signIn(SETTINGS_STATE, 'personal')).toEqual({
        stored: true,
        replaced: {
          tokens: [expect.objectContaining({ token: 'refresh-work', accountLabel: 'work' })],
          incomplete: false,
        },
      });
      expect(await signIn('c'.repeat(64), 'Personal')).toEqual({ stored: true, replaced: null });
    });
  });

  it.each([
    ['another account', 'work', 'personal', ['erase']],
    ['an account the provider names neither time', null, null, ['erase']],
    ['an account the provider names no longer', 'work', null, ['erase']],
    ['the same account', 'work', 'Work', ['erase', 'send']],
  ])(
    'settles saved approvals in the write for %s, and keeps blocks',
    async (_, first, then, left) => {
      const signIn = async (state: string, accountLabel: string | null) => {
        await start(state, '/connectors');
        const pending = await consumePendingAuthorization(state, USER);
        await upsertConnectorOAuthGrant(
          USER,
          CONNECTOR,
          {
            accessToken: 'access',
            refreshToken: null,
            tokenType: 'Bearer',
            grantedScopes: [],
            accessTokenExpiresAt: null,
            tokenEndpoint: 'https://api.notion.com/v1/oauth/token',
          },
          { accountLabel },
          pending?.authorizationId,
          (tx) => clearReplacedAccountApprovals(tx, USER, CONNECTOR),
        );
      };
      await rolledBack(async () => {
        await current.db?.execute('insert into public.profiles (id) values ($1)', [USER]);
        await signIn(CARD_STATE, first);
        await current.db?.execute(
          `insert into public.connector_tool_permissions (user_id, connector_id, tool_name, level)
         values ($1, $2, 'send', 'always-allow'), ($1, $2, 'erase', 'blocked')`,
          [USER, CONNECTOR],
        );
        await signIn(SETTINGS_STATE, then);
        const kept = await current.db?.query<{ tool_name: string }>(
          `select tool_name from public.connector_tool_permissions
          where user_id = $1 and connector_id = $2 order by tool_name`,
          [USER, CONNECTOR],
        );
        expect(kept?.map((row) => row.tool_name)).toEqual(left);
        await current.db?.execute('reset role');
        const [account] = await listConnectorAccounts(USER, CONNECTOR);
        expect(account?.accountLabel).toBe(then);
      });
    },
  );

  it('is false for another user holding the same nonce', async () => {
    await rolledBack(async () => {
      await start(CARD_STATE, `/chat/c1?connect_intent=${NONCE}`);
      await consumePendingAuthorization(CARD_STATE, USER);
      await grant();
      expect(await spendCompletedConnectIntent('someone_else', CONNECTOR, NONCE)).toBe(false);
    });
  });
});
