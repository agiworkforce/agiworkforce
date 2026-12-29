#!/usr/bin/env node
// Reduces what older rows still hold of Google Places to the place IDs Maps
// Platform lets an app keep: chat messages, shared chats, and the operations,
// events and checkpoints of agent runs. Reads and counts by default; only
// `apply` writes. A second run writes nothing.
import process from 'node:process';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

import { createDatabaseClient } from '@agiworkforce/data-layer';
import { assertMutationTarget, migrationConnectionString } from '../../../scripts/neon-migrate.mjs';
import { resolveOperator } from '../../../scripts/reencrypt.mjs';
import { PLACES_SCRUB_STORES, scrubPlacesContent } from './lib/places-content-scrub.ts';

export function scrubOptions(args, env) {
  const { values, positionals } = parseArgs({
    args: args.filter((value) => value !== '--'),
    allowPositionals: true,
    options: {
      store: { type: 'string', multiple: true },
      target: { type: 'string' },
      'confirm-production': { type: 'boolean', default: false },
    },
  });
  const mode = positionals[0] ?? 'report';
  if (positionals.length > 1 || !['report', 'apply'].includes(mode)) {
    throw new Error('Expected report or apply.');
  }
  const known = Object.keys(PLACES_SCRUB_STORES);
  for (const store of values.store ?? []) {
    if (!known.includes(store)) {
      throw new Error(`Unknown store "${store}". Known: ${known.join(', ')}`);
    }
  }
  const connectionString = migrationConnectionString(env, mode === 'apply' ? 'apply' : 'status');
  if (!connectionString) throw new Error('Export the migration database connection.');
  const options = {
    target: values.target ?? env.AGI_MIGRATION_TARGET,
    confirmProduction: values['confirm-production'],
  };
  if (mode === 'apply') assertMutationTarget(options, connectionString);
  return {
    apply: mode === 'apply',
    operator: mode === 'apply' ? resolveOperator(env) : undefined,
    stores: values.store,
    connectionString,
  };
}

async function main() {
  const { connectionString, ...options } = scrubOptions(process.argv.slice(2), process.env);
  const db = createDatabaseClient({
    connectionString,
    poolSize: 1,
    applicationName: 'agi-places-content-scrub',
  });
  try {
    for (const outcome of await scrubPlacesContent(db, options)) {
      process.stdout.write(`${JSON.stringify({ applied: options.apply, ...outcome })}\n`);
    }
  } finally {
    await db.dispose();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
