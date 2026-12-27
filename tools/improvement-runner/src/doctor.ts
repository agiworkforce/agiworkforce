import type { RunnerApi } from './api.ts';
import { mayDeploy } from './config.ts';
import type { RunnerConfig } from './config.ts';
import type { Engine } from './engines/engine.ts';
import { installEnvironment } from './environment.ts';
import type { Environment } from './environment.ts';
import { messageOf } from './errors.ts';
import { sameRepository } from './github.ts';
import type { GitHub } from './github.ts';
import type { Git } from './git.ts';
import { run } from './process.ts';
import { servingCommit } from './releases.ts';
import { checkSandbox } from './sandbox.ts';
import { notOurs } from './watch.ts';
import { workspaceRoot } from './workspace.ts';

export interface Finding {
  readonly name: string;
  /** `missing` stops the runner from working; `note` is worth knowing. */
  readonly state: 'ok' | 'missing' | 'note';
  readonly detail: string;
}

type Check = () => Promise<Finding>;

/** Scopes of a classic token that let it do more than this runner is ever allowed to. */
const EXCESS_SCOPES = ['workflow', 'admin:org', 'admin:repo_hook', 'delete_repo'];

async function safely(name: string, check: Check): Promise<Finding> {
  try {
    return await check();
  } catch (error) {
    return { name, state: 'missing', detail: messageOf(error) };
  }
}

function clone(git: Git): Check {
  return async () => {
    const name = 'Clone';
    const shallow = (await git.read(['rev-parse', '--is-shallow-repository'])).trim();
    if (shallow === 'true') {
      return {
        name,
        state: 'missing',
        detail: 'the clone has no history, so no release can be proven; fetch it all',
      };
    }
    const main = await git.fetchMain();
    return { name, state: 'ok', detail: `main is at ${main.slice(0, 10)}` };
  };
}

function identity(git: Git): Check {
  return async () => {
    const name = 'Commit author';
    const author = await git.attempt(['var', 'GIT_AUTHOR_IDENT']);
    const configured = await git.attempt(['config', 'user.email']);
    if (author.exitCode !== 0 || configured.exitCode !== 0) {
      return { name, state: 'missing', detail: 'set user.name and user.email in the clone' };
    }
    return { name, state: 'ok', detail: author.stdout.replace(/ \d+ [+-]\d+\s*$/, '').trim() };
  };
}

/** The clone names its own version of pnpm, so it is asked there. */
function packages(git: Git, source: Environment): Check {
  return async () => {
    const name = 'Packages';
    const lock = await git.attempt(['cat-file', '-e', 'refs/remotes/origin/main:pnpm-lock.yaml']);
    if (lock.exitCode !== 0)
      return { name, state: 'ok', detail: 'main has no packages to install' };
    const pnpm = await run('pnpm', ['--version'], {
      cwd: git.repository,
      env: installEnvironment(source),
      timeoutMs: 120_000,
    });
    return pnpm.exitCode === 0
      ? { name, state: 'ok', detail: `pnpm ${pnpm.stdout.trim().split('\n').at(-1)}` }
      : {
          name,
          state: 'missing',
          detail: 'pnpm is not installed, or not the version main asks for',
        };
  };
}

function githubAccess(github: GitHub): Check {
  return async () => {
    const name = 'GitHub';
    const { answer, mayPush } = await github.repository();
    if (!mayPush) return { name, state: 'missing', detail: 'the token may not push branches' };
    const scopes = (answer.headers.get('x-oauth-scopes') ?? '').split(',').map((s) => s.trim());
    const excess = scopes.filter((scope) => EXCESS_SCOPES.includes(scope));
    if (excess.length > 0) {
      return {
        name,
        state: 'note',
        detail: `the token can do more than it should: ${excess.join(', ')}. Use a fine-grained one`,
      };
    }
    return { name, state: 'ok', detail: 'the token may push branches' };
  };
}

function sandbox(config: RunnerConfig, source: Environment): Check {
  return async () => {
    const name = 'Sandbox';
    const root = await workspaceRoot(config);
    const never = new AbortController().signal;
    const verdict = await checkSandbox(config, source, root, never);
    if (verdict.sandbox) return { name, state: 'ok', detail: verdict.detail };
    return config.allowUnsandboxed
      ? { name, state: 'note', detail: `off by your setting; ${verdict.detail}` }
      : { name, state: 'missing', detail: verdict.detail };
  };
}

function production(config: RunnerConfig): Check {
  return async () => {
    const name = 'Production';
    if (!config.productionUrl) {
      return {
        name,
        state: 'note',
        detail: 'IMPROVEMENT_PRODUCTION_URL is not set, so no web release is ever seen',
      };
    }
    const serving = await servingCommit(config.productionUrl);
    if (!serving) return { name, state: 'missing', detail: '/api/version names no commit' };
    const deploys = mayDeploy(config)
      ? `; this runner may deploy${config.rollbackCommand ? '' : ', and has no rollback command'}`
      : '; this runner does not deploy';
    return { name, state: 'ok', detail: `serves ${serving.slice(0, 10)}${deploys}` };
  };
}

/** Says everything that is missing at once. It changes nothing and takes no work. */
export async function examine(input: {
  readonly config: RunnerConfig;
  readonly problems: readonly string[];
  readonly source: Environment;
  readonly api: RunnerApi;
  readonly git: Git;
  readonly github: GitHub;
  readonly engine: Engine;
}): Promise<Finding[]> {
  const { config, source, api, git, github, engine } = input;
  if (input.problems.length > 0) {
    return input.problems.map((detail) => ({ name: 'Configuration', state: 'missing', detail }));
  }
  const checks: [string, Check][] = [
    ['Clone', clone(git)],
    ['Commit author', identity(git)],
    ['Packages', packages(git, source)],
    [
      'Model engine',
      async () => {
        const { ok, detail } = await engine.status();
        return { name: 'Model engine', state: ok ? 'ok' : 'missing', detail };
      },
    ],
    ['Sandbox', sandbox(config, source)],
    ['GitHub', githubAccess(github)],
    [
      'Server',
      async () => {
        const { fixes, repository } = await api.watch();
        if (!sameRepository(repository, config.github.repository)) {
          const detail = notOurs(repository, config.github.repository);
          return { name: 'Server', state: 'missing', detail };
        }
        return { name: 'Server', state: 'ok', detail: `answers; ${fixes.length} fixes to watch` };
      },
    ],
    ['Production', production(config)],
  ];
  const findings: Finding[] = [];
  for (const [name, check] of checks) findings.push(await safely(name, check));
  return findings;
}
