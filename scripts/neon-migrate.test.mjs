import assert from 'node:assert/strict';
import { topLevelStatements } from './lib/sql-statements.mjs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import pg from 'pg';
import {
  MIGRATION_RUNNER_VERSION,
  STAGED_COMMIT_BASELINE,
  applyMigrations,
  expectedTablesAfter,
  inspectMigrationState,
  ledgerDigest,
  loadMigrationInventory,
  planMigrations,
  readDeploymentRecords,
  recordDeployment,
} from './lib/neon-migrations.mjs';
import {
  extractRouteReferencesFromSource,
  missingRouteTableMigrations,
} from './lib/route-table-contract.mjs';
import {
  assertAtRecordedProduction,
  assertMutationTarget,
  databaseLabel,
  main,
  migrationConnectionString,
  parseCliArgs,
} from './neon-migrate.mjs';

test('literal-preserving statements keep executable function bodies and ignore commented decoys', () => {
  const source = `-- CREATE FUNCTION public.decoy() RETURNS boolean AS $$ SELECT false $$;
    /* CREATE FUNCTION public.other_decoy() RETURNS boolean AS $$ SELECT false $$; */
    CREATE FUNCTION public.actual() RETURNS text LANGUAGE sql AS $fn$
      SELECT 'Keep Case; -- literal';
    $fn$;
    SELECT 'Trailing';`;
  const actual = topLevelStatements(source, {
    preserveLiterals: true,
    preserveQuotedIdentifiers: true,
  });
  assert.equal(actual.length, 2);
  assert.match(actual[0], /^CREATE FUNCTION public\.actual/);
  assert(actual[0].includes("'Keep Case; -- literal'"));
  assert(!actual[0].includes('decoy'));
  assert.equal(actual[1], "SELECT 'Trailing'");
  assert.deepEqual(topLevelStatements(source), [
    'create function public.actual() returns text language sql as $body$',
    "select ''",
  ]);
});

function ledgerRow(migration, overrides = {}) {
  return {
    sequence: migration.sequence,
    filename: migration.filename,
    checksum: migration.checksum,
    ...overrides,
  };
}

test('the canonical inventory is contiguous and checksum-addressed', () => {
  const migrations = loadMigrationInventory();
  assert.ok(migrations.length >= 75);
  assert.equal(migrations[0].sequence, 1);
  assert.equal(migrations.at(-1).sequence, migrations.length);
  for (const migration of migrations) {
    assert.match(migration.filename, /^\d{4}_[a-z0-9_]+\.sql$/);
    assert.match(migration.checksum, /^[0-9a-f]{64}$/);
  }
});

test('plan reports a clean applied prefix and remaining files', () => {
  const migrations = loadMigrationInventory();
  const ledger = migrations.slice(0, 3).map((migration) => ledgerRow(migration));
  const plan = planMigrations(migrations, ledger);
  assert.deepEqual(plan.drift, []);
  assert.equal(plan.applied.length, 3);
  assert.equal(plan.pending[0].sequence, 4);
});

test('plan rejects edited, renamed, unknown, and gapped ledger history', () => {
  const migrations = loadMigrationInventory();
  const ledger = [
    ledgerRow(migrations[0], { checksum: '0'.repeat(64) }),
    ledgerRow(migrations[2]),
    { sequence: 9999, filename: '9999_unknown.sql', checksum: 'f'.repeat(64) },
  ];
  const plan = planMigrations(migrations, ledger);
  assert.ok(plan.drift.some((detail) => detail.includes('checksum differs')));
  assert.ok(plan.drift.some((detail) => detail.includes('gap before applied')));
  assert.ok(plan.drift.some((detail) => detail.includes('unknown migration')));
});

test('status inspection treats a missing ledger as pending without mutating the database', async () => {
  const statements = [];
  const client = {
    async query(statement) {
      statements.push(statement);
      return { rows: [{ relation: null }] };
    },
  };
  const migrations = loadMigrationInventory().slice(0, 2);
  const state = await inspectMigrationState(client, migrations);

  assert.equal(state.plan.applied.length, 0);
  assert.equal(state.plan.pending.length, 2);
  assert.equal(statements.length, 1);
  assert.doesNotMatch(statements[0], /\bcreate\b/i);
});

test('expected-table projection accounts for later DROP TABLE migrations', () => {
  const tables = expectedTablesAfter([
    { sql: 'CREATE TABLE public.keep_me (id int); CREATE TABLE drop_me (id int);' },
    { sql: 'DROP TABLE IF EXISTS public.drop_me;' },
  ]);
  assert.deepEqual(tables, ['keep_me']);
});

test('baseline table projection ignores comment prose and preserves actual declarations', () => {
  assert.deepEqual(
    expectedTablesAfter([
      {
        sql: '-- a bare CREATE TABLE hands a role privileges\nCREATE TABLE public.keep_me(id int);',
      },
      {
        sql: '/* CREATE TABLE ghost(id int); /* DROP TABLE keep_me; */ still a comment */ CREATE TABLE public.also_keep(id int);',
      },
      {
        sql: "COMMENT ON TABLE keep_me IS '-- CREATE TABLE ghost(id int);'; CREATE TABLE public.after_literal(id int);",
      },
    ]),
    ['after_literal', 'also_keep', 'keep_me'],
  );
});

test('baseline table projection keeps executable anonymous-block declarations', () => {
  assert.deepEqual(
    expectedTablesAfter([
      {
        sql: 'DO $body$ BEGIN /* CREATE TABLE ghost(id int); */ CREATE TABLE public.inside_block(id int); END $body$;',
      },
    ]),
    ['inside_block'],
  );
});

test('baseline table projection does not execute function bodies or quoted DDL text', () => {
  assert.deepEqual(
    expectedTablesAfter([
      {
        sql: 'SELECT $text$CREATE TABLE ghost(id int);$text$; CREATE FUNCTION f() RETURNS void AS $$ BEGIN CREATE TABLE deferred(id int); END $$ LANGUAGE plpgsql;',
      },
      { sql: 'CREATE TABLE public."quoted_table"(id int);' },
    ]),
    ['quoted_table'],
  );
});

test('CLI accepts the pnpm separator and explicit safety confirmations', () => {
  assert.deepEqual(parseCliArgs(['--', 'apply', '--target', 'branch']), {
    command: 'apply',
    target: 'branch',
    through: undefined,
    reason: undefined,
    evidence: undefined,
    surface: undefined,
    commit: undefined,
    deploymentRef: undefined,
    limit: undefined,
    confirmBaseline: false,
    confirmProduction: false,
    tunnel: false,
    recordDiffers: false,
    json: false,
  });
});

test('apply and baseline reach the direct endpoint, which can hold the session lock', () => {
  const pooled =
    'postgresql://EXAMPLE:EXAMPLE@ep-fixture-123456-pooler.us-east-2.aws.neon.tech/db?sslmode=require&channel_binding=require';
  const direct =
    'postgresql://EXAMPLE:EXAMPLE@ep-fixture-123456.us-east-2.aws.neon.tech/db?sslmode=require&channel_binding=require';
  for (const command of ['apply', 'baseline']) {
    assert.equal(migrationConnectionString({ AGI_DATABASE_URL: pooled }, command), direct);
    assert.equal(
      migrationConnectionString(
        { NEON_DATABASE_URL: pooled.replace('/db?', ':5432/db?') },
        command,
      ),
      direct.replace('/db?', ':5432/db?'),
    );
  }
  for (const command of ['status', 'verify', 'record', 'deployments']) {
    assert.equal(migrationConnectionString({ AGI_DATABASE_URL: pooled }, command), pooled);
  }
  const local = 'postgres://postgres:EXAMPLE@localhost:5432/agiworkforce_test';
  assert.equal(
    migrationConnectionString({ AGI_DATABASE_URL: local, DATABASE_URL: pooled }, 'apply'),
    local,
  );
  assert.equal(migrationConnectionString({}, 'apply'), undefined);
});

test('CLI parses the deployment record identity', () => {
  const options = parseCliArgs([
    '--',
    'record',
    '--surface',
    'web',
    '--commit',
    'a'.repeat(40),
    '--target',
    'production',
    '--confirm-production',
    '--deployment-ref',
    'https://example.invalid/deployment',
  ]);
  assert.equal(options.command, 'record');
  assert.equal(options.surface, 'web');
  assert.equal(options.commit, 'a'.repeat(40));
  assert.equal(options.target, 'production');
  assert.equal(options.confirmProduction, true);
  assert.equal(options.deploymentRef, 'https://example.invalid/deployment');
});

function deploymentDatabase(migrations, appliedCount) {
  const ledger = migrations.slice(0, appliedCount).map((migration) => ledgerRow(migration));
  const deployments = [];
  const statements = [];
  let deploymentLedgerExists = false;

  const client = {
    async query(statement, params = []) {
      statements.push(statement);
      if (/to_regclass\('public\.schema_migrations'\)/.test(statement)) {
        return { rows: [{ relation: 'schema_migrations' }] };
      }
      if (/FROM public\.schema_migrations\b/.test(statement)) {
        return { rows: ledger };
      }
      if (/CREATE TABLE IF NOT EXISTS public\.schema_migration_deployments/.test(statement)) {
        deploymentLedgerExists = true;
        return { rows: [] };
      }
      if (/to_regclass\('public\.schema_migration_deployments'\)/.test(statement)) {
        return {
          rows: [{ relation: deploymentLedgerExists ? 'schema_migration_deployments' : null }],
        };
      }
      if (/INSERT INTO public\.schema_migration_deployments/.test(statement)) {
        if (!deploymentLedgerExists) throw new Error('deployment ledger does not exist');
        const row = {
          surface: params[0],
          target: params[1],
          commit_sha: params[2],
          deployment_ref: params[3],
          head_sequence: params[4],
          head_filename: params[5],
          head_checksum: params[6],
          applied_count: params[7],
          ledger_digest: params[8],
          runner_version: params[9],
          metadata: JSON.parse(params[10]),
          verified_at: new Date(),
        };
        const existing = deployments.findIndex(
          (record) =>
            record.surface === row.surface &&
            record.target === row.target &&
            record.commit_sha === row.commit_sha,
        );
        if (existing >= 0) deployments[existing] = row;
        else deployments.push(row);
        return { rows: [row] };
      }
      if (/FROM public\.schema_migration_deployments/.test(statement)) {
        const [surface, limit] = params;
        return {
          rows: deployments
            .filter((record) => surface === null || record.surface === surface)
            .slice(0, limit),
        };
      }
      throw new Error(`unexpected statement: ${statement}`);
    },
  };

  return { client, ledger, statements, deployments };
}

test('a deployment refuses to record itself while the database is behind the head', async () => {
  const migrations = loadMigrationInventory().slice(0, 3);
  const database = deploymentDatabase(migrations, 2);

  await assert.rejects(
    recordDeployment(database.client, migrations, {
      surface: 'web',
      target: 'production',
      commitSha: 'b'.repeat(40),
    }),
    (error) => {
      assert.equal(error.name, 'MigrationContractError');
      assert.match(error.message, /unapplied migrations/);
      assert.deepEqual(error.details, [migrations[2].filename]);
      return true;
    },
  );
  assert.equal(
    database.statements.some((statement) => /schema_migration_deployments/.test(statement)),
    false,
  );
  assert.equal(database.deployments.length, 0);
});

test('a verified deployment records its migration head and stays queryable', async () => {
  const migrations = loadMigrationInventory().slice(0, 3);
  const database = deploymentDatabase(migrations, migrations.length);
  const commitSha = 'c'.repeat(40);

  const result = await recordDeployment(database.client, migrations, {
    surface: 'web',
    target: 'production',
    commitSha,
    deploymentRef: 'https://example.invalid/deployment',
  });

  assert.equal(result.record.head_filename, migrations.at(-1).filename);
  assert.equal(result.record.head_checksum, migrations.at(-1).checksum);
  assert.equal(result.record.applied_count, migrations.length);
  assert.equal(result.record.ledger_digest, ledgerDigest(database.ledger));
  assert.equal(result.record.runner_version, MIGRATION_RUNNER_VERSION);

  await recordDeployment(database.client, migrations, {
    surface: 'web',
    target: 'production',
    commitSha,
  });

  const history = await readDeploymentRecords(database.client, { surface: 'web' });
  assert.equal(history.length, 1);
  assert.equal(history[0].commit_sha, commitSha);
  assert.equal(history[0].head_sequence, migrations.at(-1).sequence);
  assert.deepEqual(await readDeploymentRecords(database.client, { surface: 'gateway' }), []);
});

test('a deployment record demands a known surface and a real commit sha', async () => {
  const migrations = loadMigrationInventory().slice(0, 3);
  const database = deploymentDatabase(migrations, migrations.length);

  await assert.rejects(
    recordDeployment(database.client, migrations, {
      surface: 'marketing',
      target: 'production',
      commitSha: 'not-a-sha',
    }),
    (error) => {
      assert.equal(error.name, 'MigrationContractError');
      assert.equal(error.details.length, 2);
      return true;
    },
  );
});

test('deployment history is empty until a deployment records one', async () => {
  const migrations = loadMigrationInventory().slice(0, 3);
  const database = deploymentDatabase(migrations, migrations.length);
  assert.deepEqual(await readDeploymentRecords(database.client), []);
});

test('route-table extraction reads query builders and SQL while excluding CTE aliases', () => {
  const references = extractRouteReferencesFromSource(`
    db.from('direct_table').select('*');
    db.query('with selected as (select * from source_table) select * from selected');
    db.execute('insert into target_table (id) values ($1)');
    db.query('select column_name from information_schema.columns where table_name = $1');
    db.query('select relname from pg_catalog.pg_class where relname = $1');
  `);
  assert.deepEqual([...references.keys()].sort(), ['direct_table', 'source_table', 'target_table']);
});

test('route-table extraction reads the first CTE of a WITH RECURSIVE as an alias too', () => {
  const references = extractRouteReferencesFromSource(`
    db.query(\`with recursive walked as (
       select id from source_table where id = $1
       union
       select child.id from source_table child join walked on child.parent_id = walked.id
     ), newest as (
       select distinct on (parent_id) parent_id, id from source_table
     )
     select id from walked join newest on newest.parent_id = walked.id\`);
  `);
  assert.deepEqual([...references.keys()].sort(), ['source_table']);
});

test('every literal route relation is owned by the canonical migration chain', () => {
  assert.deepEqual(missingRouteTableMigrations(process.cwd()), []);
});

function applyDatabase(failingStatement) {
  const statements = [];
  const ledger = [];
  const client = {
    async query(statement, params = []) {
      statements.push(statement.replace(/\s+/g, ' ').trim());
      if (statement.includes('to_regclass')) {
        return { rows: [{ relation: 'public.schema_migrations' }] };
      }
      if (/^\s*SELECT sequence, filename/i.test(statement)) return { rows: [...ledger] };
      if (/^\s*INSERT INTO public\.schema_migrations/i.test(statement)) {
        const [sequence, filename, checksum] = params;
        ledger.push({ sequence, filename, checksum });
        return { rows: [] };
      }
      if (failingStatement && statement.includes(failingStatement)) {
        throw new Error('relation "public.absent" does not exist');
      }
      return { rows: [] };
    },
  };
  return { client, statements };
}

const applyProbe = [
  {
    sequence: 1,
    filename: '0001_probe_first.sql',
    checksum: 'a'.repeat(64),
    sql: 'alter table public.absent add column note text;',
  },
  {
    sequence: 2,
    filename: '0002_probe_second.sql',
    checksum: 'b'.repeat(64),
    sql: 'create table public.probe_second (id int);',
  },
];

test('a failing migration is rolled back, records nothing and stops the run', async () => {
  const database = applyDatabase('public.absent');

  await assert.rejects(applyMigrations(database.client, applyProbe, { target: 'ci' }), (error) => {
    assert.equal(error.name, 'MigrationContractError');
    assert.match(error.message, /0001_probe_first\.sql failed/);
    return true;
  });

  const failedAt = database.statements.findIndex((sent) => sent.includes('public.absent'));
  assert.deepEqual(database.statements.slice(failedAt - 4, failedAt - 1), [
    'BEGIN',
    "SET LOCAL lock_timeout = '10s'",
    "SET LOCAL statement_timeout = '120s'",
  ]);
  assert.equal(database.statements[failedAt + 1], 'ROLLBACK');
  assert.equal(
    database.statements.some((sent) => sent.includes('probe_second')),
    false,
  );
  assert.match(database.statements.at(-1), /pg_advisory_unlock/);
});

test('an applied migration writes its ledger row before the file, in the same transaction', async () => {
  const database = applyDatabase(null);

  const result = await applyMigrations(database.client, applyProbe.slice(1), { target: 'ci' });

  assert.equal(result.appliedNow.length, 1);
  const applied = database.statements.findIndex((sent) => sent.includes('probe_second'));
  assert.equal(database.statements[applied - 4], 'BEGIN');
  assert.match(database.statements[applied - 1], /^INSERT INTO public\.schema_migrations/);
  assert.equal(database.statements[applied + 1], 'COMMIT');
});

test('a file that commits in stages is recorded only after its last stage', async () => {
  const [filename] = STAGED_COMMIT_BASELINE.keys();
  const database = applyDatabase(null);

  await applyMigrations(database.client, [{ ...applyProbe[1], filename }], { target: 'ci' });

  const applied = database.statements.findIndex((sent) => sent.includes('probe_second'));
  assert.match(database.statements[applied + 1], /^INSERT INTO public\.schema_migrations/);
});

function inventoryOf(t, sql) {
  const directory = mkdtempSync(path.join(tmpdir(), 'agi-migrations-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(path.join(directory, '0001_fixture.sql'), sql);
  return loadMigrationInventory(directory);
}

function recordingDatabase({ failsOn } = {}) {
  const statements = [];
  const ledger = [];
  return {
    statements,
    ledger,
    client: {
      async query(statement, params = []) {
        statements.push(statement.replace(/\s+/g, ' ').trim());
        if (failsOn?.test(statement)) throw new Error('refused');
        if (/to_regclass/.test(statement)) return { rows: [{ relation: 'schema_migrations' }] };
        if (/^\s*INSERT INTO public\.schema_migrations/.test(statement)) {
          ledger.push({ sequence: params[0], filename: params[1], checksum: params[2] });
        }
        return { rows: /FROM public\.schema_migrations/.test(statement) ? [...ledger] : [] };
      },
    },
  };
}

const CONCURRENT_INDEX = `-- non-transactional: the table takes writes while its index is built.
drop index concurrently if exists public.widgets_owner_idx;
create index concurrently widgets_owner_idx on public.widgets (owner_id); -- a note; not a statement
`;

test('an index built while the table takes writes runs outside any transaction', async (t) => {
  const { client, statements, ledger } = recordingDatabase();
  await applyMigrations(client, inventoryOf(t, CONCURRENT_INDEX));

  assert.equal(statements.includes('BEGIN'), false);
  const drop = statements.indexOf('drop index concurrently if exists public.widgets_owner_idx');
  assert.ok(drop > 0);
  assert.equal(
    statements[drop + 1],
    'create index concurrently widgets_owner_idx on public.widgets (owner_id)',
  );
  assert.ok(statements.indexOf('RESET statement_timeout') > drop + 1);
  assert.equal(ledger.length, 1);
});

test('a concurrent index that fails is not recorded, and the timeouts go back', async (t) => {
  const { client, statements, ledger } = recordingDatabase({ failsOn: /^create index/ });
  await assert.rejects(
    () => applyMigrations(client, inventoryOf(t, CONCURRENT_INDEX)),
    /0001_fixture\.sql failed: refused/,
  );
  assert.deepEqual(ledger, []);
  assert.ok(statements.includes('RESET statement_timeout'));
});

test('nothing but a concurrent index may leave the transaction', (t) => {
  assert.throws(
    () => inventoryOf(t, `${CONCURRENT_INDEX}alter table public.widgets add column note text;`),
    /0001_fixture\.sql is marked non-transactional/,
  );
  assert.throws(
    () => inventoryOf(t, `${CONCURRENT_INDEX}begin; commit;`),
    /0001_fixture\.sql is marked non-transactional/,
  );
  assert.throws(
    () =>
      inventoryOf(
        t,
        '-- non-transactional: no lock\ncreate index concurrently widgets_idx on public.widgets (id);',
      ),
    /builds widgets_idx without DROP INDEX/,
  );
});

const runnerDatabaseUrl = process.env.AGI_MIGRATION_RUNNER_TEST_DATABASE_URL;

/** Runs against a database of its own on a local server, so the ledger it writes is nobody else's. */
async function onOwnDatabase(run) {
  assertMutationTarget({ target: 'local' }, runnerDatabaseUrl);
  const name = `agi_migration_runner_${process.pid}_test`;
  const server = new pg.Client({ connectionString: runnerDatabaseUrl });
  await server.connect();
  const address = new URL(runnerDatabaseUrl);
  address.pathname = `/${name}`;
  const client = new pg.Client({ connectionString: address.href });
  try {
    await server.query(`create database ${name}`);
    await client.connect();
    await run(client);
  } finally {
    await client.end().catch(() => undefined);
    await server.query(`drop database if exists ${name}`);
    await server.end();
  }
}

test(
  'a file with its own BEGIN and COMMIT is applied and recorded together, or not at all',
  { skip: !runnerDatabaseUrl },
  async (t) => {
    await onOwnDatabase(async (client) => {
      await client.query('create table public.probe (id int)');
      const added = async () =>
        (
          await client.query(
            "select count(*)::int as n from information_schema.columns where table_name = 'probe' and column_name = 'note'",
          )
        ).rows[0].n;
      const migrations = inventoryOf(
        t,
        'begin;\nalter table public.probe add column note text;\ncommit;\n',
      );
      const refusing = {
        query: (statement, params) => {
          if (/^\s*INSERT INTO public\.schema_migrations/.test(statement)) {
            throw new Error('Connection terminated unexpectedly');
          }
          return client.query(statement, params);
        },
      };

      await assert.rejects(() => applyMigrations(refusing, migrations), /Connection terminated/);
      assert.equal(await added(), 0);

      const { appliedNow, plan } = await applyMigrations(client, migrations);
      assert.equal(appliedNow.length, 1);
      assert.equal(plan.pending.length, 0);
      assert.equal(await added(), 1);

      const broken = inventoryOf(
        t,
        'begin;\ncreate table public.half (id int);\nselect 1 / 0;\ncommit;\n',
      );
      await client.query('delete from public.schema_migrations');
      await assert.rejects(() => applyMigrations(client, broken), /division by zero/);
      const left = await client.query(
        "select to_regclass('public.half') as half, (select count(*)::int from public.schema_migrations) as recorded",
      );
      assert.deepEqual(left.rows[0], { half: null, recorded: 0 });
    });
  },
);

test('production and staging refuse a database on this computer', () => {
  for (const target of ['production', 'staging']) {
    for (const host of ['localhost', '127.0.0.1', '[::1]']) {
      const options = { target, confirmProduction: true };
      const address = `postgres://EXAMPLE:EXAMPLE@${host}:5432/agiworkforce_dev`;
      assert.throws(() => assertMutationTarget(options, address), /on this computer/);
      assert.doesNotThrow(() => assertMutationTarget({ ...options, tunnel: true }, address));
    }
  }
  assert.throws(
    () => assertMutationTarget({ target: 'nowhere' }, 'postgres://localhost/db'),
    /local\|ci\|branch\|staging\|production/,
  );
});

test('the database is named without the login', () => {
  assert.equal(
    databaseLabel('postgresql://EXAMPLE:PLACEHOLDER@db.example.invalid:5432/agi?sslmode=require'),
    'db.example.invalid:5432/agi',
  );
});

test('a database that is not where production’s record says is only changed on request', () => {
  const rows = [{ sequence: 1 }, { sequence: '7' }];
  assert.equal(assertAtRecordedProduction(rows, 7, false), null);
  for (const [ledger, recorded, says] of [
    [rows, 8, /0007.*0008.*restored/s],
    [[], 8, /0000.*0008.*restored/s],
    [rows, 6, /0007.*0006.*staging.*not written down/s],
  ]) {
    assert.throws(() => assertAtRecordedProduction(ledger, recorded, false), says);
    assert.throws(() => assertAtRecordedProduction(ledger, recorded, false), /--record-differs/);
    assert.match(assertAtRecordedProduction(ledger, recorded, true), says);
  }
  assert.equal(parseCliArgs(['apply', '--record-differs']).recordDiffers, true);
});

test('a command that reaches a database says which one before it connects', async (t) => {
  const lines = [];
  t.mock.method(console, 'error', (line) => lines.push(line));
  const env = { AGI_DATABASE_URL: 'postgres://EXAMPLE:PLACEHOLDER@127.0.0.1:1/agi' };

  assert.equal(await main(['status'], env), 1);
  assert.equal(lines[0], 'database: 127.0.0.1:1/agi');
  assert.ok(!lines.join('\n').includes('PLACEHOLDER'));

  lines.length = 0;
  await main(['status'], { ...env, CI: 'true' });
  assert.ok(!lines.some((line) => line.startsWith('database:')));
});
