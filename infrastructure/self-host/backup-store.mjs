#!/usr/bin/env node

// Keeps the encrypted backups in a private R2 bucket: newest seven always, and one a week for four
// weeks while they fit a byte limit. The files arrive encrypted, so the store never holds readable
// data.
//
//   backup-store.mjs put <file>          upload, read back, compare, then drop what is too old;
//                                        ends with 3 when it is stored but a person must look
//   backup-store.mjs get <file> [name]   the newest one, or the one named
//   backup-store.mjs list
//   backup-store.mjs check               how old the oldest is, and what a person must look at
//   backup-store.mjs accept              the newest one is rightly small; clear old ones again
//
// The bucket itself says which copies there are. Our own file beside them only adds what the bucket
// cannot know, so losing that file never costs a copy.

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
const DAY_MS = 24 * 3_600_000;
const WEEK_MS = 7 * DAY_MS;
/** What the privacy page promises. */
export const PROMISED_DAYS = 35;
const LOOK = 3;

export const madeAgo = (at, now = Date.now()) => {
  const hours = Math.floor((now - Date.parse(at)) / 3_600_000);
  return `made ${at.slice(0, 16).replace('T', ' ')} UTC, ${hours < 48 ? `${hours} hours` : `${Math.floor(hours / 24)} days`} ago`;
};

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
  while (total() > maxBytes && kept.length > DAILY) kept.pop();
  return { kept, dropped: newestFirst.filter((backup) => !kept.includes(backup)) };
}

/** The time a copy was made, read from its name. A name that is not ours has none. */
function madeAt(name) {
  const [, day, hour, minute, second, part] =
    /^backups\/(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z\.tar\.age$/.exec(name) ?? [];
  const at = `${day}T${hour}:${minute}:${second}.${part}Z`;
  return day && !Number.isNaN(Date.parse(at)) ? at : null;
}

const megabytes = (size) => `${(size / 1_000_000).toFixed(1)} MB`;

export function createBackups({ store, maxBytes, now = () => new Date(), log = () => undefined }) {
  const daysOld = (copy) => (now().getTime() - Date.parse(copy.at)) / DAY_MS;

  const readIndex = async () => {
    const found = await store.get(INDEX);
    let index = {};
    try {
      index = JSON.parse(found?.body.toString('utf8') ?? '{}');
    } catch {
      log('Our list of backups is not readable; made again from the store.');
    }
    return {
      etag: found?.etag,
      copies: index.copies ?? [],
      accepted: index.accepted ?? '',
      broken: index.broken ?? [],
    };
  };

  /** Every copy, newest first: what the bucket holds, with the checksums we know. */
  const look = async () => {
    const index = await readIndex();
    const { objects, complete } = await store
      .list(PREFIX)
      .catch(() => ({ objects: [], complete: false }));
    const sums = new Map(index.copies.map((copy) => [copy.name, copy.sha256]));
    const found = objects.flatMap(({ key: name, size }) => {
      const at = madeAt(name ?? '');
      return at && !index.broken.includes(name)
        ? [{ name, at, size, ...(sums.get(name) && { sha256: sums.get(name) }) }]
        : [];
    });
    const seen = new Set(found.map((copy) => copy.name));
    const missing = index.copies.filter((copy) => !seen.has(copy.name));
    const copies = (complete ? found : [...found, ...missing]).sort((a, b) =>
      b.at.localeCompare(a.at),
    );
    // A damaged database makes a small backup, so until somebody has looked the big ones stay.
    const [newest, ...earlier] = copies.filter((copy) => copy.at >= index.accepted);
    const largest = Math.max(0, ...earlier.map((copy) => copy.size));
    return {
      ...index,
      broken: complete
        ? index.broken.filter((name) => objects.some(({ key }) => key === name))
        : index.broken,
      copies,
      complete,
      missing: complete ? missing : [],
      foreign: objects.map(({ key }) => key).filter((name) => !madeAt(name ?? '')),
      shrunk: newest && newest.size * 2 < largest ? { size: newest.size, largest } : null,
    };
  };

  const writeIndex = async ({ etag, copies, accepted, broken }) => {
    const written = await store.put(
      INDEX,
      Buffer.from(JSON.stringify({ accepted, copies, broken })),
      {
        contentType: 'application/json',
        cacheControl: 'no-store',
        condition: etag ? { 'if-match': etag } : { 'if-none-match': '*' },
      },
    );
    if (!written) throw new Error('Another backup ran at the same time; run this again');
  };

  /** What a person must know about the bucket. Nothing is deleted while `held` is true. */
  const remarks = ({ complete, foreign, shrunk, copies }) => {
    const held = !complete || shrunk !== null;
    // Measured by the newest copy, so it says so before the first weekly one has to go.
    const wanted = (copies[0]?.size ?? 0) * (DAILY + WEEKLY);
    const crowded = wanted > maxBytes;
    const lines = [
      !complete && 'Backups: the store did not list everything, so no old copy is deleted.',
      shrunk &&
        `Backups: the newest is ${megabytes(shrunk.size)}, less than half of an earlier one with ${megabytes(shrunk.largest)}. No old copy is deleted by us until you have looked, but the store's own rule deletes at 30 days. If it is right: live.sh accept-small-backup`,
      foreign.length > 0 &&
        `Backups: not made by us and left alone: ${foreign.map((name) => JSON.stringify(name)).join(', ')}`,
      crowded &&
        `Backups: ${DAILY + WEEKLY} copies as large as the newest need ${megabytes(wanted)}, more than the ${megabytes(maxBytes)} allowed. The newest ${DAILY} are always kept, the weekly ones are not. To keep them, raise AGI_BACKUP_MAX_MB in ~/.agi-live/live.env and run: live.sh prepare`,
    ].filter(Boolean);
    return { held, look: held || crowded, lines };
  };

  return {
    list: async () => (await look()).copies,

    /** The day of the oldest copy, or null when the bucket does not say for certain. */
    async oldestDay() {
      const { copies, complete } = await look();
      return complete ? (copies.at(-1)?.at.slice(0, 10) ?? null) : null;
    },

    async check() {
      const found = await look();
      const oldest = found.copies.at(-1);
      const days = oldest ? Math.floor(daysOld(oldest)) : 0;
      const age = !oldest
        ? 'Oldest backup: there is none'
        : days > PROMISED_DAYS
          ? `Oldest backup: ${days} days. We promise ${PROMISED_DAYS}. Look at the bucket's lifecycle rule and its lock in Cloudflare.`
          : `Oldest backup: ${days} days, inside the ${PROMISED_DAYS} we promise`;
      return [age, ...remarks(found).lines];
    },

    async accept() {
      const found = await look();
      const { copies, complete } = found;
      if (!complete || copies.length === 0) throw new Error('The store did not list every copy');
      await writeIndex({ ...found, accepted: copies[0].at });
      return copies[0];
    },

    async put(bytes) {
      const at = now().toISOString();
      const entry = {
        name: `${PREFIX}${at.replace(/[:.]/g, '-')}.tar.age`,
        at,
        size: bytes.length,
        sha256: sha256(bytes),
      };
      const options = { contentType: 'application/octet-stream', cacheControl: 'no-store' };
      if (
        !(await store.put(entry.name, bytes, { ...options, condition: { 'if-none-match': '*' } }))
      )
        throw new Error(`${entry.name} exists already`);
      const stored = await store.get(entry.name);
      if (!stored || sha256(stored.body) !== entry.sha256) {
        // The lock may keep it for days, so it is written down as broken and never handed out.
        const index = await readIndex();
        await writeIndex({ ...index, broken: [...index.broken, entry.name] });
        throw new Error('The backup reads back different from what was sent');
      }

      const found = await look();
      const others = found.copies.filter((copy) => copy.name !== entry.name);
      // A listing without the copy we just read back is not to be believed.
      if (others.length === found.copies.length) found.complete = false;
      const { held, look: mustLook, lines } = remarks(found);
      const copies = [entry, ...others];
      const { kept } = held
        ? { kept: copies }
        : planKept([entry, ...others.filter((copy) => daysOld(copy) <= PROMISED_DAYS)], maxBytes);
      await writeIndex({ ...found, copies: kept });

      const refused = [];
      const old = others.filter((copy) => !kept.includes(copy)).map((copy) => copy.name);
      for (const name of [...old, ...(held ? [] : found.broken)])
        await store.delete(name).catch(() => refused.push(name));
      if (refused.length > 0) log(`${refused.length} old copies are locked; tried again next time`);
      lines.forEach((line) => log(line));
      return { entry, kept: kept.length, held, look: mustLook };
    },

    async get(name) {
      const { copies, missing } = await look();
      const entry = name ? copies.find((copy) => copy.name === name) : copies[0];
      if (!entry) throw new Error('There is no such backup');
      if (missing.some((copy) => copy.at > entry.at))
        log(`A newer copy than ${entry.name} was made and is no longer in the store.`);
      const stored = await store.get(entry.name);
      if (!stored || (entry.sha256 && sha256(stored.body) !== entry.sha256))
        throw new Error(`${entry.name} is missing or damaged`);
      if (!entry.sha256) log('Its checksum is not known; that it opens and restores proves it.');
      return { entry, bytes: stored.body };
    },
  };
}

export function storeFromEnvironment(environment) {
  const [accessKeyId, secretAccessKey] = readFileSync(environment.AGI_BACKUP_KEYS_FILE, 'utf8')
    .split('\n')
    .map((line) => line.trim());
  return createObjectStore({
    endpoint: environment.AGI_BACKUP_ENDPOINT,
    bucket: environment.AGI_BACKUP_BUCKET,
    accessKeyId,
    secretAccessKey,
  });
}

async function main() {
  const [command, file, name] = process.argv.slice(2);
  const backups = createBackups({
    maxBytes: Number(process.env.AGI_BACKUP_MAX_MB) * 1_000_000,
    // What `list` prints is read by live.sh, so only the copies themselves go there.
    log: (line) => (command === 'list' ? console.error(line) : console.log(line)),
    store: storeFromEnvironment(process.env),
  });
  if (command === 'put') {
    const { entry, kept, look } = await backups.put(readFileSync(file));
    console.log(`${entry.name}, ${megabytes(entry.size)}, ${kept} kept`);
    if (look) process.exitCode = LOOK;
  } else if (command === 'get') {
    const { entry, bytes } = await backups.get(name);
    writeFileSync(file, bytes, { mode: 0o600 });
    console.log(entry.name);
  } else if (command === 'list') {
    for (const { name: key, at, size } of await backups.list())
      console.log(`${key}  ${megabytes(size)}  ${madeAgo(at)}`);
  } else if (command === 'check') console.log((await backups.check()).join('\n'));
  else if (command === 'accept') console.log(`Accepted: ${(await backups.accept()).name}`);
  else throw new Error('usage: backup-store.mjs put|get|list|check|accept');
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`Stopped: ${error.message}`);
    process.exitCode = 1;
  });
}
