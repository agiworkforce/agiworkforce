#!/usr/bin/env node

// The workflow library's local store keeps every finished run for ever, with what people wrote in
// it. This removes runs that ended more than a week ago. A run that waits or sleeps is never touched.
//
//   prune-workflows.mjs <folder>

import console from 'node:console';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const KEEP_MS = 7 * 24 * 3_600_000;
const ENDED = new Set(['completed', 'failed', 'cancelled']);
/** Named `<run>-<something>`; a hook is named after itself and says its run inside. */
const BY_RUN = ['events', 'steps', 'waits'];

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));

export function pruneWorkflows(folder, now = Date.now()) {
  const list = (name) => {
    const directory = path.join(folder, name);
    return existsSync(directory) ? readdirSync(directory).map((file) => [directory, file]) : [];
  };
  const old = new Set();
  for (const [directory, file] of list('runs')) {
    if (!/^wrun_\w+\.json$/.test(file)) continue;
    const run = read(path.join(directory, file));
    const ended = Date.parse(run.completedAt ?? run.updatedAt);
    if (ENDED.has(run.status) && now - ended > KEEP_MS) old.add(run.runId);
  }
  if (old.size === 0) return 0;
  const streams = new Set();
  for (const id of old) {
    const file = path.join(folder, 'streams/runs', `${id}.json`);
    if (existsSync(file)) for (const name of read(file).streams ?? []) streams.add(name);
  }
  const doomed = [
    ...BY_RUN.flatMap(list).filter(([, file]) => old.has(file.split('-')[0])),
    ...list('hooks').filter(
      ([directory, file]) =>
        file.endsWith('.json') && old.has(read(path.join(directory, file)).runId),
    ),
    ...list('streams/chunks').filter(([, file]) => streams.has(file.replace(/-[^-]+$/, ''))),
    ...list('streams/runs').filter(([, file]) => old.has(file.replace(/\.json$/, ''))),
    // The run itself goes last, so a stopped clean-up is finished the next night.
    ...list('runs').filter(([, file]) => old.has(file.replace(/\.json$/, ''))),
  ];
  for (const [directory, file] of doomed) rmSync(path.join(directory, file), { force: true });
  return old.size;
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  console.log(`${pruneWorkflows(process.argv[2])} finished workflow runs removed`);
}
