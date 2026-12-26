import { DEFAULT_BRANCH } from './config.ts';
import type { RunnerConfig } from './config.ts';
import { isCommitSha } from './contract.ts';
import type { Environment } from './environment.ts';
import { toolEnvironment } from './environment.ts';
import { TaskFailed } from './errors.ts';
import { run } from './process.ts';
import type { RunResult } from './process.ts';

/**
 * Hooks and file watchers name programs, and a task's folder is written by an agent. Git is
 * told on every call to run none, so nothing in a folder can start a program here.
 */
const NO_PROGRAMS = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false'];
const GIT_TIMEOUT_MS = 10 * 60_000;

export const RELEASE_TAG_REFS = 'refs/agi-improvement/tags';

export interface GitOptions {
  readonly env?: Readonly<Record<string, string>>;
  readonly signal?: AbortSignal | undefined;
  readonly input?: string;
}

export class Git {
  readonly repository: string;
  readonly #remoteUrl: string;
  readonly #serverUrl: string;
  readonly #token: string;
  readonly #environment: Record<string, string>;
  #network: Promise<unknown> = Promise.resolve();

  constructor(config: RunnerConfig, source: Environment) {
    this.repository = config.repository;
    this.#serverUrl = config.github.serverUrl;
    this.#remoteUrl = `${config.github.serverUrl}/${config.github.repository}.git`;
    this.#token = config.github.token;
    this.#environment = toolEnvironment(source);
  }

  /** Runs git in the clone and returns whatever came back. */
  attempt(args: readonly string[], options: GitOptions = {}): Promise<RunResult> {
    return run('git', [...NO_PROGRAMS, ...args], {
      cwd: this.repository,
      env: { ...this.#environment, ...options.env },
      signal: options.signal,
      input: options.input,
      timeoutMs: GIT_TIMEOUT_MS,
    });
  }

  /** Runs git in the clone and fails with git's own words when it does. */
  async read(args: readonly string[], options: GitOptions = {}): Promise<string> {
    const result = await this.attempt(args, options);
    if (result.exitCode !== 0) {
      throw new TaskFailed(`git ${args[0] ?? ''} failed: ${lastLine(result)}`);
    }
    return result.stdout;
  }

  /**
   * Fetch and push reach GitHub with the token in this one child's environment: not in the
   * address, the arguments or a file, where another process could read it. They run one at a
   * time, because two fetches of the same ref make each other fail.
   */
  #remote(args: readonly string[], signal?: AbortSignal): Promise<RunResult> {
    const credentials: Record<string, string> = {};
    if (this.#serverUrl.startsWith('http')) {
      const basic = Buffer.from(`x-access-token:${this.#token}`).toString('base64');
      credentials['GIT_CONFIG_COUNT'] = '2';
      // An empty value first drops a header another tool left in the clone's own settings.
      credentials['GIT_CONFIG_KEY_0'] = `http.${this.#serverUrl}/.extraheader`;
      credentials['GIT_CONFIG_VALUE_0'] = '';
      credentials['GIT_CONFIG_KEY_1'] = `http.${this.#serverUrl}/.extraheader`;
      credentials['GIT_CONFIG_VALUE_1'] = `AUTHORIZATION: basic ${basic}`;
    }
    const next = this.#network.then(() =>
      this.attempt(['-c', 'credential.helper=', ...args], { env: credentials, signal }),
    );
    this.#network = next.catch(() => undefined);
    return next;
  }

  async fetchMain(signal?: AbortSignal): Promise<string> {
    const result = await this.#remote(
      [
        'fetch',
        '--no-tags',
        '--quiet',
        this.#remoteUrl,
        `+refs/heads/${DEFAULT_BRANCH}:refs/remotes/origin/${DEFAULT_BRANCH}`,
      ],
      signal,
    );
    if (result.exitCode !== 0) throw new TaskFailed(`git fetch failed: ${lastLine(result)}`);
    return this.mainCommit();
  }

  /** Release tags are kept apart from the clone's own, so a tag made here is never a release. */
  async fetchReleaseTags(): Promise<void> {
    const result = await this.#remote([
      'fetch',
      '--no-tags',
      '--quiet',
      '--prune',
      this.#remoteUrl,
      `+refs/tags/v-*:${RELEASE_TAG_REFS}/v-*`,
    ]);
    if (result.exitCode !== 0) throw new TaskFailed(`git fetch failed: ${lastLine(result)}`);
  }

  async mainCommit(): Promise<string> {
    return (
      await this.read(['rev-parse', '--verify', `refs/remotes/origin/${DEFAULT_BRANCH}`])
    ).trim();
  }

  /** True when `commit` is in the history of `of`. Null when this clone cannot tell. */
  async contains(of: string, commit: string): Promise<boolean | null> {
    if (!isCommitSha(of) || !isCommitSha(commit)) return null;
    const result = await this.attempt(['merge-base', '--is-ancestor', commit, of]);
    if (result.exitCode === 0) return true;
    return result.exitCode === 1 ? false : null;
  }

  /** Gets a commit that is on no branch the clone follows, such as one production serves. */
  async fetchCommit(commit: string): Promise<void> {
    if (!isCommitSha(commit)) return;
    if ((await this.attempt(['cat-file', '-e', `${commit}^{commit}`])).exitCode === 0) return;
    // A server that does not hand out loose commits leaves the question open, which callers treat as no.
    await this.#remote(['fetch', '--no-tags', '--quiet', this.#remoteUrl, commit]);
  }

  /** Puts one commit on one new branch. Never forced, and never the default branch. */
  async push(commit: string, branch: string, signal?: AbortSignal): Promise<RunResult> {
    if (!isCommitSha(commit)) throw new TaskFailed('There is no commit to push');
    await this.requireTaskBranch(branch);
    return this.#remote(
      ['push', '--porcelain', this.#remoteUrl, `${commit}:refs/heads/${branch}`],
      signal,
    );
  }

  async requireTaskBranch(branch: string): Promise<void> {
    const valid = await this.attempt(['check-ref-format', `refs/heads/${branch}`]);
    // A task's branch always has a folder, which no protected branch of the repository has.
    if (valid.exitCode !== 0 || !branch.includes('/') || branch.startsWith('-')) {
      throw new TaskFailed('The branch name of this task cannot be used');
    }
  }
}

export function lastLine(result: Pick<RunResult, 'tail' | 'exitCode' | 'timedOut'>): string {
  if (result.timedOut) return 'it took too long';
  const lines = result.tail.split('\n').map((line) => line.trim());
  const last = lines.filter((line) => line !== '' && !line.startsWith('hint:')).at(-1);
  return last ?? `exit code ${result.exitCode}`;
}
