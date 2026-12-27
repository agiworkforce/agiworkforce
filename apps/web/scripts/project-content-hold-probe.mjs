#!/usr/bin/env node

/**
 * Asks a database that carries the whole migration chain which function answers for a legal hold
 * on project content. `test:knowledge-lifecycle` proves what the canonical function does, on a
 * fixture that holds only the migrations it needs; this proves that the chain ends with that one.
 */

import process from 'node:process';
import { PostgresDatabaseAdapter } from '@agiworkforce/data-layer';
import { assertProjectContentHoldBinding } from './lib/project-content-hold-binding.ts';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

function connection(argv) {
  const args = argv.filter((value) => value !== '--');
  if (args.length !== 2 || args[0] !== '--target' || !['local', 'ci'].includes(args[1])) {
    throw new Error('Project content hold probe requires --target local|ci');
  }
  const connectionString =
    process.env.AGI_DATABASE_URL ?? process.env.DATABASE_URL ?? process.env.NEON_DATABASE_URL;
  if (!connectionString) {
    throw new Error('AGI_DATABASE_URL, DATABASE_URL, or NEON_DATABASE_URL must be exported');
  }
  if (!LOCAL_HOSTS.includes(new URL(connectionString).hostname)) {
    throw new Error(`--target ${args[1]} refuses a non-local database host`);
  }
  return connectionString;
}

const db = new PostgresDatabaseAdapter({
  connectionString: connection(process.argv.slice(2)),
  poolSize: 1,
  applicationName: 'agiworkforce-project-content-hold-probe',
});
try {
  await db.transaction((tx) =>
    assertProjectContentHoldBinding((sql, params) => tx.query(sql, params)),
  );
  console.log('Project content hold probe passed: the chain ends with the canonical function');
} finally {
  await db.dispose();
}
