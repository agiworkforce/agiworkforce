import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';

// Every path the runner derives from the home directory lands in a throwaway one.
const HOME = fs.mkdtempSync(path.join(tmpdir(), 'remote-job-home-'));
process.env.HOME = HOME;
const scratchDirs = [HOME];
after(() => {
  for (const dir of scratchDirs) fs.rmSync(dir, { recursive: true, force: true });
});

const {
  EXIT_OUTPUT_CLOSED,
  EXIT_RUNNER,
  KEY_VARIABLE,
  PATCH_APPLY_ARGS,
  acquireSlot,
  appendLedger,
  assertSafeCommand,
  buildPlan,
  isSecretPath,
  jobLimits,
  makePatch,
  monthUsage,
  parseArgs,
  parseNameStatus,
  patchPaths,
  readDevApiKey,
  releaseSlot,
  runRemote,
  selectChanges,
  slotsInUse,
} = await import('./remote-job.mjs');

const SCRIPT = fileURLToPath(new URL('./remote-job.mjs', import.meta.url));
const FAKE_KEY = 'e2b_fake_key_for_tests_0123456789';

function scratch(prefix) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), prefix));
  scratchDirs.push(dir);
  return dir;
}

function sh(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/** A repository whose origin/main is the first commit, with one commit ahead of it. */
function fixtureRepo() {
  const root = scratch('remote-job-repo-');
  sh(root, 'init', '-q', '-b', 'main');
  sh(root, 'config', 'user.email', 'test@example.invalid');
  sh(root, 'config', 'user.name', 'test');
  sh(root, 'config', 'commit.gpgsign', 'false');
  fs.mkdirSync(path.join(root, 'apps/web'), { recursive: true });
  fs.writeFileSync(path.join(root, 'apps/web/.env.example'), 'A=\n');
  fs.writeFileSync(path.join(root, 'apps/web/.env.local'), 'A=tracked-by-mistake\n');
  fs.writeFileSync(path.join(root, 'keep.txt'), 'one\n');
  fs.writeFileSync(path.join(root, 'gone.txt'), 'bye\n');
  sh(root, 'add', '-A');
  sh(root, 'commit', '-q', '-m', 'base');
  sh(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  fs.writeFileSync(path.join(root, 'ahead.txt'), 'ahead\n');
  sh(root, 'add', 'ahead.txt');
  sh(root, 'commit', '-q', '-m', 'ahead');
  return root;
}

test('secret paths never leave the machine, public env templates do', () => {
  for (const file of [
    '.env',
    '.env.local',
    'apps/web/.env.production.local',
    '.envrc',
    '.vercel/project.json',
    'apps/web/.vercel/output/config.json',
    'node_modules/x/index.js',
    'packages/a/node_modules/b/c.js',
    'certs/server.pem',
    'deploy/service.key',
    '.netrc',
    'id_ed25519',
    '.mcp.json',
    'apps/web/.sentryclirc',
    '.neon',
    '.neon.env.production',
    '.neon.local.json',
    '.playwright-cli/session.json',
    'apps/desktop/src-tauri/tauri-signing',
    '.env.local.bak-20261204',
  ]) {
    assert.equal(isSecretPath(file), true, file);
  }
  for (const file of [
    'apps/web/.env.example',
    '.env.local.example',
    'src/environment.ts',
    'docs/env.md',
    'id_ed25519.pub',
    'keyboard.ts',
    'docs/mcp.json',
    'packages/neon-client/index.ts',
    'apps/desktop/src-tauri/tauri-signing.pub',
  ]) {
    assert.equal(isSecretPath(file), false, file);
  }
});

test('uncommitted changes are split into sent and held back, and conflicts refuse', () => {
  const entries = parseNameStatus(
    'M\0src/a.ts\0D\0old.ts\0M\0apps/web/.env.local\0A\0.vercel/x.json\0',
  );
  const { include, excluded } = selectChanges(entries);
  assert.deepEqual(
    include.map((entry) => entry.path),
    ['src/a.ts', 'old.ts'],
  );
  assert.deepEqual(
    excluded.map((entry) => entry.path),
    ['apps/web/.env.local', '.vercel/x.json'],
  );
  assert.throws(() => selectChanges(parseNameStatus('U\0a.ts\0')), /merge conflicts/);
});

test('arguments: the command starts at the first non-option or after --', () => {
  assert.deepEqual(parseArgs(['pnpm', 'typecheck:all']).command, ['pnpm', 'typecheck:all']);
  assert.deepEqual(parseArgs(['--dry-run', '--', 'cargo', '--version']).command, [
    'cargo',
    '--version',
  ]);
  const parsed = parseArgs(['--timeout-minutes', '20', 'pnpm', 'test', '--', '--watch=false']);
  assert.equal(parsed.timeoutMinutes, 20);
  assert.deepEqual(parsed.command, ['pnpm', 'test', '--', '--watch=false']);
  assert.throws(() => parseArgs([]), /needs a command/);
  assert.throws(() => parseArgs(['--bogus', 'ls']), /Unknown option/);
  assert.throws(() => parseArgs(['--timeout-minutes']), /needs a value/);
  assert.throws(() => parseArgs(['--timeout-minutes', '0', 'ls']), /positive/);
  assert.equal(parseArgs(['--usage']).usage, true);
});

test('caps: two sandboxes at most, 55 minutes at most, the sandbox outlives the job but not the hour', () => {
  assert.equal(jobLimits({}).maxSandboxes, 2);
  assert.equal(jobLimits({ AGI_REMOTE_JOB_MAX: '9' }).maxSandboxes, 2);
  assert.equal(jobLimits({ AGI_REMOTE_JOB_MAX: '1' }).maxSandboxes, 1);
  assert.equal(jobLimits({ AGI_REMOTE_JOB_TIMEOUT_MINUTES: '500' }).timeoutMinutes, 55);
  const limits = jobLimits({}, { timeoutMinutes: 10 });
  assert.equal(limits.timeoutMinutes, 10);
  assert.ok(limits.sandboxTimeoutMs > 10 * 60_000);
  assert.ok(jobLimits({}).sandboxTimeoutMs <= 60 * 60_000);
  assert.throws(() => jobLimits({ AGI_REMOTE_JOB_MAX: '-1' }), /non-negative/);
});

test('the key comes from E2B_DEV_API_KEY only, never the product key', () => {
  assert.equal(KEY_VARIABLE, 'E2B_DEV_API_KEY');
  assert.equal(readDevApiKey({ E2B_API_KEY: FAKE_KEY }), null);
  assert.equal(readDevApiKey({ E2B_DEV_API_KEY: ` ${FAKE_KEY} ` }), FAKE_KEY);
});

test('commands carrying the key or a secret assignment are refused', () => {
  assert.throws(() => assertSafeCommand(['echo', FAKE_KEY], FAKE_KEY), /E2B key/);
  assert.throws(
    () => assertSafeCommand(['env', 'OPENAI_API_KEY=x', 'pnpm', 'test'], FAKE_KEY),
    /OPENAI_API_KEY/,
  );
  assert.throws(() => assertSafeCommand(['E2B_ACCESS=x', 'ls'], FAKE_KEY), /E2B_ACCESS/);
  assert.doesNotThrow(() =>
    assertSafeCommand(
      ['env', 'NODE_OPTIONS=--max-old-space-size=6144', 'pnpm', 'typecheck:all'],
      FAKE_KEY,
    ),
  );
});

test('slots: a third runner is refused; dead or expired owners are reclaimed', () => {
  const dir = path.join(scratch('remote-job-slots-'), 'slots');
  const alive = () => true;
  const first = acquireSlot(dir, 2, { pid: 101, isAlive: alive });
  const second = acquireSlot(dir, 2, { pid: 102, isAlive: alive });
  assert.ok(first && second && first !== second);
  assert.equal(acquireSlot(dir, 2, { pid: 103, isAlive: alive }), null);
  assert.equal(slotsInUse(dir, { isAlive: alive }), 2);
  assert.ok(
    acquireSlot(dir, 2, { pid: 104, isAlive: (pid) => pid !== 101 }),
    'dead owner reclaimed',
  );
  const expiring = path.join(scratch('remote-job-slots-'), 'slots');
  acquireSlot(expiring, 1, { pid: 201, expiresAt: 1000, now: 0, isAlive: alive });
  assert.equal(acquireSlot(expiring, 1, { pid: 202, now: 500, isAlive: alive }), null);
  assert.ok(
    acquireSlot(expiring, 1, { pid: 203, now: 2000, isAlive: alive }),
    'expired owner reclaimed',
  );
});

/**
 * Six processes race for two slots. Each holds what it got until every one has answered and
 * the parent closes its stdin, so a slow starter can never find a winner already gone. Any
 * failure kills the survivors: a runner left waiting on its stdin keeps this file, and the
 * pre-push chain that runs it, alive forever.
 */
async function race(dir) {
  const moduleUrl = new URL('./remote-job.mjs', import.meta.url).href;
  const child = `const m = await import(${JSON.stringify(moduleUrl)}); const slot = m.acquireSlot(${JSON.stringify(dir)}, 2); process.stdout.write(slot ? 'won' : 'refused'); process.stdin.resume(); await new Promise((r) => process.stdin.on('end', r));`;
  const procs = Array.from({ length: 6 }, () =>
    spawn(process.execPath, ['--input-type=module', '-e', child], {
      env: { ...process.env, HOME },
      stdio: ['pipe', 'pipe', 'inherit'],
    }),
  );
  let timer;
  try {
    const answers = await Promise.race([
      Promise.all(
        procs.map(
          (proc) =>
            new Promise((resolve, reject) => {
              let out = '';
              proc.on('error', reject);
              proc.on('exit', (code) => reject(new Error(`child exited early (${code}): ${out}`)));
              proc.stdout.on('data', (chunk) => {
                out += chunk;
                if (out === 'won' || out === 'refused') resolve(out);
              });
            }),
        ),
      ),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('runners did not all answer in 30 s')), 30_000);
      }),
    ]);
    await Promise.all(
      procs.map((proc) => {
        proc.removeAllListeners('exit');
        const exited = new Promise((resolve) => proc.on('exit', resolve));
        proc.stdin.end();
        return exited;
      }),
    );
    return answers.filter((answer) => answer === 'won').length;
  } finally {
    clearTimeout(timer);
    for (const proc of procs) if (proc.exitCode === null && proc.signalCode === null) proc.kill();
  }
}

test('slots are atomic across processes: six concurrent runners, two win', async () => {
  assert.equal(await race(path.join(scratch('remote-job-race-'), 'slots')), 2);
});

test('reclaiming dead slots is atomic too: six runners racing for two dead slots, two win', async () => {
  const dir = path.join(scratch('remote-job-race-'), 'slots');
  const deadPid = spawnSync(process.execPath, ['-e', '0']).pid;
  for (const index of [1, 2]) {
    fs.mkdirSync(path.join(dir, `slot-${index}`), { recursive: true });
    fs.writeFileSync(
      path.join(dir, `slot-${index}`, 'owner.json'),
      JSON.stringify({ pid: deadPid, startedAt: 0 }),
    );
  }
  assert.equal(await race(dir), 2);
});

test('usage ledger: finished runs count their use, unfinished ones their whole timeout, other months nothing', () => {
  const file = path.join(scratch('remote-job-ledger-'), 'usage.jsonl');
  appendLedger(file, {
    event: 'start',
    at: '2026-12-01T00:00:00Z',
    run: 'a',
    maxVcpuSeconds: 13_000,
    maxGibSeconds: 26_000,
  });
  appendLedger(file, {
    event: 'end',
    at: '2026-12-01T00:10:00Z',
    run: 'a',
    vcpuSeconds: 2400,
    gibSeconds: 4800,
  });
  appendLedger(file, {
    event: 'start',
    at: '2026-12-02T00:00:00Z',
    run: 'b',
    maxVcpuSeconds: 13_000,
    maxGibSeconds: 26_000,
  });
  appendLedger(file, {
    event: 'start',
    at: '2026-11-30T00:00:00Z',
    run: 'c',
    maxVcpuSeconds: 99_999,
  });
  fs.appendFileSync(file, '{"torn');
  const usage = monthUsage(file, new Date('2026-12-15T00:00:00Z'));
  assert.deepEqual(usage, {
    month: '2026-12',
    runs: 2,
    unfinished: 1,
    vcpuSeconds: 15_400,
    gibSeconds: 30_800,
  });
  assert.equal(fs.readFileSync(file, 'utf8').includes(FAKE_KEY), false);
});

test('plan and patch: HEAD plus tracked changes, never untracked or secret files', () => {
  const root = fixtureRepo();
  fs.writeFileSync(path.join(root, 'keep.txt'), 'two\n');
  fs.rmSync(path.join(root, 'gone.txt'));
  fs.writeFileSync(path.join(root, 'apps/web/.env.local'), 'A=real-secret-value\n');
  fs.writeFileSync(path.join(root, 'apps/web/.env.example'), 'A=\nB=\n');
  fs.writeFileSync(path.join(root, 'untracked.txt'), 'local only\n');
  const plan = buildPlan({
    root,
    options: { command: ['pnpm', 'typecheck:all'] },
    environment: {},
  });
  assert.equal(plan.commitsAhead, 1);
  assert.deepEqual(plan.uncommitted.sent.sort(), [
    'D gone.txt',
    'M apps/web/.env.example',
    'M keep.txt',
  ]);
  assert.deepEqual(plan.uncommitted.heldBack, ['apps/web/.env.local']);
  assert.equal(plan.untrackedNotSent, 1);
  assert.equal(plan.keySet, false);
  assert.deepEqual(plan.refusals, []);
  assert.equal(plan.limits.maxSandboxes, 2);

  const { excluded } = selectChanges(
    parseNameStatus(sh(root, 'diff', 'HEAD', '--name-status', '-z', '--no-renames')),
  );
  const patch = makePatch(root, excluded);
  assert.deepEqual(patchPaths(patch).sort(), ['apps/web/.env.example', 'gone.txt', 'keep.txt']);
  assert.equal(patch.includes('real-secret-value'), false);
  assert.equal(patch.includes('local only'), false);

  // The sandbox applies the patch to a clean checkout of HEAD; prove it applies there.
  const clean = path.join(scratch('remote-job-apply-'), 'tree');
  sh(root, 'worktree', 'add', '-q', '--detach', clean, 'HEAD');
  fs.writeFileSync(path.join(clean, '.patch'), patch);
  sh(clean, ...PATCH_APPLY_ARGS, '.patch');
  assert.equal(fs.readFileSync(path.join(clean, 'keep.txt'), 'utf8'), 'two\n');
  assert.equal(fs.existsSync(path.join(clean, 'gone.txt')), false);
  assert.equal(
    fs.readFileSync(path.join(clean, 'apps/web/.env.local'), 'utf8'),
    'A=tracked-by-mistake\n',
  );
});

test('plan refuses commits ahead of origin/main that touch a secret file', () => {
  const root = fixtureRepo();
  fs.writeFileSync(path.join(root, '.env.production'), 'X=1\n');
  sh(root, 'add', '-f', '.env.production');
  sh(root, 'commit', '-q', '-m', 'oops');
  const plan = buildPlan({ root, options: { command: ['ls'] }, environment: {} });
  assert.match(plan.refusals.join(' '), /\.env\.production/);
});

test('plan refuses a secret file that only a merge commit carries', () => {
  const root = fixtureRepo();
  sh(root, 'checkout', '-q', '-b', 'side');
  fs.writeFileSync(path.join(root, 'side.txt'), 'side\n');
  sh(root, 'add', 'side.txt');
  sh(root, 'commit', '-q', '-m', 'side');
  sh(root, 'checkout', '-q', 'main');
  sh(root, 'merge', '-q', '--no-ff', '--no-commit', 'side');
  fs.writeFileSync(path.join(root, '.env.production'), 'X=1\n');
  sh(root, 'add', '-f', '.env.production');
  sh(root, 'commit', '-q', '-m', 'merge with a secret');
  assert.equal(
    sh(root, 'log', '--name-only', '--format=', '-1').trim(),
    '',
    'git log alone would miss it',
  );
  const plan = buildPlan({ root, options: { command: ['ls'] }, environment: {} });
  assert.match(plan.refusals.join(' '), /\.env\.production/);
});

/** A stand-in for the E2B SDK and the sandbox helpers that records everything it is sent. */
function fakeDeps({
  command = { exitCode: 0 },
  createError = null,
  commandError = null,
  killError = null,
  listed = [],
} = {}) {
  const calls = { created: [], killed: [], exec: [], detached: [], written: [], listed: [] };
  // Filters like the API: by state, and by metadata when the query names it.
  const list = ({ query = {} } = {}) => {
    calls.listed.push(query);
    const items = listed.filter(
      (info) =>
        (!query.state || query.state.includes(info.state ?? 'running')) &&
        Object.entries(query.metadata ?? {}).every(
          ([key, value]) => info.metadata?.[key] === value,
        ),
    );
    const paginator = {
      hasNext: true,
      nextItems: async () => ((paginator.hasNext = false), items),
    };
    return paginator;
  };
  const Sandbox = {
    list,
    create: async (template, opts) => {
      if (createError) throw createError;
      calls.created.push({ template, opts });
      return {
        sandboxId: 'sbx-test',
        getInfo: async () => ({ cpuCount: 4, memoryMB: 8192 }),
        files: { write: async (file, data) => calls.written.push({ file, data: String(data) }) },
      };
    },
    kill: async (id, opts) => {
      calls.killed.push({ id, opts });
      if (killError) throw killError;
    },
  };
  const exec = async (_sandbox, cmd, opts) => {
    calls.exec.push({ cmd, opts });
    return { exitCode: 0, stdout: '', stderr: '' };
  };
  const runDetached = async (_sandbox, opts) => {
    calls.detached.push(opts);
    if (calls.detached.length === 1) return { exitCode: 0, timedOut: false };
    if (commandError) throw commandError;
    opts.onOutput(Buffer.from(''));
    return { timedOut: false, ...command };
  };
  return { calls, deps: { Sandbox, exec, runDetached } };
}

/** Everything the fake was sent, minus the SDK's own apiKey option. */
function sentWithoutApiKey(calls) {
  return JSON.stringify(calls, (name, value) => (name === 'apiKey' ? undefined : value));
}

test('run: returns the command exit code, kills once, records start and end, never sends the key', async () => {
  const root = fixtureRepo();
  fs.writeFileSync(path.join(root, 'keep.txt'), 'changed\n');
  fs.writeFileSync(path.join(root, 'apps/web/.env.local'), 'A=real-secret-value\n');
  const environment = { [KEY_VARIABLE]: FAKE_KEY };
  const ledger = path.join(HOME, '.cache/agi-remote/jobs/usage.jsonl');
  const before = fs.existsSync(ledger) ? fs.readFileSync(ledger, 'utf8') : '';
  const { calls, deps } = fakeDeps({ command: { exitCode: 3 } });
  const code = await runRemote(root, { command: ['pnpm', 'typecheck:all'] }, { environment, deps });
  assert.equal(code, 3);
  assert.equal(calls.killed.length, 1);
  assert.equal(calls.created[0].template, 'agi-remote-ci');
  assert.equal(calls.created[0].opts.metadata.purpose, 'agi-remote-job');
  assert.ok(calls.created[0].opts.timeoutMs <= 60 * 60_000);
  assert.deepEqual(
    calls.detached.map((entry) => entry.envs),
    [{}, {}],
  );
  assert.match(calls.detached[1].script, /exec pnpm typecheck:all/);
  const patch = calls.written.find((entry) => entry.file.endsWith('worktree.patch'));
  assert.match(patch.data, /changed/);
  assert.equal(patch.data.includes('real-secret-value'), false);
  assert.ok(calls.written.some((entry) => entry.file.endsWith('commits.bundle')));
  const sent = sentWithoutApiKey(calls);
  assert.equal(sent.includes(FAKE_KEY), false);
  const lines = fs
    .readFileSync(ledger, 'utf8')
    .slice(before.length)
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.deepEqual(
    lines.map((line) => line.event),
    ['start', 'end'],
  );
  assert.equal(lines[1].exitCode, 3);
  assert.equal(lines[0].command, 'pnpm typecheck:all');
  assert.equal(JSON.stringify(lines).includes(FAKE_KEY), false);
  assert.equal(slotsInUse(path.join(HOME, '.cache/agi-remote/jobs/slots')), 0);
});

test('run: a timeout returns 124; a create or command failure still kills and frees the slot', async () => {
  const root = fixtureRepo();
  const environment = { [KEY_VARIABLE]: FAKE_KEY };
  const slots = path.join(HOME, '.cache/agi-remote/jobs/slots');

  const timedOut = fakeDeps({ command: { exitCode: 124, timedOut: true } });
  assert.equal(
    await runRemote(root, { command: ['ls'] }, { environment, deps: timedOut.deps }),
    124,
  );
  assert.equal(timedOut.calls.killed.length, 1);

  const createFails = fakeDeps({ createError: new Error('create failed') });
  await assert.rejects(
    runRemote(root, { command: ['ls'] }, { environment, deps: createFails.deps }),
    /create failed/,
  );
  assert.equal(createFails.calls.killed.length, 0);
  assert.equal(slotsInUse(slots), 0);

  const commandFails = fakeDeps({ commandError: new Error('sandbox stopped answering') });
  await assert.rejects(
    runRemote(root, { command: ['ls'] }, { environment, deps: commandFails.deps }),
    /stopped answering/,
  );
  assert.equal(commandFails.calls.killed.length, 1);
  assert.equal(slotsInUse(slots), 0);
});

test('CLI: dry-run prints the plan without the SDK or the key; a real run without a key names the variable', () => {
  const root = fixtureRepo();
  const env = {
    PATH: process.env.PATH,
    HOME,
    [KEY_VARIABLE]: FAKE_KEY,
    E2B_API_KEY: 'product-key-must-not-be-read',
  };
  const dry = spawnSync(process.execPath, [SCRIPT, '--dry-run', 'pnpm', 'typecheck:all'], {
    cwd: root,
    env,
    encoding: 'utf8',
  });
  assert.equal(dry.status, 0, dry.stderr);
  const plan = JSON.parse(dry.stdout);
  assert.equal(plan.keySet, true);
  assert.equal(plan.command, 'pnpm typecheck:all');
  assert.equal(dry.stdout.includes(FAKE_KEY) || dry.stderr.includes(FAKE_KEY), false);

  const noKey = spawnSync(process.execPath, [SCRIPT, 'ls'], {
    cwd: root,
    env: { PATH: process.env.PATH, HOME, E2B_API_KEY: 'product-key-must-not-be-read' },
    encoding: 'utf8',
  });
  assert.equal(noKey.status, EXIT_RUNNER);
  assert.match(noKey.stderr, /E2B_DEV_API_KEY is not set/);
  assert.equal(noKey.stderr.includes('product-key-must-not-be-read'), false);
});

test('the per-key cap and the product reserve refuse before any sandbox starts', async () => {
  const root = fixtureRepo();
  const environment = { [KEY_VARIABLE]: FAKE_KEY };
  const own = (id) => ({
    sandboxId: id,
    state: 'running',
    metadata: { purpose: 'agi-remote-job' },
  });
  const product = (id) => ({ sandboxId: id, state: 'running', metadata: { purpose: 'web' } });

  const capped = fakeDeps({ listed: [own('a'), own('b')] });
  await assert.rejects(
    runRemote(root, { command: ['ls'] }, { environment, deps: capped.deps }),
    /2 agi-remote-job sandboxes already run on this key/,
  );
  assert.equal(capped.calls.created.length, 0);

  // Ten for the team, four kept for the product: six running leaves no room for a dev job.
  const reserved = fakeDeps({
    listed: [own('a'), ...['p1', 'p2', 'p3', 'p4', 'p5'].map(product)],
  });
  await assert.rejects(
    runRemote(root, { command: ['ls'] }, { environment, deps: reserved.deps }),
    /4 of 10 stay free for the product/,
  );
  assert.equal(reserved.calls.created.length, 0);

  // One below the line still starts.
  const room = fakeDeps({ listed: [own('a'), ...['p1', 'p2', 'p3', 'p4'].map(product)] });
  assert.equal(await runRemote(root, { command: ['ls'] }, { environment, deps: room.deps }), 0);
  assert.equal(room.calls.created.length, 1);
  assert.equal(slotsInUse(path.join(HOME, '.cache/agi-remote/jobs/slots')), 0);
});

test('a slot is released only by its own owner', () => {
  const dir = path.join(scratch('remote-job-slots-'), 'slots');
  const slot = acquireSlot(dir, 1, { pid: 301, isAlive: () => true });
  // Another runner reclaimed it while this one slept past its expiry.
  fs.writeFileSync(path.join(slot, 'owner.json'), JSON.stringify({ pid: 302, startedAt: 1 }));
  releaseSlot(slot, { pid: 301 });
  assert.equal(fs.existsSync(slot), true, 'the new owner keeps its slot');
  releaseSlot(slot, { pid: 302 });
  assert.equal(fs.existsSync(slot), false);
});

test('a failed kill is recorded at the full sandbox timeout, and the run directory is removed', async () => {
  const root = fixtureRepo();
  const environment = { [KEY_VARIABLE]: FAKE_KEY };
  const jobs = path.join(HOME, '.cache/agi-remote/jobs');
  const ledger = path.join(jobs, 'usage.jsonl');
  const before = fs.existsSync(ledger) ? fs.readFileSync(ledger, 'utf8') : '';
  const { calls, deps } = fakeDeps({ killError: new Error('network down') });
  assert.equal(await runRemote(root, { command: ['ls'] }, { environment, deps }), 0);
  assert.equal(calls.killed.length, 1);
  const end = fs
    .readFileSync(ledger, 'utf8')
    .slice(before.length)
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
    .find((line) => line.event === 'end');
  const limits = jobLimits({});
  assert.equal(end.killFailed, true);
  assert.equal(end.seconds, limits.sandboxTimeoutMs / 1000);
  assert.equal(end.vcpuSeconds, (limits.sandboxTimeoutMs / 1000) * 4);
  const runs = path.join(jobs, 'runs');
  assert.deepEqual(fs.existsSync(runs) ? fs.readdirSync(runs) : [], []);
});

test('the patch keeps the index: staged renames, deletions, additions and intent-to-add files', () => {
  const root = fixtureRepo();
  sh(root, 'mv', 'keep.txt', 'moved.txt');
  sh(root, 'rm', '-q', 'gone.txt');
  fs.writeFileSync(path.join(root, 'added.txt'), 'added\n');
  sh(root, 'add', 'added.txt');
  fs.writeFileSync(path.join(root, 'intent.txt'), 'intent\n');
  sh(root, 'add', '-N', 'intent.txt');
  const head = sh(root, 'rev-parse', 'HEAD').trim();
  const { excluded } = selectChanges(
    parseNameStatus(sh(root, 'diff', head, '--name-status', '-z', '--no-renames')),
  );
  const patch = makePatch(root, excluded, head);
  const clean = path.join(scratch('remote-job-apply-'), 'tree');
  sh(root, 'worktree', 'add', '-q', '--detach', clean, head);
  const patchFile = path.join(scratch('remote-job-patch-'), 'worktree.patch');
  fs.writeFileSync(patchFile, patch);
  sh(clean, ...PATCH_APPLY_ARGS, patchFile);
  const tracked = (cwd) => sh(cwd, 'ls-files').trim().split('\n').sort();
  assert.deepEqual(tracked(clean), tracked(root));
  assert.equal(tracked(clean).includes('keep.txt'), false);
  assert.equal(tracked(clean).includes('gone.txt'), false);
});

test('the patch is taken against the planned commit, so a commit made meanwhile cannot shift its base', () => {
  const root = fixtureRepo();
  const planned = sh(root, 'rev-parse', 'HEAD').trim();
  fs.writeFileSync(path.join(root, 'keep.txt'), 'committed meanwhile\n');
  sh(root, 'commit', '-q', '-am', 'another agent');
  fs.writeFileSync(path.join(root, 'ahead.txt'), 'uncommitted\n');
  const patch = makePatch(root, [], planned);
  const clean = path.join(scratch('remote-job-apply-'), 'tree');
  sh(root, 'worktree', 'add', '-q', '--detach', clean, planned);
  const patchFile = path.join(scratch('remote-job-patch-'), 'worktree.patch');
  fs.writeFileSync(patchFile, patch);
  sh(clean, ...PATCH_APPLY_ARGS, patchFile);
  assert.equal(fs.readFileSync(path.join(clean, 'keep.txt'), 'utf8'), 'committed meanwhile\n');
  assert.equal(fs.readFileSync(path.join(clean, 'ahead.txt'), 'utf8'), 'uncommitted\n');
});

test('patch headers are read whatever the diff prefix config, and odd names fail closed', () => {
  const root = fixtureRepo();
  sh(root, 'config', 'diff.noprefix', 'true');
  sh(root, 'config', 'diff.mnemonicPrefix', 'true');
  sh(root, 'config', 'core.quotepath', 'true');
  const names = ['tab\tname.txt', 'café.txt', 'x b/y.txt', 'quote"d.txt'];
  fs.mkdirSync(path.join(root, 'x b'));
  for (const name of names) fs.writeFileSync(path.join(root, name), 'one\n');
  sh(root, 'add', '--', ...names);
  sh(root, 'commit', '-q', '-m', 'odd names');
  for (const name of names) fs.writeFileSync(path.join(root, name), 'two\n');
  const patch = makePatch(root, [], 'HEAD');
  assert.deepEqual(patchPaths(patch).sort(), [...names].sort());
  assert.throws(() => patchPaths('diff --git weird header\n'), /cannot read the path/);
  assert.throws(
    () => patchPaths(Buffer.from('diff --git a/x b/y\n')),
    /cannot read the path/,
    'a rename header never appears with --no-renames',
  );
});

test('the patch keeps bytes that are not UTF-8', () => {
  const root = fixtureRepo();
  const bytes = Buffer.from([0x6c, 0x61, 0x74, 0x69, 0x6e, 0xe9, 0xff, 0x0a]);
  fs.writeFileSync(path.join(root, 'keep.txt'), bytes);
  const patch = makePatch(root, [], 'HEAD');
  const clean = path.join(scratch('remote-job-apply-'), 'tree');
  sh(root, 'worktree', 'add', '-q', '--detach', clean, 'HEAD');
  const patchFile = path.join(scratch('remote-job-patch-'), 'worktree.patch');
  fs.writeFileSync(patchFile, patch);
  sh(clean, ...PATCH_APPLY_ARGS, patchFile);
  assert.deepEqual(fs.readFileSync(path.join(clean, 'keep.txt')), bytes);
});

test('anything .gitignore ignores is held back or refused, so .gitignore stays the one list', () => {
  const root = fixtureRepo();
  fs.writeFileSync(path.join(root, '.gitignore'), '*.secret\nprivate/\n');
  fs.mkdirSync(path.join(root, 'private'));
  fs.writeFileSync(path.join(root, 'private/notes.txt'), 'one\n');
  sh(root, 'add', '.gitignore');
  sh(root, 'add', '-f', 'private/notes.txt');
  sh(root, 'commit', '-q', '-m', 'ignored but tracked');
  sh(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  fs.writeFileSync(path.join(root, 'private/notes.txt'), 'two\n');
  fs.writeFileSync(path.join(root, 'keep.txt'), 'changed\n');
  const plan = buildPlan({ root, options: { command: ['ls'] }, environment: {} });
  assert.deepEqual(plan.uncommitted.heldBack, ['private/notes.txt']);
  assert.deepEqual(plan.uncommitted.sent, ['M keep.txt']);
  assert.deepEqual(plan.refusals, []);

  fs.writeFileSync(path.join(root, 'token.secret'), 'x\n');
  sh(root, 'add', '-f', 'token.secret');
  sh(root, 'commit', '-q', '-m', 'oops');
  const refused = buildPlan({ root, options: { command: ['ls'] }, environment: {} });
  assert.match(refused.refusals.join(' '), /token\.secret/);
});

/**
 * Runs runRemote in a child process against a fake SDK that logs to `marker`, so signals and
 * a closed stdout hit a real process. `mode` picks the fake's timing.
 */
function spawnRunner(root, mode) {
  const dir = scratch('remote-job-child-');
  const marker = path.join(dir, 'marker.log');
  const script = path.join(dir, 'child.mjs');
  fs.writeFileSync(
    script,
    `import fs from 'node:fs';
const [moduleUrl, root, marker, mode] = process.argv.slice(2);
const m = await import(moduleUrl);
const log = (line) => fs.appendFileSync(marker, line + '\\n');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const list = () => {
  const paginator = { hasNext: true, nextItems: async () => ((paginator.hasNext = false), []) };
  return paginator;
};
const sandbox = {
  sandboxId: 'sbx-child',
  getInfo: async () => ({ cpuCount: 4, memoryMB: 8192 }),
  files: { write: async () => {} },
};
const Sandbox = {
  list,
  create: async () => {
    log('creating');
    if (mode === 'signal') await sleep(1500);
    log('created');
    return sandbox;
  },
  kill: async (id) => {
    if (mode === 'signal') await sleep(800);
    log('killed ' + id);
  },
};
const exec = async () => ({ exitCode: 0, stdout: '', stderr: '' });
let steps = 0;
const runDetached = async (_sandbox, opts) => {
  steps += 1;
  if (steps === 1) {
    if (mode === 'stderr') {
      for (let index = 0; index < 400; index += 1) {
        opts.onOutput(Buffer.alloc(65536, 98));
        await sleep(5);
      }
    }
    return { exitCode: 0, timedOut: false };
  }
  if (mode === 'crash') {
    setTimeout(() => {
      throw new Error('boom from a timer');
    }, 50);
  }
  for (let index = 0; index < 400; index += 1) {
    opts.onOutput(Buffer.alloc(65536, 97));
    await sleep(5);
  }
  return { exitCode: 0, timedOut: false };
};
const code = await m.runRemote(
  root,
  { command: ['pnpm', 'build'] },
  { environment: { ${KEY_VARIABLE}: ${JSON.stringify(FAKE_KEY)} }, deps: { Sandbox, exec, runDetached } },
);
log('returned ' + code);
process.exit(code);
`,
  );
  const home = scratch('remote-job-child-home-');
  const proc = spawn(
    process.execPath,
    [script, new URL('./remote-job.mjs', import.meta.url).href, root, marker, mode],
    { env: { PATH: process.env.PATH, HOME: home }, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let stderr = '';
  proc.stderr.on('data', (chunk) => (stderr += chunk));
  // A runner that never exits fails its test instead of holding the suite open.
  const guard = setTimeout(() => proc.kill('SIGKILL'), 25_000);
  const exited = new Promise((resolve) =>
    proc.on('exit', (code, signal) => {
      clearTimeout(guard);
      resolve({ code, signal, stderr });
    }),
  );
  const read = () => (fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8') : '');
  const ledger = () => {
    const file = path.join(home, '.cache/agi-remote/jobs/usage.jsonl');
    return fs.existsSync(file)
      ? fs
          .readFileSync(file, 'utf8')
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line))
      : [];
  };
  const slots = () => slotsInUse(path.join(home, '.cache/agi-remote/jobs/slots'));
  return { proc, exited, read, ledger, slots };
}

async function until(check, ms = 10_000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

test('a closed stdout (piping into head) still kills the sandbox and records the end', async () => {
  const root = fixtureRepo();
  const child = spawnRunner(root, 'output');
  await Promise.race([
    new Promise((resolve) => child.proc.stdout.once('data', resolve)),
    child.exited.then(({ code, stderr }) => {
      throw new Error(`child exited ${code} before any output: ${stderr}`);
    }),
  ]);
  child.proc.stdout.destroy();
  const { code, signal, stderr } = await child.exited;
  assert.equal(signal, null, stderr);
  assert.equal(code, EXIT_OUTPUT_CLOSED, stderr);
  assert.match(child.read(), /killed sbx-child/);
  assert.deepEqual(
    child.ledger().map((line) => line.event),
    ['start', 'end'],
  );
  assert.equal(child.slots(), 0);
});

test('Ctrl-C while the sandbox is being created waits for it, kills it and records it; a second Ctrl-C does not cut the kill short', async () => {
  const root = fixtureRepo();
  const child = spawnRunner(root, 'signal');
  await until(() => child.read().includes('creating'));
  child.proc.kill('SIGINT');
  await until(() => child.read().includes('created'));
  await new Promise((resolve) => setTimeout(resolve, 200));
  child.proc.kill('SIGINT');
  const { code, signal, stderr } = await child.exited;
  assert.equal(signal, null, stderr);
  assert.equal(code, 130, stderr);
  assert.match(child.read(), /killed sbx-child/);
  const lines = child.ledger();
  assert.deepEqual(
    lines.map((line) => line.event),
    ['start', 'end'],
  );
  assert.equal(lines[1].result, 'interrupted');
  assert.equal(child.slots(), 0);
});

test('a closed stderr also kills the sandbox and records the end', async () => {
  const root = fixtureRepo();
  const child = spawnRunner(root, 'stderr');
  await until(() => child.read().includes('created'));
  child.proc.stderr.destroy();
  const { code, signal } = await child.exited;
  assert.equal(signal, null);
  assert.equal(code, EXIT_OUTPUT_CLOSED);
  assert.match(child.read(), /killed sbx-child/);
  assert.deepEqual(
    child.ledger().map((line) => line.event),
    ['start', 'end'],
  );
  assert.equal(child.slots(), 0);
});

test('an uncaught error mid-run kills the sandbox, records the end and exits 125', async () => {
  const root = fixtureRepo();
  const child = spawnRunner(root, 'crash');
  const { code, signal, stderr } = await child.exited;
  assert.equal(signal, null, stderr);
  assert.equal(code, EXIT_RUNNER, stderr);
  assert.match(stderr, /boom from a timer/);
  assert.match(child.read(), /killed sbx-child/);
  const lines = child.ledger();
  assert.deepEqual(
    lines.map((line) => line.event),
    ['start', 'end'],
  );
  assert.equal(lines[1].result, 'error');
  assert.equal(child.slots(), 0);
});
