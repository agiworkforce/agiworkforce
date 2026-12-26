// @vitest-environment node
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/security-audit', () => ({ recordAuditEvent: vi.fn(async () => undefined) }));

import { createLocalCmekProvider, type CmekKeyDescriptor } from '@/lib/crypto/cmek';
import {
  insertCredential,
  listCredentials,
  recordCredentialUse,
} from '@/lib/server/account-security/store';
import {
  provisionOrganizationKey,
  readOrganizationKeyRecord,
  readOrganizationKeyStatus,
  revokeOrganizationKey,
  rotateOrganizationKey,
} from '@/lib/server/organization-encryption-keys';

/**
 * 0503 against PostgreSQL: a workspace key and a passkey saved through the
 * services that save them in production. The fixture database holds the full
 * chain; rows are committed under a fresh account and removed afterwards.
 */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The saved key fixture runs only against a local database whose name ends in _test.',
    );
  }
}

const DESCRIPTOR: CmekKeyDescriptor = {
  provider: 'local',
  keyUri: 'local://saved-keys/kek',
  region: 'us-east-1',
};
const ENV = {
  DATABASE_URL: 'postgres://user:pass@localhost:5432/test',
  AGI_DATA_REGION_US_KMS_REGION: 'us-east-1',
  CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY: 'cd'.repeat(32),
};
const provider = createLocalCmekProvider(randomBytes(32), { nodeEnv: 'test' });

let db: DatabaseAdapter;
let rlsBase: DatabaseAdapter;
let userId: string;
let organizationId: string;

beforeAll(() => {
  if (connectionString) {
    db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 1 });
    rlsBase = createDatabaseClient({
      provider: 'postgres',
      connectionString,
      poolSize: 1,
      unsafeAllowUnverifiedJwtSubject: true,
    });
  }
});
afterAll(async () => {
  await rlsBase?.dispose();
  await db?.dispose();
});

function unsignedJwtFor(subject: string): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: subject })}.signature`;
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; its rows are removed.
describe.skipIf(!connectionString)('keys saved on a real database (0503)', () => {
  beforeEach(async () => {
    userId = `saved-keys-${randomUUID()}`;
    await db.execute(`insert into public.profiles (id) values ($1)`, [userId]);
    const [organization] = await db.query<{ id: string }>(
      `insert into public.organizations (name, slug, created_by, owner_user_id, licensed_seats)
       values ('Fixture', $1, $1, $1, 5) returning id`,
      [userId],
    );
    organizationId = organization!.id;
  });
  afterEach(async () => {
    await db.execute(`delete from public.organizations where id = $1`, [organizationId]);
    await db.execute(`delete from public.profiles where id = $1`, [userId]);
  });

  const change = () => ({
    db,
    organizationId,
    actorUserId: userId,
    descriptor: DESCRIPTOR,
    provider,
    env: ENV,
  });

  it('saves, opens, rotates and revokes a workspace key', async () => {
    await provisionOrganizationKey({ ...change(), keyVersion: '1' });
    await expect(
      readOrganizationKeyStatus(db, organizationId, { registry: { local: provider }, env: ENV }),
    ).resolves.toMatchObject({ availability: { state: 'customer_managed', keyVersion: '1' } });

    const record = await readOrganizationKeyRecord(db, organizationId);
    await rotateOrganizationKey({ ...change(), keyVersion: '2', record: record! });
    await expect(
      readOrganizationKeyStatus(db, organizationId, { registry: { local: provider }, env: ENV }),
    ).resolves.toMatchObject({ availability: { state: 'customer_managed', keyVersion: '2' } });

    await expect(
      revokeOrganizationKey({ db, organizationId, actorUserId: userId, reason: 'test' }),
    ).resolves.toEqual({ revoked: true });
  });

  it('takes a wrapped key up to its longest length and refuses anything else', async () => {
    await provisionOrganizationKey({ ...change(), keyVersion: '1' });
    const save = (wrapped: string) =>
      db.execute(
        `update public.organization_encryption_keys set wrapped_data_key = $2
          where organization_id = $1`,
        [organizationId, wrapped],
      );

    await expect(save('aZ09+/=_-')).resolves.toBe(1);
    await expect(save('A'.repeat(8192))).resolves.toBe(1);
    for (const refused of ['', 'A'.repeat(8193), 'AAAA AAAA', 'AAAA\n']) {
      await expect(save(refused)).rejects.toThrow(
        /organization_encryption_keys_wrapped_data_key_check/,
      );
    }
  });

  it('registers a passkey for its owner and records its use', async () => {
    const own = rlsBase.withUser(unsignedJwtFor(userId));
    const passkey = (credentialId: string, publicKey: string) =>
      insertCredential(own, userId, {
        credentialId,
        publicKey,
        signCount: 0,
        transports: ['internal'],
        deviceType: 'multiDevice',
        backedUp: true,
        name: 'Laptop',
      });

    const longest = `${randomBytes(16).toString('hex')}${'c'.repeat(1368)}`;
    const saved = await passkey(longest, 'p'.repeat(4096));
    await expect(recordCredentialUse(own, userId, saved!.id, 1)).resolves.toBe(true);
    await expect(listCredentials(own, userId)).resolves.toMatchObject([
      { credentialId: longest, signCount: 1 },
    ]);

    for (const refused of ['c'.repeat(15), `${longest}c`, `${'c'.repeat(16)}=`]) {
      await expect(passkey(refused, 'p'.repeat(16))).rejects.toThrow(
        /account_security_credentials_credential_id_check/,
      );
    }
    for (const refused of ['p'.repeat(15), 'p'.repeat(4097), `${'p'.repeat(16)}=`]) {
      await expect(passkey(randomBytes(16).toString('hex'), refused)).rejects.toThrow(
        /account_security_credentials_public_key_check/,
      );
    }
  });
});
