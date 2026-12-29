import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { DRILL_ERASED_BEFORE_THE_DUMP, DRILL_FIXTURE_USER } from './restore-drill-seed.mjs';

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../apps/web');

/** The list as the backup bucket holds it when one account is erased after the dump was taken. */
export function drillErasureLedger(erasedAt = new Date().toISOString()) {
  return [DRILL_ERASED_BEFORE_THE_DUMP, DRILL_FIXTURE_USER]
    .map((userId) => JSON.stringify({ userId, openedAt: erasedAt, erasedAt }))
    .join('\n');
}

export function replayWithProductCode({ scratchUrl, ledger }) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ['--import', 'tsx', '--conditions=react-server', 'scripts/erasure-replay-drill.mjs'],
      {
        cwd: webRoot,
        env: {
          PATH: process.env.PATH,
          NODE_ENV: 'production',
          AGI_RESTORE_DRILL_SCRATCH_URL: scratchUrl,
          AGI_RESTORE_DRILL_ERASURE_LEDGER: ledger,
        },
      },
    );
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`The erasure replay failed: ${stderr.trim()}`));
      const answer = stdout.trim().split('\n').at(-1) ?? '';
      try {
        resolve(JSON.parse(answer));
      } catch {
        reject(new Error(`The erasure replay gave no report: ${answer.slice(0, 200)}`));
      }
    });
  });
}

async function readSubject(query) {
  const [row] = await query(
    `select exists (select 1 from public.profiles where id = $1) as profile,
            exists (select 1 from public.erasure_tombstones where user_id = $1) as marked,
            exists (select 1 from public.erasure_tombstones
                     where user_id = $1 and erased_at is null) as due`,
    [DRILL_FIXTURE_USER],
  );
  return { profile: row?.profile === true, marked: row?.marked === true, due: row?.due === true };
}

/**
 * An account erased after the dump comes back with a restore. The product's
 * replay has to mark it due again, so that the purge deletes it before anybody
 * is served, and has to leave an erasure the dump already held as finished.
 */
export async function assertErasureReplay({ query, scratchUrl, replay = replayWithProductCode }) {
  const before = await readSubject(query);
  const report = await replay({ scratchUrl, ledger: drillErasureLedger() });
  const after = await readSubject(query);
  const checks = {
    restoreBroughtAccountBack: before.profile && !before.marked,
    accountIsDueAgain:
      after.due && report.reArmed.length === 1 && report.reArmed[0] === DRILL_FIXTURE_USER,
    finishedErasureIsLeftAlone:
      report.present.length === 1 && report.present[0] === DRILL_ERASED_BEFORE_THE_DUMP,
    databaseIsHeldBack: report.safeToPromote === false,
  };
  return { checks, pass: Object.values(checks).every(Boolean) };
}
