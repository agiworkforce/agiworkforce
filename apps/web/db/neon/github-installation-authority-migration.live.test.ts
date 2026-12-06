// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * 0466 against PostgreSQL: the linking user's authority over a GitHub
 * installation and the verified snapshot on an in-flight install. The fixture
 * database holds the full chain and every case rolls back. Row-level security
 * cases run as app_rls, the role the application connects as.
 */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The ledger fixture runs only against a local database whose name ends in _test.',
    );
  }
}

class RolledBack extends Error {}

let db: DatabaseAdapter;
let savepoints = 0;

beforeAll(() => {
  if (connectionString) {
    db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 1 });
  }
});
afterAll(async () => {
  await db?.dispose();
});

async function rolledBack(check: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      await check(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

async function refused(
  tx: DatabaseAdapter,
  sql: string,
  params: unknown[],
  pattern: RegExp,
): Promise<void> {
  const name = `refused_${(savepoints += 1)}`;
  await tx.execute(`savepoint ${name}`);
  await expect(tx.execute(sql, params)).rejects.toThrow(pattern);
  await tx.execute(`rollback to savepoint ${name}`);
}

async function asPerson(tx: DatabaseAdapter, userId: string): Promise<void> {
  await tx.execute(`set local role app_rls`);
  await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  await tx.execute(`select set_config('request.jwt.claim.org_id', '', true)`);
}

const INSERT_INSTALL = `insert into public.github_install_authorizations
  (user_id, install_state_hash, expires_at, installation_id, verified_at, verified_account_login,
   verified_account_type, verified_repositories, verified_writable_repositories,
   verified_installation_authority)
  values ($1, repeat($2, 64), now() + interval '10 minutes', $3, $4, $5, $6, $7, $8, $9)`;

const SNAPSHOT = [
  'fixture-org',
  'Organization',
  ['fixture-org/app'],
  [] as string[],
  'none',
] as const;

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)(
  'a GitHub link records authority and an install its proof (0466)',
  () => {
    it('leaves a link made before the column with a null authority', async () => {
      await rolledBack(async (tx) => {
        await tx.execute(
          `insert into public.github_installations (user_id, installation_id, account_login)
         values ('gh_authority_legacy', 990001, 'legacy-org')`,
        );
        const [row] = await tx.query<{ installation_authority: string | null }>(
          `select installation_authority from public.github_installations where installation_id = 990001`,
        );
        expect(row?.installation_authority).toBeNull();
      });
    });

    it('accepts the three authorities and refuses any other', async () => {
      await rolledBack(async (tx) => {
        for (const [index, authority] of ['account_owner', 'org_admin', 'none'].entries()) {
          await tx.execute(
            `insert into public.github_installations
             (user_id, installation_id, account_login, installation_authority)
           values ('gh_authority_values', $1, 'fixture', $2)`,
            [990100 + index, authority],
          );
        }
        await refused(
          tx,
          `insert into public.github_installations
           (user_id, installation_id, account_login, installation_authority)
         values ('gh_authority_values', 990199, 'fixture', 'admin')`,
          [],
          /github_installations_installation_authority_check/,
        );
      });
    });

    it('lets a person read and change the authority on their own link and no one else', async () => {
      await rolledBack(async (tx) => {
        await tx.execute(
          `insert into public.github_installations (user_id, installation_id, account_login, installation_authority)
         values ('gh_authority_alice', 990201, 'alice', 'account_owner'),
                ('gh_authority_bob', 990202, 'bobco', null)`,
        );
        await asPerson(tx, 'gh_authority_alice');
        const seen = await tx.query<{ installation_id: string }>(
          `select installation_id from public.github_installations
          where installation_id in (990201, 990202)`,
        );
        expect(seen.map((row) => Number(row.installation_id))).toEqual([990201]);
        const own = await tx.query(
          `update public.github_installations set installation_authority = 'org_admin'
          where installation_id = 990201 returning id`,
        );
        const other = await tx.query(
          `update public.github_installations set installation_authority = 'org_admin'
          where installation_id = 990202 returning id`,
        );
        expect([own.length, other.length]).toEqual([1, 0]);
      });
    });

    it('holds a verified snapshot only when every part of it is present', async () => {
      await rolledBack(async (tx) => {
        await tx.execute(INSERT_INSTALL, ['gh_snapshot', 'a', 7, new Date(), ...SNAPSHOT]);
        await refused(
          tx,
          INSERT_INSTALL,
          ['gh_snapshot', 'b', 7, new Date(), 'fixture-org', 'Organization', ['x'], null, 'none'],
          /github_install_authorizations_verified_snapshot_complete/,
        );
        await refused(
          tx,
          INSERT_INSTALL,
          ['gh_snapshot', 'c', null, new Date(), ...SNAPSHOT],
          /github_install_authorizations_verified_snapshot_complete/,
        );
        await refused(
          tx,
          INSERT_INSTALL,
          ['gh_snapshot', 'd', 7, new Date(), 'fixture-org', 'Organization', ['x'], [], null],
          /github_install_authorizations_verified_snapshot_complete/,
        );
      });
    });

    it('leaves an install with no proof unverified and refuses an unknown account type or authority', async () => {
      await rolledBack(async (tx) => {
        await tx.execute(
          `insert into public.github_install_authorizations (user_id, install_state_hash, expires_at)
         values ('gh_unverified', repeat('e', 64), now() + interval '10 minutes')`,
        );
        const [row] = await tx.query<{ verified_at: Date | null }>(
          `select verified_at from public.github_install_authorizations where user_id = 'gh_unverified'`,
        );
        expect(row?.verified_at).toBeNull();
        await refused(
          tx,
          INSERT_INSTALL,
          ['gh_snapshot', 'f', 7, null, null, 'Bot', null, null, null],
          /github_install_authorizations_verified_account_type_check/,
        );
        await refused(
          tx,
          INSERT_INSTALL,
          ['gh_snapshot', '1', 7, null, null, null, null, null, 'owner'],
          /github_install_authorizations_verified_authority_check/,
        );
      });
    });

    it("keeps one person from reading or proving another person's in-flight install", async () => {
      await rolledBack(async (tx) => {
        await tx.execute(INSERT_INSTALL, ['gh_snapshot_alice', '2', 8, new Date(), ...SNAPSHOT]);
        await asPerson(tx, 'gh_snapshot_bob');
        const seen = await tx.query(
          `select id from public.github_install_authorizations where user_id = 'gh_snapshot_alice'`,
        );
        const changed = await tx.query(
          `update public.github_install_authorizations set verified_account_login = 'mallory'
          where user_id = 'gh_snapshot_alice' returning id`,
        );
        expect([seen.length, changed.length]).toEqual([0, 0]);
      });
    });
  },
);
