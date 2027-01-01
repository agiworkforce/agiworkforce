import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = 'scripts/cloud-session-setup.sh';
const PNPM = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'))
  .packageManager.split('@')[1]
  .split('+')[0];

/** A cloud session made of stand-ins: each program the script calls writes down what it was given. */
function session(t, { kernel = 'Linux', fail = '' } = {}) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'cloud-setup-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const place = (name) => path.join(root, name);
  const repo = place('repo');
  for (const file of [
    SCRIPT,
    'scripts/check-node-version.sh',
    'package.json',
    'pnpm-lock.yaml',
    '.nvmrc',
    'rust-toolchain.toml',
  ]) {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    fs.copyFileSync(path.join(REPO, file), path.join(repo, file));
  }
  const git = (...args) =>
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], {
      cwd: repo,
      encoding: 'utf8',
    });
  git('init', '--quiet');
  git('add', '.');
  git('commit', '--quiet', '-m', 'first');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const bin = place('bin');
  const nodeBin = place('node24/bin');
  for (const folder of [bin, nodeBin, place('home')]) fs.mkdirSync(folder, { recursive: true });
  const log = place('calls.log');
  fs.writeFileSync(log, '');
  const stub = (name, body = '', folder = bin) =>
    fs.writeFileSync(
      path.join(folder, name),
      `#!/bin/bash\necho "${name} $*" >> "${log}"\n${name === fail ? 'exit 1' : ''}\n${body}\n`,
      { mode: 0o755 },
    );
  stub('uname', `echo ${kernel}`);
  for (const name of [
    'chmod',
    'flock',
    'apt-get',
    'useradd',
    'usermod',
    'chown',
    'docker',
    'service',
    'curl',
  ])
    stub(name);
  stub('dpkg', 'exit 1');
  stub('id', 'exit 1');
  stub('runuser');
  stub(
    'pnpm',
    `case "$1" in --version) echo ${PNPM} ;; install) mkdir -p "${repo}/node_modules" ;; esac`,
  );
  fs.symlinkSync(process.execPath, path.join(nodeBin, 'node'));
  stub('npm', '', nodeBin);
  stub('npx', '', nodeBin);
  const environment = {
    PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`,
    HOME: place('home'),
    CLAUDE_CODE_REMOTE: 'true',
    CLAUDE_ENV_FILE: place('environment'),
    AGI_CLOUD_LANE_HOME: place('home/agi-checks'),
    AGI_CLOUD_TOOLS: place('tools'),
    AGI_CLOUD_SUDOERS: place('sudoers'),
    AGI_CLOUD_IMAGE_NODE: place('node24'),
    AGI_CLOUD_VECTOR: place('vector.control'),
    AGI_CLOUD_LOG: place('setup.log'),
  };
  return {
    repo,
    place,
    calls: () => fs.readFileSync(log, 'utf8'),
    run: (argument, changes = {}) =>
      spawnSync('bash', [path.join(repo, SCRIPT), argument], {
        encoding: 'utf8',
        env: { ...environment, ...changes },
        timeout: 60_000,
      }),
  };
}

test('it does nothing outside a cloud session, and nothing on a Mac', (t) => {
  for (const [machine, changes] of [
    [session(t), { CLAUDE_CODE_REMOTE: '' }],
    [session(t, { kernel: 'Darwin' }), {}],
  ]) {
    const result = machine.run('--hook', changes);
    assert.equal(result.status, 0);
    assert.equal(result.stdout + result.stderr, '');
    assert.equal(machine.calls().replace(/^uname.*\n/gm, ''), '');
    assert.equal(fs.existsSync(machine.place('environment')), false);
  }
});

test('the hook answers at once, and the work goes on behind it', async (t) => {
  const machine = session(t);
  const result = machine.run('--hook');
  assert.equal(result.status, 0);
  assert.match(result.stdout, /^Installing .* in the background .*--wait\n$/);
  assert.match(fs.readFileSync(machine.place('environment'), 'utf8'), /tools\/bin:\$PATH/);
  const ready = machine.place('tools/state/ready');
  for (let tries = 0; tries < 200 && !fs.existsSync(ready); tries += 1) await sleep(50);
  assert.match(machine.run('--hook').stdout, /^Cloud session ready for pnpm checks: Node v.*\n$/);
});

test('a second run installs nothing, and a changed lockfile installs again', (t) => {
  const machine = session(t);
  const installs = () => machine.calls().match(/^pnpm install --frozen-lockfile/gm)?.length ?? 0;
  const first = machine.run('--wait');
  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.match(first.stdout, /^Cloud session ready for pnpm checks: Node v\S+, pnpm \S+, .*\n$/);
  assert.match(machine.calls(), /apt-get install -y -q sudo python3-venv/);
  assert.match(machine.calls(), /apt-get install -y -q postgresql-16 postgresql-16-pgvector/);
  assert.match(machine.calls(), /playwright install-deps chromium/);
  assert.equal(installs(), 1);
  const second = machine.run('--wait');
  assert.equal(second.status, 0, second.stdout + second.stderr);
  assert.equal(installs(), 1);
  fs.appendFileSync(path.join(machine.repo, 'pnpm-lock.yaml'), '\n');
  const third = machine.run('--wait');
  assert.equal(third.status, 0, third.stdout + fs.readFileSync(machine.place('setup.log'), 'utf8'));
  assert.equal(installs(), 2);
});

test('a part that fails is named, the others still run, and nothing is called ready', (t) => {
  const machine = session(t, { fail: 'useradd' });
  const result = machine.run('--wait');
  assert.equal(result.status, 1);
  assert.match(
    result.stdout,
    /^Cloud session NOT ready for pnpm checks\. Missing: user for the lanes/,
  );
  assert.match(machine.calls(), /pnpm install --frozen-lockfile/);
  assert.equal(fs.existsSync(machine.place('tools/state/ready')), false);
});

test('the hook is the only SessionStart hook, and the safety hooks are all there', () => {
  const { hooks, permissions } = JSON.parse(
    fs.readFileSync(path.join(REPO, '.claude/settings.json'), 'utf8'),
  );
  assert.deepEqual(hooks.SessionStart, [
    {
      matcher: 'startup|resume',
      hooks: [
        {
          type: 'command',
          command: `bash "$CLAUDE_PROJECT_DIR"/${SCRIPT} --hook`,
          timeout: 60,
        },
      ],
    },
  ]);
  const commands = hooks.PreToolUse.flatMap((entry) => entry.hooks.map(({ command }) => command));
  assert.ok(commands.some((command) => command.includes('block-lock-files.sh')));
  assert.ok(commands.some((command) => command.includes('heavy-job-gate.py')));
  assert.ok(permissions.deny.includes('Bash(sudo *)'));
});
