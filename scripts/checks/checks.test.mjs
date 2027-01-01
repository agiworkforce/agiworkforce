import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { connect } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { allLanes, initialState, renderStep, workflowLanes } from '../remote-ci/lanes.mjs';
import {
  REPLACED_LANES,
  fixedPorts,
  inheritedEnvironment,
  laneFolders,
  localHost,
  needsMachineAlone,
  needsSimulator,
  prepareHome,
  simulatorModel,
  toolPath,
} from './host.mjs';
import { freePorts, startPostgres } from './postgres.mjs';
import {
  covers,
  findRecordByTree,
  loadRecord,
  mergeRecord,
  report,
  saveLane,
  saveRecord,
  sortLanes,
  standing,
} from './results.mjs';
import { WEEKLY_WORKFLOWS, parseArgs, workRoot } from './run.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const pins = { nodeMajor: '24', pnpm: '10.34.7', rust: '1.100.1' };
const run = {
  event: 'pull_request',
  sha: 'a'.repeat(40),
  ref: 'refs/heads/feature',
  baseRef: 'main',
  repository: 'owner/repo',
};
const mac = {
  platform: 'darwin',
  os: 'macOS',
  arch: 'ARM64',
  cloud: false,
  disposable: false,
  home: '/Users/someone',
  state: '/Users/someone/.cache/agi-checks',
  rustupHome: '/Users/someone/.rustup',
  programs: ['applesimutils', 'pod'],
  node: '/node/bin',
  python: { command: 'python3.12', version: '3.12' },
  docker: false,
  postgres: { 16: '/postgres/bin' },
  xcode: 27,
  metal: true,
  inherited: {},
  path: '/usr/bin:/repo/node_modules/.bin:/bin',
};
const cloud = {
  ...mac,
  platform: 'linux',
  os: 'Linux',
  arch: 'X64',
  cloud: true,
  disposable: true,
  home: '/home/someone',
  xcode: 0,
  metal: false,
};
const lanesOf = (yaml, machine, options = {}) =>
  workflowLanes('ci.yml', yaml, {
    run: { ...run, host: localHost(machine, options) },
    pins,
  });
const only = (yaml, machine, options) => lanesOf(yaml, machine, options)[0];
const job = (runsOn, steps) => `
jobs:
  one:
    runs-on: ${runsOn}
    steps:
${steps.map((step) => `      - run: ${JSON.stringify(step)}`).join('\n')}
`;
const temporary = (t) => {
  const folder = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'checks-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  return folder;
};

describe('what a machine can run', () => {
  it('runs Linux jobs on a Mac unless they need Linux itself', () => {
    assert.equal(only(job('ubuntu-24.04', ['pnpm lint']), mac).supported, true);
    for (const command of [
      'sudo apt-get update\nsudo apt-get install -y xvfb',
      'xvfb-run pnpm test',
      'sudo rm -rf /usr/share/dotnet',
      'docker run image',
    ])
      assert.equal(only(job('ubuntu-24.04', [command]), mac).supported, false, command);
    assert.equal(only(job('ubuntu-24.04', ['sudo -n dmesg || true']), mac).supported, true);
  });

  it('keeps a job off a Mac when it would only skip its Linux packages', () => {
    const lane = only(
      `
jobs:
  native:
    runs-on: ubuntu-24.04
    steps:
      - if: runner.os == 'Linux'
        run: sudo apt-get install -y libvulkan1
      - run: cargo check
`,
      mac,
    );
    assert.deepEqual(lane.reasons, ['installs Linux system packages']);
  });

  it('runs system packages only on a machine that is thrown away', () => {
    const packages = job('ubuntu-24.04', ['sudo apt-get install -y xvfb', 'xvfb-run pnpm test']);
    assert.equal(only(packages, cloud).supported, true);
    assert.match(
      only(packages, { ...cloud, cloud: false, disposable: false }).reasons[0],
      /only a cloud session may do/,
    );
  });

  it('installs nothing on a Mac that lacks what the iOS job needs', () => {
    const simulator = job('xcode-27', [
      'if ! command -v applesimutils >/dev/null; then\n  brew tap wix/brew\n  brew install applesimutils\nfi',
      'pnpm exec expo prebuild --platform ios --clean',
    ]);
    assert.equal(only(simulator, mac).supported, true);
    assert.match(
      only(simulator, { ...mac, programs: ['pod'] }).reasons[0],
      /needs applesimutils, which you install yourself/,
    );
    assert.match(
      only(simulator, { ...mac, programs: ['applesimutils'] }).reasons[0],
      /needs CocoaPods, which you install yourself/,
    );
    assert.match(
      only(job('macos-15', ['brew install cmake']), mac).reasons[0],
      /needs software from Homebrew, which you install yourself/,
    );
  });

  it('makes a simulator for a lane that needs one, of the newest iOS', () => {
    const type = (name) => ({ name, identifier: `type.${name}` });
    const runtime = (version, types, isAvailable = true) => ({
      version,
      isAvailable,
      identifier: `com.apple.CoreSimulator.SimRuntime.iOS-${version}`,
      supportedDeviceTypes: types.map(type),
    });
    const devicetypes = ['iPhone 17 Pro', 'iPhone 18 Pro', 'iPhone 19 Pro', 'iPhone Duo'].map(type);
    const list = {
      devicetypes,
      runtimes: [
        runtime('27.2', ['iPhone 18 Pro', 'iPhone 17 Pro']),
        runtime('27.10', ['iPhone 17 Pro', 'iPhone 18 Pro', 'iPhone Duo']),
        runtime('28.0', ['iPhone 19 Pro'], false),
      ],
    };
    assert.deepEqual(simulatorModel(list), {
      runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-27.10',
      device: 'type.iPhone 18 Pro',
    });
    assert.equal(simulatorModel({ devicetypes, runtimes: [] }), null);
    assert.equal(needsSimulator(only(job('xcode-27', ['xcrun simctl list']), mac)), true);
    assert.equal(needsSimulator(only(job('macos-15', ['cargo check']), mac)), false);
  });

  it('says why macOS and Windows jobs cannot run', () => {
    assert.deepEqual(only(job('windows-latest', ['x']), mac).reasons, ['needs Windows']);
    assert.deepEqual(only(job('xcode-27', ['x']), cloud).reasons, ['needs a Mac (xcode-27)']);
    assert.equal(only(job('xcode-27', ['x']), mac).supported, true);
    assert.deepEqual(only(job('xcode-27', ['x']), { ...mac, xcode: 26 }).reasons, [
      'needs Xcode 27',
    ]);
  });
});

const withPostgres = `
jobs:
  one:
    runs-on: ubuntu-24.04
    services:
      postgres:
        image: pgvector/pgvector:pg16
        env: { POSTGRES_DB: app_test, POSTGRES_USER: postgres, POSTGRES_PASSWORD: postgres }
        ports: ['5432:5432']
    env:
      DATABASE_URL: postgres://app@localhost:5432/app_test
      AGI_DATABASE_WS_PROXY: 127.0.0.1:5433
    steps:
      - run: psql postgres://app@127.0.0.1:5432/app_test
        env: { PROXY_PORT: '5433' }
`;

describe('the database of a lane', () => {
  it('moves every address to the port of the lane', () => {
    const host = { folders: laneFolders('/work/1'), ports: { postgres: 6001, proxy: 6002 } };
    const lane = only(withPostgres, mac, host);
    const step = renderStep(
      { ...run, host: localHost(mac, host) },
      lane,
      lane.steps[0],
      initialState(),
      { pins },
    );
    assert.equal(step.script, 'psql postgres://app@127.0.0.1:6001/app_test');
    assert.equal(step.envs.DATABASE_URL, 'postgres://app@localhost:6001/app_test');
    assert.equal(step.envs.AGI_DATABASE_WS_PROXY, '127.0.0.1:6002');
    assert.equal(step.envs.PROXY_PORT, '6002');
    assert.equal(step.cwd, '/work/1/repo');
    assert.equal(step.envs.TZ, 'UTC');
    assert.equal(lane.postgres.bin, '/postgres/bin');
  });

  it('is a container without a server of that version, and a reason without Docker', () => {
    assert.equal(only(withPostgres, { ...mac, postgres: {}, docker: true }).postgres.bin, null);
    assert.deepEqual(only(withPostgres, { ...mac, postgres: {} }).reasons, [
      'needs Postgres 16 with pgvector, or Docker',
    ]);
  });

  it('starts, answers and is gone again, beside any server that already runs', async (t) => {
    const bin = [
      '/usr/lib/postgresql/16/bin',
      path.join(os.homedir(), 'Applications/Postgres.app/Contents/Versions/16/bin'),
      '/Applications/Postgres.app/Contents/Versions/16/bin',
    ].find((folder) => fs.existsSync(path.join(folder, 'initdb')));
    if (!bin || process.getuid() === 0) {
      t.skip('no Postgres 16 programs here, or root, which Postgres refuses');
      return;
    }
    const [port] = await freePorts(1);
    const stop = await startPostgres({
      service: { bin, user: 'app', password: "it's", database: 'app_test' },
      port,
      folder: path.join(temporary(t), 'postgres'),
      environment: {
        PATH: process.env.PATH,
        LANG: process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8',
      },
      name: 'unused',
    });
    const answer = execFileSync(
      path.join(bin, 'psql'),
      ['-h', 'localhost', '-p', String(port), '-U', 'app', '-d', 'app_test', '-Atc', 'select 1'],
      { encoding: 'utf8', env: { PATH: process.env.PATH, PGPASSWORD: "it's" } },
    );
    assert.equal(answer.trim(), '1');
    stop();
    await assert.rejects(
      new Promise((resolve, reject) => {
        connect({ port, host: '127.0.0.1' }).once('connect', resolve).once('error', reject);
      }),
    );
  });

  it('can remove a container whose server never comes up', async (t) => {
    const folder = temporary(t);
    const calls = path.join(folder, 'calls');
    fs.writeFileSync(
      path.join(folder, 'docker'),
      `#!/bin/sh\necho "$1 $2 $3" >> '${calls}'\n[ "$1" != exec ]\n`,
      { mode: 0o755 },
    );
    const before = process.env.PATH;
    t.after(() => {
      process.env.PATH = before;
    });
    process.env.PATH = `${folder}:${before}`;
    let stop;
    const started = startPostgres({
      service: { bin: null, image: 'postgres', user: 'app', password: 'x', database: 'app_test' },
      port: 1,
      name: 'agi-checks-test',
      onStop: (remove) => {
        stop = remove;
      },
    });
    stop();
    assert.match(fs.readFileSync(calls, 'utf8'), /^rm --force agi-checks-test$/m);
    // The server answers after all, so that nothing keeps waiting.
    fs.writeFileSync(path.join(folder, 'docker'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    await started;
  });
});

describe('what a lane sees of this machine', () => {
  it('inherits network settings and no key', () => {
    assert.deepEqual(
      inheritedEnvironment({
        HTTPS_PROXY: 'http://proxy',
        OPENAI_API_KEY: 'x',
        GITHUB_TOKEN: 'x',
        E2B_API_KEY: 'x',
        NODE_OPTIONS: '--inspect',
      }),
      { HTTPS_PROXY: 'http://proxy' },
    );
  });

  it('drops the package folders of the tree pnpm was started in', () => {
    assert.equal(toolPath({ PATH: mac.path }, ['/first']), '/first:/usr/bin:/bin');
  });

  it('gets an empty home that links downloads and never the folders with sign-ins', (t) => {
    const folder = temporary(t);
    const home = path.join(folder, 'home');
    fs.mkdirSync(path.join(home, '.cargo/registry'), { recursive: true });
    fs.mkdirSync(path.join(home, '.cargo/bin'), { recursive: true });
    fs.writeFileSync(path.join(home, '.cargo/bin/cargo'), '');
    fs.writeFileSync(path.join(home, '.cargo/credentials.toml'), 'token');
    const folders = laneFolders(path.join(folder, 'work/1'));
    const machine = { ...mac, home, state: path.join(folder, 'state'), rustupHome: '/none' };
    prepareHome(folders, machine);
    const real = (...names) => fs.realpathSync(path.join(folders.home, ...names));
    assert.equal(real('.cargo/registry'), path.join(home, '.cargo/registry'));
    assert.equal(real('.cargo/bin/cargo'), path.join(home, '.cargo/bin/cargo'));
    assert.deepEqual(fs.readdirSync(path.join(folders.home, '.cargo')).sort(), ['bin', 'registry']);
    assert.equal(real('Library/pnpm/store'), path.join(home, 'Library/pnpm/store'));
    assert.equal(fs.lstatSync(path.join(folders.home, 'Library/pnpm')).isSymbolicLink(), false);
    assert.equal(
      real('Library/Caches/ms-playwright'),
      path.join(folder, 'state/ms-playwright'),
      'lanes download browsers of their own',
    );
    for (const program of ['sudo', 'brew'])
      assert.equal(spawnSync(path.join(folders.bin, program), ['install']).status, 1);

    fs.writeFileSync(path.join(folders.home, 'left behind'), '');
    prepareHome(folders, machine);
    assert.equal(fs.existsSync(path.join(folders.home, 'left behind')), false);
    assert.ok(fs.existsSync(path.join(home, '.cargo/credentials.toml')), 'the real home is intact');
  });
});

describe('lanes side by side', () => {
  it('finds the lanes that need a port or a browser for themselves', () => {
    const serving = only(
      job('ubuntu-24.04', ['curl http://127.0.0.1:3000/ http://localhost:5432/']),
      mac,
    );
    assert.deepEqual(fixedPorts(serving), [3000]);
    assert.equal(needsMachineAlone(serving), true);
    assert.equal(needsMachineAlone(only(job('ubuntu-24.04', ['pnpm lint']), mac)), false);
  });
});

describe('the workflows of this repository', () => {
  const texts = Object.fromEntries(
    ['ci.yml', 'test-l1.yml', 'repo-operability.yml', ...WEEKLY_WORKFLOWS].map((file) => [
      file,
      fs.readFileSync(path.join(ROOT, '.github/workflows', file), 'utf8'),
    ]),
  );

  it('translate on both machines, and every replaced lane exists', () => {
    for (const machine of [mac, cloud]) {
      const lanes = allLanes(texts, {
        run: { ...run, event: 'push', host: localHost(machine) },
        pins,
        plans: null,
      });
      const ids = new Set(lanes.map((lane) => lane.id));
      for (const id of Object.keys(REPLACED_LANES)) assert.ok(ids.has(id), id);
      const database = lanes.find((lane) => lane.id === 'ci/database');
      assert.deepEqual(database.reasons, [], machine.os);
      const coverage = lanes.find((lane) => lane.id === 'test-l1/coverage-merge');
      assert.deepEqual(coverage.reasons, [], machine.os);
      assert.deepEqual(coverage.after, ['test-l1']);
    }
  });

  it('leave only Mac and Windows jobs unchecked in a cloud session', () => {
    const { 'ci.yml': ci, 'test-l1.yml': coverage, 'repo-operability.yml': guards } = texts;
    const skipped = allLanes(
      { 'ci.yml': ci, 'test-l1.yml': coverage, 'repo-operability.yml': guards },
      { run: { ...run, host: localHost({ ...cloud, docker: true }) }, pins, plans: null },
    )
      .filter((lane) => !lane.planning && !lane.supported && !REPLACED_LANES[lane.id])
      .map((lane) => lane.id);
    assert.deepEqual(skipped, [
      'ci/mobile-e2e',
      'ci/macos-smoke',
      'ci/windows-smoke',
      'ci/native-gpui-windows',
    ]);
  });
});

describe('results', () => {
  const lane = (result, extra = {}) => ({
    result,
    scope: 'change',
    base: 'b1',
    minutes: 1,
    log: '/logs/one.log',
    ...extra,
  });
  const record = (lanes, plan = {}) =>
    mergeRecord(null, {
      commit: 'c1',
      tree: 't1',
      machine: 'this machine',
      plan: {
        scope: 'change',
        base: 'b1',
        wanted: Object.keys(lanes),
        skipped: [],
        untouched: [],
        ...plan,
      },
      lanes,
      at: '2027-01-01T00:00:00.000Z',
    });

  it('never count a skipped or unstarted lane as passed', () => {
    const sorted = sortLanes(
      [
        { id: 'a', selected: true, supported: true },
        { id: 'b', selected: true, supported: false, reasons: ['needs Windows'] },
        { id: 'c', selected: false, supported: true, selection: 'no' },
        { id: 'ci/ci-complete', selected: true, supported: false, reasons: [] },
        { id: 'scope', planning: true },
      ],
      REPLACED_LANES,
    );
    assert.deepEqual(
      Object.values(sorted).map((lanes) => lanes.map(({ id }) => id)),
      [['a'], ['b'], ['ci/ci-complete'], ['c']],
    );
    const unstarted = record(
      { a: lane('passed') },
      { wanted: ['a', 'd'], skipped: sorted.skipped },
    );
    assert.equal(standing(unstarted).green, false);
    assert.match(report(unstarted), /NOT GREEN: 1 of 2 lanes passed, 1 not checked/);
    assert.match(report(unstarted), /NOT CHECKED, this machine cannot run:\n {2}b: needs Windows/);
    assert.equal(standing(record({}, { wanted: [] })).green, false);
  });

  it('keep what another run of the same commit wrote in the meantime', (t) => {
    const state = fs.mkdtempSync(path.join(os.tmpdir(), 'checks-results-'));
    t.after(() => fs.rmSync(state, { recursive: true, force: true }));
    const first = record({ a: lane('passed'), b: lane('passed') });
    saveRecord(state, first);
    saveLane(
      state,
      structuredClone(first),
      'a',
      lane('failed', { at: '2027-01-01T00:01:00.000Z' }),
    );
    saveLane(state, first, 'b', lane('passed', { at: '2027-01-01T00:02:00.000Z' }));
    assert.equal(loadRecord(state, 'c1').lanes.a.result, 'failed');
    assert.equal(standing(first).green, false);
  });

  it('repeat a lane that failed, and one that passed over a smaller change', () => {
    const wanted = { scope: 'change', base: 'b1' };
    assert.equal(covers(lane('passed'), wanted), true);
    assert.equal(covers(lane('failed'), wanted), false);
    assert.equal(covers(lane('passed', { base: 'b0' }), wanted), false);
    assert.equal(covers(lane('passed'), { scope: 'all', base: 'b1' }), false);
    assert.equal(covers(lane('passed', { scope: 'all' }), wanted), true);
  });

  it('name the log of each failed lane', () => {
    assert.match(
      report(record({ a: lane('failed', { failingStep: 'Lint' }) })),
      /a {5}failed {6}1\.0 {2}Lint[\s\S]*Logs of what failed:\n {2}\/logs\/one\.log/,
    );
  });

  it('are kept by commit and found again by the same files', (t) => {
    const folder = temporary(t);
    const saved = record({ a: lane('passed') });
    saveRecord(folder, saved);
    assert.deepEqual(loadRecord(folder, 'c1'), saved);
    assert.equal(loadRecord(folder, 'c2'), null);
    assert.equal(findRecordByTree(folder, 't1').commit, 'c1');
    assert.equal(findRecordByTree(folder, 't2'), null);
  });
});

describe('the command line', () => {
  it('keeps the copies of a commit out of folders that start with a dot', () => {
    for (const machine of [mac, cloud, { ...cloud, root: true }])
      assert.doesNotMatch(workRoot(machine, {}), /\/\./);
  });

  it('reads its options and refuses what it does not know', () => {
    assert.deepEqual(parseArgs(['--', '--all', '--lane', 'a', '--lane', 'b', '--jobs', '2']), {
      lanes: ['a', 'b'],
      commit: 'HEAD',
      base: 'main',
      scope: 'all',
      jobs: 2,
    });
    assert.equal(parseArgs(['--weekly', '--all']).scope, 'weekly');
    for (const wrong of [['--jobs', '0'], ['--lane'], ['--skip']])
      assert.throws(() => parseArgs(wrong));
  });

  it('refuses to wait for the slot its caller holds', () => {
    const result = spawnSync(process.execPath, [path.join(ROOT, 'scripts/checks/run.mjs')], {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, AGI_HEAVY_JOB: '1' },
    });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /start it without heavy-job\.sh/);
  });
});
