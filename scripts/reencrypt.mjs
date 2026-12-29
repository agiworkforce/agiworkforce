#!/usr/bin/env node
import process from 'node:process';
import { pathToFileURL } from 'node:url';

import {
  deriveTenantKeyRing,
  loadKeyRing,
  openEnvelope,
  sealEnvelope,
} from '../apps/web/lib/crypto/envelope.ts';

const CONNECTOR_KEY = {
  keyEnv: 'CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY',
  keyEncoding: 'hex',
  legacyLayout: 'hex-triple',
  versionedReaderReady: true,
};

export const REENCRYPT_TARGETS = {
  'connector-grants': {
    table: 'public.connector_oauth_grants',
    idColumn: 'id',
    keyVersionColumn: 'token_key_version',
    secretColumns: ['access_token_enc', 'refresh_token_enc'],
    purposes: {
      access_token_enc: 'oauth-access-token',
      refresh_token_enc: 'oauth-refresh-token',
    },
    keyEnv: 'CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY',
    keyEncoding: 'hex',
    legacyLayout: 'hex-triple',
    versionedReaderReady: true,
  },
  'custom-connectors': {
    table: 'public.user_custom_connectors',
    idColumn: 'id',
    keyVersionColumn: 'auth_header_key_version',
    secretColumns: ['auth_header_enc'],
    purposes: { auth_header_enc: 'custom-connector-auth-header' },
    keyEnv: 'CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY',
    keyEncoding: 'hex',
    legacyLayout: 'hex-triple',
    versionedReaderReady: true,
  },
  'github-installations': {
    table: 'public.github_installations',
    idColumn: 'id',
    keyVersionColumn: 'access_token_key_version',
    secretColumns: ['access_token_enc'],
    keyEnv: 'GITHUB_TOKEN_ENCRYPTION_KEY',
    keyEncoding: 'hex',
    legacyLayout: 'hex-triple',
    versionedReaderReady: true,
  },
  'two-factor': {
    table: 'public.user_two_factor',
    idColumn: 'user_id',
    keyVersionColumn: 'totp_secret_key_version',
    secretColumns: ['totp_secret_enc'],
    keyEnv: 'TOTP_ENCRYPTION_KEY',
    keyEncoding: 'utf8',
    legacyLayout: 'b64-iv-ct-tag',
    plaintextValue: /^[A-Z2-7]+$/,
    versionedReaderReady: true,
  },
  // The targets below have no key-version column. The sweep opens every row and
  // rewrites the ones that did not open under the active key.
  'custom-connector-oauth-clients': {
    ...CONNECTOR_KEY,
    table: 'public.user_custom_connectors',
    idColumn: 'id',
    secretColumns: ['oauth_client_secret_enc'],
    purposes: { oauth_client_secret_enc: 'oauth-client-secret' },
  },
  'mcp-oauth-clients': {
    ...CONNECTOR_KEY,
    table: 'public.mcp_oauth_clients',
    idColumn: 'issuer',
    secretColumns: ['client_secret_enc'],
    purposes: { client_secret_enc: 'oauth-client-secret' },
  },
  'bank-accounts': {
    ...CONNECTOR_KEY,
    table: 'public.bank_account_items',
    idColumn: 'id',
    secretColumns: ['access_token_enc'],
    purposes: { access_token_enc: 'plaid-access-token' },
  },
  'slack-installations': {
    ...CONNECTOR_KEY,
    table: 'public.slack_installations',
    idColumn: 'id',
    secretColumns: ['bot_token_enc'],
    purposes: { bot_token_enc: 'slack-bot-token' },
  },
  // These two are sealed under a key derived per tenant and always carry their
  // context. The derivation and the context are the sealing module's own.
  'developer-webhooks': {
    ...CONNECTOR_KEY,
    table: 'public.developer_webhook_endpoints',
    idColumn: 'id',
    secretColumns: ['secret_enc'],
    tenantColumn: 'user_id',
    tenantKeyPrefix: 'developer-webhooks:',
    contextPrefix: 'developer-webhook-endpoint:',
  },
  'audit-destinations': {
    ...CONNECTOR_KEY,
    table: 'public.organization_audit_destinations',
    idColumn: 'organization_id',
    secretColumns: ['secret_ciphertext'],
    tenantColumn: 'organization_id',
    tenantKeyPrefix: '',
    contextPrefix: 'organization-audit-destination:',
    // A workspace with its own key is moved by runOrganizationKeyRewrap.
    rowFilter: `not exists (select 1 from public.organization_encryption_keys own_key
                      where own_key.organization_id = organization_audit_destinations.organization_id)`,
  },
};

const DEFAULT_BATCH_SIZE = 200;
const MAX_NAMED_ROWS = 100;

function isSkippableValue(target, value) {
  return Boolean(target.plaintextValue?.test(value));
}

function selectedColumns(target) {
  const columns = [target.idColumn, target.keyVersionColumn, target.tenantColumn].filter(Boolean);
  return [...new Set([...columns, ...target.secretColumns])].join(', ');
}

function rowsLeftToMove(target, afterCursor) {
  const limitAt = target.keyVersionColumn ? 2 : 1;
  const conditions = target.keyVersionColumn
    ? [`${target.keyVersionColumn} <> $1`]
    : [`(${target.secretColumns.map((column) => `${column} is not null`).join(' or ')})`];
  if (target.rowFilter) conditions.push(target.rowFilter);
  if (afterCursor) conditions.push(`${target.idColumn} > $${limitAt + 1}`);
  return `select ${selectedColumns(target)}
         from ${target.table}
        where ${conditions.join('\n          and ')}
        order by ${target.idColumn}
        limit $${limitAt}`;
}

function sealingOf(target, ring, row, column) {
  if (target.contextPrefix !== undefined) {
    const context = `${target.contextPrefix}${row[target.idColumn]}`;
    return {
      ring: deriveTenantKeyRing(ring, `${target.tenantKeyPrefix}${row[target.tenantColumn]}`),
      context,
      openContext: { value: context, acceptUnbound: false },
    };
  }
  const context = target.purposes?.[column];
  return {
    ring,
    context,
    openContext: context === undefined ? undefined : { value: context, acceptUnbound: true },
  };
}

/**
 * Who is running the patch. An unattended rotation records the workflow actor;
 * a hand-run one has to name a person, because a ledger row that says only
 * 'scripts/reencrypt.mjs' cannot answer who decided to rewrite the column.
 */
export function resolveOperator(env = process.env) {
  const operator = env['AGI_DB_OPERATOR'] ?? env['GITHUB_ACTOR'] ?? '';
  const trimmed = operator.trim();
  if (trimmed.length === 0) {
    throw new Error(
      'AGI_DB_OPERATOR must name the person or system running this rotation. Writing to a ' +
        'production table without one is a manual DB patch with no audit.',
    );
  }
  return trimmed.slice(0, 200);
}

function openStored(target, ring, row, column) {
  const sealing = sealingOf(target, ring, row, column);
  const opened = openEnvelope(sealing.ring, row[column], target.legacyLayout, sealing.openContext);
  return { opened, sealing };
}

/** Opens a random sample of the rows a finished sweep must have moved. */
export async function sampleSweptRows({ target, ring, client, sampleSize }) {
  const moved = target.keyVersionColumn ? `${target.keyVersionColumn} = $1` : null;
  const conditions = [moved, target.rowFilter].filter(Boolean);
  const rows = await client.query(
    `select ${selectedColumns(target)} from ${target.table}` +
      `${conditions.length > 0 ? ` where ${conditions.join(' and ')}` : ''}` +
      ` order by random() limit $${moved ? 2 : 1}`,
    moved ? [ring.active.id, sampleSize] : [sampleSize],
  );

  let checked = 0;
  let failed = 0;
  for (const row of rows) {
    for (const column of target.secretColumns) {
      if (!row[column]) continue;
      checked += 1;
      try {
        if (openStored(target, ring, row, column).opened.keyId !== ring.active.id) failed += 1;
      } catch {
        failed += 1;
      }
    }
  }
  return { checked, failed };
}

export async function reencryptTarget({
  target,
  ring,
  client,
  apply = false,
  format = 'preserve',
  batchSize = DEFAULT_BATCH_SIZE,
  audit = null,
}) {
  const outcome = {
    scanned: 0,
    rewritten: 0,
    stamped: 0,
    plaintext: 0,
    changedMeanwhile: 0,
    unreadable: [],
  };

  // Rows moved before a failure were moved: the audit says so whatever ended the sweep.
  try {
    await sweepRows({ target, ring, client, apply, format, batchSize }, outcome);
  } finally {
    if (apply && audit) await audit(outcome);
  }
  return outcome;
}

async function sweepRows({ target, ring, client, apply, format, batchSize }, outcome) {
  const activeId = ring.active.id;
  const columns = target.secretColumns;
  let cursor = null;
  for (;;) {
    const params = target.keyVersionColumn ? [activeId, batchSize] : [batchSize];
    if (cursor !== null) params.push(cursor);
    const rows = await client.query(rowsLeftToMove(target, cursor !== null), params);
    if (rows.length === 0) break;
    cursor = rows[rows.length - 1][target.idColumn];

    for (const row of rows) {
      outcome.scanned += 1;

      if (columns.some((column) => row[column] && isSkippableValue(target, row[column]))) {
        outcome.plaintext += 1;
        continue;
      }

      const updates = [];
      let unreadableColumn = null;
      for (const column of columns) {
        const value = row[column];
        if (value === null || value === undefined || value === '') continue;
        // A row goes back with the binding it came with: binding a legacy row
        // is scripts/reseal-connector-secrets.mjs's job, not the rotation's.
        let stored;
        try {
          stored = openStored(target, ring, row, column);
        } catch {
          unreadableColumn = column;
          break;
        }
        const { opened, sealing } = stored;
        const layout = format === 'versioned' ? 'versioned' : opened.layout;
        if (opened.keyId === activeId && opened.layout === layout) continue;
        const context = opened.contextBound ? sealing.context : undefined;
        updates.push([
          column,
          value,
          sealEnvelope(sealing.ring, opened.plaintext, layout, context),
        ]);
      }
      // The row stays whole and keeps its key version, so the next sweep finds it again.
      if (unreadableColumn !== null) {
        outcome.unreadable.push({ id: String(row[target.idColumn]), column: unreadableColumn });
        continue;
      }
      if (updates.length === 0 && !target.keyVersionColumn) continue;

      const values = [row[target.idColumn]];
      const bind = (value) => `$${values.push(value)}`;
      const assignments = updates.map(([column, , sealed]) => `${column} = ${bind(sealed)}`);
      if (target.keyVersionColumn) {
        assignments.push(`${target.keyVersionColumn} = ${bind(activeId)}`);
      }
      // A token the product replaced since this row was read stays: writing the
      // old one back would cut the connection off.
      const unchanged = updates.map(([column, before]) => ` and ${column} = ${bind(before)}`);

      if (apply) {
        const written = await client.query(
          `update ${target.table} set ${assignments.join(', ')} ` +
            `where ${target.idColumn} = $1${unchanged.join('')} returning ${target.idColumn}`,
          values,
        );
        if (written.length === 0) {
          outcome.changedMeanwhile += 1;
          continue;
        }
      }
      if (updates.length > 0) outcome.rewritten += 1;
      else outcome.stamped += 1;
    }
  }
}

export async function recordKeyRotationAudit({
  client,
  name,
  target,
  keyVersion,
  outcome,
  operator = null,
}) {
  const details = {
    resourceType: 'encryption_key',
    resource_type: 'encryption_key',
    resourceId: name,
    resource_id: name,
    resourceName: target.table,
    keyVersion,
    // A stamped row was written too: counting only rewrites reports 0 for a
    // sweep that touched every row in the table.
    count: outcome.rewritten + outcome.stamped,
    rewritten: outcome.rewritten,
    stamped: outcome.stamped,
    scanned: outcome.scanned,
    plaintextSkipped: outcome.plaintext,
    changedMeanwhile: outcome.changedMeanwhile ?? 0,
    unreadable: outcome.unreadable?.length ?? 0,
    operator,
    source: 'scripts/reencrypt.mjs',
  };
  await client.query(
    `insert into security_audit_logs (user_id, event_type, severity, ip_address, user_agent, endpoint, details)
     values (null, $1, $2, null, null, null, $3)`,
    ['encryption_key_rotated', 'warning', JSON.stringify(details)],
  );
}

export function assertFormatSupported(names, format) {
  if (format !== 'versioned') return;
  for (const name of names) {
    const target = REENCRYPT_TARGETS[name];
    if (!target.versionedReaderReady) {
      throw new Error(
        `${name} (${target.table}) cannot take --format=versioned: its production reader ` +
          'does not decrypt through lib/crypto/envelope.ts yet, so the value would be ' +
          'unreadable. Migrate the reader first, then set versionedReaderReady in this file.',
      );
    }
  }
}

function parseArgs(argv) {
  const args = { target: null, apply: false, format: 'preserve' };
  for (const arg of argv) {
    if (arg === '--apply') args.apply = true;
    else if (arg.startsWith('--target=')) args.target = arg.slice('--target='.length);
    else if (arg.startsWith('--format=')) args.format = arg.slice('--format='.length);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!args.target) {
    throw new Error(
      `--target=<name> is required. Known targets: ${Object.keys(REENCRYPT_TARGETS).join(', ')}, all`,
    );
  }
  if (args.target !== 'all' && !REENCRYPT_TARGETS[args.target]) {
    throw new Error(`Unknown target "${args.target}"`);
  }
  if (args.format !== 'preserve' && args.format !== 'versioned') {
    throw new Error('--format must be "preserve" or "versioned"');
  }
  return args;
}

/**
 * Sweeps the named targets one after another and answers whether every row could be opened. A
 * target that fails does not keep the later ones from their sweep. A row that cannot be opened is
 * named by table, column and id, never by what it holds.
 */
export async function runSweep({
  names,
  client,
  apply,
  format,
  operator,
  ringFor = (target) => loadKeyRing(target.keyEnv, { encoding: target.keyEncoding }),
  print = console,
}) {
  let complete = true;
  for (const name of names) {
    const target = REENCRYPT_TARGETS[name];
    try {
      const ring = ringFor(target);
      const outcome = await reencryptTarget({
        target,
        ring,
        client,
        apply,
        format,
        audit: (written) =>
          recordKeyRotationAudit({
            client,
            name,
            target,
            keyVersion: ring.active.id,
            outcome: written,
            operator,
          }),
      });
      print.log(
        `${apply ? 'rotated' : 'would rotate'} ${name} -> key ${ring.active.id}: ` +
          `scanned=${outcome.scanned} rewritten=${outcome.rewritten} ` +
          `stamped=${outcome.stamped} plaintext=${outcome.plaintext} ` +
          `changedMeanwhile=${outcome.changedMeanwhile} unreadable=${outcome.unreadable.length}`,
      );
      if (outcome.changedMeanwhile > 0) {
        print.log(`${name}: run it again, rows changed while it ran and were left alone.`);
      }
      if (outcome.unreadable.length > 0) complete = false;
      for (const { id, column } of outcome.unreadable.slice(0, MAX_NAMED_ROWS)) {
        print.error(
          `${name}: ${target.table}.${column} of ${target.idColumn}=${id} does not open under any ` +
            'configured key and was left as it is.',
        );
      }
      if (outcome.unreadable.length > MAX_NAMED_ROWS) {
        print.error(`${name}: and ${outcome.unreadable.length - MAX_NAMED_ROWS} more.`);
      }
    } catch (error) {
      complete = false;
      print.error(`${name}: stopped, ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return complete;
}

async function main(argv) {
  const args = parseArgs(argv);
  const names = args.target === 'all' ? Object.keys(REENCRYPT_TARGETS) : [args.target];
  assertFormatSupported(names, args.format);
  const operator = args.apply ? resolveOperator() : null;

  const databaseUrl = process.env['NEON_DATABASE_URL'] ?? process.env['DATABASE_URL'];
  if (!databaseUrl) {
    throw new Error('NEON_DATABASE_URL (or DATABASE_URL) must be set');
  }

  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(databaseUrl);
  const client = { query: (text, params) => sql.query(text, params) };

  const complete = await runSweep({
    names,
    client,
    apply: args.apply,
    format: args.format,
    operator,
  });

  if (!args.apply) {
    console.log('Dry run. Re-run with --apply to write.');
  }
  if (!complete) {
    console.error('Not every row was moved. Keep the retired key until the rows named above are.');
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
