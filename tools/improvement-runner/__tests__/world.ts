import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { RunnerApi } from '../src/api.ts';
import { readConfig } from '../src/config.ts';
import { createCredentialSearch, heldCredentials } from '../src/credentials.ts';
import type { RunnerIssueBrief, RunnerTask } from '../src/contract.ts';
import type { Engine, EngineRequest, EngineResult } from '../src/engines/engine.ts';
import type { Environment } from '../src/environment.ts';
import { GitHub } from '../src/github.ts';
import { Git } from '../src/git.ts';
import { createRedactor } from '../src/redact.ts';
import { openSandbox } from '../src/sandbox.ts';
import type { Runner } from '../src/task.ts';
import { workspaceRoot } from '../src/workspace.ts';

import { startFakeGitHub } from './fake-github.ts';
import type { FakeGitHub } from './fake-github.ts';
import { startFakeServer } from './fake-server.ts';
import type { FakeServer } from './fake-server.ts';

export const RUNNER_TOKEN = 'runner-token-of-the-tests-0123456789';
export const GITHUB_TOKEN = 'github-token-of-the-tests-0123456789';
export const REPOSITORY = 'acme/shop';

/** A shop whose total is wrong for more than one item, and a test that does not notice. */
export const SEED: Readonly<Record<string, string>> = {
  'package.json': JSON.stringify({
    name: 'shop',
    type: 'module',
    scripts: { test: 'node --test' },
  }),
  'AGENTS.md': '# Rules of the shop\n\nTotals are in cents.\n',
  'src/total.js': `export function total(items) {
  return items.length === 0 ? 0 : items[0].cents;
}
`,
  'src/total.test.js': `import assert from 'node:assert/strict';
import { test } from 'node:test';

import { total } from './total.js';

test('an empty basket costs nothing', () => {
  assert.equal(total([]), 0);
});

test('one item costs its price', () => {
  assert.equal(total([{ cents: 5 }]), 5);
});
`,
  'docs/agent-context/lanes.json': JSON.stringify({
    lanes: [
      {
        id: 'web-ui',
        name: 'Web app',
        ownedWritePaths: ['apps/web/**'],
        blockedPaths: ['apps/web/db/**'],
        requiredChecks: [],
      },
    ],
  }),
  '.claude/agents/apps/web-frontend-engineer.md':
    '---\nname: web-frontend-engineer\n---\n\nBuilds what users see.\n',
};

export const GOOD_FIX = `export function total(items) {
  return items.reduce((sum, item) => sum + item.cents, 0);
}
`;

export const GOOD_TEST = `${SEED['src/total.test.js']}
test('two items cost both prices', () => {
  assert.equal(total([{ cents: 5 }, { cents: 7 }]), 12);
});
`;

export function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      PATH: process.env['PATH'] ?? '',
      HOME: '/nonexistent',
      GIT_AUTHOR_NAME: 'Seed',
      GIT_AUTHOR_EMAIL: 'seed@example.com',
      GIT_COMMITTER_NAME: 'Seed',
      GIT_COMMITTER_EMAIL: 'seed@example.com',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

export function writeFiles(folder: string, files: Readonly<Record<string, string>>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
}

export type EngineStep = (
  request: EngineRequest,
) => Partial<EngineResult> | Promise<Partial<EngineResult>>;

export interface ScriptedEngine extends Engine {
  readonly requests: EngineRequest[];
}

/** An engine that does what the test wrote down for each call. A call too many fails. */
export function scriptedEngine(steps: readonly EngineStep[]): ScriptedEngine {
  const requests: EngineRequest[] = [];
  return {
    name: 'scripted',
    requests,
    status: () => Promise.resolve({ ok: true, detail: 'scripted' }),
    async ask(request) {
      const step = steps[requests.length];
      requests.push(request);
      if (!step) throw new Error(`The engine was called ${requests.length} times`);
      return {
        output: null,
        failure: null,
        costMicrousd: 1_000,
        turns: 1,
        command: 'scripted',
        run: { exitCode: 0, durationMs: 1, tail: '' },
        ...(await step(request)),
      };
    },
  };
}

export const FIXED = {
  outcome: 'changed',
  summary: 'Adds up every item instead of reading the first one.',
  rootCause: 'The total read only the first item.',
  commitSubject: 'fix(web): add up every item of a basket',
  noTestReason: null,
};

/** The engineer writes these files and gives this answer. */
export function writes(files: Readonly<Record<string, string>>, answer: object = {}): EngineStep {
  return (request) => {
    writeFiles(request.cwd, files);
    return { output: { ...FIXED, ...answer } };
  };
}

export const reviewPasses: EngineStep = () => ({ output: { findings: [] } });

export interface World {
  readonly folder: string;
  readonly remote: string;
  readonly clone: string;
  readonly server: FakeServer;
  readonly github: FakeGitHub;
  readonly shutdown: AbortController;
  readonly logs: string[];
  runner(
    engine?: Engine,
    environment?: Environment,
    options?: { heartbeatMs?: number },
  ): Promise<Runner>;
  /** Commits to the main branch of the remote and returns the commit. */
  commitToMain(files: Readonly<Record<string, string>>, message: string): string;
  close(): Promise<void>;
}

const opened: World[] = [];

export async function closeWorlds(): Promise<void> {
  await Promise.all(opened.splice(0).map((world) => world.close()));
}

export async function createWorld(files: Readonly<Record<string, string>> = SEED): Promise<World> {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'agi-runner-test-')));
  const remote = join(folder, 'github', `${REPOSITORY}.git`);
  const seed = join(folder, 'seed');
  const clone = join(folder, 'clone');
  mkdirSync(seed);
  writeFiles(seed, files);
  git(seed, 'init', '--quiet', '--initial-branch=main');
  git(seed, 'add', '--all');
  git(seed, 'commit', '--quiet', '-m', 'feat: open the shop');
  git(folder, 'clone', '--quiet', '--bare', seed, remote);
  git(seed, 'remote', 'add', 'origin', remote);
  git(folder, 'clone', '--quiet', remote, clone);
  git(clone, 'config', 'user.name', 'Shop Owner');
  git(clone, 'config', 'user.email', 'owner@example.com');

  const server = await startFakeServer(RUNNER_TOKEN);
  const github = await startFakeGitHub(remote, REPOSITORY, GITHUB_TOKEN);
  const shutdown = new AbortController();
  const logs: string[] = [];
  const roots = new Set<string>();

  const world: World = {
    folder,
    remote,
    clone,
    server,
    github,
    shutdown,
    logs,
    async runner(engine = scriptedEngine([]), environment = {}, options = {}) {
      const source: Environment = {
        PATH: process.env['PATH'],
        HOME: process.env['HOME'],
        TMPDIR: process.env['TMPDIR'],
        IMPROVEMENT_API_URL: server.url,
        IMPROVEMENT_RUNNER_TOKEN: RUNNER_TOKEN,
        IMPROVEMENT_RUNNER_ID: 'test-runner',
        IMPROVEMENT_REPOSITORY: clone,
        IMPROVEMENT_GITHUB_REPOSITORY: REPOSITORY,
        IMPROVEMENT_GITHUB_TOKEN: GITHUB_TOKEN,
        IMPROVEMENT_ENGINE: 'claude',
        IMPROVEMENT_ALLOW_UNSANDBOXED: '1',
        GITHUB_API_URL: github.url,
        GITHUB_SERVER_URL: `file://${join(folder, 'github')}`,
        ...environment,
      };
      const { config, problems } = readConfig(source);
      if (problems.length > 0) throw new Error(problems.join('. '));
      const root = await workspaceRoot(config);
      roots.add(root);
      return {
        config,
        source,
        root,
        engine,
        api: new RunnerApi(config),
        git: new Git(config, source),
        github: new GitHub(config),
        sandbox: await openSandbox(config, source, root, shutdown.signal),
        redact: createRedactor(heldCredentials(source)),
        findsCredential: createCredentialSearch(heldCredentials(source)),
        log: (message) => void logs.push(message),
        shutdown: shutdown.signal,
        ...options,
      };
    },
    commitToMain(changed, message) {
      git(seed, 'pull', '--quiet', 'origin', 'main');
      writeFiles(seed, changed);
      git(seed, 'add', '--all');
      git(seed, 'commit', '--quiet', '-m', message);
      git(seed, 'push', '--quiet', 'origin', 'HEAD:main');
      return git(seed, 'rev-parse', 'HEAD');
    },
    async close() {
      shutdown.abort();
      await server.close();
      await github.close();
      for (const path of [folder, ...roots]) rmSync(path, { recursive: true, force: true });
    },
  };
  opened.push(world);
  return world;
}

export function issue(changes: Partial<RunnerIssueBrief> = {}): RunnerIssueBrief {
  return {
    ref: 'AGI-42',
    title: 'The basket total is too low',
    kind: 'bug',
    severity: 'medium',
    problem: 'A basket with two items shows the price of the first one.',
    expected: 'It shows the sum.',
    reproduction: 'Put two items in the basket.',
    rootCause: null,
    surfaces: ['web'],
    components: ['basket'],
    observations: [],
    reopenedCount: 0,
    ...changes,
  };
}

export function task(changes: Partial<RunnerTask> = {}): RunnerTask {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    kind: 'fix',
    attempt: 1,
    leaseToken: '22222222-2222-4222-8222-222222222222',
    leaseSeconds: 180,
    budgetMicrousd: 1_000_000,
    maxMinutes: 30,
    modelTier: 'balanced',
    instructions: '',
    branch: 'improve/agi-42-1',
    issue: issue(),
    history: [],
    ...changes,
  };
}
