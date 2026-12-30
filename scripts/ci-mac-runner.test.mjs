import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { parse } from 'yaml';

import { loadRunners } from './lib/ci-runners.mjs';

const SCRIPT = fileURLToPath(new URL('./ci-mac-runner.sh', import.meta.url));
const SHELL = process.env.AGI_MAC_RUNNER_TEST_SHELL || 'bash';
const CODE = 'A'.repeat(29);

const inShell = (command, env = {}) =>
  spawnSync(SHELL, ['-c', `source "$1"; ${command}`, 'mac-runner-test', SCRIPT], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: '/nonexistent', ...env },
  });

/** A Mac made of stand-ins: every program the script calls is a stub that logs what it was given. */
function fakeMac(t, { visibility = 404, memoryGb = 64, cores = 12, freeGb = 400 } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'mac-runner-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin');
  const home = path.join(root, 'home');
  const log = path.join(root, 'calls.log');
  const vms = path.join(root, 'vms');
  for (const directory of [bin, home, vms]) mkdirSync(directory);
  const stub = (name, body, directory = bin) => {
    const file = path.join(directory, name);
    writeFileSync(file, `#!/bin/bash\necho "${name} $*" >> "${log}"\n${body}\n`);
    chmodSync(file, 0o755);
  };
  stub('id', 'echo 501');
  stub('uname', 'case "$1" in -m) echo arm64 ;; *) echo Darwin ;; esac');
  stub('sw_vers', 'echo 26.1');
  stub('hostname', 'echo studio');
  stub(
    'sysctl',
    `case "$2" in hw.memsize) echo $((${memoryGb} * 1073741824)) ;; *) echo ${cores} ;; esac`,
  );
  stub('df', `printf 'head\\nd 1 1 %s 1%% /\\n' ${freeGb * 1048576}`);
  stub('curl', `printf ${visibility}`);
  stub('launchctl', 'case "$1" in print) exit 1 ;; esac');
  stub('sudo', 'echo "sudo was called" >&2; exit 99');
  const lima = path.join(home, '.agi-runners/lima-dist/bin');
  mkdirSync(lima, { recursive: true });
  mkdirSync(path.join(home, '.agi-runners/state'), { recursive: true });
  mkdirSync(path.join(home, '.agi-runners/logs'), { recursive: true });
  stub(
    'limactl',
    [
      'shift',
      'case "$1" in',
      `  list) ls "${vms}" ;;`,
      `  clone) touch "${vms}/$3" ;;`,
      `  delete) rm -f "${vms}/$3" ;;`,
      '  shell)',
      '    case "$*" in',
      `      *config.sh*) IFS= read -r code; [ "$code" = "${CODE}" ] || exit 7 ;;`,
      `      *"tar -cf"*) d=$(mktemp -d); touch "$d/.runner" "$d/.credentials" "$d/.credentials_rsaparams"; tar -C "$d" -cf - .runner .credentials .credentials_rsaparams; rm -rf "$d" ;;`,
      '      *"tar -xf"* | *"sudo bash -s"*) cat > /dev/null ;;',
      '    esac ;;',
      'esac',
    ].join('\n'),
    lima,
  );
  writeFileSync(path.join(vms, 'base'), '');
  const shared = path.join(root, 'shared');
  mkdirSync(shared);
  const environment = { PATH: `${bin}:/usr/bin:/bin`, HOME: home, AGI_SHARED_FOLDER: shared };
  return {
    root,
    home,
    shared,
    stub,
    vms,
    state: path.join(home, '.agi-runners/state'),
    calls: () => (existsSync(log) ? readFileSync(log, 'utf8') : ''),
    run: (...args) =>
      spawnSync(SHELL, [SCRIPT, ...args], { encoding: 'utf8', env: environment, timeout: 30_000 }),
    runTyping: (typed, ...args) =>
      spawnSync(
        'python3',
        [
          '-I',
          '-c',
          [
            'import os, pty, sys, time',
            'typed = sys.argv[1].encode() + b"\\n"',
            'pid, terminal = pty.fork()',
            'if pid == 0: os.execvp(sys.argv[2], sys.argv[2:])',
            'seen = b""; sent = False',
            'while True:',
            '    try: chunk = os.read(terminal, 4096)',
            '    except OSError: break',
            '    if not chunk: break',
            '    seen += chunk',
            // The question appears a moment before the terminal stops showing what is typed.
            '    if not sent and b"invisible" in seen: time.sleep(0.3); os.write(terminal, typed); sent = True',
            'sys.stdout.buffer.write(seen)',
            'sys.exit(os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]))',
          ].join('\n'),
          typed,
          SHELL,
          SCRIPT,
          ...args,
        ],
        { encoding: 'utf8', env: environment, timeout: 60_000 },
      ),
  };
}

function everyFileUnder(directory) {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

test('the number of checks follows the memory and the cores of the machine', () => {
  const plan = (...args) => {
    const result = inShell(`plan_jobs ${args.map((value) => `'${value}'`).join(' ')}`);
    return result.status === 0 ? Number(result.stdout) : `refused ${result.status}`;
  };
  assert.equal(plan(16, 8, ''), 'refused 1');
  assert.equal(plan(24, 10, ''), 'refused 1');
  assert.equal(plan(32, 10, ''), 1);
  assert.equal(plan(64, 12, ''), 3);
  assert.equal(plan(96, 28, ''), 5);
  assert.equal(plan(512, 32, ''), 6);
  assert.equal(plan(64, 12, 2), 2);
  assert.equal(plan(64, 12, 4), 'refused 3');
  assert.equal(plan(64, 12, 0), 'refused 2');
  assert.equal(plan(64, 12, 'two'), 'refused 2');
});

test('check reads the machine and changes nothing', (t) => {
  const mac = fakeMac(t);
  const result = mac.run('check', '--no-macos');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /It can run 3 Linux checks at once/);
  assert.doesNotMatch(mac.calls(), /sudo|limactl|launchctl/);
  const small = fakeMac(t, { freeGb: 100 }).run('check', '--no-macos');
  assert.equal(small.status, 1);
  assert.match(
    small.stderr,
    /160 GB of free disk is needed for 3 checks at once, and 100 GB is free/,
  );
  const memory = fakeMac(t, { memoryGb: 16 }).run('check', '--no-macos');
  assert.match(memory.stderr, /this Mac has 16 GB of memory/);
});

test('the live product keeps its memory when it runs on the same Mac', (t) => {
  const mac = fakeMac(t);
  mkdirSync(path.join(mac.home, '.agi-live'));
  writeFileSync(path.join(mac.home, '.agi-live/memory-gb'), '8\n');
  assert.match(mac.run('check', '--no-macos').stdout, /It can run 2 Linux checks at once/);
});

test('the checks see the live product also when it runs in another account', (t) => {
  const mac = fakeMac(t);
  const note = path.join(mac.shared, 'agi-live-memory-gb');
  writeFileSync(note, '8\n');
  assert.match(mac.run('check', '--no-macos').stdout, /It can run 2 Linux checks at once/);
  // Every account of the Mac may write there.
  writeFileSync(note, `a[$(touch ${mac.root}/ran)]\n`);
  assert.match(mac.run('check', '--no-macos').stdout, /It can run 3 Linux checks at once/);
  assert.ok(!existsSync(path.join(mac.root, 'ran')));
});

/** launchctl as on a Mac: a service told to end is there a little longer, and cannot be loaded. */
const slowService = (root) =>
  [
    `loaded="${root}/loaded"; ending="${root}/ending"`,
    'case "$1" in',
    '  bootout) [ -e "$loaded" ] || exit 3; [ -e "$ending" ] || echo 2 >"$ending"; exit 36 ;;',
    '  print) [ -e "$loaded" ] || exit 113',
    '    if [ -e "$ending" ]; then n=$(($(cat "$ending") - 1)); echo "$n" >"$ending"; [ "$n" -gt 0 ] || rm -f "$loaded" "$ending"; fi ;;',
    '  bootstrap) [ ! -e "$loaded" ] || { echo "Bootstrap failed: 5: Input/output error" >&2; exit 5; }; touch "$loaded" ;;',
    'esac',
  ].join('\n');

test('starting again waits until the checks before have ended', (t) => {
  const mac = fakeMac(t);
  mac.stub('sleep', '');
  mac.stub('launchctl', slowService(mac.root));
  writeFileSync(path.join(mac.root, 'loaded'), '');
  writeFileSync(path.join(mac.state, 'linux-1.tar'), '');
  const started = mac.run('start');
  assert.equal(started.status, 0, started.stderr);
  assert.ok(existsSync(path.join(mac.root, 'loaded')));
});

test('a refresh that cannot be made leaves the checks running', (t) => {
  const running = (options) => {
    const mac = fakeMac(t, options);
    mac.stub('sleep', '');
    mac.stub('launchctl', slowService(mac.root));
    writeFileSync(path.join(mac.home, '.agi-runners/lima-dist/.version'), '2.3.2\n');
    writeFileSync(path.join(mac.root, 'loaded'), '');
    writeFileSync(path.join(mac.state, 'linux-1.tar'), '');
    return mac;
  };
  const loaded = (mac) => existsSync(path.join(mac.root, 'loaded'));
  const small = running({ freeGb: 10 });
  assert.equal(small.run('update', '--no-macos').status, 1);
  assert.doesNotMatch(small.calls(), /launchctl bootout/);
  assert.ok(loaded(small));

  const broken = running();
  broken.stub(
    'limactl',
    'case "$2" in create) exit 1 ;; list) ls "' + broken.vms + '" ;; esac',
    path.join(broken.home, '.agi-runners/lima-dist/bin'),
  );
  const failed = broken.run('update', '--no-macos');
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /checks go on with the machine there was/);
  assert.ok(loaded(broken));
});

test('a 32 GB Mac that carries the product still refreshes the machine that builds it', (t) => {
  const mac = fakeMac(t, { memoryGb: 32 });
  writeFileSync(path.join(mac.shared, 'agi-live-memory-gb'), '8\n');
  writeFileSync(path.join(mac.home, '.agi-runners/lima-dist/.version'), '2.3.2\n');
  const updated = mac.run('update', '--no-macos');
  assert.equal(updated.status, 0, updated.stderr);
  assert.match(updated.stdout, /no check beside the product/);
  assert.match(mac.calls(), /limactl --tty=false rename next base/);
  assert.match(mac.run('connect', '--no-macos').stderr, /Leave the checks on GitHub/);
  assert.equal(fakeMac(t, { memoryGb: 24 }).run('update', '--no-macos').status, 1);
});

test('only a clear not found from GitHub counts as private', () => {
  for (const [answer, expected] of [
    ['404', 0],
    ['200', 1],
    ['301', 1],
    ['403', 1],
    ['429', 1],
    ['000', 1],
  ]) {
    const result = inShell(`curl() { printf ${answer}; }; repository_is_private`);
    assert.equal(result.status, expected, answer);
  }
  assert.equal(inShell('curl() { printf 404; return 6; }; repository_is_private').status, 1);
});

test('nothing is linked while the repository is public', (t) => {
  const mac = fakeMac(t, { visibility: 200 });
  const result = mac.runTyping(CODE, 'connect', '--no-macos');
  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /still public, or GitHub did not answer/);
  assert.doesNotMatch(result.stdout, /Paste it here/);
  assert.doesNotMatch(mac.calls(), /clone|config\.sh|bootstrap/);
  assert.deepEqual(readdirSync(mac.state), []);
});

test('connecting links one runner per place and keeps the code nowhere', (t) => {
  const mac = fakeMac(t);
  const result = mac.runTyping(CODE, 'connect', '--no-macos');
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const calls = mac.calls();
  for (const slot of [1, 2, 3]) {
    assert.match(calls, new RegExp(`config\\.sh.* configure \\S+ studio-linux-${slot} agi-linux`));
    const identity = path.join(mac.state, `linux-${slot}.tar`);
    assert.equal(statSync(identity).mode & 0o077, 0);
  }
  assert.match(calls, /--no-default-labels/);
  assert.match(calls, /launchctl bootstrap gui\/501 /);
  assert.doesNotMatch(calls, /sudo/);
  assert.deepEqual(readdirSync(mac.vms), ['base']);
  for (const text of [result.stdout, result.stderr, calls]) assert.ok(!text.includes(CODE));
  for (const file of everyFileUnder(mac.home).filter((entry) => !entry.endsWith('/limactl'))) {
    assert.ok(!readFileSync(file).includes(CODE), file);
  }
});

test('something that is not a code changes nothing', (t) => {
  const mac = fakeMac(t);
  const result = mac.runTyping('not a code', 'connect', '--no-macos');
  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /does not look like the code/);
  assert.doesNotMatch(mac.calls(), /clone|config\.sh|bootstrap/);
});

test('one check gets one fresh machine, deleted afterwards', (t) => {
  const mac = fakeMac(t);
  writeFileSync(path.join(mac.state, 'linux-1.tar'), 'identity');
  const result = spawnSync(SHELL, ['-c', 'source "$1"; run_one_job 1', 'test', SCRIPT], {
    encoding: 'utf8',
    env: { PATH: `${path.join(path.dirname(mac.home), 'bin')}:/usr/bin:/bin`, HOME: mac.home },
  });
  assert.equal(result.status, 0, result.stderr);
  const order = mac
    .calls()
    .split('\n')
    .map((line) => /limactl --tty=false (clone|start|shell|delete)/.exec(line)?.[1])
    .filter(Boolean);
  assert.deepEqual(order, ['clone', 'start', 'shell', 'shell', 'delete']);
  assert.match(mac.calls(), /run\.sh --once/);
  assert.deepEqual(readdirSync(mac.vms), ['base']);
});

test('the virtual machine sees no folder and no program of the Mac', () => {
  const definition = parse(inShell('vm_definition').stdout);
  assert.deepEqual(definition.mounts, []);
  assert.equal(definition.networkOpts.hostLoopback, false);
  assert.equal(definition.ssh.loadDotSSHPubKeys, false);
  assert.equal(definition.ssh.forwardAgent, false);
  assert.ok(definition.portForwards.every((rule) => rule.ignore === true));
  assert.match(definition.images[0].digest, /^sha256:[0-9a-f]{64}$/);
  assert.match(definition.images[0].location, /\/release-\d{8}\//);
});

test('a download that is not the expected file is deleted', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'mac-runner-fetch-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const target = path.join(directory, 'file');
  const fetch = (digest) =>
    inShell(
      `curl() { while [ $# -gt 0 ]; do [ "$1" = -o ] && printf content >"$2"; shift; done; }; ` +
        `shasum() { sha256sum "$3"; }; fetch_checked https://example.com/f ${digest} '${target}'`,
    );
  assert.equal(fetch('0'.repeat(64)).status, 1);
  assert.deepEqual(readdirSync(directory), []);
  assert.equal(fetch('ed7002b439e9ac845f22357d822bac1444730fbdb6016d3ec9432297b9ec9f73').status, 0);
  assert.equal(readFileSync(target, 'utf8'), 'content');
});

test('a download that stalls is given up and tried again', () => {
  const asked = inShell(
    `curl() { printf '%s ' "$@" >&2; return 1; }; fetch_checked https://example.com/f 0 /nowhere/file`,
  ).stderr;
  for (const limit of ['connect-timeout', 'speed-limit', 'speed-time', 'retry'])
    assert.match(asked, new RegExp(`--${limit} [1-9]`));
  assert.match(asked, /--retry-all-errors/);
});

test('the start hook refuses every job that is not from the private repository', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'mac-runner-hook-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const hook = path.join(directory, 'hook.sh');
  const event = path.join(directory, 'event.json');
  writeFileSync(hook, inShell('job_hook').stdout, { mode: 0o755 });
  const accepts = (payload) => {
    writeFileSync(event, typeof payload === 'string' ? payload : JSON.stringify(payload));
    return spawnSync(hook, [], { env: { GITHUB_EVENT_PATH: event } }).status === 0;
  };
  const repository = { private: true, full_name: 'agiworkforce/agiworkforce' };
  const pull = (name) => ({ repository, pull_request: { head: { repo: { full_name: name } } } });
  assert.equal(accepts({ repository }), true);
  assert.equal(accepts(pull('agiworkforce/agiworkforce')), true);
  assert.equal(accepts(pull('stranger/agiworkforce')), false);
  assert.equal(accepts({ repository, pull_request: { head: { repo: null } } }), false);
  assert.equal(accepts({ repository: { ...repository, private: false } }), false);
  assert.equal(accepts({ repository: { ...repository, private: 'true' } }), false);
  assert.equal(accepts({ repository: { ...repository, full_name: 'agiworkforce/other' } }), false);
  assert.equal(accepts({}), false);
  assert.equal(accepts('not json'), false);
});

test('the script and the workflows agree on the runner labels', () => {
  const labels = new Set(Object.values(loadRunners().images).map((image) => image.own));
  const source = readFileSync(SCRIPT, 'utf8');
  assert.deepEqual(
    [/^LINUX_LABEL="(.+)"$/m, /^MACOS_LABEL="(.+)"$/m].map((pattern) => pattern.exec(source)[1]),
    [...labels].sort((a) => (a === 'agi-linux' ? -1 : 1)),
  );
});

test('everything written for the Mac parses', () => {
  for (const generator of ['guest_setup', 'mac_loop', 'job_hook']) {
    const { stdout } = inShell(generator);
    assert.ok(stdout.length > 100, generator);
    const parsed = spawnSync('bash', ['-n'], { input: stdout, encoding: 'utf8' });
    assert.equal(parsed.status, 0, `${generator}: ${parsed.stderr}`);
  }
  for (const generator of ['agent_definition', 'mac_daemon']) {
    const parsed = spawnSync(
      'python3',
      ['-I', '-c', 'import plistlib, sys; plistlib.loads(sys.stdin.buffer.read())'],
      { input: inShell(generator).stdout, encoding: 'utf8' },
    );
    assert.equal(parsed.status, 0, `${generator}: ${parsed.stderr}`);
  }
});
