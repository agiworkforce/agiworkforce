#!/usr/bin/env node

// The workflow library's local store keeps every finished run for ever, with what people wrote in
// it. This removes runs that ended more than a week ago, and text of that age whose run is gone. A run
// that waits or sleeps is never touched.
//
//   prune-workflows.mjs <folder>

import console from 'node:console';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const KEEP_MS = 7 * 24 * 3_600_000;
const ENDED = new Set(['completed', 'failed', 'cancelled']);
/** Named `<run>-<something>`; a hook is named after itself and says its run inside. */
const BY_RUN = ['events', 'steps', 'waits'];

export function pruneWorkflows(folder, now = Date.now(), log = () => {}) {
  /** A power cut can leave a file empty or cut off. It is named, and never stops the clean-up. */
  const read = (file) => {
    try {
      return JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      log(`Cannot be read: ${file}`);
      return {};
    }
  };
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
  const ofOld = new Set();
  const ofOthers = new Set();
  let allRead = true;
  for (const [directory, file] of list('streams/runs')) {
    if (!/^wrun_\w+\.json$/.test(file)) continue;
    const isOld = old.has(file.replace(/\.json$/, ''));
    const { streams } = read(path.join(directory, file));
    if (!streams && !isOld) allRead = false;
    for (const name of streams ?? []) (isOld ? ofOld : ofOthers).add(name);
  }
  /** Of an old run, or old and in no list: the list that named it was cut off. */
  const isDone = (directory, file) => {
    const stream = file.replace(/-[^-]+$/, '');
    if (ofOld.has(stream)) return true;
    const isLost = allRead && !ofOthers.has(stream);
    return isLost && now - statSync(path.join(directory, file)).mtimeMs > KEEP_MS;
  };
  const doomed = [
    ...BY_RUN.flatMap(list).filter(([, file]) => old.has(file.split('-')[0])),
    ...list('hooks').filter(
      ([directory, file]) =>
        file.endsWith('.json') && old.has(read(path.join(directory, file)).runId),
    ),
    ...list('streams/chunks').filter(([directory, file]) => isDone(directory, file)),
    ...list('streams/runs').filter(([, file]) => old.has(file.replace(/\.json$/, ''))),
    // The run itself goes last, so a stopped clean-up is finished the next night.
    ...list('runs').filter(([, file]) => old.has(file.replace(/\.json$/, ''))),
  ];
  for (const [directory, file] of doomed) rmSync(path.join(directory, file), { force: true });
  return old.size;
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const removed = pruneWorkflows(process.argv[2], Date.now(), (line) => console.error(line));
  console.log(`${removed} finished workflow runs removed`);
}
