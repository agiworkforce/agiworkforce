#!/usr/bin/env node
import { RunnerApi } from './api.ts';
import { readConfig } from './config.ts';
import type { RunnerConfig } from './config.ts';
import { examine } from './doctor.ts';
import { createAgiEngine } from './engines/agi.ts';
import { createClaudeEngine } from './engines/claude.ts';
import type { Engine } from './engines/engine.ts';
import type { Environment } from './environment.ts';
import { ConfigurationError, messageOf } from './errors.ts';
import { GitHub } from './github.ts';
import { Git } from './git.ts';
import { indexHistory } from './history.ts';
import { pause } from './http.ts';
import { log } from './log.ts';
import { createRedactor } from './redact.ts';
import { openSandbox } from './sandbox.ts';
import type { Sandbox } from './sandbox.ts';
import { runTask } from './task.ts';
import type { Runner } from './task.ts';
import { watchOnce } from './watch.ts';
import { sweepWorkspaces, workspaceRoot } from './workspace.ts';

const CLAIM_EVERY_MS = 30_000;
const WATCH_EVERY_MS = 60_000;
const HISTORY_EVERY_MS = 6 * 60 * 60_000;

const USAGE = `usage: node tools/improvement-runner/src/main.ts <command>

  run            take tasks and follow fixes until stopped
  once           take one task, do it and exit
  watch-once     look at open and merged fixes once, and deploy one if the server says so
  index-history  send known flaws, issues, pull requests, commits and release notes
  doctor         say what is missing

Settings come from the environment: tools/improvement-runner/README.md.
`;

const COMMANDS = ['run', 'once', 'watch-once', 'index-history', 'doctor'] as const;
type Command = (typeof COMMANDS)[number];

function createEngine(config: RunnerConfig, source: Environment): Engine {
  return config.engine === 'agi' ? createAgiEngine(source) : createClaudeEngine(source);
}

/** Repeats a piece of work until the runner is stopped. One failure never ends the loop. */
async function every(
  milliseconds: number,
  name: string,
  shutdown: AbortSignal,
  work: () => Promise<void>,
): Promise<void> {
  while (!shutdown.aborted) {
    try {
      await work();
    } catch (error) {
      log(`${name} failed: ${messageOf(error)}`);
    }
    await pause(milliseconds, shutdown);
  }
}

/** Takes one task if there is one. False when there was none. */
async function takeTask(runner: Runner): Promise<boolean> {
  const task = await runner.api.claim(runner.shutdown);
  if (!task) return false;
  await runTask(runner, task);
  return true;
}

async function runForever(runner: Runner): Promise<void> {
  const { shutdown } = runner;
  await Promise.all([
    every(CLAIM_EVERY_MS, 'taking a task', shutdown, async () => {
      while (!shutdown.aborted && (await takeTask(runner))) {
        // The next one, at once.
      }
    }),
    every(WATCH_EVERY_MS, 'watching', shutdown, () => watchOnce(runner)),
    every(HISTORY_EVERY_MS, 'indexing', shutdown, async () => {
      await indexHistory(runner);
    }),
  ]);
}

async function main(argument: string | undefined): Promise<number> {
  const command = COMMANDS.find((candidate): candidate is Command => candidate === argument);
  if (!command) {
    process.stderr.write(USAGE);
    return argument === undefined || argument === '--help' || argument === 'help' ? 0 : 2;
  }

  const source: Environment = { ...process.env };
  const { config, problems } = readConfig(source);
  if (problems.length > 0 && command !== 'doctor') {
    throw new ConfigurationError(`${problems.join('. ')}. Run doctor for the whole picture.`);
  }
  const parts = {
    config,
    source,
    api: new RunnerApi(config),
    git: new Git(config, source),
    github: new GitHub(config),
    engine: createEngine(config, source),
  };
  if (command === 'doctor') {
    const findings = await examine({ ...parts, problems });
    for (const { name, state, detail } of findings) {
      process.stdout.write(`${state.padEnd(7)} ${name}: ${detail}\n`);
    }
    return findings.some(({ state }) => state === 'missing') ? 1 : 0;
  }

  const stopping = new AbortController();
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      log(`${signal}: finishing up`);
      stopping.abort();
    });
  }
  const root = await workspaceRoot(config);
  const base = {
    ...parts,
    root,
    log,
    redact: createRedactor([config.runnerToken, config.github.token]),
    shutdown: stopping.signal,
  };

  if (command === 'watch-once' || command === 'index-history') {
    // Neither runs a check, so neither needs a place to run one.
    const runner: Runner = { ...base, sandbox: noSandbox };
    if (command === 'watch-once') await watchOnce(runner);
    else await indexHistory(runner);
    return 0;
  }

  await sweepWorkspaces(root, parts.git, log);
  const status = await parts.engine.status();
  if (!status.ok) throw new ConfigurationError(`The model engine cannot be used: ${status.detail}`);
  const sandbox = await openSandbox(config, source, root, stopping.signal);
  const runner: Runner = { ...base, sandbox };
  if (command === 'once') {
    if (!(await takeTask(runner))) log('no task is waiting');
    return 0;
  }
  await runForever(runner);
  return 0;
}

const noSandbox: Sandbox = {
  kind: 'none',
  temporaryPath: () => {
    throw new ConfigurationError('This command runs no checks');
  },
  run: () => Promise.reject(new ConfigurationError('This command runs no checks')),
};

main(process.argv[2]).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    log(messageOf(error));
    process.exitCode = 1;
  },
);
