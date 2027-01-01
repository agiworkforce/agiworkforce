#!/usr/bin/env node
// Runs lanes of `pnpm checks` one after another in one copy of a commit. It is
// started by scripts/checks/run.mjs, once per lane and inside a heavy-job slot,
// with a file that says what to run; it writes the results to another file.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import {
  applyStepResult,
  initialState,
  jobOutputs,
  renderStep,
  slug,
  workflowLanes,
} from '../remote-ci/lanes.mjs';
import {
  fixedPorts,
  laneFolders,
  localHost,
  needsSimulator,
  prepareHome,
  simulatorModel,
} from './host.mjs';
import { freePorts, startPostgres } from './postgres.mjs';

const TAIL_BYTES = 8_000;
// A laptop that does other work at the same time is slower than GitHub's machine.
const TIMEOUT_FACTOR = 2;
const PORT_WAIT_MINUTES = 15;
const KINDS = ['env', 'output', 'path', 'summary', 'state'];

const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const folders = laneFolders(input.slot);
const groups = new Set();
let stopService = null;
let simulator = null;
let stopping = false;

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function signalGroup(group, signal) {
  try {
    process.kill(-group, signal);
  } catch {
    // Every process of the group has ended.
  }
}

/** Ends what the steps left running: servers, browsers, and anything started from this copy. */
function endProcesses() {
  for (const group of groups) signalGroup(group, 'SIGKILL');
  groups.clear();
  spawnSync('pkill', ['-KILL', '-f', `${input.slot}/`], { stdio: 'ignore' });
}

/** A new simulator for one lane. The open ones may belong to another session, so none is reused. */
function makeSimulator() {
  const list = JSON.parse(
    execFileSync('xcrun', ['simctl', 'list', '-j', 'runtimes', 'devicetypes'], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    }),
  );
  const model = simulatorModel(list);
  if (!model) throw new Error('this Mac has no iOS simulator with a Pro iPhone; add one in Xcode');
  return execFileSync(
    'xcrun',
    ['simctl', 'create', `AGI checks ${process.pid}`, model.device, model.runtime],
    { encoding: 'utf8' },
  ).trim();
}

function removeSimulator() {
  if (!simulator) return;
  for (const action of ['shutdown', 'delete'])
    spawnSync('xcrun', ['simctl', action, simulator], { stdio: 'ignore', timeout: 120_000 });
  simulator = null;
}

function stopEverything() {
  if (stopService) stopService();
  stopService = null;
  removeSimulator();
  endProcesses();
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    stopEverything();
    process.exit(130);
  });
}

function git(args, options = {}) {
  return execFileSync('git', args, {
    cwd: folders.repoDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0',
      GIT_NO_REPLACE_OBJECTS: '1',
    },
    ...options,
  });
}

/**
 * A checkout of its own that borrows the objects of the user's repository and
 * nothing else: no branch, note, replaced commit, hook or setting comes along,
 * and nothing a lane does to Git reaches the user's repository.
 */
function prepareCheckout({ objects, tags, sha, baseSha, baseRef, originUrl, event, ref }) {
  if (!fs.existsSync(path.join(folders.repoDir, '.git'))) {
    fs.mkdirSync(folders.repoDir, { recursive: true });
    git(['init', '--quiet']);
    fs.writeFileSync(path.join(folders.repoDir, '.git/objects/info/alternates'), `${objects}\n`);
    git(['remote', 'add', 'origin', originUrl]);
    git(['update-ref', '--stdin'], {
      input: [
        `create refs/remotes/origin/${baseRef} ${baseSha}`,
        ...tags.map(([name, object]) => `create refs/tags/${name} ${object}`),
        '',
      ].join('\n'),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  }
  const branch = ref.replace(/^refs\/heads\//, '');
  git(
    event === 'pull_request'
      ? ['checkout', '--quiet', '--force', '--detach', sha]
      : ['checkout', '--quiet', '--force', '-B', branch, sha],
  );
  git(['clean', '-ffdxq', '-e', 'node_modules']);
  // Packages stay from lane to lane; what tools cached between them does not.
  const packages = git(['ls-files', '*package.json'])
    .split('\n')
    .filter(Boolean)
    .map((file) => path.join(folders.repoDir, path.dirname(file), 'node_modules'));
  for (const folder of packages)
    for (const cache of ['.cache', '.vite', '.vitest', '.vite-temp'])
      fs.rmSync(path.join(folder, cache), { recursive: true, force: true });
}

function portIsFree(port) {
  const attempt = (host) =>
    new Promise((resolve) => {
      const server = createServer();
      server.once('error', (error) => resolve(error.code !== 'EADDRINUSE'));
      server.listen({ port, host }, () => server.close(() => resolve(true)));
    });
  return Promise.all([attempt('127.0.0.1'), attempt('::1')]).then((free) => free.every(Boolean));
}

/** A lane that talks to another program's server would judge the wrong thing, so it waits. */
async function waitForPorts(ports, log) {
  const until = Date.now() + PORT_WAIT_MINUTES * 60_000;
  for (const port of ports) {
    let told = false;
    while (!(await portIsFree(port))) {
      if (Date.now() > until)
        throw new Error(`port ${port} is in use by another program; stop it and run again`);
      if (!told) log(`waiting: port ${port} is in use by another program`);
      told = true;
      await sleep(5000);
    }
  }
}

function tailOf(file, from) {
  const size = fs.statSync(file).size;
  const start = Math.max(from, size - TAIL_BYTES);
  const buffer = Buffer.alloc(size - start);
  const handle = fs.openSync(file, 'r');
  try {
    fs.readSync(handle, buffer, 0, buffer.length, start);
  } finally {
    fs.closeSync(handle);
  }
  return buffer.toString('utf8').trimEnd().split('\n').slice(-30).join('\n');
}

function runCommand({ command, cwd, envs, logFile, deadline }) {
  return new Promise((resolve) => {
    const output = fs.openSync(logFile, 'a');
    const child = spawn('bash', ['-c', `exec ${command}`], {
      cwd,
      env: envs,
      detached: true,
      stdio: ['ignore', output, output],
    });
    fs.closeSync(output);
    let timedOut = false;
    const timer = setTimeout(
      () => {
        timedOut = true;
        signalGroup(child.pid, 'SIGTERM');
        setTimeout(() => signalGroup(child.pid, 'SIGKILL'), 10_000).unref();
      },
      Math.max(0, deadline - Date.now()),
    );
    const finish = (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, timedOut });
    };
    if (child.pid) groups.add(child.pid);
    child.once('error', () => finish(127));
    child.once('exit', (code) => finish(code ?? 137));
  });
}

async function runLane(job, context) {
  const logFile = job.log;
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  fs.writeFileSync(logFile, '');
  const log = (text) => fs.appendFileSync(logFile, `[checks] ${text}\n`);
  const started = Date.now();
  const steps = [];
  let outputs = {};
  let result = 'error';
  let error = '';
  let outOfTime = null;
  try {
    const [postgres, proxy] = await freePorts(2);
    const find = (ports) => {
      const run = { ...input.run, host: localHost(input.machine, { folders, ports }) };
      const lane = workflowLanes(job.workflow, context.texts[job.workflow], {
        run,
        pins: input.pins,
        plan: input.plans?.[job.workflow] ?? null,
      }).find((entry) => entry.id === job.id);
      if (!lane) throw new Error(`lane ${job.id} is not in ${job.workflow}`);
      if (!lane.supported) throw new Error(lane.reasons.join('; '));
      return { run, lane };
    };
    // The address is rewritten even for a lane without a database: on this
    // machine port 5432 may be somebody's own.
    const { postgres: service } = find({ postgres, proxy }).lane;
    const { run, lane } = find({ postgres, proxy, bin: service?.bin });

    log(`${lane.id} on ${input.run.sha}`);
    prepareCheckout(input.checkout);
    fs.rmSync(folders.workDir, { recursive: true, force: true });
    for (const folder of ['steps', 'file-commands', 'runner-temp'])
      fs.mkdirSync(path.join(folders.workDir, folder), { recursive: true });
    fs.writeFileSync(
      path.join(folders.workDir, 'event.json'),
      JSON.stringify({ repository: { private: false, full_name: input.run.repository } }),
    );
    prepareHome(folders, input.machine);
    await waitForPorts(fixedPorts(lane), log);
    if (service) {
      log(`Postgres ${service.major} on port ${postgres}`);
      stopService = await startPostgres({
        service,
        port: postgres,
        folder: path.join(folders.workDir, 'postgres'),
        environment: run.host.environment,
        name: `agi-checks-${process.pid}`,
        onStop: (stop) => {
          stopService = stop;
        },
      });
    }

    const own = {};
    if (needsSimulator(lane)) {
      simulator = makeSimulator();
      own.DETOX_IOS_UDID = simulator;
      log(`simulator ${simulator}, made for this lane`);
    }

    const deadline = Date.now() + lane.timeoutMinutes * TIMEOUT_FACTOR * 60_000;
    let state = initialState();
    for (const entry of lane.steps) {
      const from = fs.statSync(logFile).size;
      let rendered;
      try {
        rendered = renderStep(run, lane, entry, state, { pins: input.pins });
      } catch (caught) {
        steps.push({ label: entry.label, result: 'error', exitCode: null, tail: caught.message });
        log(`step "${entry.label}" cannot run: ${caught.message}`);
        state = { ...state, status: 'failure' };
        continue;
      }
      if (rendered.skip) {
        steps.push({ label: entry.label, result: 'skipped' });
        continue;
      }
      log(`step ${entry.index + 1}/${lane.steps.length}: ${entry.label}`);
      const files = Object.fromEntries(
        KINDS.map((kind) => [
          kind,
          path.join(folders.workDir, 'file-commands', `${kind}_${entry.index}`),
        ]),
      );
      for (const file of Object.values(files)) fs.writeFileSync(file, '');
      fs.writeFileSync(rendered.file, rendered.script);
      const stepStarted = Date.now();
      const limit = rendered.timeoutMinutes
        ? Date.now() + Number(rendered.timeoutMinutes) * TIMEOUT_FACTOR * 60_000
        : deadline;
      const { exitCode, timedOut } = await runCommand({
        command: rendered.command,
        cwd: rendered.cwd,
        envs: {
          ...rendered.envs,
          AGI_CHECKS_ARTIFACTS: input.artifacts,
          ...job.environment,
          ...own,
        },
        logFile,
        deadline: Math.min(deadline, limit),
      });
      const read = (kind) => fs.readFileSync(files[kind], 'utf8');
      state = applyStepResult(state, entry, {
        exitCode: timedOut ? 124 : exitCode,
        envFile: read('env'),
        outputFile: read('output'),
        pathFile: read('path'),
      });
      const verdict = timedOut ? 'timeout' : exitCode === 0 ? 'passed' : 'failed';
      log(
        `step "${entry.label}" ${verdict} (exit ${exitCode}) in ${Math.round((Date.now() - stepStarted) / 1000)}s`,
      );
      steps.push({
        label: entry.label,
        result: verdict,
        exitCode,
        seconds: Math.round((Date.now() - stepStarted) / 1000),
        ...(verdict === 'passed'
          ? {}
          : { tail: tailOf(logFile, from), continueOnError: !!entry.step['continue-on-error'] }),
      });
      if (timedOut && Date.now() >= deadline) {
        // The steps behind this one never ran, so it does not matter that this one may fail.
        outOfTime = entry.label;
        break;
      }
    }
    if (outOfTime !== null) result = 'timeout';
    else if (steps.some((step) => step.result === 'error')) result = 'error';
    else if (steps.some((step) => step.result === 'timeout' && !step.continueOnError))
      result = 'timeout';
    else result = state.status === 'success' ? 'passed' : 'failed';
    if (result === 'passed') outputs = jobOutputs(lane, state);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
    if (caught?.stderr) error += `\n${caught.stderr}`;
    log(`lane error: ${error}`);
  } finally {
    stopEverything();
  }
  const failing = steps.find(
    (step) => ['failed', 'timeout', 'error'].includes(step.result) && !step.continueOnError,
  );
  return {
    id: job.id,
    jobId: job.jobId,
    workflow: job.workflow,
    result,
    outputs,
    minutes: (Date.now() - started) / 60_000,
    failingStep: failing?.label ?? outOfTime ?? (error ? 'before the first step' : null),
    exitCode: failing?.exitCode ?? null,
    tail: failing?.tail ?? error,
    log: logFile,
    steps: steps.map(({ tail: _tail, ...step }) => step),
  };
}

async function main() {
  // The slot is ours from here on; the command that waits for it says so.
  process.stdout.write('started\n');
  os.setPriority(0, 5);
  const texts = Object.fromEntries(
    [...new Set(input.jobs.map((job) => job.workflow))].map((file) => [
      file,
      fs.readFileSync(path.join(input.workflows, file), 'utf8'),
    ]),
  );
  const results = [];
  for (const job of input.jobs) results.push(await runLane(job, { texts }));
  fs.writeFileSync(`${input.result}.part`, JSON.stringify(results));
  fs.renameSync(`${input.result}.part`, input.result);
}

main().catch((error) => {
  console.error(`${slug(input.jobs[0]?.id ?? 'lane')}: ${error.stack ?? error}`);
  stopEverything();
  process.exit(2);
});
