import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import test from 'node:test';
import { setImmediate, setTimeout } from 'node:timers';
import { fileURLToPath, URL } from 'node:url';

import { isDue, lastDue, parseSchedule } from './cron.mjs';
import { createScheduler, loadJobs, openLedger } from './scheduler.mjs';

const SECRET = 's'.repeat(40);
const VERCEL = readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8');
const at = (text) => Date.parse(text);

async function standIn(t, answer = (_request, response) => response.end('{}')) {
  const calls = [];
  const server = http.createServer((request, response) => {
    calls.push({ route: request.url, method: request.method, ...request.headers });
    answer(request, response);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.closeAllConnections() ?? server.close());
  return { calls, target: `http://127.0.0.1:${server.address().port}` };
}

function scratch(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'agi-scheduler-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('every schedule of vercel.json is read, and only from there', () => {
  const jobs = loadJobs(VERCEL);
  assert.equal(jobs.length, JSON.parse(VERCEL).crons.length);
  assert.ok(jobs.length > 40);
  for (const { route, schedule } of jobs) {
    const day = lastDue(schedule, at('2026-12-01T00:00:00Z'), at('2027-01-06T00:00:00Z'));
    assert.ok(day, `${route} is never due`);
  }
  assert.throws(() => loadJobs('{"crons":[]}'), /No scheduled route/);
  assert.throws(
    () => loadJobs('{"crons":[{"path":"/api/me","schedule":"* * * * *"}]}'),
    /not a scheduled route/,
  );
});

test('expressions mean what the platform says they mean', () => {
  const due = (expression, time) => isDue(parseSchedule(expression), at(time));
  assert.ok(due('*/15 * * * *', '2026-12-25T10:45:00Z'));
  assert.ok(!due('*/15 * * * *', '2026-12-25T10:46:00Z'));
  assert.ok(due('4,19,34,49 * * * *', '2026-12-25T10:34:00Z'));
  assert.ok(due('0 6 5 * *', '2027-01-05T06:00:00Z'));
  assert.ok(!due('0 6 5 * *', '2027-01-06T06:00:00Z'));
  assert.ok(due('0 0 * * 0', '2026-12-27T00:00:00Z'));
  assert.ok(due('10-20/5 * * * *', '2026-12-25T10:15:00Z'));
  for (const bad of [
    '* * * *',
    '60 * * * *',
    '*/0 * * * *',
    'x * * * *',
    '0 0 1 * 1',
    '5-1 * * * *',
  ])
    assert.throws(() => parseSchedule(bad), undefined, bad);
});

test('a due route is called once, on its minute, with the secret', async (t) => {
  const { calls, target } = await standIn(t);
  let time = at('2026-12-25T06:59:30Z');
  const scheduler = createScheduler({
    jobs: loadJobs(
      '{"crons":[{"path":"/api/cron/a","schedule":"0 7 * * *"},{"path":"/api/cron/b","schedule":"*/5 * * * *"}]}',
    ),
    ledger: openLedger(path.join(scratch(t), 'state.json')),
    target,
    secret: SECRET,
    log: () => undefined,
    now: () => time,
  });
  scheduler.tick();
  await scheduler.idle();
  assert.deepEqual(calls, []);
  for (time = at('2026-12-25T07:00:00Z'); time < at('2026-12-25T07:06:00Z'); time += 20_000) {
    scheduler.tick();
    await scheduler.idle();
  }
  assert.deepEqual(calls.map((call) => call.route).sort(), [
    '/api/cron/a',
    '/api/cron/b',
    '/api/cron/b',
  ]);
  for (const call of calls) {
    assert.equal(call.authorization, `Bearer ${SECRET}`);
    assert.equal(call.method, 'GET');
  }
});

test('a restart repeats nothing, and makes up one missed run after a power cut', async (t) => {
  const { calls, target } = await standIn(t);
  const file = path.join(scratch(t), 'state.json');
  let time = at('2026-12-25T00:00:05Z');
  const start = () =>
    createScheduler({
      jobs: loadJobs('{"crons":[{"path":"/api/cron/daily","schedule":"0 0 * * *"}]}'),
      ledger: openLedger(file),
      target,
      secret: SECRET,
      log: () => undefined,
      now: () => time,
    });
  const tick = async () => {
    const scheduler = start();
    scheduler.tick();
    await scheduler.idle();
    return calls.length;
  };
  assert.equal(await tick(), 1);
  assert.equal(await tick(), 1);
  time = at('2026-12-28T09:00:00Z');
  assert.equal(await tick(), 2);
  assert.equal(await tick(), 2);
  time = at('2027-01-02T03:00:00Z');
  assert.equal(await tick(), 3);
});

test('a slow run is never started twice, and a failing one does not stop the rest', async (t) => {
  let release;
  const { calls, target } = await standIn(t, (request, response) => {
    if (request.url.endsWith('slow')) release = () => response.end();
    else {
      response.statusCode = 500;
      response.end();
    }
  });
  let time = at('2026-12-25T10:00:00Z');
  const lines = [];
  const scheduler = createScheduler({
    jobs: loadJobs(
      '{"crons":[{"path":"/api/cron/slow","schedule":"* * * * *"},{"path":"/api/cron/bad","schedule":"* * * * *"}]}',
    ),
    ledger: openLedger(path.join(scratch(t), 'state.json')),
    target,
    secret: SECRET,
    log: (line) => lines.push(line),
    now: () => time,
  });
  scheduler.tick();
  while (!release || !lines.some((line) => line.status === 500))
    await new Promise((resolve) => setImmediate(resolve));
  time += 60_000;
  scheduler.tick();
  release();
  await scheduler.idle();
  assert.equal(calls.filter((call) => call.route.endsWith('slow')).length, 1);
  assert.equal(calls.filter((call) => call.route.endsWith('bad')).length, 2);
  assert.ok(lines.some((line) => /not done/.test(line.skipped ?? '')));
  assert.ok(!JSON.stringify(lines).includes(SECRET));
});

test('a run that hangs gets no second copy beside it, holds nobody up, and may return once it ended', async (t) => {
  const hanging = [];
  const { calls, target } = await standIn(t, (request, response) => {
    if (request.url.endsWith('hang')) hanging.push(response);
    else response.end();
  });
  let time = at('2026-12-25T10:00:00Z');
  const lines = [];
  const scheduler = createScheduler({
    jobs: loadJobs(
      '{"crons":[{"path":"/api/cron/hang","schedule":"* * * * *"},{"path":"/api/cron/b","schedule":"* * * * *"}]}',
    ),
    ledger: openLedger(path.join(scratch(t), 'state.json')),
    target,
    secret: SECRET,
    log: (line) => lines.push(line),
    now: () => time,
    timeoutMs: 50,
  });
  const minute = async () => {
    scheduler.tick();
    await scheduler.idle();
    time += 60_000;
  };
  const asked = (name) => calls.filter((call) => call.route.endsWith(name)).length;
  await minute();
  assert.ok(lines.some((line) => /too long/.test(line.error ?? '')));
  await minute();
  assert.deepEqual([asked('hang'), asked('b')], [1, 2]);
  // The app was started again, or the job came to its end after all.
  hanging[0].destroy();
  while (!lines.some((line) => /ended/.test(line.late ?? '')))
    await new Promise((resolve) => setImmediate(resolve));
  await minute();
  assert.deepEqual([asked('hang'), asked('b')], [2, 3]);
});

test('a web app that is still starting is asked again', async (t) => {
  const { calls, target } = await standIn(t);
  const { port } = new URL(target);
  const closed = http.createServer();
  await new Promise((resolve) => closed.listen(0, '127.0.0.1', resolve));
  const free = closed.address().port;
  await new Promise((resolve) => closed.close(resolve));
  const scheduler = createScheduler({
    jobs: loadJobs('{"crons":[{"path":"/api/cron/a","schedule":"* * * * *"}]}'),
    ledger: openLedger(path.join(scratch(t), 'state.json')),
    target: `http://127.0.0.1:${free}`,
    secret: SECRET,
    log: () => undefined,
    retryMs: 20,
  });
  scheduler.tick();
  const late = http.createServer((request, response) =>
    http.get({ port, path: request.url, headers: request.headers }, (answer) => {
      answer.resume();
      response.end();
    }),
  );
  setTimeout(() => late.listen(free, '127.0.0.1'), 70);
  t.after(() => late.close());
  await scheduler.idle();
  assert.equal(calls.length, 1);
});

test('the process runs from files, keeps the secret out of its command line and stops cleanly', async (t) => {
  const { calls, target } = await standIn(t);
  const directory = scratch(t);
  const { writeFileSync } = await import('node:fs');
  writeFileSync(
    path.join(directory, 'vercel.json'),
    '{"crons":[{"path":"/api/cron/a","schedule":"* * * * *"}]}',
  );
  writeFileSync(path.join(directory, 'secret'), `${SECRET}\n`);
  writeFileSync(path.join(directory, 'on'), '');
  const child = spawn(
    process.execPath,
    [fileURLToPath(new URL('./scheduler.mjs', import.meta.url))],
    {
      env: {
        AGI_SCHEDULE_FILE: path.join(directory, 'vercel.json'),
        AGI_CRON_SECRET_FILE: path.join(directory, 'secret'),
        AGI_SCHEDULER_STATE: path.join(directory, 'state.json'),
        AGI_SCHEDULER_TARGET: target,
        AGI_SCHEDULER_SWITCH: path.join(directory, 'on'),
      },
    },
  );
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (output += data));
  while (calls.length === 0) await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(!child.spawnargs.join(' ').includes(SECRET));
  child.kill('SIGTERM');
  assert.equal(await new Promise((resolve) => child.on('exit', resolve)), 0);
  assert.equal(calls.length, 1);
  assert.ok(!output.includes(SECRET));
});

test('the process calls nothing before it is switched on, and owes nothing for that time', async (t) => {
  const { calls, target } = await standIn(t);
  const directory = scratch(t);
  const { existsSync, writeFileSync } = await import('node:fs');
  writeFileSync(
    path.join(directory, 'vercel.json'),
    '{"crons":[{"path":"/api/cron/a","schedule":"* * * * *"}]}',
  );
  writeFileSync(path.join(directory, 'secret'), `${SECRET}\n`);
  const child = spawn(
    process.execPath,
    [fileURLToPath(new URL('./scheduler.mjs', import.meta.url))],
    {
      env: {
        AGI_SCHEDULE_FILE: path.join(directory, 'vercel.json'),
        AGI_CRON_SECRET_FILE: path.join(directory, 'secret'),
        AGI_SCHEDULER_STATE: path.join(directory, 'state.json'),
        AGI_SCHEDULER_TARGET: target,
        AGI_SCHEDULER_SWITCH: path.join(directory, 'on'),
      },
    },
  );
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (output += data));
  while (!output.includes('"jobs":1')) await new Promise((resolve) => setTimeout(resolve, 20));
  await new Promise((resolve) => setTimeout(resolve, 300));
  child.kill('SIGTERM');
  assert.equal(await new Promise((resolve) => child.on('exit', resolve)), 0);
  assert.deepEqual(calls, []);
  assert.match(output, /"on":false/);
  assert.ok(!existsSync(path.join(directory, 'state.json')));
});
