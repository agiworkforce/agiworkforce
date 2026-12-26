import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

const script = fileURLToPath(new URL('./heavy-job.sh', import.meta.url));
let dir;
let started;

/** Runs a job under the lock on any machine, with locks of its own. */
function job(name, command) {
  const child = spawn('bash', [script, 'sh', '-c', `echo ${name} >> "${dir}/order"; ${command}`], {
    env: {
      ...process.env,
      AGI_UNLOCKED_MACHINE_GB: '1000000',
      AGI_HEAVY_MIN_FREE_GB: '0',
      AGI_HEAVY_SLOTS: '1',
      AGI_HEAVY_LOCK_DIR: dir,
    },
    stdio: 'ignore',
  });
  child.done = new Promise((resolve) => child.once('exit', resolve));
  started.push(child);
  return child;
}

const waiting = () =>
  readdirSync(join(dir, 'agi-heavy.queue')).filter((name) => !name.startsWith('.')).length;
const order = () => readFileSync(join(dir, 'order'), 'utf8').trim().split('\n');

async function until(check) {
  for (let tries = 0; tries < 200; tries += 1) {
    try {
      if (check()) return;
    } catch {
      // The file or folder is not there yet.
    }
    await sleep(50);
  }
  assert.fail('waited 10 seconds');
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'heavy-job-'));
  started = [];
});

afterEach(() => {
  for (const child of started) child.kill('SIGKILL');
  rmSync(dir, { recursive: true, force: true });
});

test('jobs get the slot in the order they came', async () => {
  const first = job('first', `while [ ! -e "${dir}/go" ]; do sleep 0.05; done`);
  await until(() => order().length === 1);
  const names = ['second', 'third', 'fourth', 'fifth'];
  const rest = [];
  for (const [index, name] of names.entries()) {
    rest.push(job(name, 'true'));
    await until(() => waiting() === index + 1);
  }
  writeFileSync(join(dir, 'go'), '');
  await Promise.all([first, ...rest].map((child) => child.done));
  assert.deepEqual(order(), ['first', ...names]);
  assert.equal(waiting(), 0);
});

test('a job that ends while it waits does not hold up the ones behind it', async () => {
  const first = job('first', `while [ ! -e "${dir}/go" ]; do sleep 0.05; done`);
  await until(() => order().length === 1);
  const gone = job('gone', 'true');
  await until(() => waiting() === 1);
  const last = job('last', 'true');
  await until(() => waiting() === 2);
  gone.kill('SIGKILL');
  await gone.done;
  writeFileSync(join(dir, 'go'), '');
  await Promise.all([first.done, last.done]);
  assert.deepEqual(order(), ['first', 'last']);
  assert.equal(waiting(), 0);
});
