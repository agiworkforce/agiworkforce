#!/usr/bin/env node

// Calls the scheduled routes of vercel.json on a server of our own, as the hosting platform does.
// The schedule is read from the file of the running release, so there is no second copy.

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import console from 'node:console';
import path from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, URL } from 'node:url';

import { lastDue, minuteOf, parseSchedule } from './cron.mjs';

const CRON_PREFIX = '/api/cron/';
const MINUTE_MS = 60_000;
/** A run missed while the machine was off is made up once, unless it is older than this. */
const CATCH_UP_MS = 26 * 60 * MINUTE_MS;
/** Longer than the longest scheduled route may take on the hosting platform. */
const RUN_TIMEOUT_MS = 15 * MINUTE_MS;
const RUNS_AT_ONCE = 3;
/** The web app was not reached at all, for example during an update, so asking again is safe. */
const NOT_REACHED = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH']);
const ATTEMPTS = 20;
const RETRY_MS = 15_000;

export function loadJobs(source) {
  const { crons } = JSON.parse(source);
  if (!Array.isArray(crons) || crons.length === 0) throw new Error('No scheduled route was found');
  return crons.map(({ path: route, schedule }) => {
    if (typeof route !== 'string' || !route.startsWith(CRON_PREFIX) || /[\s?#]|\.\./.test(route)) {
      throw new Error(`${JSON.stringify(route)} is not a scheduled route`);
    }
    return { route, schedule: parseSchedule(schedule) };
  });
}

/** The minute each route was last started, on disk, so a restart never runs a job twice. */
export function openLedger(file) {
  let runs = {};
  try {
    runs = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return {
    last: (route) => (Number.isSafeInteger(runs[route]) ? runs[route] : null),
    record(route, minute) {
      runs = { ...runs, [route]: minute };
      writeFileSync(`${file}.part`, JSON.stringify(runs), { mode: 0o600 });
      renameSync(`${file}.part`, file);
    },
  };
}

function call({ target, route, secret, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const request = http.request(
      new URL(route, target),
      { headers: { authorization: `Bearer ${secret}`, 'user-agent': 'agi-scheduler' } },
      (response) => {
        response.resume();
        response.on('end', () => resolve(response.statusCode));
        response.on('error', reject);
      },
    );
    // The job itself goes on inside the app, and nothing here can end it. The open connection tells
    // when it does; asking the kernel for signs of life notices an app that is gone without a word.
    request.setTimeout(timeoutMs, () => {
      const ended = new Promise((settle) => request.once('close', settle));
      request.socket.setKeepAlive(true, MINUTE_MS).unref();
      reject(Object.assign(new Error('it took too long and still runs'), { ended }));
    });
    request.on('error', reject);
    request.end();
  });
}

export function createScheduler({
  jobs,
  ledger,
  target,
  secret,
  log,
  now = Date.now,
  timeoutMs = RUN_TIMEOUT_MS,
  retryMs = RETRY_MS,
}) {
  const running = new Set();
  const waiting = [];
  const settled = new Set();
  let active = 0;

  const reach = async (route) => {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await call({ target, route, secret, timeoutMs });
      } catch (error) {
        if (!NOT_REACHED.has(error.code) || attempt === ATTEMPTS) throw error;
        await sleep(retryMs);
      }
    }
  };
  const run = async ({ route, minute }) => {
    const started = now();
    let ended;
    try {
      const status = await reach(route);
      log({ route, due: new Date(minute).toISOString(), status, ms: now() - started });
    } catch (error) {
      log({ route, due: new Date(minute).toISOString(), error: error.message });
      ended = error.ended;
    }
    if (ended) {
      ended.then(() => {
        running.delete(route);
        log({ route, late: 'the run that took too long ended', ms: now() - started });
      });
    } else running.delete(route);
    active -= 1;
    next();
  };
  const next = () => {
    while (active < RUNS_AT_ONCE && waiting.length > 0) {
      active += 1;
      const work = run(waiting.shift());
      settled.add(work);
      work.finally(() => settled.delete(work));
    }
  };

  return {
    tick() {
      const current = minuteOf(now());
      for (const { route, schedule } of jobs) {
        let previous = ledger.last(route);
        if (previous === null) {
          // A new installation owes nothing for the past.
          previous = current - MINUTE_MS;
          ledger.record(route, previous);
        }
        const due = lastDue(schedule, Math.max(previous, current - CATCH_UP_MS), current);
        if (due === null) continue;
        ledger.record(route, due);
        if (running.has(route)) {
          log({ route, due: new Date(due).toISOString(), skipped: 'the previous run is not done' });
          continue;
        }
        running.add(route);
        waiting.push({ route, minute: due });
      }
      next();
    },
    async idle() {
      while (settled.size > 0) await Promise.all(settled);
    },
  };
}

async function main() {
  const environment = process.env;
  const jobs = loadJobs(readFileSync(environment.AGI_SCHEDULE_FILE, 'utf8'));
  const secret = readFileSync(environment.AGI_CRON_SECRET_FILE, 'utf8').trim();
  if (secret.length < 32) throw new Error('The schedule secret needs at least 32 characters');
  const log = (entry) => console.log(JSON.stringify({ at: new Date().toISOString(), ...entry }));
  const scheduler = createScheduler({
    jobs,
    ledger: openLedger(environment.AGI_SCHEDULER_STATE),
    target: environment.AGI_SCHEDULER_TARGET,
    secret,
    log,
  });
  let stopping = false;
  const stopped = new globalThis.AbortController();
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => {
      stopping = true;
      stopped.abort();
    });
  }
  let was;
  while (!stopping) {
    const on = existsSync(environment.AGI_SCHEDULER_SWITCH);
    if (on !== was) log({ jobs: jobs.length, on });
    was = on;
    if (on) scheduler.tick();
    const wait = MINUTE_MS - (Date.now() % MINUTE_MS) + 250;
    await sleep(wait, undefined, { signal: stopped.signal }).catch(() => undefined);
  }
  await scheduler.idle();
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
