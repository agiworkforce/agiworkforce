// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

const connectionString = process.env['AGI_PLAN_KEYS_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The plan key migration test runs only against a local database ending in _test.',
    );
  }
}

const USER = 'plan-key-user';
const SUBSCRIPTION = '6f1c2d3e-4a5b-4c6d-8e7f-001122334455';
const ORG_PRO_PLUS = '6f1c2d3e-4a5b-4c6d-8e7f-001122334456';
const ORG_MAX_PLUS = '6f1c2d3e-4a5b-4c6d-8e7f-001122334457';
const ORG_CANONICAL = '6f1c2d3e-4a5b-4c6d-8e7f-001122334458';
const WAITLIST = '6f1c2d3e-4a5b-4c6d-8e7f-001122334459';
const INVITE_DEFAULT = '6f1c2d3e-4a5b-4c6d-8e7f-00112233445a';
const STORE_PURCHASE = '6f1c2d3e-4a5b-4c6d-8e7f-00112233445b';

class RolledBack extends Error {}

let db: DatabaseAdapter;
let upBody: string;
let downBody: string;

/** The file's own transaction is the test's; its begin and commit are left out. */
function transactionBody(sql: string): string {
  return sql
    .split('\n')
    .filter((line) => !/^(begin|commit);\s*$/i.test(line.trim()))
    .join('\n');
}

async function sqlState(tx: DatabaseAdapter, sql: string, params: unknown[] = []) {
  await tx.execute('savepoint attempt');
  try {
    await tx.execute(sql, params);
    await tx.execute('release savepoint attempt');
    return null;
  } catch (error) {
    await tx.execute('rollback to savepoint attempt');
    return (error as { code?: string }).code ?? 'unknown';
  }
}

async function seed(tx: DatabaseAdapter): Promise<void> {
  await tx.execute(`insert into public.profiles (id) values ($1)`, [USER]);
  await tx.execute(
    `insert into public.subscriptions (id, user_id, plan_tier, status) values ($1, $2, 'hobby', 'canceled')`,
    [SUBSCRIPTION, USER],
  );
  await tx.execute(
    `insert into public.organizations (id, name, slug, billing_plan_tier)
     values ($1, 'a', 'plan-key-a', ' PRO_PLUS '), ($2, 'b', 'plan-key-b', 'max_plus'),
            ($3, 'c', 'plan-key-c', 'team')`,
    [ORG_PRO_PLUS, ORG_MAX_PLUS, ORG_CANONICAL],
  );
  await tx.execute(`insert into public.waitlist (id, user_id, plan) values ($1, $2, 'max-15x')`, [
    WAITLIST,
    USER,
  ]);
  await tx.execute(`insert into public.beta_invites (id, code) values ($1, 'plan-key-invite')`, [
    INVITE_DEFAULT,
  ]);
  await tx.execute(
    `insert into public.mobile_iap_transactions
       (id, user_id, platform, product_key, product_id, product_kind, store_transaction_id,
        purchase_token_hash, plan_tier, status)
     values ($1, $2, 'ios', 'subscription_basic_monthly', 'prod.basic', 'subscription', 'txn-1',
             'hash-1', 'hobby', 'expired')`,
    [STORE_PURCHASE, USER],
  );
}

async function storedKeys(tx: DatabaseAdapter) {
  const [subscription] = await tx.query<{ plan_tier: string }>(
    `select plan_tier from public.subscriptions where id = $1`,
    [SUBSCRIPTION],
  );
  const organizations = await tx.query<{ id: string; billing_plan_tier: string }>(
    `select id, billing_plan_tier from public.organizations where id = any($1::uuid[]) order by slug`,
    [[ORG_PRO_PLUS, ORG_MAX_PLUS, ORG_CANONICAL]],
  );
  const [waitlist] = await tx.query<{ plan: string }>(
    `select plan from public.waitlist where id = $1`,
    [WAITLIST],
  );
  const [invite] = await tx.query<{ plan_tier: string }>(
    `select plan_tier from public.beta_invites where id = $1`,
    [INVITE_DEFAULT],
  );
  const [purchase] = await tx.query<{ plan_tier: string; intended_amount_cents: number }>(
    `select plan_tier, intended_amount_cents from public.mobile_iap_transactions where id = $1`,
    [STORE_PURCHASE],
  );
  return {
    subscription: subscription?.plan_tier,
    organizations: organizations.map((row) => row.billing_plan_tier),
    waitlist: waitlist?.plan,
    invite: invite?.plan_tier,
    purchase: purchase?.plan_tier,
    purchaseAmount: purchase?.intended_amount_cents,
  };
}

async function inRolledBackTransaction(work: (tx: DatabaseAdapter) => Promise<void>) {
  await expect(
    db.transaction(async (tx) => {
      await work(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

// llm-guardrail-allow: requires a local disposable _test database; every case applies 0446 inside a transaction it rolls back.
describe.skipIf(!connectionString)('migration 0446 rewrites every stored plan key', () => {
  beforeAll(async () => {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 1,
      statementTimeoutMs: 30_000,
    });
    upBody = transactionBody(
      await readFile(new URL('./0446_canonical_plan_keys.sql', import.meta.url), 'utf8'),
    );
    downBody = transactionBody(
      await readFile(new URL('./down/0446_canonical_plan_keys.down.sql', import.meta.url), 'utf8'),
    );
  });

  afterAll(async () => {
    await db?.dispose();
  });

  it('rewrites the retired spellings it can map, keeps the ambiguous one, and records each change', async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      expect(await storedKeys(tx)).toMatchObject({ subscription: 'hobby', invite: 'hobby' });

      await tx.execute(upBody);

      expect(await storedKeys(tx)).toEqual({
        subscription: 'basic',
        organizations: ['max', 'max_plus', 'team'],
        waitlist: 'max_15x',
        invite: 'basic',
        purchase: 'basic',
        purchaseAmount: 0,
      });
      const backup = await tx.query<{ table_name: string; old_value: string; new_value: string }>(
        `select table_name, old_value, new_value from public.plan_key_migration_0446_backup
          order by table_name, old_value`,
      );
      expect(backup).toEqual([
        { table_name: 'beta_invites', old_value: 'hobby', new_value: 'basic' },
        { table_name: 'mobile_iap_transactions', old_value: 'hobby', new_value: 'basic' },
        { table_name: 'organizations', old_value: ' PRO_PLUS ', new_value: 'max' },
        { table_name: 'subscriptions', old_value: 'hobby', new_value: 'basic' },
        { table_name: 'waitlist', old_value: 'max-15x', new_value: 'max_15x' },
      ]);
    });
  });

  it('stops new rows taking a retired key, and defaults invites to a catalog key', async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      await tx.execute(upBody);

      expect(
        await sqlState(tx, `update public.subscriptions set plan_tier = 'hobby' where id = $1`, [
          SUBSCRIPTION,
        ]),
      ).toBe('23514');
      await tx.execute(`insert into public.beta_invites (code) values ('plan-key-invite-2')`);
      const [fresh] = await tx.query<{ plan_tier: string }>(
        `select plan_tier from public.beta_invites where code = 'plan-key-invite-2'`,
      );
      expect(fresh?.plan_tier).toBe('basic');
      const [definition] = await tx.query<{ body: string }>(
        `select pg_get_functiondef('public.claim_beta_invite(text, uuid, text)'::regprocedure) as body`,
      );
      expect(definition?.body).not.toContain('hobby');
    });
  });

  it('is a no-op when run twice', async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      await tx.execute(upBody);
      const once = await storedKeys(tx);
      await tx.execute(upBody);
      expect(await storedKeys(tx)).toEqual(once);
    });
  });

  it('reverses exactly to the values each row held', async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const before = await storedKeys(tx);
      await tx.execute(upBody);
      await tx.execute(downBody);

      expect(await storedKeys(tx)).toEqual(before);
      const [table] = await tx.query<{ present: boolean }>(
        `select to_regclass('public.plan_key_migration_0446_backup') is not null as present`,
      );
      expect(table?.present).toBe(false);
    });
  });
});
