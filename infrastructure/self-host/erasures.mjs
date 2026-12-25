#!/usr/bin/env node

// Remembers, outside the database, whose account was deleted, so a restored backup cannot bring
// anybody back. The list holds keyed hashes, never an account id: without the key, which only the
// machine and the encrypted backups have, it names nobody. A line stays only while a stored backup
// could still bring that person back.
//
//   erasures.mjs save    account ids on standard input, as `agi-db erased` writes them; the list
//                        in the store gains what is new
//   erasures.mjs match <time>   the account ids of a restored database on standard input, and when
//                        that copy was made; prints the ones that must be deleted again, as
//                        `agi-db erase-again` reads them

import { Buffer } from 'node:buffer';
import console from 'node:console';
import { createHash, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { createBackups, storeFromEnvironment } from './backup-store.mjs';

const KEY = 'erasures/list.json';
const ATTEMPTS = 5;
/** What the privacy page promises. */
const KEPT_DAYS = 60;
const DAY_MS = 24 * 3_600_000;

const hashOf = (id, secret) => createHmac('sha256', secret).update(id).digest('hex');
/** Says which key made a list without giving the key away. */
const fingerprint = (secret) =>
  createHash('sha256').update(`erasures:${secret}`).digest('hex').slice(0, 16);

const linesOf = (text) =>
  text
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [kind, id, due] = line.split('|');
      if (!['erased', 'due', 'account'].includes(kind) || !id)
        throw new Error('A line is not readable');
      return { kind, id, due };
    });

async function read(store, secret) {
  const found = await store.get(KEY);
  if (!found) return { etag: null, list: null };
  const list = JSON.parse(found.body.toString('utf8'));
  if (list.key !== fingerprint(secret)) {
    throw new Error('The list of deleted accounts belongs to another key; restore that key first');
  }
  return { etag: found.etag, list };
}

const dayOf = (time) => new Date(time).toISOString().slice(0, 10);
const later = (one, other) => (one > other ? one : other);

/**
 * A deletion that happened has the day it was finished. One that is only planned has its date, and
 * leaves the list when the account is there without a date, because the person changed their mind.
 * An account or workspace that is merely missing, deleted or lost in a damaged database, stays with
 * the day it was first missed.
 *
 * After KEPT_DAYS a line goes, but only when every stored backup was made after that day. `oldestDay`
 * answers null when the bucket does not say for certain, and then every line stays. `from` is the
 * time before which the list can no longer answer.
 */
export async function saveErasures({ store, secret, text, oldestDay, now = () => new Date() }) {
  const lines = linesOf(text);
  const today = dayOf(now());
  const expired = dayOf(now().getTime() - KEPT_DAYS * DAY_MS);
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const { etag, list } = await read(store, secret);
    let from = list ? (list.from ?? '') : now().toISOString();
    // A list from before the days were kept is an array.
    const erased = new Map(
      Array.isArray(list?.erased)
        ? list.erased.map((hash) => [hash, today])
        : Object.entries(list?.erased ?? {}),
    );
    const due = new Map(
      Object.entries(list?.due ?? {}).map(([hash, plan]) => [
        hash,
        typeof plan === 'string' ? { date: plan } : plan,
      ]),
    );
    const present = new Set();
    for (const { kind, id, due: time } of lines) {
      const hash = hashOf(id, secret);
      if (kind === 'erased') {
        // Without a time the deletion is still running, so its day is not known before it ends.
        const day = time ? dayOf(time) : today;
        // Finished before the time from which the list answers: no copy it answers for has them.
        if (day >= from.slice(0, 10)) erased.set(hash, later(erased.get(hash) ?? '', day));
      } else if (time) {
        present.add(hash);
        due.set(hash, { date: time });
      } else due.delete(hash);
    }
    for (const [hash, plan] of due) {
      if (erased.has(hash)) due.delete(hash);
      else if (!present.has(hash)) due.set(hash, { ...plan, missed: plan.missed ?? today });
    }

    const dayOfLine = [
      ...[...erased].map(([hash, day]) => [erased, hash, day]),
      ...[...due].map(([hash, plan]) => [due, hash, plan.missed]),
    ].filter(([, , day]) => day && day <= expired);
    const oldest = dayOfLine.length > 0 ? await oldestDay().catch(() => null) : null;
    for (const [lineOf, hash, day] of dayOfLine) {
      if (!oldest || oldest <= day) continue;
      lineOf.delete(hash);
      from = later(from, new Date(Date.parse(day) + DAY_MS).toISOString());
    }

    const sorted = (map) =>
      Object.fromEntries([...map].sort(([one], [other]) => (one < other ? -1 : 1)));
    const next = { key: fingerprint(secret), from, erased: sorted(erased), due: sorted(due) };
    const result = { erased: erased.size };
    if (list && JSON.stringify(next) === JSON.stringify(list)) return { ...result, written: false };
    const written = await store.put(KEY, Buffer.from(JSON.stringify(next)), {
      contentType: 'application/json',
      cacheControl: 'no-store',
      condition: etag ? { 'if-match': etag } : { 'if-none-match': '*' },
    });
    if (written) return { ...result, written: true };
  }
  throw new Error('The list of deleted accounts kept changing; run this again');
}

/** No list means nobody knows who was deleted, which is not the same as nobody was. */
export async function matchErasures({ store, secret, text, made }) {
  const { list } = await read(store, secret);
  if (!list)
    throw new Error(
      'There is no list of deleted accounts, so nobody can say who must stay deleted',
    );
  if (!made || Number.isNaN(Date.parse(made)))
    throw new Error('This copy does not say when it was made');
  if (new Date(made).toISOString() < (list.from ?? ''))
    throw new Error(
      `This copy is from ${made}, and the list of deleted accounts only answers from ${list.from} on. People deleted before that would come back. Use a newer copy`,
    );
  return linesOf(text).flatMap(({ id }) => {
    const hash = hashOf(id, secret);
    const wasErased = Array.isArray(list.erased) ? list.erased.includes(hash) : list.erased[hash];
    if (wasErased) return [`erased|${id}|`];
    const plan = list.due[hash];
    return plan ? [`due|${id}|${plan.date ?? plan}`] : [];
  });
}

async function main() {
  const [command, made] = process.argv.slice(2);
  const store = storeFromEnvironment(process.env);
  const options = {
    store,
    made,
    oldestDay: () => createBackups({ store }).oldestDay(),
    secret: readFileSync(process.env.AGI_ERASURE_KEY_FILE, 'utf8').trim(),
    text: readFileSync(0, 'utf8'),
  };
  if (options.secret.length < 32) throw new Error('The key for deleted accounts is missing');
  if (command === 'save') {
    const { erased, written } = await saveErasures(options);
    if (written) console.log(`${erased} deleted accounts remembered`);
  } else if (command === 'match') {
    for (const line of await matchErasures(options)) console.log(line);
  } else throw new Error('usage: erasures.mjs save|match <time>');
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`Stopped: ${error.message}`);
    process.exitCode = 1;
  });
}
