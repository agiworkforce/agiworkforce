#!/usr/bin/env node
// `pnpm checks`: the jobs of ci.yml, test-l1.yml and repo-operability.yml for
// one commit, on this machine, without GitHub. scripts/remote-ci/lanes.mjs
// reads the lanes from the workflow files of that commit; this script picks
// them, gives each a copy of the commit and a heavy-job slot, and remembers the
// result. How to use it: docs/development/ci-and-deploys.md, "Checks without GitHub".
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { git, repositorySlug, toolchainPins } from '../remote-ci/config.mjs';
import { WORKFLOWS, allLanes, slug } from '../remote-ci/lanes.mjs';
import {
  LANE_USER,
  REPLACED_LANES,
  SIMULATOR_NAME,
  localHost,
  machineName,
  needsMachineAlone,
  probeMachine,
} from './host.mjs';
import {
  answered,
  covers,
  findRecordByTree,
  loadRecord,
  mergeRecord,
  outdated,
  report,
  saveLane,
  saveRecord,
  sortLanes,
  standing,
} from './results.mjs';

const SCRIPTS = fileURLToPath(new URL('..', import.meta.url));
const HEAVY_JOB = path.join(SCRIPTS, 'dev/heavy-job.sh');
const WORKER = path.join(SCRIPTS, 'checks/lane.mjs');
const STOP_SECONDS = 60;
const QUEUE_NOTICE_MS = 3000;

// Weekly workflows that measure the repository itself and need no account. The
// other scheduled ones are in docs/development/ci-and-deploys.md.
export const WEEKLY_WORKFLOWS = [
  'db-restore-drill.yml',
  'codeql.yml',
  'security-scanning.yml',
  'cross-version-compatibility.yml',
  'evals.yml',
  'web-container-drill.yml',
];

const HELP = `Usage: pnpm checks [options]
  (default)        check HEAD: every lane the change against origin/main touches
  --all            every lane, whatever changed
  --weekly         --all, and the weekly workflows that need no account
  --lane <text>    only lanes whose id contains <text>; repeatable
  --commit <rev>   another commit than HEAD
  --base <branch>  what the change is measured from (default main)
  --jobs <n>       at most <n> lanes at once (default: the heavy-job slots of this machine)
  --fresh          run lanes again that already passed on this commit
  --list           what would run here, what would not, and why
  --status         the recorded result of the commit; starts nothing
  --json           the result as JSON on stdout
Exit of a run: 0 when every lane asked for that this machine can run passed, 1 when one did not, 2
when nothing could start. With --lane only those lanes are asked for, and each <text> needs one that
ran and passed, so 0 can stand under a table that says NOT GREEN.
Exit of --status: 0 only when every lane the change touches and this machine can run passed, no other
lane failed on this commit, and the commit is up to date with origin/main. Whether a commit may be
merged is the answer of --status and of nothing else. A commit that was on main before its checks
needs --all.
A lane this machine cannot run is listed as not checked and never counts as passed.`;

export function parseArgs(argv) {
  const options = { lanes: [], commit: 'HEAD', base: 'main', scope: 'change' };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = () => {
      index += 1;
      if (argv[index] === undefined) throw new Error(`${argument} needs a value`);
      return argv[index];
    };
    if (argument === '--all') options.scope = options.scope === 'weekly' ? 'weekly' : 'all';
    else if (argument === '--weekly') options.scope = 'weekly';
    else if (argument === '--lane') options.lanes.push(value());
    else if (argument === '--commit') options.commit = value();
    else if (argument === '--base') options.base = value();
    else if (argument === '--jobs') options.jobs = Number(value());
    else if (['--fresh', '--list', '--status', '--json', '--help'].includes(argument))
      options[argument.slice(2)] = true;
    else if (argument === '-h') options.help = true;
    else if (argument !== '--') throw new Error(`Unknown argument ${argument}`);
  }
  if (options.jobs !== undefined && !(Number.isInteger(options.jobs) && options.jobs > 0))
    throw new Error('--jobs needs a whole number above 0');
  return options;
}

/**
 * Where the copies live. No folder on the way starts with a dot: tools that match paths leave such
 * folders out, and a test that passes on GitHub then fails here.
 */
export function workRoot(machine, environment = process.env) {
  if (environment.AGI_CHECKS_HOME) return path.join(environment.AGI_CHECKS_HOME, 'work');
  if (machine.platform === 'darwin') return path.join(machine.home, 'Library/Caches/agi-checks');
  return path.join(machine.root ? machine.home : `/var/tmp/agi-checks-${process.getuid()}`, 'work');
}

const now = () => new Date().toISOString();

class Checks {
  constructor(options) {
    this.options = options;
    this.machine = probeMachine();
    this.state = this.machine.state;
    this.running = new Set();
    const read = (args) => git(args, { cwd: this.root }).trim();
    this.root = git(['rev-parse', '--show-toplevel']).trim();
    this.sha = read(['rev-parse', '--verify', `${options.commit}^{commit}`]);
    this.tree = read(['rev-parse', `${this.sha}^{tree}`]);
  }

  say(text) {
    (this.options.json ? process.stderr : process.stdout).write(
      `${new Date().toTimeString().slice(0, 8)} ${text}\n`,
    );
  }

  git(args) {
    return git(args, { cwd: this.root });
  }

  /** Runs something as the account the lanes belong to, which is not root in a cloud session. */
  asLaneUser(command, args) {
    if (!this.machine.root) return [command, args];
    const home = `HOME=${this.machine.home}`;
    return ['runuser', ['-u', LANE_USER, '--', 'env', home, command, ...args]];
  }

  prepare() {
    const { machine, options } = this;
    if (process.env.AGI_HEAVY_JOB === '1')
      throw new Error(
        'pnpm checks takes the heavy-job slots itself; start it without heavy-job.sh',
      );
    if (!['darwin', 'linux'].includes(machine.platform))
      throw new Error(`pnpm checks runs on macOS and Linux, not on ${machine.platform}`);
    if (machine.root) {
      try {
        execFileSync('id', [LANE_USER], { stdio: 'ignore' });
      } catch {
        throw new Error(
          'this session is not set up yet: run bash scripts/cloud-session-setup.sh --wait',
        );
      }
    }
    if (this.git(['rev-parse', '--is-shallow-repository']).trim() === 'true')
      throw new Error('this clone has no full history; run git fetch --unshallow origin');
    const baseRef = `refs/remotes/origin/${options.base}`;
    try {
      this.base = this.git(['rev-parse', '--verify', `${baseRef}^{commit}`]).trim();
    } catch {
      throw new Error(
        `origin/${options.base} is unknown here; run git fetch origin ${options.base}`,
      );
    }
    this.mergeBase = this.git(['merge-base', this.base, this.sha]).trim();
    const at = (file) => this.git(['show', `${this.sha}:${file}`]);
    this.pins = toolchainPins(at);
    if (process.versions.node.split('.')[0] !== this.pins.nodeMajor)
      throw new Error(
        `Node ${this.pins.nodeMajor} is needed; this is Node ${process.versions.node}`,
      );
    const files = [...WORKFLOWS, ...(options.scope === 'weekly' ? WEEKLY_WORKFLOWS : [])];
    this.texts = Object.fromEntries(files.map((file) => [file, at(`.github/workflows/${file}`)]));
    const branch = this.git(['rev-parse', '--abbrev-ref', 'HEAD']).trim();
    const change = options.scope === 'change';
    this.run = {
      sha: this.sha,
      event: change ? 'pull_request' : 'push',
      ref: change ? `refs/heads/${branch === 'HEAD' ? 'checks' : branch}` : 'refs/heads/main',
      baseRef: options.base,
      // Names the repository in the event of a job; nothing is sent there.
      repository: repositorySlug(this.originUrl()),
    };
    this.plan = { scope: change ? 'change' : 'all', base: this.mergeBase, baseRef: options.base };
  }

  originUrl() {
    try {
      const url = this.git(['remote', 'get-url', 'origin']).trim();
      const match = url.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/);
      if (match) return `https://github.com/${match[1]}.git`;
    } catch {
      // A clone without a remote still has commits to check.
    }
    return `${JSON.parse(this.git(['show', `${this.sha}:package.json`])).repository.url}`;
  }

  /** Why a record does not speak for a merge into the base of today. `madeFor` is the commit that ran. */
  stale(plan, madeFor = this.sha) {
    const baseRef = this.options.base;
    const isAncestor = (older, newer) => {
      try {
        this.git(['merge-base', '--is-ancestor', older, newer]);
        return true;
      } catch {
        return false;
      }
    };
    let base;
    try {
      base = this.git(['rev-parse', '--verify', `refs/remotes/origin/${baseRef}^{commit}`]).trim();
    } catch {
      return `origin/${baseRef} is unknown here; run git fetch origin ${baseRef}`;
    }
    return outdated(plan, {
      commit: madeFor,
      baseRef,
      mergeBase: this.git(['merge-base', base, this.sha]).trim(),
      onBase: isAncestor(this.sha, base),
      behind: !isAncestor(base, this.sha),
    });
  }

  /** Simulators of a run that was killed. Those of anybody else have other names. */
  sweepSimulators() {
    if (this.machine.platform !== 'darwin' || !this.machine.xcode) return;
    let devices = [];
    try {
      const list = execFileSync('xcrun', ['simctl', 'list', '-j', 'devices'], { encoding: 'utf8' });
      devices = Object.values(JSON.parse(list).devices).flat();
    } catch {
      return;
    }
    for (const { name, udid } of devices) {
      const pid = name.match(SIMULATOR_NAME)?.[1];
      if (!pid || this.isAlive(Number(pid))) continue;
      for (const action of ['shutdown', 'delete']) {
        try {
          execFileSync('xcrun', ['simctl', action, udid], { stdio: 'ignore' });
        } catch {
          // It was not running.
        }
      }
    }
  }

  isAlive(pid) {
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      return error.code === 'EPERM';
    }
  }

  /** Removes what a run that was killed left behind. */
  sweep() {
    const folder = workRoot(this.machine);
    if (!fs.existsSync(folder)) return;
    for (const entry of fs.readdirSync(folder).filter((name) => /^\d+-\d+$/.test(name))) {
      if (!this.isAlive(Number(entry.split('-')[0]))) this.removeWork(path.join(folder, entry));
    }
  }

  removeWork(folder) {
    try {
      execFileSync('pkill', ['-KILL', '-f', `${folder}/[0-9]+/`], { stdio: 'ignore' });
    } catch {
      // Nothing of that run is alive.
    }
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }

  makeWork() {
    this.work = path.join(workRoot(this.machine), `${process.pid}-${Date.now()}`);
    this.logs = path.join(this.state, 'logs', this.sha.slice(0, 12));
    const folders = [
      path.join(this.work, 'workflows'),
      path.join(this.logs, 'artifacts'),
      path.join(this.state, 'results'),
    ];
    const [command, args] = this.asLaneUser('mkdir', ['-p', ...folders]);
    execFileSync(command, args);
    for (const [file, text] of Object.entries(this.texts))
      fs.writeFileSync(path.join(this.work, 'workflows', file), text);
    this.checkout = {
      objects: path.join(
        this.git(['rev-parse', '--path-format=absolute', '--git-common-dir']).trim(),
        'objects',
      ),
      tags: this.git(['for-each-ref', '--format=%(refname:strip=2) %(objectname)', 'refs/tags'])
        .split('\n')
        .filter(Boolean)
        .map((line) => line.split(' ')),
      sha: this.sha,
      baseSha: this.base,
      baseRef: this.options.base,
      originUrl: this.originUrl(),
      event: this.run.event,
      ref: this.run.ref,
    };
  }

  /** One worker: a heavy-job slot, one copy of the commit, one or more lanes in order. */
  async worker(slot, jobs, plans, onStart = () => {}) {
    const slotFolder = path.join(this.work, String(slot));
    const file = `${slotFolder}.json`;
    const result = `${slotFolder}.result.json`;
    fs.rmSync(result, { force: true });
    fs.writeFileSync(
      file,
      JSON.stringify({
        slot: slotFolder,
        workflows: path.join(this.work, 'workflows'),
        artifacts: path.join(this.logs, 'artifacts'),
        checkout: this.checkout,
        machine: this.machine,
        pins: this.pins,
        run: this.run,
        plans,
        jobs,
        result,
      }),
    );
    const [command, args] = this.asLaneUser(process.execPath, [WORKER, file]);
    const child = spawn('bash', [HEAVY_JOB, command, ...args], {
      cwd: this.root,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.running.add(child);
    child.stdout.once('data', onStart);
    let complaint = '';
    child.stderr.on('data', (chunk) => {
      complaint = (complaint + chunk).slice(-4000);
    });
    const code = await new Promise((resolve) => {
      child.once('error', () => resolve(127));
      child.once('close', resolve);
    });
    this.running.delete(child);
    if (fs.existsSync(result)) return JSON.parse(fs.readFileSync(result, 'utf8'));
    return jobs.map((job) => ({
      ...job,
      result: 'error',
      minutes: 0,
      failingStep: `the lane process ended (exit ${code})`,
      exitCode: code,
      tail: complaint,
      steps: [],
    }));
  }

  job(lane, environment = {}) {
    return {
      id: lane.id,
      jobId: lane.jobId,
      workflow: lane.workflow,
      log: path.join(this.logs, `${slug(lane.id)}.log`),
      environment,
    };
  }

  lanes(plans) {
    return allLanes(this.texts, {
      run: { ...this.run, host: localHost(this.machine) },
      pins: this.pins,
      plans,
    });
  }

  /** The workflows' own scope jobs decide which lanes the change touches. */
  async decide() {
    const planners = this.lanes(null).filter((lane) => lane.planning);
    // They would otherwise ask GitHub for laptop proofs, which this run replaces.
    const offline = { GIT_ALLOW_PROTOCOL: 'file' };
    const results = await this.worker(
      0,
      planners.map((lane) => this.job(lane, offline)),
      null,
    );
    const failed = results.find((entry) => entry.result !== 'passed');
    if (failed)
      throw new Error(`choosing the lanes failed at ${failed.failingStep}; see ${failed.log}`);
    const plans = Object.fromEntries(Object.keys(this.texts).map((file) => [file, {}]));
    for (const entry of results)
      plans[entry.workflow][entry.jobId] = { result: 'success', outputs: entry.outputs };
    // A lane that follows others is selected when they are.
    for (const lane of this.lanes(plans)) {
      if (!lane.planning && lane.selected && lane.supported)
        plans[lane.workflow][lane.jobId] = { result: 'success', outputs: {} };
    }
    return plans;
  }

  async execute(plans, todo, record) {
    const slots = Number(execFileSync('bash', [HEAVY_JOB, '--slots'], { encoding: 'utf8' }).trim());
    const jobs = Math.min(this.options.jobs ?? slots, slots, todo.length);
    this.say(`${todo.length} lane(s) to run, ${jobs} at a time; logs in ${this.logs}`);
    const waiting = [...todo].sort((a, b) => a.timeoutMinutes - b.timeoutMinutes);
    const freeSlots = Array.from({ length: jobs }, (_, index) => index + 1);
    const active = new Map();
    const passed = (id) => record.lanes[id] && covers(record.lanes[id], this.plan);
    const ready = (lane) => {
      if (needsMachineAlone(lane) && [...active.values()].some(needsMachineAlone)) return false;
      return !waiting
        .concat([...active.values()])
        .some((other) => other.workflow === lane.workflow && lane.after.includes(other.jobId));
    };
    await new Promise((resolve) => {
      const next = () => {
        while (freeSlots.length && waiting.length && !this.stopping) {
          const index = waiting.findIndex(ready);
          if (index === -1) break;
          const [lane] = waiting.splice(index, 1);
          const slot = freeSlots.shift();
          active.set(lane.id, lane);
          const queued = setTimeout(
            () => this.say(`${lane.id}: waiting for a heavy-job slot of this machine`),
            QUEUE_NOTICE_MS,
          );
          const onStart = () => {
            clearTimeout(queued);
            this.say(`${lane.id}: started`);
          };
          const known = structuredClone(plans);
          for (const jobId of lane.after) {
            const parts = this.plan.wanted.filter((id) => id.split('/')[1] === jobId);
            known[lane.workflow][jobId] = {
              result: parts.every(passed) ? 'success' : 'failure',
              outputs: {},
            };
          }
          this.worker(slot, [this.job(lane)], known, onStart)
            .then(([result]) => {
              const { outputs: _outputs, jobId: _job, workflow: _workflow, ...kept } = result;
              if (!this.stopping)
                saveLane(this.state, record, lane.id, { ...kept, ...this.plan.key, at: now() });
              this.say(
                `${lane.id}: ${result.result.toUpperCase()} in ${result.minutes.toFixed(1)} min${result.failingStep ? ` at "${result.failingStep}"` : ''}`,
              );
            })
            .catch((error) => this.say(`${lane.id}: ${error.message}`))
            .finally(() => {
              clearTimeout(queued);
              active.delete(lane.id);
              freeSlots.push(slot);
              next();
            });
        }
        if (!active.size) resolve();
      };
      next();
    });
  }

  async stop() {
    this.stopping = true;
    const signal = (name) => {
      for (const child of this.running) {
        try {
          process.kill(-child.pid, name);
        } catch {
          // It has ended.
        }
      }
    };
    signal('SIGTERM');
    for (let waited = 0; this.running.size && waited < STOP_SECONDS; waited += 1)
      await new Promise((resolve) => setTimeout(resolve, 1000));
    signal('SIGKILL');
    if (this.work) this.removeWork(this.work);
  }
}

function printList(checks, sorted, previous) {
  for (const lane of sorted.wanted)
    checks.say(
      `${lane.id}: ${previous?.lanes[lane.id] && covers(previous.lanes[lane.id], checks.plan) ? 'passed already' : 'would run'}${lane.notes.length ? ` (${lane.notes.join('; ')})` : ''}`,
    );
  for (const { id, why } of sorted.skipped) checks.say(`${id}: CANNOT RUN HERE, ${why}`);
  for (const { id, why } of sorted.replaced) checks.say(`${id}: not needed, ${why}`);
  for (const { id } of sorted.untouched) checks.say(`${id}: not touched by this change`);
}

function showStatus(checks) {
  let record = loadRecord(checks.state, checks.sha);
  let sameFilesAs = null;
  if (!record) {
    record = findRecordByTree(checks.state, checks.tree);
    if (record) {
      sameFilesAs = record.commit;
      record = { ...record, commit: checks.sha };
    }
  }
  if (!record) {
    checks.say(`no result is recorded for ${checks.sha}; run pnpm checks`);
    return 1;
  }
  const stale = checks.stale(record.plan, sameFilesAs ?? checks.sha);
  const green = standing(record).green && !stale;
  console.log(
    checks.options.json
      ? JSON.stringify({ ...record, sameFilesAs, green, stale }, null, 2)
      : report(record, { sameFilesAs, stale }),
  );
  return green ? 0 : 1;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return 0;
  }
  const checks = new Checks(options);
  if (options.status) return showStatus(checks);
  checks.prepare();
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => {
      if (checks.stopping) return;
      checks.say(`${signal}: stopping the lanes and removing their copies`);
      checks.stopped = checks.stop().finally(() => process.exit(130));
    });
  }
  if (options.commit === 'HEAD' && checks.git(['status', '--porcelain']).trim())
    checks.say('only the committed HEAD is checked; uncommitted changes are not part of it');
  checks.sweep();
  checks.sweepSimulators();
  checks.makeWork();
  try {
    const plans = await checks.decide();
    const sorted = sortLanes(checks.lanes(plans), REPLACED_LANES);
    checks.plan.key = { ...checks.plan };
    const previous = loadRecord(checks.state, checks.sha);
    const matches = (id) =>
      !options.lanes.length || options.lanes.some((text) => id.includes(text));
    const known = [...sorted.wanted, ...sorted.skipped, ...sorted.untouched, ...sorted.replaced];
    const unknown = options.lanes.filter((text) => !known.some(({ id }) => id.includes(text)));
    if (unknown.length)
      throw new Error(
        `no lane this change touches contains ${unknown.join(', ')}; --list shows them, --all has every lane`,
      );
    if (options.list) {
      printList(checks, sorted, previous);
      return 0;
    }
    checks.plan.wanted = sorted.wanted.map((lane) => lane.id);
    const { key: _key, ...plan } = checks.plan;
    const todo = sorted.wanted.filter(
      (lane) =>
        matches(lane.id) && (options.fresh || !covers(previous?.lanes[lane.id], checks.plan.key)),
    );
    const record = mergeRecord(previous, {
      commit: checks.sha,
      tree: checks.tree,
      machine: machineName(checks.machine),
      plan: {
        ...plan,
        skipped: sorted.skipped,
        untouched: sorted.untouched,
        replaced: sorted.replaced,
      },
      lanes: {},
      again: todo.map((lane) => lane.id),
      at: now(),
    });
    saveRecord(checks.state, record);
    if (todo.length) await checks.execute(plans, todo, record);
    if (checks.stopping) return 130;
    const stale = checks.stale(record.plan);
    console.log(
      options.json
        ? JSON.stringify({ ...record, stale }, null, 2)
        : `\n${report(record, { stale })}`,
    );
    const { passed, missing } = answered(record, options.lanes);
    for (const text of missing)
      checks.say(
        `${text}: no lane of that name ran; this machine cannot run it, or the change does not touch it`,
      );
    return passed ? 0 : 1;
  } finally {
    // An interrupted run ends when its lanes are gone and its copies are removed.
    if (checks.stopping) await checks.stopped;
    else checks.removeWork(checks.work);
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(2);
    },
  );
}
