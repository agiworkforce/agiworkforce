import { isAbsolute } from 'node:path';

import type { Environment } from './environment.ts';
import { ConfigurationError } from './errors.ts';

export const DEFAULT_BRANCH = 'main';

const ENGINE = 'claude';
/**
 * `agi` always reads the settings, hooks and saved memory of the machine and the instructions
 * of the folder it works in, and its --settings flag is accepted and ignored
 * (apps/cli/src/lib.rs). An agent's folder is not one to take instructions from.
 */
const AGI_REFUSED =
  'IMPROVEMENT_ENGINE=agi is refused: agi has no way yet to run without the settings, hooks and instructions of this machine and of the repository. Use claude';

export interface RunnerConfig {
  readonly apiUrl: string;
  readonly runnerToken: string;
  readonly runnerId: string;
  /** A clone on this machine. The runner never works in its checkout, only beside it. */
  readonly repository: string;
  readonly github: {
    readonly repository: string;
    readonly token: string;
    readonly apiUrl: string;
    readonly graphqlUrl: string;
    readonly serverUrl: string;
  };
  readonly engine: string;
  /** Both already split into arguments; `{sha}` is replaced inside an argument, never re-read. */
  readonly deployCommand: readonly string[] | null;
  readonly rollbackCommand: readonly string[] | null;
  readonly productionUrl: string | null;
  readonly allowUnsandboxed: boolean;
}

const RUNNER_ID = /^[a-z0-9][a-z0-9._-]{1,62}$/;
const GITHUB_REPOSITORY = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Splits a configured command into arguments. Quotes group words; nothing else is special. */
export function splitCommand(command: string): string[] {
  const words: string[] = [];
  let word: string | null = null;
  let quote: string | null = null;
  for (const character of command) {
    if (quote !== null) {
      if (character === quote) quote = null;
      else word = (word ?? '') + character;
    } else if (character === '"' || character === "'") {
      quote = character;
      word ??= '';
    } else if (/\s/.test(character)) {
      if (word !== null) words.push(word);
      word = null;
    } else {
      word = (word ?? '') + character;
    }
  }
  if (quote !== null) throw new ConfigurationError(`A quote is not closed in: ${command}`);
  if (word !== null) words.push(word);
  return words;
}

function readUrl(name: string, value: string, problems: string[], allowFile = false): string {
  try {
    const url = new URL(value);
    const encrypted = url.protocol === 'https:';
    const local = url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
    if (!encrypted && !local && !(allowFile && url.protocol === 'file:')) {
      problems.push(`${name} must start with https://`);
    }
  } catch {
    problems.push(`${name} is not an address`);
  }
  return value.replace(/\/+$/, '');
}

function readCommand(name: string, value: string | undefined, problems: string[]) {
  if (!value?.trim()) return null;
  try {
    const words = splitCommand(value);
    if (words[0]?.includes('{sha}')) problems.push(`${name} takes {sha} in its arguments only`);
    else if (words.length > 0) return words;
    else problems.push(`${name} names no program`);
  } catch (error) {
    problems.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
  return null;
}

function graphqlUrlFor(apiUrl: string): string {
  // GitHub Enterprise Server serves REST under /api/v3 and GraphQL under /api/graphql.
  return apiUrl.endsWith('/api/v3') ? apiUrl.replace(/\/v3$/, '/graphql') : `${apiUrl}/graphql`;
}

export interface ConfigReading {
  readonly config: RunnerConfig;
  /** Every problem at once, so a person fixes the setup in one go. */
  readonly problems: string[];
}

export function readConfig(env: Environment): ConfigReading {
  const problems: string[] = [];
  const required = (name: string): string => {
    const value = env[name]?.trim() ?? '';
    if (!value) problems.push(`${name} is not set`);
    return value;
  };

  const apiUrl = required('IMPROVEMENT_API_URL');
  const runnerToken = required('IMPROVEMENT_RUNNER_TOKEN');
  const runnerId = required('IMPROVEMENT_RUNNER_ID');
  const repository = required('IMPROVEMENT_REPOSITORY');
  const githubRepository = required('IMPROVEMENT_GITHUB_REPOSITORY');
  const githubToken = required('IMPROVEMENT_GITHUB_TOKEN');
  const engine = required('IMPROVEMENT_ENGINE');

  if (runnerId && !RUNNER_ID.test(runnerId)) {
    problems.push('IMPROVEMENT_RUNNER_ID takes small letters, digits, dots, dashes, 2 to 63 long');
  }
  if (repository && !isAbsolute(repository)) {
    problems.push('IMPROVEMENT_REPOSITORY must be a full path');
  }
  if (githubRepository && !GITHUB_REPOSITORY.test(githubRepository)) {
    problems.push('IMPROVEMENT_GITHUB_REPOSITORY must be owner/name');
  }
  if (engine === 'agi') problems.push(AGI_REFUSED);
  else if (engine && engine !== ENGINE) problems.push(`IMPROVEMENT_ENGINE must be ${ENGINE}`);

  const githubApiUrl = readUrl(
    'GITHUB_API_URL',
    env['GITHUB_API_URL']?.trim() || 'https://api.github.com',
    problems,
  );
  const productionUrl = env['IMPROVEMENT_PRODUCTION_URL']?.trim();
  const deployCommand = readCommand(
    'IMPROVEMENT_DEPLOY_COMMAND',
    env['IMPROVEMENT_DEPLOY_COMMAND'],
    problems,
  );
  const rollbackCommand = readCommand(
    'IMPROVEMENT_ROLLBACK_COMMAND',
    env['IMPROVEMENT_ROLLBACK_COMMAND'],
    problems,
  );
  if (deployCommand && !productionUrl) {
    problems.push(
      'IMPROVEMENT_PRODUCTION_URL is needed with a deploy command: a release is read, never assumed',
    );
  }

  return {
    problems,
    config: {
      apiUrl: apiUrl ? readUrl('IMPROVEMENT_API_URL', apiUrl, problems) : '',
      runnerToken,
      runnerId,
      repository,
      github: {
        repository: githubRepository,
        token: githubToken,
        apiUrl: githubApiUrl,
        graphqlUrl: readUrl(
          'GITHUB_GRAPHQL_URL',
          env['GITHUB_GRAPHQL_URL']?.trim() || graphqlUrlFor(githubApiUrl),
          problems,
        ),
        serverUrl: readUrl(
          'GITHUB_SERVER_URL',
          env['GITHUB_SERVER_URL']?.trim() || 'https://github.com',
          problems,
          true,
        ),
      },
      engine: ENGINE,
      deployCommand,
      rollbackCommand,
      productionUrl: productionUrl
        ? readUrl('IMPROVEMENT_PRODUCTION_URL', productionUrl, problems)
        : null,
      allowUnsandboxed: env['IMPROVEMENT_ALLOW_UNSANDBOXED'] === '1',
    },
  };
}

export function mayDeploy(config: RunnerConfig): boolean {
  return config.deployCommand !== null && config.productionUrl !== null;
}
