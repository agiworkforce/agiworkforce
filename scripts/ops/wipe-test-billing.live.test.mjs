// Runs only against a scratch database built through the migration chain:
// AGI_WIPE_TEST_DATABASE_URL=postgres://.../scratch node --test scripts/ops/wipe-test-billing.live.test.mjs
// It seeds billing rows, so never point it at a database anyone uses.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import pg from 'pg';

import { WIPE_TABLES, main } from './wipe-test-billing.mjs';

const url = process.env.AGI_WIPE_TEST_DATABASE_URL;
const seed = readFileSync(
  new URL('./__fixtures__/wipe-test-billing-seed.sql', import.meta.url),
  'utf8',
);
const KEPT_COUNTS = [
  'profiles',
  'organizations',
  'web_conversations',
  'usage_limit_promotions',
  'free_usage_budget_lines',
  'free_usage_controls',
  'managed_usage_plan_breakers',
  'organization_spend_policy',
];

async function count(client, table) {
  const { rows } = await client.query(`select count(*)::int as n from public."${table}"`);
  return rows[0].n;
}

async function snapshot(client) {
  const counts = {};
  for (const { table } of WIPE_TABLES) counts[table] = await count(client, table);
  for (const table of [...KEPT_COUNTS, 'security_audit_logs']) {
    counts[table] = await count(client, table);
  }
  return counts;
}

const run = (...argv) => main(argv, { AGI_DATABASE_URL: url });

test('the wipe empties exactly the billing tables, once', { skip: !url }, async () => {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('set row_security = off');
    await client.query(seed);
    const { rows } = await client.query('select current_database() as name');
    const database = rows[0].name;
    const seeded = await snapshot(client);
    for (const { table } of WIPE_TABLES) {
      assert.ok(
        seeded[table] > 0,
        `the seed leaves ${table} empty, so the test proves nothing about it`,
      );
    }

    assert.equal(await run('--dry-run', '--database', database), 0);
    assert.deepEqual(await snapshot(client), seeded, 'a dry run changed a row');

    await assert.rejects(
      run('--execute', '--target', 'local', '--database', 'neondb', '--backup-branch', 'b'),
      /does not match the connected database/,
    );
    await assert.rejects(
      run('--execute', '--target', 'local', '--database', database),
      /--backup-branch/,
    );
    assert.deepEqual(await snapshot(client), seeded, 'a refused execute changed a row');

    // A generated image billed on a usage row is user content: the wipe refuses.
    await client.query(
      `insert into public.image_generation_jobs (user_id, idempotency_key, request_hash,
         billing_lease_token, provider, model, operation, prompt, image_count, source_surface,
         estimated_cost_microusd)
       values ('user_wipe_a', 'wipe-usage-1', repeat('a', 64), 'lease', 'openai', 'wipe-model',
         'generate', 'a kept image', 1, 'web', 1)`,
    );
    await assert.rejects(
      run('--execute', '--target', 'local', '--database', database, '--backup-branch', 'b'),
      /Generated media references managed usage rows/,
    );
    assert.equal(await count(client, 'image_generation_jobs'), 1);
    assert.deepEqual(await snapshot(client), seeded, 'a blocked execute changed a row');
    await client.query(
      `delete from public.image_generation_jobs where idempotency_key = 'wipe-usage-1'`,
    );

    assert.equal(
      await run(
        '--execute',
        '--target',
        'local',
        '--database',
        database,
        '--backup-branch',
        'pre-wipe',
      ),
      0,
    );
    const wiped = await snapshot(client);
    for (const { table } of WIPE_TABLES) assert.equal(wiped[table], 0, table);
    for (const table of KEPT_COUNTS) assert.equal(wiped[table], seeded[table], table);
    assert.equal(wiped.security_audit_logs, seeded.security_audit_logs + 1);
    const { rows: kept } = await client.query(
      `select count(*)::int as n from public.security_audit_logs where event_type = 'wipe_test.kept'`,
    );
    assert.equal(kept[0].n, 1, 'an audit row was removed');
    const { rows: record } = await client.query(
      `select details from public.security_audit_logs where event_type = 'billing.test_history_wiped'`,
    );
    assert.equal(record.length, 1);
    assert.equal(record[0].details.backup_branch, 'pre-wipe');
    const { rows: organization } = await client.query(
      `select billing_plan_tier, stripe_subscription_id, licensed_premium_seats, stripe_customer_id
         from public.organizations where slug = 'wipe-org'`,
    );
    assert.deepEqual(organization[0], {
      billing_plan_tier: null,
      stripe_subscription_id: null,
      licensed_premium_seats: 0,
      stripe_customer_id: 'cus_wipe',
    });

    assert.equal(
      await run(
        '--execute',
        '--target',
        'local',
        '--database',
        database,
        '--backup-branch',
        'pre-wipe',
      ),
      0,
    );
    assert.deepEqual(await snapshot(client), wiped, 'a second wipe changed something');
  } finally {
    await client.end();
  }
});
