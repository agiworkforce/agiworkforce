#!/usr/bin/env node
// Remote CI runner: runs this repository's Linux CI lanes, translated from the
// workflow files of a commit, in parallel E2B sandboxes before a push. GitHub
// stays the record; this is a pre-push mirror. docs/development/remote-jobs.md.
//
//   node scripts/remote-ci/run.mjs [--commit <rev>] [--event pull_request|push]
//        [--base main] [--lane <substring>]... [--json]
//   node scripts/remote-ci/run.mjs --list [--plan]
//   node scripts/remote-ci/run.mjs --cleanup
import fs from 'node:fs';
import path from 'node:path';
import {
  REPO_DIR,
  HOBBY_SANDBOX_MAX_MS,
  SANDBOX_MARGIN_MS,
  TEMPLATE_STATE_FILE,
  cacheRoot,
  git,
  originHttpsUrl,
  readApiKey,
  repoRoot,
  repositorySlug,
  runnerLimits,
  toolchainPins,
} from './config.mjs';
import {
  EVENT_PATH,
  FILE_COMMANDS_DIR,
  RUNNER_TEMP,
  WORKFLOWS,
  allLanes,
  applyStepResult,
  initialState,
  jobOutputs,
  renderStep,
  slug,
} from './lanes.mjs';
import {
  SandboxPool,
  exec,
  listOwn,
  monthUsage,
  readFiles,
  runDetached,
  usageFile,
} from './sandbox.mjs';
import { Sandbox } from 'e2b';

const TAIL_LINES = 30;

function parseArgs(argv) {
  const options = { lanes: [], event: 'pull_request', base: 'main', commit: 'HEAD' };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const value = () => {
      const next = argv[index + 1];
      if (next === undefined) throw new Error(`${arg} needs a value`);
      index += 1;
      return next;
    };
    if (arg === '--list') options.list = true;
    else if (arg === '--plan') options.plan = true;
    else if (arg === '--cleanup') options.cleanup = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--commit') options.commit = value();
    else if (arg === '--event') options.event = value();
    else if (arg === '--base') options.base = value();
    else if (arg === '--lane') options.lanes.push(value());
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`Unknown argument ${arg}`);
  }
  if (!['pull_request', 'push'].includes(options.event))
    throw new Error('--event must be pull_request or push');
  return options;
}

const HELP = `Usage: node scripts/remote-ci/run.mjs [options]
  (default)          run the selected Linux CI lanes of a commit in E2B sandboxes
  --commit <rev>     commit to test (default HEAD); only committed objects are sent
  --event <name>     pull_request (default; base --base) or push (as a push to main: every lane)
  --base <branch>    pull request base (default main)
  --lane <text>      only lanes whose id contains <text>; repeatable
  --json             machine-readable result on stdout
  --list [--plan]    list every lane and whether it is supported; --plan runs the
                     planning jobs in a sandbox to expand dynamic matrices
  --cleanup          kill stray sandboxes tagged by this runner, and no others`;

function stamp() {
  return new Date().toISOString().slice(11, 19);
}

class Reporter {
  constructor(json) {
    this.json = json;
  }
  line(text) {
    (this.json ? process.stderr : process.stdout).write(`${stamp()} ${text}\n`);
  }
}

function resolveRun(options, root) {
  const sha = git(['rev-parse', '--verify', `${options.commit}^{commit}`], { cwd: root }).trim();
  const repoUrl = originHttpsUrl(root);
  const repository = repositorySlug(repoUrl);
  const branch = (() => {
    try {
      return git(['symbolic-ref', '--short', '-q', 'HEAD'], { cwd: root }).trim();
    } catch {
      return '';
    }
  })();
  const ref = options.event === 'push' ? 'refs/heads/main' : `refs/heads/${branch || 'remote-ci'}`;
  return { sha, ref, event: options.event, baseRef: options.base, repository, repoUrl };
}

function readAtCommit(root, sha) {
  return (file) => git(['show', `${sha}:${file}`], { cwd: root });
}

function workflowTexts(read) {
  return Object.fromEntries(WORKFLOWS.map((file) => [file, read(`.github/workflows/${file}`)]));
}

function printList(lanes, reporter, { json }) {
  if (json) {
    process.stdout.write(
      `${JSON.stringify(
        lanes.map((lane) => ({
          id: lane.id,
          name: lane.name,
          planning: lane.planning,
          supported: lane.supported,
          reasons: lane.reasons,
          selection: lane.selection,
          notes: lane.notes,
        })),
        null,
        2,
      )}\n`,
    );
    return;
  }
  const width = Math.max(...lanes.map((lane) => lane.id.length));
  for (const lane of lanes) {
    const verdict = lane.planning ? 'planning' : lane.supported ? 'supported' : 'unsupported';
    const detail = lane.planning
      ? 'runs first; its outputs select lanes and expand matrices'
      : [lane.reasons.join('; '), lane.selection, lane.notes.join('; ')]
          .filter(Boolean)
          .join(' | ');
    reporter.line(`${lane.id.padEnd(width)}  ${verdict.padEnd(11)}  ${detail}`);
  }
}

/** Committed objects only: a bundle of the commits origin lacks, behind a throwaway ref. */
function makeBundle(root, sha, runId) {
  let ahead = 0;
  try {
    ahead = Number(
      git(['rev-list', '--count', sha, '^refs/remotes/origin/main'], { cwd: root }).trim(),
    );
  } catch {
    ahead = Number(git(['rev-list', '--count', sha], { cwd: root }).trim());
  }
  if (!ahead) return null;
  const ref = `refs/agi-remote/${runId}`;
  const file = path.join(cacheRoot(), 'runs', runId, 'commits.bundle');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  git(['update-ref', ref, sha], { cwd: root });
  try {
    let exclude = ['^refs/remotes/origin/main'];
    try {
      git(['rev-parse', '--verify', 'refs/remotes/origin/main'], { cwd: root });
    } catch {
      exclude = [];
    }
    git(['bundle', 'create', file, ref, ...exclude], { cwd: root });
  } finally {
    git(['update-ref', '-d', ref], { cwd: root });
  }
  return { file, ref, commits: ahead, bytes: fs.statSync(file).size };
}

/** Bring the template's clone to the commit and start from GitHub's clean state. */
async function prepareSandbox(sandbox, { apiKey, run, bundle, log, swapGiB = 0 }) {
  const say = (text) => log(`[agi-remote] ${text}\n`);
  if (bundle) await sandbox.files.write('/tmp/agi-ci/commits.bundle', fs.readFileSync(bundle.file));
  const checkout =
    run.event === 'push'
      ? `git checkout -q --force -B ${run.ref.replace(/^refs\/heads\//, '')} ${run.sha}`
      : `git -c advice.detachedHead=false checkout -q --force --detach ${run.sha}`;
  const event = JSON.stringify({ repository: { private: false, full_name: run.repository } });
  const script = [
    'set -euo pipefail',
    `mkdir -p /tmp/agi-ci/steps ${FILE_COMMANDS_DIR} ${RUNNER_TEMP}`,
    `printf '%s' '${event.replace(/'/g, "'\\''")}' > ${EVENT_PATH}`,
    `cd ${REPO_DIR}`,
    `git fetch -q origin ${[...new Set([run.baseRef, 'main'])].map((branch) => `'+refs/heads/${branch}:refs/remotes/origin/${branch}'`).join(' ')}`,
    bundle
      ? `git fetch -q /tmp/agi-ci/commits.bundle '+${bundle.ref}:refs/agi-remote/run'`
      : 'true',
    checkout,
    'git clean -ffdxq -e node_modules',
    `expected=$(node -p 'require("${TEMPLATE_STATE_FILE}").lockfileSha256')`,
    'actual=$(sha256sum pnpm-lock.yaml | cut -d" " -f1)',
    // Installing over the template's node_modules left a newly patched package
    // (node-gyp, 2026-12-02) unpatched; a fresh tree from the warm store patches it.
    'if [ "$expected" != "$actual" ]; then echo "pnpm-lock.yaml differs from the template; reinstalling node_modules from the warm store"; find . -name node_modules -type d -prune -exec rm -rf {} +; pnpm install --frozen-lockfile --prefer-offline --reporter=append-only | tail -5; fi',
    // GitHub's runners have 16 GiB of RAM and the sandbox 8; swap on the
    // sandbox disk covers the difference for the lanes that peak past 8.
    `if [ ${swapGiB} -gt 0 ] && ! swapon --show | grep -q /swapfile; then sudo fallocate -l ${swapGiB}G /swapfile && sudo chmod 600 /swapfile && sudo mkswap -q /swapfile && sudo swapon /swapfile; fi`,
    'git log -1 --format="at %H %s"',
    'df -h / | tail -1',
    'free -m | tail -2',
  ].join('\n');
  await sandbox.files.write('/tmp/agi-ci/prepare.sh', script);
  const result = await exec(sandbox, 'bash /tmp/agi-ci/prepare.sh', {
    apiKey,
    timeoutMs: 20 * 60_000,
  });
  log(result.stdout);
  log(result.stderr);
  if (result.exitCode !== 0)
    throw new Error(`preparing the checkout failed (exit ${result.exitCode})`);
  say(`checked out ${run.sha}`);
}

async function startServices(sandbox, lane, { apiKey, log }) {
  if (!lane.servicesScript) return;
  await sandbox.files.write(
    '/tmp/agi-ci/services.sh',
    `set -euo pipefail\n${lane.servicesScript}\n`,
  );
  const result = await exec(sandbox, 'bash /tmp/agi-ci/services.sh', {
    apiKey,
    timeoutMs: 5 * 60_000,
  });
  log(`[agi-remote] services\n${result.stdout}${result.stderr}`);
  if (result.exitCode !== 0) throw new Error(`starting services failed (exit ${result.exitCode})`);
}

/** Run a lane's steps in a prepared sandbox. */
async function runSteps(sandbox, lane, { apiKey, run, pins, deadline, log, progress }) {
  let state = initialState();
  const results = [];
  await exec(sandbox, `rm -rf ${FILE_COMMANDS_DIR} && mkdir -p ${FILE_COMMANDS_DIR}`, { apiKey });
  const total = lane.steps.length;
  for (const entry of lane.steps) {
    let rendered;
    try {
      rendered = renderStep(run, lane, entry, state, { pins });
    } catch (error) {
      log(`[agi-remote] step "${entry.label}" cannot run: ${error.message}\n`);
      results.push({ label: entry.label, result: 'error', exitCode: null, tail: error.message });
      state = { ...state, status: 'failure' };
      continue;
    }
    if (rendered.skip) {
      results.push({ label: entry.label, result: 'skipped' });
      continue;
    }
    progress(`step ${entry.index + 1}/${total} ${entry.label}`);
    log(`\n[agi-remote] ##### step ${entry.index + 1}/${total}: ${entry.label}\n`);
    const files = ['env', 'output', 'path', 'summary', 'state'].map(
      (kind) => `${FILE_COMMANDS_DIR}/${kind}_${entry.index}`,
    );
    await exec(sandbox, `touch ${files.join(' ')}`, { apiKey });
    const stepDeadline = rendered.timeoutMinutes
      ? Math.min(deadline, Date.now() + Number(rendered.timeoutMinutes) * 60_000)
      : deadline;
    const tail = [];
    const started = Date.now();
    const { exitCode, timedOut } = await runDetached(sandbox, {
      apiKey,
      script: rendered.script,
      file: rendered.file,
      command: rendered.command,
      cwd: rendered.cwd,
      envs: rendered.envs,
      deadline: stepDeadline,
      onOutput: (chunk) => {
        log(chunk);
        tail.push(chunk.toString('utf8'));
        if (tail.length > 200) tail.splice(0, tail.length - 200);
      },
    });
    const contents = await readFiles(sandbox, files, apiKey);
    state = applyStepResult(state, entry, {
      exitCode,
      envFile: contents[files[0]],
      outputFile: contents[files[1]],
      pathFile: contents[files[2]],
    });
    const lines = tail.join('').split('\n');
    if (lines.at(-1) === '') lines.pop();
    const result = exitCode === 0 ? 'passed' : timedOut ? 'timeout' : 'failed';
    log(
      `[agi-remote] step "${entry.label}" ${result} (exit ${exitCode}) in ${Math.round((Date.now() - started) / 1000)}s\n`,
    );
    results.push({
      label: entry.label,
      result,
      exitCode,
      minutes: (Date.now() - started) / 60000,
      tail: lines.slice(-TAIL_LINES).join('\n'),
      continueOnError: entry.step['continue-on-error'] === true,
    });
    if (timedOut && Date.now() >= deadline) {
      state = { ...state, status: 'cancelled' };
      break;
    }
  }
  return { state, results };
}

function laneVerdict(state, results) {
  if (state.status === 'cancelled') return 'timeout';
  if (results.some((step) => step.result === 'error')) return 'error';
  return state.status === 'success' ? 'passed' : 'failed';
}

function oomHint(step) {
  return step && (step.exitCode === 137 || step.exitCode === 134)
    ? ' (exit 137/134: likely out of memory in an 8 GiB sandbox)'
    : '';
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return 0;
  }
  const reporter = new Reporter(options.json);
  const root = repoRoot();
  const limits = runnerLimits();

  if (options.cleanup) {
    const apiKey = readApiKey();
    if (!apiKey) throw new Error("No E2B key: set E2B_API_KEY in the main checkout's .env.local.");
    const own = await listOwn(apiKey);
    for (const info of own) {
      await Sandbox.kill(info.sandboxId, { apiKey });
      reporter.line(
        `killed ${info.sandboxId} (${info.metadata?.lane ?? '?'}, started ${info.startedAt?.toISOString?.() ?? '?'})`,
      );
    }
    reporter.line(`cleanup: ${own.length} runner sandbox(es) killed`);
    return 0;
  }

  const run = resolveRun(options, root);
  const read = readAtCommit(root, run.sha);
  const pins = toolchainPins(read);
  const texts = workflowTexts(read);
  const staticLanes = allLanes(texts, { run, pins });
  if (options.list && !options.plan) {
    printList(staticLanes, reporter, options);
    return 0;
  }

  const apiKey = readApiKey();
  if (!apiKey) throw new Error("No E2B key: set E2B_API_KEY in the main checkout's .env.local.");
  const usage = monthUsage();
  if (limits.monthlyVcpuHours > 0 && usage.vcpuSeconds / 3600 >= limits.monthlyVcpuHours) {
    throw new Error(
      `This month's remote CI use is ${(usage.vcpuSeconds / 3600).toFixed(1)} vCPU-hours, at or past AGI_REMOTE_MONTHLY_VCPU_HOURS=${limits.monthlyVcpuHours} (${usageFile()}).`,
    );
  }
  if (options.commit === 'HEAD' && git(['status', '--porcelain'], { cwd: root }).trim()) {
    reporter.line(
      'warning: the working tree has uncommitted or untracked files; only the committed HEAD is tested',
    );
  }

  const runId = `${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '')}-${run.sha.slice(0, 8)}`;
  const runDir = path.join(cacheRoot(), 'runs', runId);
  fs.mkdirSync(runDir, { recursive: true });
  const bundle = makeBundle(root, run.sha, runId);
  reporter.line(
    `run ${runId}: ${run.sha.slice(0, 12)} as ${run.event}${run.event === 'pull_request' ? ` into ${run.baseRef}` : ' to main'}; ${bundle ? `${bundle.commits} commit(s) not on origin/main sent as a ${Math.ceil(bundle.bytes / 1024)} KiB bundle` : 'commit is on origin'}; logs ${runDir}`,
  );

  const pool = new SandboxPool({
    apiKey,
    limits,
    runId,
    commit: run.sha,
    onWait: (lane, why) => reporter.line(`${lane}: waiting (${why})`),
  });
  let interrupted = false;
  const onSignal = (signal) => {
    if (interrupted) return;
    interrupted = true;
    reporter.line(`${signal}: killing ${pool.active.size} sandbox(es)`);
    pool.releaseAll('interrupted').finally(() => process.exit(130));
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  const started = Date.now();
  const usages = [];
  const laneMs = limits.laneTimeoutMinutes * 60_000;
  const sandboxMs = Math.min(HOBBY_SANDBOX_MAX_MS, laneMs + SANDBOX_MARGIN_MS);

  try {
    // Planning jobs run once, in one sandbox, and their outputs feed every lane.
    const planners = staticLanes.filter((lane) => lane.planning);
    const plans = Object.fromEntries(WORKFLOWS.map((file) => [file, {}]));
    if (planners.length) {
      const logFile = path.join(runDir, 'planning.log');
      const log = (chunk) => fs.appendFileSync(logFile, chunk);
      reporter.line(`planning: ${planners.map((lane) => lane.id).join(', ')}`);
      const sandbox = await pool.create('planning', sandboxMs);
      let planResult = 'passed';
      try {
        await prepareSandbox(sandbox, { apiKey, run, bundle, log });
        for (const lane of planners) {
          const { state } = await runSteps(sandbox, lane, {
            apiKey,
            run,
            pins,
            deadline: Date.now() + 10 * 60_000,
            log,
            progress: (text) => log(`[agi-remote] ${lane.id}: ${text}\n`),
          });
          const result = state.status === 'success' ? 'success' : 'failure';
          if (result !== 'success') planResult = 'failed';
          plans[lane.workflow][lane.jobId] = {
            result,
            outputs: result === 'success' ? jobOutputs(lane, state) : {},
          };
          fs.writeFileSync(
            path.join(runDir, `${slug(lane.id)}.outputs.json`),
            JSON.stringify(plans[lane.workflow][lane.jobId], null, 2),
          );
        }
      } finally {
        const spent = await pool.release(sandbox, planResult);
        if (spent) usages.push(spent);
      }
      reporter.line(`planning ${planResult}`);
      // A failed planning job leaves no outputs, so every lane would read as
      // not selected and the run would pass over nothing.
      if (planResult !== 'passed') {
        throw new Error(`a planning job failed; see ${path.join(runDir, 'planning.log')}`);
      }
    }

    const lanes = allLanes(texts, { run, pins, plans }).filter((lane) => !lane.planning);
    if (options.list) {
      printList(lanes, reporter, options);
      return 0;
    }
    const matches = (lane) =>
      !options.lanes.length || options.lanes.some((text) => lane.id.includes(text));
    const unmatched = options.lanes.filter((text) => !lanes.some((lane) => lane.id.includes(text)));
    if (unmatched.length) {
      throw new Error(
        `--lane ${unmatched.join(', ')} matches no lane; pnpm remote:list prints the ids`,
      );
    }
    const chosen = lanes.filter((lane) => lane.supported && lane.selected && matches(lane));
    const notRun = lanes.filter((lane) => matches(lane) && !chosen.includes(lane));
    reporter.line(
      `lanes: ${chosen.length} to run, ${notRun.filter((lane) => !lane.supported).length} unsupported (stay on GitHub), ${notRun.filter((lane) => lane.supported).length} not selected`,
    );

    const outcomes = await Promise.all(
      chosen.map(async (lane) => {
        const logFile = path.join(runDir, `${slug(lane.id)}.log`);
        const log = (chunk) => fs.appendFileSync(logFile, chunk);
        let sandbox;
        let verdict = 'error';
        let steps = [];
        let error = '';
        let laneStart = Date.now();
        try {
          sandbox = await pool.create(lane.id, sandboxMs);
          laneStart = Date.now();
          reporter.line(`${lane.id}: started (${sandbox.sandboxId})`);
          const deadline = Date.now() + Math.min(laneMs, lane.timeoutMinutes * 60_000);
          await prepareSandbox(sandbox, { apiKey, run, bundle, log, swapGiB: limits.swapGiB });
          await startServices(sandbox, lane, { apiKey, log });
          const outcome = await runSteps(sandbox, lane, {
            apiKey,
            run,
            pins,
            deadline,
            log,
            progress: (text) => reporter.line(`${lane.id}: ${text}`),
          });
          steps = outcome.results;
          verdict = laneVerdict(outcome.state, outcome.results);
        } catch (caught) {
          error = caught instanceof Error ? caught.message : String(caught);
          log(`\n[agi-remote] lane error: ${error}\n`);
        } finally {
          if (sandbox) {
            const spent = await pool.release(sandbox, verdict);
            if (spent) usages.push(spent);
            if (error && spent?.peakMemMiB) {
              error += ` (peak memory ${spent.peakMemMiB} MiB; near the sandbox's RAM means out of memory)`;
            }
          }
        }
        const failing = steps.find(
          (step) => ['failed', 'timeout', 'error'].includes(step.result) && !step.continueOnError,
        );
        const minutes = (Date.now() - laneStart) / 60000;
        reporter.line(
          `${lane.id}: ${verdict.toUpperCase()} in ${minutes.toFixed(1)} min${failing ? ` at "${failing.label}"${oomHint(failing)}` : error ? `: ${error}` : ''}`,
        );
        return {
          id: lane.id,
          name: lane.name,
          result: verdict,
          minutes,
          failingStep: failing?.label ?? null,
          exitCode: failing?.exitCode ?? null,
          tail: failing?.tail ?? error,
          log: logFile,
          notes: lane.notes,
          steps: steps.map(({ label, result, exitCode }) => ({ label, result, exitCode })),
        };
      }),
    );

    const wallMinutes = (Date.now() - started) / 60000;
    const vcpuHours = usages.reduce((sum, entry) => sum + entry.vcpuSeconds, 0) / 3600;
    const gibHours = usages.reduce((sum, entry) => sum + entry.gibSeconds, 0) / 3600;
    const summary = {
      runId,
      commit: run.sha,
      event: run.event,
      lanes: outcomes,
      unsupported: notRun
        .filter((lane) => !lane.supported)
        .map((lane) => ({ id: lane.id, reasons: lane.reasons })),
      notSelected: notRun
        .filter((lane) => lane.supported)
        .map((lane) => ({ id: lane.id, why: lane.selection })),
      wallMinutes,
      vcpuHours,
      gibHours,
      peaks: usages.map(({ lane, peakMemMiB, peakDiskMiB, diskTotalMiB }) => ({
        lane,
        peakMemMiB,
        peakDiskMiB,
        diskTotalMiB,
      })),
    };
    fs.writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify(summary, null, 2));
    if (options.json) {
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    } else {
      const width = Math.max(4, ...outcomes.map((lane) => lane.id.length));
      console.log(`\n${'lane'.padEnd(width)}  result   min   failing step`);
      for (const lane of outcomes) {
        console.log(
          `${lane.id.padEnd(width)}  ${lane.result.padEnd(7)}  ${lane.minutes.toFixed(1).padStart(4)}  ${lane.failingStep ?? ''}`,
        );
      }
      for (const lane of outcomes.filter((entry) => entry.result !== 'passed')) {
        console.log(
          `\n--- ${lane.id}: ${lane.failingStep ?? 'lane error'} (last ${TAIL_LINES} lines; full log ${lane.log})\n${lane.tail}`,
        );
      }
      console.log(
        `\nwall ${wallMinutes.toFixed(1)} min; ${vcpuHours.toFixed(2)} vCPU-hours, ${gibHours.toFixed(2)} GiB-hours; summary ${path.join(runDir, 'summary.json')}`,
      );
    }
    return outcomes.every((lane) => lane.result === 'passed') ? 0 : 1;
  } finally {
    await pool.releaseAll('finished');
  }
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  },
);
