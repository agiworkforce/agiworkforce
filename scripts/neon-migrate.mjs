#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import process from 'node:process';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from 'pg';
import {
  DEPLOYMENT_SURFACES,
  MIGRATION_TARGETS,
  MigrationContractError,
  applyMigrations,
  baselineMigrations,
  inspectMigrationState,
  loadMigrationInventory,
  readDeploymentRecords,
  recordDeployment,
  verifyMigrations,
} from './lib/neon-migrations.mjs';

const COMMANDS = new Set([
  'inventory',
  'status',
  'apply',
  'verify',
  'baseline',
  'record',
  'deployments',
]);
const TARGETS = new Set(MIGRATION_TARGETS);
const TARGET_LIST = MIGRATION_TARGETS.join('|');
const HOSTED_TARGETS = new Set(['staging', 'production']);
const PRODUCTION_RECORD_PATH = fileURLToPath(
  new URL('./config/production-migrations-applied.json', import.meta.url),
);
const LOCKING_COMMANDS = new Set(['apply', 'baseline']);
const POOLED_ENDPOINT = /^([^.]+)-pooler\./iu;

export function parseCliArgs(argv) {
  const options = {
    command: null,
    target: process.env.AGI_MIGRATION_TARGET,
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
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--') continue;
    if (!argument.startsWith('-') && options.command === null) {
      options.command = argument;
    } else if (argument === '--target') {
      options.target = argv[++index];
    } else if (argument === '--through') {
      options.through = argv[++index];
    } else if (argument === '--reason') {
      options.reason = argv[++index];
    } else if (argument === '--evidence') {
      options.evidence = argv[++index];
    } else if (argument === '--surface') {
      options.surface = argv[++index];
    } else if (argument === '--commit') {
      options.commit = argv[++index];
    } else if (argument === '--deployment-ref') {
      options.deploymentRef = argv[++index];
    } else if (argument === '--limit') {
      options.limit = Number(argv[++index]);
    } else if (argument === '--confirm-baseline') {
      options.confirmBaseline = true;
    } else if (argument === '--confirm-production') {
      options.confirmProduction = true;
    } else if (argument === '--tunnel') {
      options.tunnel = true;
    } else if (argument === '--record-differs') {
      options.recordDiffers = true;
    } else if (argument === '--json') {
      options.json = true;
    } else if (argument === '--help' || argument === '-h') {
      options.command = 'help';
    } else {
      throw new MigrationContractError(`Unknown argument: ${argument}`);
    }
  }
  options.command ??= 'status';
  return options;
}

export function migrationConnectionString(env, command) {
  const connectionString = env.AGI_DATABASE_URL ?? env.DATABASE_URL ?? env.NEON_DATABASE_URL;
  if (!connectionString || !LOCKING_COMMANDS.has(command)) return connectionString;
  const { hostname } = new URL(connectionString);
  if (!POOLED_ENDPOINT.test(hostname)) return connectionString;
  const direct = hostname.replace(POOLED_ENDPOINT, '$1.');
  const pooledHost = new RegExp(`(?<=[@/])${hostname.replaceAll('.', '\\.')}(?=[:/?#]|$)`, 'iu');
  const directString = connectionString.replace(pooledHost, direct);
  if (new URL(directString).hostname !== direct) {
    throw new MigrationContractError(
      `${command} could not derive the direct endpoint from the -pooler connection string`,
    );
  }
  return directString;
}

function inferLocalTarget(connectionString) {
  const hostname = new URL(connectionString).hostname;
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
}

export function databaseLabel(connectionString) {
  const { host, pathname } = new URL(connectionString);
  return `${host}${pathname}`;
}

/**
 * A database that is not where production's record says is another one, was restored to an earlier
 * moment, or took an apply that nobody wrote down. The ledger cannot tell which, so a person says.
 */
export function assertAtRecordedProduction(ledgerRows, recordedThrough, recordDiffers) {
  const applied = Math.max(0, ...ledgerRows.map((row) => Number(row.sequence)));
  if (applied === recordedThrough) return null;
  const [has, recorded] = [applied, recordedThrough].map((value) => String(value).padStart(4, '0'));
  const difference = `This database is at migration ${has} and scripts/config/production-migrations-applied.json says that production is at ${recorded}. Either this is another database, such as staging, or ${
    applied < recordedThrough
      ? 'production was restored to an earlier moment'
      : 'the last apply was not written down'
  }.`;
  if (recordDiffers) return `${difference} Write the number it ends at into that file`;
  throw new MigrationContractError(
    `${difference} Nothing was changed. Check the host: if it is production's, run this again with --record-differs`,
  );
}

export function assertMutationTarget(options, connectionString) {
  options.target ??= inferLocalTarget(connectionString) ? 'local' : undefined;
  if (!options.target || !TARGETS.has(options.target)) {
    throw new MigrationContractError(
      `Mutating commands require --target ${TARGET_LIST} (or AGI_MIGRATION_TARGET)`,
    );
  }
  if (options.target === 'local' && !inferLocalTarget(connectionString)) {
    throw new MigrationContractError('--target local refuses a non-local database host');
  }
  if (HOSTED_TARGETS.has(options.target) && inferLocalTarget(connectionString) && !options.tunnel) {
    throw new MigrationContractError(
      `--target ${options.target} refuses ${databaseLabel(connectionString)}, a database on this computer. Export the ${options.target} address as AGI_DATABASE_URL, which wins over DATABASE_URL, or add --tunnel when this address is forwarded to the ${options.target} host`,
    );
  }
  if (options.target === 'production' && !options.confirmProduction) {
    throw new MigrationContractError('Production mutation requires --confirm-production');
  }
}

function printHelp() {
  console.log(`Usage:
  pnpm db:migrate -- inventory
  pnpm db:migrate -- status
  pnpm db:migrate -- apply --target ${TARGET_LIST}
  pnpm db:migrate -- verify
  pnpm db:migrate -- record --surface web|gateway --commit SHA \\
    --target ${TARGET_LIST} [--confirm-production] [--deployment-ref URL]
  pnpm db:migrate -- deployments [--surface web|gateway] [--limit N]
  pnpm db:migrate -- baseline --through N --reason TEXT --evidence TEXT \\
    --target branch|production --confirm-baseline [--confirm-production]

Connection precedence: AGI_DATABASE_URL, DATABASE_URL, NEON_DATABASE_URL.
staging and production refuse a database on this computer; --tunnel says the address is
forwarded to the real host. apply --target production also refuses a database that is not where
scripts/config/production-migrations-applied.json says; --record-differs says it is production all
the same, restored to an earlier moment or migrated without writing it down.
apply and baseline hold a session advisory lock, which a Neon -pooler endpoint
cannot keep, so they connect to the matching direct endpoint instead.
The runner reads process.env only. It names the host and the database, never the login, and
nothing in CI, whose logs anyone can read.`);
}

function reportState(state, options) {
  const payload = {
    applied: state.plan.applied.length,
    pending: state.plan.pending.length,
    drift: state.plan.drift,
    pendingFiles: state.plan.pending.map((migration) => migration.filename),
  };
  if (options.json) console.log(JSON.stringify(payload, null, 2));
  else {
    console.log(
      `migration state: ${payload.applied} applied, ${payload.pending} pending, ${payload.drift.length} drift`,
    );
    for (const filename of payload.pendingFiles) console.log(`- pending ${filename}`);
    for (const detail of payload.drift) console.log(`- drift ${detail}`);
  }
}

function reportDeploymentRecord(record, options) {
  if (options.json) {
    console.log(JSON.stringify(record, null, 2));
    return;
  }
  console.log(
    `recorded ${record.surface} ${record.target} deployment ${record.commit_sha} at migration ` +
      `${record.head_filename} (${record.applied_count} applied, ledger ${record.ledger_digest.slice(0, 12)})`,
  );
}

function reportDeploymentHistory(records, options) {
  if (options.json) {
    console.log(JSON.stringify(records, null, 2));
    return;
  }
  if (records.length === 0) {
    console.log('no migration deployment records');
    return;
  }
  for (const record of records) {
    console.log(
      `${new Date(record.verified_at).toISOString()} ${record.surface} ${record.target} ` +
        `${record.commit_sha} ${record.head_filename} (${record.applied_count} applied)`,
    );
  }
}

async function execute(argv = process.argv.slice(2), env = process.env) {
  const options = parseCliArgs(argv);
  if (options.command === 'help') {
    printHelp();
    return;
  }
  if (!COMMANDS.has(options.command)) {
    throw new MigrationContractError(`Unknown command: ${options.command}`);
  }

  const migrations = loadMigrationInventory();
  if (options.command === 'inventory') {
    const payload = {
      count: migrations.length,
      first: migrations[0].filename,
      latest: migrations.at(-1).filename,
    };
    if (options.json) console.log(JSON.stringify(payload, null, 2));
    else
      console.log(
        `migration inventory: ${payload.count} files (${payload.first}..${payload.latest})`,
      );
    return;
  }

  const connectionString = migrationConnectionString(env, options.command);
  if (!connectionString) {
    throw new MigrationContractError(
      'AGI_DATABASE_URL, DATABASE_URL, or NEON_DATABASE_URL must be exported',
    );
  }
  if (
    options.command === 'apply' ||
    options.command === 'baseline' ||
    options.command === 'record'
  ) {
    assertMutationTarget(options, connectionString);
  }
  if (options.command === 'baseline') {
    if (!options.confirmBaseline) {
      throw new MigrationContractError('Baseline requires --confirm-baseline');
    }
    if (!['branch', 'production'].includes(options.target)) {
      throw new MigrationContractError('Baseline is allowed only for --target branch|production');
    }
    if (!options.reason?.trim() || !options.evidence?.trim()) {
      throw new MigrationContractError('Baseline requires non-empty --reason and --evidence');
    }
  }

  if (!env.CI) console.error(`database: ${databaseLabel(connectionString)}`);
  const client = new Client({
    connectionString,
    application_name: 'agiworkforce-migration-runner',
  });
  await client.connect();
  try {
    if (options.command === 'status') {
      reportState(await inspectMigrationState(client, migrations), options);
      return;
    }
    if (options.command === 'verify') {
      const state = await verifyMigrations(client, migrations);
      reportState(state, options);
      return;
    }
    if (options.command === 'record') {
      const result = await recordDeployment(client, migrations, {
        surface: options.surface,
        target: options.target,
        commitSha: options.commit ?? env.GITHUB_SHA,
        deploymentRef: options.deploymentRef,
      });
      reportDeploymentRecord(result.record, options);
      return;
    }
    if (options.command === 'deployments') {
      if (options.surface !== undefined && !DEPLOYMENT_SURFACES.includes(options.surface)) {
        throw new MigrationContractError(
          `Unknown surface: ${options.surface} (expected ${DEPLOYMENT_SURFACES.join('|')})`,
        );
      }
      const records = await readDeploymentRecords(client, {
        surface: options.surface,
        limit: options.limit,
      });
      reportDeploymentHistory(records, options);
      return;
    }
    if (options.command === 'apply') {
      if (options.target === 'production') {
        const { appliedThrough } = JSON.parse(readFileSync(PRODUCTION_RECORD_PATH, 'utf8'));
        const { ledgerRows } = await inspectMigrationState(client, migrations);
        const warning = assertAtRecordedProduction(
          ledgerRows,
          appliedThrough,
          options.recordDiffers,
        );
        if (warning) console.error(`warning: ${warning}`);
      }
      const result = await applyMigrations(client, migrations, { target: options.target });
      for (const migration of result.appliedNow) {
        console.log(`applied ${migration.filename} (${migration.durationMs}ms)`);
      }
      reportState(result, options);
      return;
    }
    const result = await baselineMigrations(client, migrations, {
      through: options.through,
      target: options.target,
      reason: options.reason.trim(),
      evidence: options.evidence.trim(),
    });
    console.log(`baselined ${result.baselined.length} migrations after schema verification`);
    reportState(result, options);
  } finally {
    await client.end();
  }
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  try {
    await execute(argv, env);
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    if (error instanceof MigrationContractError) {
      for (const detail of error.details) console.error(`- ${detail}`);
    }
    return 1;
  }
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) process.exitCode = await main();
