import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  KEPT_TABLES,
  WIPE_TABLES,
  WipeContractError,
  assertExecutable,
  parseArgs,
} from './wipe-test-billing.mjs';

const local = { host: '127.0.0.1', database: 'agi_scratch' };
const remote = { host: 'ep-example.us-east-2.aws.neon.tech', database: 'neondb' };
const execute = (...extra) =>
  parseArgs(['--execute', '--database', 'neondb', '--backup-branch', 'pre-wipe', ...extra]);

test('a dry run is the default and needs no confirmation', () => {
  const options = parseArgs(['--database', 'neondb']);
  assert.equal(options.execute, false);
  assert.doesNotThrow(() => assertExecutable(options, remote));
});

test('executing on production needs --target production and --confirm-production', () => {
  assert.throws(() => assertExecutable(execute(), remote), /--target/);
  assert.throws(
    () => assertExecutable(execute('--target', 'production'), remote),
    /--confirm-production/,
  );
  assert.doesNotThrow(() =>
    assertExecutable(execute('--target', 'production', '--confirm-production'), remote),
  );
});

test('executing refuses a database name that is not the connected one', () => {
  assert.throws(
    () => assertExecutable(execute('--target', 'production', '--confirm-production'), local),
    /does not match the connected database agi_scratch/,
  );
  assert.throws(
    () =>
      assertExecutable(
        parseArgs(['--execute', '--backup-branch', 'b', '--target', 'local']),
        local,
      ),
    /--database/,
  );
});

test('executing refuses without the backup branch it can be recovered from', () => {
  const options = parseArgs(['--execute', '--database', 'agi_scratch', '--target', 'local']);
  assert.throws(() => assertExecutable(options, local), /--backup-branch/);
});

test('--target local refuses a remote host', () => {
  assert.throws(
    () => assertExecutable(execute('--target', 'local'), remote),
    /refuses a non-local database host/,
  );
});

test('an unknown argument or a missing value is refused', () => {
  assert.throws(() => parseArgs(['--force']), WipeContractError);
  assert.throws(() => parseArgs(['--database']), /needs a value/);
  assert.throws(() => parseArgs(['--database', '--execute']), /needs a value/);
});

test('no table is both wiped and kept, and none is listed twice', () => {
  const names = [...WIPE_TABLES, ...KEPT_TABLES].map((entry) => entry.table);
  assert.equal(new Set(names).size, names.length);
  for (const entry of [...WIPE_TABLES, ...KEPT_TABLES]) {
    assert.ok(entry.why.length > 0, `${entry.table} says why`);
  }
});

test('no audit, consent or identity table is ever wiped', () => {
  const wiped = new Set(WIPE_TABLES.map((entry) => entry.table));
  for (const kept of [
    'profiles',
    'organizations',
    'security_audit_logs',
    'enterprise_audit_events',
    'admin_account_actions',
    'consent_records',
    'web_conversations',
    'processed_stripe_events',
  ]) {
    assert.equal(wiped.has(kept), false, kept);
  }
});
