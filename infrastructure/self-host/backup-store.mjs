#!/usr/bin/env node

// Keeps the encrypted backups in a private R2 bucket: newest seven, one a week for four weeks,
// inside a byte limit. The files arrive encrypted, so the store never holds readable data.
//
//   backup-store.mjs put <file>          upload, read back, compare, then drop what is too old
//   backup-store.mjs get <file> [name]   the newest one, or the one named
//   backup-store.mjs list

import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import console from 'node:console';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { createObjectStore } from '../../scripts/lib/object-store.mjs';

const INDEX = 'index/backups.json';
const PREFIX = 'backups/';
const DAILY = 7;
const WEEKLY = 4;
const WEEK_MS = 7 * 24 * 3_600_000;

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function planKept(backups, maxBytes) {
  const newestFirst = [...backups].sort((a, b) => b.at.localeCompare(a.at));
  const weeks = new Set();
  const kept = newestFirst.filter((backup, index) => {
    const week = Math.floor(Date.parse(backup.at) / WEEK_MS);
    const firstOfWeek = !weeks.has(week) && weeks.size < WEEKLY;
    if (firstOfWeek) weeks.add(week);
    return index < DAILY || firstOfWeek;
  });
  const total = () => kept.reduce((sum, backup) => sum + backup.size, 0);
  while (total() > maxBytes && kept.length > 1) kept.pop();
  if (total() > maxBytes) throw new Error('One backup alone is larger than AGI_BACKUP_MAX_MB');
  return { kept, dropped: newestFirst.filter((backup) => !kept.includes(backup)) };
}

export function createBackups({ store, maxBytes, now = () => new Date(), log = () => undefined }) {
  const read = async () => {
    const found = await store.get(INDEX);
    return { etag: found?.etag, backups: found ? JSON.parse(found.body.toString('utf8')) : [] };
  };
  return {
    list: async () => (await read()).backups,
    async put(bytes) {
      const at = now().toISOString();
      const entry = {
        name: `${PREFIX}${at.replace(/[:.]/g, '-')}.tar.age`,
        at,
        size: bytes.length,
        sha256: sha256(bytes),
      };
      const { etag, backups } = await read();
      const { kept, dropped } = planKept([entry, ...backups], maxBytes);
      const options = { contentType: 'application/octet-stream', cacheControl: 'no-store' };
      if (
        !(await store.put(entry.name, bytes, { ...options, condition: { 'if-none-match': '*' } }))
      )
        throw new Error(`${entry.name} exists already`);
      const stored = await store.get(entry.name);
      if (!stored || sha256(stored.body) !== entry.sha256)
        throw new Error('The backup reads back different from what was sent');
      const written = await store.put(INDEX, Buffer.from(`${JSON.stringify(kept)}\n`), {
        contentType: 'application/json',
        cacheControl: 'no-store',
        condition: etag ? { 'if-match': etag } : { 'if-none-match': '*' },
      });
      if (!written) throw new Error('Another backup ran at the same time; run this again');
      for (const old of dropped) {
        // A bucket lock may still protect it; that is the lock doing its work.
        await store.delete(old.name).catch((error) => log(`kept by the store: ${error.message}`));
      }
      return { entry, kept: kept.length };
    },
    async get(name) {
      const backups = (await read()).backups;
      const entry = name ? backups.find((backup) => backup.name === name) : backups[0];
      if (!entry) throw new Error('There is no such backup');
      const stored = await store.get(entry.name);
      if (!stored || sha256(stored.body) !== entry.sha256)
        throw new Error(`${entry.name} is missing or damaged`);
      return { entry, bytes: stored.body };
    },
  };
}

async function main() {
  const [command, file, name] = process.argv.slice(2);
  const [accessKeyId, secretAccessKey] = readFileSync(process.env.AGI_BACKUP_KEYS_FILE, 'utf8')
    .split('\n')
    .map((line) => line.trim());
  const backups = createBackups({
    maxBytes: Number(process.env.AGI_BACKUP_MAX_MB) * 1_000_000,
    log: (line) => console.log(line),
    store: createObjectStore({
      endpoint: process.env.AGI_BACKUP_ENDPOINT,
      bucket: process.env.AGI_BACKUP_BUCKET,
      accessKeyId,
      secretAccessKey,
    }),
  });
  if (command === 'put') {
    const { entry, kept } = await backups.put(readFileSync(file));
    console.log(`${entry.name}, ${(entry.size / 1_000_000).toFixed(1)} MB, ${kept} kept`);
  } else if (command === 'get') {
    const { entry, bytes } = await backups.get(name);
    writeFileSync(file, bytes, { mode: 0o600 });
    console.log(entry.name);
  } else if (command === 'list') {
    for (const { name: key, size } of await backups.list())
      console.log(`${key}  ${(size / 1_000_000).toFixed(1)} MB`);
  } else throw new Error('usage: backup-store.mjs put|get|list');
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`Stopped: ${error.message}`);
    process.exitCode = 1;
  });
}
