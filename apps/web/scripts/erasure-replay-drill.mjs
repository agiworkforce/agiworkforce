#!/usr/bin/env node
// The erasure step of scripts/db-restore-drill-logical.mjs, which starts this
// file. It runs the product's own replay over a restored scratch database, with
// the list of erased accounts the drill hands it in place of the backup bucket.
import process from 'node:process';

import { PostgresDatabaseAdapter } from '@agiworkforce/data-layer';
import {
  ERASURE_LEDGER_KEY,
  isSafeToPromote,
  replayErasureTombstones,
} from '../lib/server/erasure-tombstones.ts';

async function main() {
  const connectionString = process.env['AGI_RESTORE_DRILL_SCRATCH_URL'];
  const ledger = process.env['AGI_RESTORE_DRILL_ERASURE_LEDGER'];
  if (!connectionString || !ledger) {
    throw new Error('Started by scripts/db-restore-drill-logical.mjs, not by hand.');
  }
  const store = {
    get: async (_bucket, key) =>
      key === ERASURE_LEDGER_KEY ? { data: new TextEncoder().encode(ledger) } : null,
  };
  const db = new PostgresDatabaseAdapter({ connectionString, poolSize: 1 });
  try {
    const report = await replayErasureTombstones(db, {
      target: { store, bucket: 'restore-drill', region: 'local', endpoint: undefined },
    });
    process.stdout.write(
      `${JSON.stringify({
        reArmed: report.reArmed,
        present: report.present,
        safeToPromote: isSafeToPromote(report),
      })}\n`,
    );
  } finally {
    await db.dispose();
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
