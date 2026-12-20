import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  CONTRACT_PATH,
  IDEMPOTENT_OPERATIONS,
  MIGRATIONS_DIR,
  REPO_ROOT,
  checkIdempotency,
  findDeduplicatedTables,
  predicateCoversEveryKey,
  readUniqueKeys,
} from './check-idempotency.mjs';

const roots = [];

function write(root, relativePath, contents) {
  const absolute = path.join(root, relativePath);
  mkdirSync(path.dirname(absolute), { recursive: true });
  writeFileSync(absolute, contents);
}

const MIGRATION = `
create table charges (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  amount integer not null
);
`;

const FENCE =
  'export function charge(db, key) {\n  return db.query(`insert into charges values ($1) on conflict do nothing`, [key]);\n}';

function contract(overrides = {}) {
  const operations = {};
  for (const name of IDEMPOTENT_OPERATIONS) {
    operations[name] = {
      why: `running ${name} twice does the work twice`,
      enforcedBy: 'apps/web/lib/fence.ts',
      tables: [],
    };
  }
  operations.billing.tables = ['charges'];
  return {
    keyColumnMatch: '(idempotency_key|dedupe_key)',
    enforcementMatch: 'idempoten|on conflict',
    operations,
    advisoryKeys: [],
    ...overrides,
  };
}

function fixture(overrides = {}, files = {}, migration = MIGRATION) {
  const root = mkdtempSync(path.join(tmpdir(), 'idempotency-'));
  roots.push(root);
  write(root, `${MIGRATIONS_DIR}/0001_charges.sql`, migration);
  write(root, CONTRACT_PATH, JSON.stringify(contract(overrides)));
  write(root, 'apps/web/lib/fence.ts', FENCE);
  for (const [relativePath, contents] of Object.entries(files)) write(root, relativePath, contents);
  return root;
}

test.after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

test('the real guard passes on the repository as it stands', () => {
  const { errors } = checkIdempotency(REPO_ROOT);
  assert.deepEqual(errors, []);
});

test('a clean fixture passes', () => {
  assert.deepEqual(checkIdempotency(fixture()).errors, []);
});

test('an operation that declares nothing fails', () => {
  const operations = contract().operations;
  delete operations.webhooks;
  const { errors } = checkIdempotency(fixture({ operations }));
  assert.ok(
    errors.some((error) => error.includes('"webhooks" is an operation that must run at most once')),
    errors.join('\n'),
  );
});

test('a fence that claims no key fails', () => {
  const { errors } = checkIdempotency(
    fixture(
      {},
      { 'apps/web/lib/fence.ts': 'export const sql = `insert into charges values ($1)`;' },
    ),
  );
  assert.ok(
    errors.some((error) => error.includes('claims no key')),
    errors.join('\n'),
  );
});

test('a deduplication key with no unique constraint fails', () => {
  const { errors } = checkIdempotency(
    fixture(
      {},
      {},
      'create table charges (\n  id uuid primary key default gen_random_uuid(),\n  idempotency_key text not null,\n  amount integer not null\n);\n',
    ),
  );
  assert.ok(
    errors.some((error) => error.includes('is a deduplication key with no unique constraint')),
    errors.join('\n'),
  );
});

test('a composite primary key over the deduplication key counts as unique', () => {
  const { errors } = checkIdempotency(
    fixture(
      {},
      {},
      'create table charges (\n  organization_id uuid not null,\n  idempotency_key text not null,\n  amount integer not null,\n  primary key (organization_id, idempotency_key)\n);\n',
    ),
  );
  assert.deepEqual(errors, []);
});

// AUDIT-IDEMPOTENCY-INERT-FENCE-CREDIT-01: the fence is code that runs, bound
// to the stores its operation claims.
test('a fence marker in a comment or an unused string claims no key', () => {
  for (const fence of [
    '// on conflict do nothing\nexport function charge(db) { return db.query(`insert into charges values ($1)`); }',
    "const note = 'on conflict';\nexport function charge(db) { return db.query(`insert into charges values ($1)`); }",
    '/* idempotency */\nexport function charge(db) { return db.query(`insert into charges values ($1)`); }',
    "export const note = 'on conflict';\nexport function charge(db) { return db.query(`insert into charges values ($1)`); }",
  ]) {
    const { errors } = checkIdempotency(fixture({}, { 'apps/web/lib/fence.ts': fence }));
    assert.ok(
      errors.some((error) => error.includes('claims no key')),
      `${fence}\n${errors.join('\n')}`,
    );
  }
});

test('a fence used by the statement it guards claims its key', () => {
  const fence =
    'export function charge(db, key) {\n  return db.query(`insert into charges values ($1) on conflict do nothing`, [key]);\n}';
  assert.deepEqual(checkIdempotency(fixture({}, { 'apps/web/lib/fence.ts': fence })).errors, []);
});

test('a fence that never touches the stores its operation claims fences something else', () => {
  const fence =
    'export function settle(db, key) {\n  return db.query(`insert into ledger values ($1) on conflict do nothing`, [key]);\n}';
  const { errors } = checkIdempotency(fixture({}, { 'apps/web/lib/fence.ts': fence }));
  assert.ok(
    errors.some((error) => error.includes('never touches charges')),
    errors.join('\n'),
  );
});

// AUDIT-IDEMPOTENCY-PARTIAL-INDEX-CREDIT-01: a partial unique index counts only
// when its predicate drops nothing but rows that carry no key.
const UNKEYED =
  'create table charges (\n  id uuid primary key default gen_random_uuid(),\n  idempotency_key text,\n  status text,\n  amount integer not null\n);\n';

test('a partial unique index that excludes keyed rows is not a deduplication constraint', () => {
  for (const predicate of ['false', "status = 'pending'", 'idempotency_key is not null or true']) {
    const migration = `${UNKEYED}create unique index charges_key on charges (idempotency_key) where ${predicate};\n`;
    const { errors } = checkIdempotency(fixture({}, {}, migration));
    assert.ok(
      errors.some((error) => error.includes('is a deduplication key with no unique constraint')),
      `${predicate}\n${errors.join('\n')}`,
    );
  }
});

test('a partial unique index that only drops rows with no key covers the key', () => {
  const migration = `${UNKEYED}create unique index charges_key on charges (idempotency_key) where idempotency_key is not null;\n`;
  assert.deepEqual(checkIdempotency(fixture({}, {}, migration)).errors, []);
  assert.equal(predicateCoversEveryKey(null, ['idempotency_key']), true);
  assert.equal(predicateCoversEveryKey('false', ['idempotency_key']), false);
  assert.equal(
    predicateCoversEveryKey('(queue is not null and idempotency_key is not null)', [
      'queue',
      'idempotency_key',
    ]),
    true,
  );
});

test('a deduplicated table no operation claims fails', () => {
  const { errors } = checkIdempotency(
    fixture(
      {},
      {},
      `${MIGRATION}\ncreate table alerts (\n  id uuid primary key default gen_random_uuid(),\n  dedupe_key text not null unique\n);\n`,
    ),
  );
  assert.ok(
    errors.some((error) => error.includes('alerts carries dedupe_key and no operation claims it')),
    errors.join('\n'),
  );
});

test('an operation that claims a table with no deduplication key fails', () => {
  const operations = contract().operations;
  operations.webhooks.tables = ['charges'];
  operations.billing.tables = [];
  const clean = checkIdempotency(fixture({ operations }));
  assert.deepEqual(clean.errors, []);

  const operations2 = contract().operations;
  operations2.webhooks.tables = ['plain'];
  const { errors } = checkIdempotency(
    fixture(
      { operations: operations2 },
      {},
      `${MIGRATION}\ncreate table plain (\n  id uuid primary key default gen_random_uuid()\n);\n`,
    ),
  );
  assert.ok(
    errors.some((error) => error.includes('carries no deduplication key')),
    errors.join('\n'),
  );
});

test('an advisory key needs a reason and goes when the key becomes unique', () => {
  const loose =
    'create table charges (\n  id uuid primary key default gen_random_uuid(),\n  idempotency_key text not null,\n  amount integer not null\n);\n';
  assert.deepEqual(
    checkIdempotency(
      fixture({ advisoryKeys: [{ table: 'charges', why: 'the writer serialises' }] }, {}, loose),
    ).errors,
    [],
  );
  const stale = checkIdempotency(fixture({ advisoryKeys: [{ table: 'charges', why: '' }] }));
  assert.ok(
    stale.errors.some((error) => error.includes('carries no reason')),
    stale.errors.join('\n'),
  );
  assert.ok(
    stale.errors.some((error) => error.includes('the key is now unique')),
    stale.errors.join('\n'),
  );
});

test('the unique keys and the deduplicated tables are read from the migrations', () => {
  const root = fixture();
  const unique = readUniqueKeys(root);
  assert.deepEqual(unique.get('charges'), [['idempotency_key']]);
  const found = findDeduplicatedTables({
    tables: new Map([['charges', new Set(['id', 'idempotency_key'])]]),
    contract: contract(),
  });
  assert.deepEqual([...found.keys()], ['charges']);
});

// AUDIT-IDEMPOTENCY-INERT-FENCE-CREDIT-01: an identifier is a name, not a refusal.
test('an identifier that merely carries the fence word claims no key', () => {
  for (const fence of [
    'const idempotent = 1;\nexport function charge(db) { return db.query(`insert into charges values ($1)`); }',
    'export function alwaysRunIdempotently(db) { return db.query(`insert into charges values ($1)`); }',
    'const notes = { idempotency: 1 };\nexport function charge(db) { return db.query(`insert into charges values ($1)`); }',
  ]) {
    const { errors } = checkIdempotency(fixture({}, { 'apps/web/lib/fence.ts': fence }));
    assert.ok(
      errors.some((error) => error.includes('claims no key')),
      `${fence}\n${errors.join('\n')}`,
    );
  }
});

test('a key handed to the call that refuses the repeat claims its key', () => {
  const fence =
    'export function charge(db, key) {\n  return db.reserve({ idempotencyKey: key, table: "charges" });\n}';
  assert.deepEqual(checkIdempotency(fixture({}, { 'apps/web/lib/fence.ts': fence })).errors, []);
});

test('a constant key, a returned flag and a logged key hand nothing to a fence', () => {
  for (const fence of [
    'export function charge(db) {\n  console.log({ idempotencyKey: 1 });\n  return db.query(`insert into charges values ($1)`);\n}',
    'export function charge(db) {\n  db.query(`insert into charges values ($1)`);\n  return { idempotent: true };\n}',
    'export function charge(db, key) {\n  logger.info({ idempotencyKey: key });\n  return db.query(`insert into charges values ($1)`);\n}',
    'export function charge(db) {\n  return db.reserve({ idempotencyKey: 1, table: "charges" });\n}',
  ]) {
    const { errors } = checkIdempotency(fixture({}, { 'apps/web/lib/fence.ts': fence }));
    assert.ok(
      errors.some((error) => error.includes('claims no key')),
      `${fence}\n${errors.join('\n')}`,
    );
  }
});
