import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { topLevelStatements } from './sql-statements.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DEFAULT_MIGRATIONS_DIR = join(REPO_ROOT, 'apps', 'web', 'db', 'neon');
export const MIGRATION_RUNNER_VERSION = 1;

const ADVISORY_LOCK_NAMESPACE = 924_818;
const ADVISORY_LOCK_ID = 20_260_730;
const MIGRATION_NAME = /^(\d{4})_([a-z0-9][a-z0-9_]*)\.sql$/;
const NON_TRANSACTIONAL = /^--\s*non-transactional:\s*\S/m;
const DROP_INDEX = /^drop index concurrently if exists (?:public\.)?([a-z0-9_]+)$/;
const CREATE_INDEX = /^create (?:unique )?index concurrently ([a-z0-9_]+) on /;
const COMMIT_SHA = /^[0-9a-f]{7,40}$/;

export const MIGRATION_TARGETS = ['local', 'ci', 'branch', 'staging', 'production'];
export const DEPLOYMENT_SURFACES = ['web', 'gateway'];
export const DEPLOYMENT_HISTORY_LIMIT = 20;
export const MIGRATION_LEDGER_TABLE = 'public.schema_migrations';

/**
 * Migrations that commit in stages. Each is checksummed in every ledger that
 * applied it, so its body cannot change; the set may shrink, never grow.
 */
export const STAGED_COMMIT_BASELINE = new Map([
  [
    '0182_managed_usage_microusd_ledger.sql',
    'moves the credit ledger to microUSD in six blocks, each committed before the next begins',
  ],
  [
    '0243_billing_contract_term_ordering.sql',
    'adds the term ordering constraint NOT VALID and validates it in a second commit',
  ],
  [
    '0281_managed_usage_overage_classification.sql',
    'classifies overage requests, then backfills requests and ledger rows, in three commits',
  ],
]);

export class MigrationContractError extends Error {
  constructor(message, details = []) {
    super(message);
    this.name = 'MigrationContractError';
    this.details = details;
  }
}

/**
 * The statements of a file that builds indexes while its tables take writes, or null for every
 * other file. Postgres refuses such a build inside a transaction, so nothing undoes a file that
 * stops half way: it may only drop an index and build that index again, which can be repeated.
 */
function concurrentStatements(filename, sql) {
  if (!NON_TRANSACTIONAL.test(sql)) return null;
  const dropped = new Set();
  for (const statement of topLevelStatements(sql)) {
    const drop = DROP_INDEX.exec(statement);
    const create = CREATE_INDEX.exec(statement);
    if (!drop && !create) {
      throw new MigrationContractError(
        `${filename} is marked non-transactional, so it may only hold DROP INDEX CONCURRENTLY ` +
          `IF EXISTS and CREATE INDEX CONCURRENTLY: ${statement}`,
      );
    }
    if (drop) dropped.add(drop[1]);
    else if (!dropped.has(create[1])) {
      throw new MigrationContractError(
        `${filename} builds ${create[1]} without DROP INDEX CONCURRENTLY IF EXISTS before it. A ` +
          `build that failed leaves an index behind that is never used and blocks the next try`,
      );
    }
  }
  return topLevelStatements(sql, { preserveLiterals: true, preserveQuotedIdentifiers: true });
}

export function loadMigrationInventory(migrationsDir = DEFAULT_MIGRATIONS_DIR) {
  if (!existsSync(migrationsDir)) {
    throw new MigrationContractError(`Migration directory does not exist: ${migrationsDir}`);
  }

  const filenames = readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  if (filenames.length === 0) {
    throw new MigrationContractError('Migration inventory is empty');
  }

  const migrations = filenames.map((filename) => {
    const match = MIGRATION_NAME.exec(filename);
    if (!match) {
      throw new MigrationContractError(
        `Migration filename must match NNNN_lower_snake_case.sql: ${filename}`,
      );
    }
    const sequence = Number(match[1]);
    const sql = readFileSync(join(migrationsDir, filename), 'utf8');
    if (sql.trim().length === 0) {
      throw new MigrationContractError(`Migration is empty: ${filename}`);
    }
    return {
      sequence,
      filename,
      name: match[2],
      checksum: createHash('sha256').update(sql, 'utf8').digest('hex'),
      sql,
      concurrentStatements: concurrentStatements(filename, sql),
    };
  });

  for (let index = 0; index < migrations.length; index += 1) {
    const expected = index + 1;
    const migration = migrations[index];
    if (migration.sequence !== expected) {
      throw new MigrationContractError(
        `Migration sequence must be contiguous: expected ${String(expected).padStart(4, '0')}, found ${String(migration.sequence).padStart(4, '0')} (${migration.filename})`,
      );
    }
  }
  return migrations;
}

export function planMigrations(migrations, ledgerRows) {
  const migrationBySequence = new Map(
    migrations.map((migration) => [migration.sequence, migration]),
  );
  const appliedSequences = new Set();
  const drift = [];

  for (const row of ledgerRows) {
    const sequence = Number(row.sequence);
    const migration = migrationBySequence.get(sequence);
    if (!migration) {
      drift.push(`ledger contains unknown migration sequence ${sequence} (${row.filename})`);
      continue;
    }
    appliedSequences.add(sequence);
    if (row.filename !== migration.filename) {
      drift.push(
        `migration ${sequence} filename changed: ledger=${row.filename}, repo=${migration.filename}`,
      );
    }
    if (row.checksum !== migration.checksum) {
      drift.push(`migration ${migration.filename} checksum differs from the applied ledger`);
    }
  }

  let sawPending = false;
  for (const migration of migrations) {
    if (appliedSequences.has(migration.sequence)) {
      if (sawPending) {
        drift.push(`ledger has a gap before applied migration ${migration.filename}`);
      }
    } else {
      sawPending = true;
    }
  }

  return {
    drift,
    applied: migrations.filter((migration) => appliedSequences.has(migration.sequence)),
    pending: migrations.filter((migration) => !appliedSequences.has(migration.sequence)),
  };
}

export async function ensureMigrationLedger(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      sequence integer PRIMARY KEY CHECK (sequence > 0),
      filename text NOT NULL UNIQUE,
      checksum text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
      applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      duration_ms integer NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
      execution_mode text NOT NULL CHECK (execution_mode IN ('apply', 'baseline')),
      runner_version integer NOT NULL CHECK (runner_version > 0),
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    )
  `);
}

export async function readMigrationLedger(client) {
  const ledger = await client.query("SELECT to_regclass('public.schema_migrations') AS relation");
  if (!ledger.rows[0]?.relation) return [];

  const result = await client.query(`
    SELECT sequence, filename, checksum, applied_at, duration_ms,
           execution_mode, runner_version, metadata
      FROM public.schema_migrations
     ORDER BY sequence
  `);
  return result.rows;
}

async function withMigrationLock(client, operation) {
  await client.query('SELECT pg_advisory_lock($1, $2)', [
    ADVISORY_LOCK_NAMESPACE,
    ADVISORY_LOCK_ID,
  ]);
  try {
    return await operation();
  } finally {
    await client.query('SELECT pg_advisory_unlock($1, $2)', [
      ADVISORY_LOCK_NAMESPACE,
      ADVISORY_LOCK_ID,
    ]);
  }
}

function assertDriftFree(plan) {
  if (plan.drift.length > 0) {
    throw new MigrationContractError('Migration ledger drift detected', plan.drift);
  }
}

export async function inspectMigrationState(client, migrations) {
  const ledgerRows = await readMigrationLedger(client);
  const plan = planMigrations(migrations, ledgerRows);
  return { ledgerRows, plan };
}

async function recordApplied(client, migration, target) {
  await client.query(
    `INSERT INTO public.schema_migrations
       (sequence, filename, checksum, execution_mode, runner_version, metadata)
     VALUES ($1, $2, $3, 'apply', $4, $5::jsonb)`,
    [
      migration.sequence,
      migration.filename,
      migration.checksum,
      MIGRATION_RUNNER_VERSION,
      JSON.stringify({ target: target ?? 'unspecified' }),
    ],
  );
}

/**
 * A file's own COMMIT ends the runner's transaction, so the ledger row goes in before the file and
 * is committed by whichever COMMIT comes first. A file that commits in stages is recorded after its
 * last one instead: an earlier row would call a half applied file done.
 */
async function applyInTransaction(client, migration, record) {
  const staged = STAGED_COMMIT_BASELINE.has(migration.filename);
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL lock_timeout = '10s'");
    await client.query("SET LOCAL statement_timeout = '120s'");
    if (!staged) await record();
    await client.query(migration.sql);
    if (staged) await record();
    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Preserve the migration error.
    }
    throw error;
  }
}

/** Waiting holds nobody up here, so the build may take as long as a large table needs. */
async function applyConcurrently(client, migration, record) {
  try {
    await client.query("SET lock_timeout = '10min'");
    await client.query("SET statement_timeout = '60min'");
    for (const statement of migration.concurrentStatements) await client.query(statement);
    await record();
  } finally {
    for (const setting of ['lock_timeout', 'statement_timeout']) {
      // A connection that is gone must not hide why the build failed.
      await client.query(`RESET ${setting}`).catch(() => undefined);
    }
  }
}

export async function applyMigrations(client, migrations, options = {}) {
  return withMigrationLock(client, async () => {
    await ensureMigrationLedger(client);
    const { plan } = await inspectMigrationState(client, migrations);
    assertDriftFree(plan);

    const appliedNow = [];
    for (const migration of plan.pending) {
      const startedAt = performance.now();
      const record = () => recordApplied(client, migration, options.target);
      try {
        if (migration.concurrentStatements) await applyConcurrently(client, migration, record);
        else await applyInTransaction(client, migration, record);
        const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
        appliedNow.push({ ...migration, durationMs });
        // The migration is applied and recorded; how long it took is worth no failure.
        await client
          .query('UPDATE public.schema_migrations SET duration_ms = $2 WHERE sequence = $1', [
            migration.sequence,
            durationMs,
          ])
          .catch(() => undefined);
      } catch (error) {
        throw new MigrationContractError(
          `Migration ${migration.filename} failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    const finalState = await inspectMigrationState(client, migrations);
    assertDriftFree(finalState.plan);
    return { appliedNow, ...finalState };
  });
}

function unquoteIdentifier(value) {
  return value.replace(/^"|"$/g, '');
}

export function expectedTablesAfter(migrations) {
  const tables = new Set();
  for (const migration of migrations) {
    const statementPattern =
      /\b(create|drop)\s+table\s+(?:if\s+(?:not\s+)?exists\s+)?(?:public\.)?("[a-zA-Z_][a-zA-Z0-9_]*"|[a-zA-Z_][a-zA-Z0-9_]*)/gi;
    const code = topLevelStatements(migration.sql, {
      preserveQuotedIdentifiers: true,
      expandAnonymousBlocks: true,
    }).join('; ');
    for (const match of code.matchAll(statementPattern)) {
      const action = match[1].toLowerCase();
      const table = unquoteIdentifier(match[2]).toLowerCase();
      if (action === 'create') tables.add(table);
      else tables.delete(table);
    }
  }
  return [...tables].sort();
}

async function assertBaselineSchema(client, migrations) {
  const expectedTables = expectedTablesAfter(migrations);
  const missing = [];
  for (const table of expectedTables) {
    const result = await client.query('SELECT to_regclass($1) AS relation', [`public.${table}`]);
    if (!result.rows[0]?.relation) missing.push(table);
  }
  if (missing.length > 0) {
    throw new MigrationContractError(
      'Cannot baseline: expected schema objects are missing',
      missing.map((table) => `missing table public.${table}`),
    );
  }
  return expectedTables;
}

export async function baselineMigrations(client, migrations, options) {
  return withMigrationLock(client, async () => {
    await ensureMigrationLedger(client);
    const ledgerRows = await readMigrationLedger(client);
    if (ledgerRows.length > 0) {
      throw new MigrationContractError('Baseline requires an empty schema_migrations ledger');
    }

    const through = Number(options.through);
    if (!Number.isInteger(through) || through < 1) {
      throw new MigrationContractError('Baseline requires a positive --through sequence');
    }
    const selected = migrations.filter((migration) => migration.sequence <= through);
    if (selected.length === 0 || selected.at(-1)?.sequence !== through) {
      throw new MigrationContractError(`No migration exists at baseline sequence ${through}`);
    }
    const expectedTables = await assertBaselineSchema(client, selected);

    await client.query('BEGIN');
    try {
      for (const migration of selected) {
        await client.query(
          `INSERT INTO public.schema_migrations
             (sequence, filename, checksum, duration_ms, execution_mode, runner_version, metadata)
           VALUES ($1, $2, $3, 0, 'baseline', $4, $5::jsonb)`,
          [
            migration.sequence,
            migration.filename,
            migration.checksum,
            MIGRATION_RUNNER_VERSION,
            JSON.stringify({
              target: options.target,
              reason: options.reason,
              evidence: options.evidence,
              expectedTableCount: expectedTables.length,
            }),
          ],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Preserve the baseline error.
      }
      throw error;
    }

    const finalState = await inspectMigrationState(client, migrations);
    assertDriftFree(finalState.plan);
    return { baselined: selected, expectedTables, ...finalState };
  });
}

export async function verifyMigrations(client, migrations) {
  const state = await inspectMigrationState(client, migrations);
  assertDriftFree(state.plan);
  if (state.plan.pending.length > 0) {
    throw new MigrationContractError(
      'Database has unapplied migrations',
      state.plan.pending.map((migration) => migration.filename),
    );
  }
  return state;
}

export function ledgerDigest(ledgerRows) {
  const canonical = [...ledgerRows]
    .map((row) => ({ ...row, sequence: Number(row.sequence) }))
    .sort((first, second) => first.sequence - second.sequence)
    .map((row) => `${row.sequence}:${row.filename}:${row.checksum}`)
    .join('\n');
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export async function ensureDeploymentLedger(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migration_deployments (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      surface text NOT NULL CHECK (surface IN ('web', 'gateway')),
      target text NOT NULL CHECK (target IN ('local', 'ci', 'branch', 'staging', 'production')),
      commit_sha text NOT NULL CHECK (commit_sha ~ '^[0-9a-f]{7,40}$'),
      deployment_ref text,
      head_sequence integer NOT NULL CHECK (head_sequence > 0),
      head_filename text NOT NULL,
      head_checksum text NOT NULL CHECK (head_checksum ~ '^[0-9a-f]{64}$'),
      applied_count integer NOT NULL CHECK (applied_count > 0),
      ledger_digest text NOT NULL CHECK (ledger_digest ~ '^[0-9a-f]{64}$'),
      runner_version integer NOT NULL CHECK (runner_version > 0),
      verified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      UNIQUE (surface, target, commit_sha)
    )
  `);
}

function assertDeploymentIdentity({ surface, target, commitSha }) {
  const details = [];
  if (!DEPLOYMENT_SURFACES.includes(surface)) {
    details.push(`surface must be one of ${DEPLOYMENT_SURFACES.join('|')}`);
  }
  if (!MIGRATION_TARGETS.includes(target)) {
    details.push(`target must be one of ${MIGRATION_TARGETS.join('|')}`);
  }
  if (typeof commitSha !== 'string' || !COMMIT_SHA.test(commitSha)) {
    details.push('commit must be a 7-40 character lowercase git sha');
  }
  if (details.length > 0) {
    throw new MigrationContractError('Deployment record identity is incomplete', details);
  }
}

export async function recordDeployment(client, migrations, options) {
  const identity = {
    surface: options.surface,
    target: options.target,
    commitSha: options.commitSha,
  };
  assertDeploymentIdentity(identity);

  const state = await verifyMigrations(client, migrations);
  const head = migrations.at(-1);
  await ensureDeploymentLedger(client);

  const inserted = await client.query(
    `INSERT INTO public.schema_migration_deployments
       (surface, target, commit_sha, deployment_ref, head_sequence, head_filename,
        head_checksum, applied_count, ledger_digest, runner_version, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)
     ON CONFLICT (surface, target, commit_sha) DO UPDATE SET
       deployment_ref = EXCLUDED.deployment_ref,
       head_sequence = EXCLUDED.head_sequence,
       head_filename = EXCLUDED.head_filename,
       head_checksum = EXCLUDED.head_checksum,
       applied_count = EXCLUDED.applied_count,
       ledger_digest = EXCLUDED.ledger_digest,
       runner_version = EXCLUDED.runner_version,
       verified_at = clock_timestamp(),
       metadata = EXCLUDED.metadata
     RETURNING surface, target, commit_sha, deployment_ref, head_sequence, head_filename,
               head_checksum, applied_count, ledger_digest, runner_version, verified_at, metadata`,
    [
      identity.surface,
      identity.target,
      identity.commitSha,
      options.deploymentRef?.trim() || null,
      head.sequence,
      head.filename,
      head.checksum,
      state.plan.applied.length,
      ledgerDigest(state.ledgerRows),
      MIGRATION_RUNNER_VERSION,
      JSON.stringify(options.metadata ?? {}),
    ],
  );

  return { record: inserted.rows[0], ...state };
}

export async function readDeploymentRecords(client, options = {}) {
  const relation = await client.query(
    "SELECT to_regclass('public.schema_migration_deployments') AS relation",
  );
  if (!relation.rows[0]?.relation) return [];

  const limit =
    Number.isInteger(options.limit) && options.limit > 0 ? options.limit : DEPLOYMENT_HISTORY_LIMIT;
  const result = await client.query(
    `SELECT surface, target, commit_sha, deployment_ref, head_sequence, head_filename,
            head_checksum, applied_count, ledger_digest, runner_version, verified_at, metadata
       FROM public.schema_migration_deployments
      WHERE ($1::text IS NULL OR surface = $1)
      ORDER BY verified_at DESC, id DESC
      LIMIT $2`,
    [options.surface ?? null, limit],
  );
  return result.rows;
}
