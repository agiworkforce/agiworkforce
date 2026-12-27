import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { agentTaskStateLabel, type AgentTaskState } from '@agiworkforce/types';
import {
  BRING_CLOUD_BRANCH_IN,
  buildCloudTaskHandoffDraft,
  describeDirtyOverwrite,
  handleContextHandoffUri,
  parseCloudTaskHandoffQuery,
  pullCloudResultIntoCheckout,
  resolveGitCheckoutHost,
  VSCODE_CLOUD_TASK_HANDOFF_PATH,
  type CloudResultPullHost,
  type CloudTaskHandoff,
  type LocalCheckoutRepository,
  type LocalRepositoryLookup,
} from '../features/context-handoff';
import { cloudRunStateLabel } from '../features/cloud-tasks/cloudRunPresentation';

const HANDOFF: CloudTaskHandoff = {
  runId: 'run_12345678',
  goal: 'fix the flaky clock test',
  plan: ['read the fixture', 'pin the clock'],
  branch: 'agi/fix-the-flaky-test',
  repository: 'acme/widgets',
};

function cloudUri(query: string): vscode.Uri {
  return vscode.Uri.parse(`vscode://agi.agi-workforce${VSCODE_CLOUD_TASK_HANDOFF_PATH}?${query}`);
}

function repository(dirtyPaths: string[]): LocalCheckoutRepository {
  return {
    repository: 'acme/widgets',
    rootPath: '/workspace',
    currentBranch: 'main',
    dirtyPaths,
    fetch: vi.fn().mockResolvedValue(undefined),
    compareWithCloud: vi.fn().mockResolvedValue({ status: 'absent' }),
    fastForward: vi.fn().mockResolvedValue(undefined),
    checkout: vi.fn().mockResolvedValue(undefined),
  };
}

function host(
  repo: LocalCheckoutRepository | LocalRepositoryLookup | null,
  confirm = false,
): CloudResultPullHost & { confirmOverwrite: ReturnType<typeof vi.fn> } {
  const lookup: LocalRepositoryLookup =
    repo === null
      ? { status: 'missing' }
      : 'status' in repo
        ? repo
        : { status: 'found', repository: repo };
  return {
    findRepository: vi.fn().mockResolvedValue(lookup),
    confirmOverwrite: vi.fn().mockResolvedValue(confirm),
    report: vi.fn(),
  };
}

beforeEach(() => {
  vi.mocked(vscode.window.showWarningMessage).mockReset().mockResolvedValue(undefined);
  vi.mocked(vscode.window.showInformationMessage).mockReset().mockResolvedValue(undefined);
});

describe('cloud to local handoff', () => {
  it('carries the goal, the plan and the branch into the composer', async () => {
    const target = { prefillComposer: vi.fn(), reveal: vi.fn().mockResolvedValue(undefined) };
    const uri = cloudUri(
      'runId=run_12345678&goal=fix%20the%20flaky%20clock%20test&plan=read%20the%20fixture&plan=pin%20the%20clock&branch=agi%2Ffix-the-flaky-test&repo=Acme%2FWidgets',
    );

    await expect(handleContextHandoffUri(uri, target)).resolves.toBe(true);

    expect(parseCloudTaskHandoffQuery(uri.query)).toEqual(HANDOFF);
    const draft = target.prefillComposer.mock.calls[0]?.[0] as string;
    expect(target.prefillComposer.mock.calls[0]?.[1]).toEqual([draft]);
    expect(draft).toContain('run_12345678');
    expect(draft).toContain('fix the flaky clock test');
    expect(draft).toContain('agi/fix-the-flaky-test');
    expect(draft).toContain('acme/widgets');
    expect(draft).toContain('- read the fixture');
    expect(draft).toContain('- pin the clock');
    expect(draft).toBe(buildCloudTaskHandoffDraft(HANDOFF));
  });

  it('refuses a link that names no task instead of placing an empty draft', async () => {
    const target = { prefillComposer: vi.fn(), reveal: vi.fn().mockResolvedValue(undefined) };

    await expect(handleContextHandoffUri(cloudUri('branch=agi%2Ffix'), target)).resolves.toBe(
      false,
    );

    expect(target.prefillComposer).not.toHaveBeenCalled();
    expect(vscode.window.showWarningMessage).toHaveBeenCalled();
  });

  it('drops a branch name that is not one rather than passing it to git', () => {
    expect(parseCloudTaskHandoffQuery('runId=run_1&branch=agi%2Ffix%3B%20rm%20-rf%20%2F')).toEqual({
      runId: 'run_1',
      goal: '',
      plan: [],
      branch: null,
      repository: null,
    });
  });

  it('never moves the checkout just because a link was opened', async () => {
    const target = { prefillComposer: vi.fn(), reveal: vi.fn().mockResolvedValue(undefined) };
    const pullHost = host(repository([]));

    await handleContextHandoffUri(
      cloudUri('runId=run_1&branch=agi%2Ffix&repo=acme%2Fwidgets'),
      target,
      async () => pullHost,
    );

    expect(vscode.window.showInformationMessage).toHaveBeenCalled();
    expect(pullHost.findRepository).not.toHaveBeenCalled();
  });

  it('brings the branch in when the reader asks for it', async () => {
    const target = { prefillComposer: vi.fn(), reveal: vi.fn().mockResolvedValue(undefined) };
    const repo = repository([]);
    const pullHost = host(repo);
    vi.mocked(vscode.window.showInformationMessage).mockResolvedValue(
      BRING_CLOUD_BRANCH_IN as never,
    );

    await handleContextHandoffUri(
      cloudUri('runId=run_1&branch=agi%2Ffix&repo=acme%2Fwidgets'),
      target,
      async () => pullHost,
    );

    expect(repo.checkout).toHaveBeenCalledWith('agi/fix');
  });
});

describe('the dirty working tree guard', () => {
  it('asks before a branch switch could discard uncommitted work, and stops on no', async () => {
    const repo = repository(['src/a.ts', 'src/b.ts']);
    const pullHost = host(repo, false);

    await expect(pullCloudResultIntoCheckout(HANDOFF, pullHost)).resolves.toEqual({
      status: 'cancelled',
    });

    expect(pullHost.confirmOverwrite).toHaveBeenCalledWith(
      ['src/a.ts', 'src/b.ts'],
      'agi/fix-the-flaky-test',
      '/workspace',
    );
    expect(repo.fetch).not.toHaveBeenCalled();
    expect(repo.checkout).not.toHaveBeenCalled();
  });

  it('proceeds once the reader accepts the named consequence', async () => {
    const repo = repository(['src/a.ts']);

    await expect(pullCloudResultIntoCheckout(HANDOFF, host(repo, true))).resolves.toEqual({
      status: 'pulled',
      branch: 'agi/fix-the-flaky-test',
    });
    expect(repo.fetch).toHaveBeenCalledOnce();
    expect(repo.checkout).toHaveBeenCalledWith('agi/fix-the-flaky-test');
  });

  it('asks nothing when the checkout is clean', async () => {
    const repo = repository([]);
    const pullHost = host(repo);

    await expect(pullCloudResultIntoCheckout(HANDOFF, pullHost)).resolves.toMatchObject({
      status: 'pulled',
    });
    expect(pullHost.confirmOverwrite).not.toHaveBeenCalled();
  });

  it('names the files at stake and says the loss cannot be undone', () => {
    const { message, detail } = describeDirtyOverwrite(['src/a.ts', 'src/b.ts'], 'agi/fix');
    expect(message).toContain('agi/fix');
    expect(detail).toContain('cannot be undone');
    expect(detail).toContain('src/a.ts');
    expect(detail).toContain('src/b.ts');
  });

  it('refuses when there is no repository or no branch, without touching anything', async () => {
    const missing = host(null);
    await expect(pullCloudResultIntoCheckout(HANDOFF, missing)).resolves.toEqual({
      status: 'no-repository',
    });
    expect(missing.findRepository).toHaveBeenCalledWith('acme/widgets');
    await expect(
      pullCloudResultIntoCheckout({ ...HANDOFF, branch: null }, host(repository([]))),
    ).resolves.toEqual({ status: 'no-branch' });
  });

  it('refuses a link that names no repository instead of using whichever folder is first', async () => {
    const repo = repository([]);
    const pullHost = host(repo);

    await expect(
      pullCloudResultIntoCheckout({ ...HANDOFF, repository: null }, pullHost),
    ).resolves.toEqual({ status: 'unknown-repository' });

    expect(pullHost.findRepository).not.toHaveBeenCalled();
    expect(repo.fetch).not.toHaveBeenCalled();
    expect(repo.checkout).not.toHaveBeenCalled();
  });

  it('refuses when several open folders are clones of the repository', async () => {
    const pullHost = host({ status: 'ambiguous', rootPaths: ['/a', '/b'] });

    await expect(pullCloudResultIntoCheckout(HANDOFF, pullHost)).resolves.toEqual({
      status: 'ambiguous-repository',
    });
    expect(pullHost.report).toHaveBeenCalledWith(expect.stringContaining('/a, /b'));
  });

  it('names the repository and folder in the receipt', async () => {
    const pullHost = host(repository([]));

    await pullCloudResultIntoCheckout(HANDOFF, pullHost);

    expect(pullHost.report).toHaveBeenCalledWith(
      '/workspace (acme/widgets) is now on agi/fix-the-flaky-test.',
    );
  });

  it('reports a failed checkout rather than claiming the workspace moved', async () => {
    const repo = repository([]);
    repo.checkout = vi.fn().mockRejectedValue(new Error('local changes would be overwritten'));

    await expect(pullCloudResultIntoCheckout(HANDOFF, host(repo))).resolves.toMatchObject({
      status: 'failed',
      reason: 'local changes would be overwritten',
    });
  });
});

/**
 * One vocabulary for cloud task state across surfaces. The web task list reads
 * the same `agentTaskStateLabel`, so a word added on one surface and not the
 * other fails here instead of on a user's screen.
 */
describe('cloud task state reads the same here as on the web', () => {
  const STATES: AgentTaskState[] = [
    'queued',
    'planning',
    'running',
    'resuming',
    'awaiting_approval',
    'awaiting_input',
    'paused',
    'ready_for_review',
    'completed',
    'partial',
    'failed',
    'timed_out',
    'cancelled',
    'archived',
  ];

  it.each(STATES)('says the same word for %s', (state) => {
    expect(cloudRunStateLabel(state)).toBe(agentTaskStateLabel(state));
  });
});

const clones: string[] = [];

afterEach(() => {
  for (const root of clones.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function temporaryFolder(): string {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agi-cloud-branch-')));
  clones.push(root);
  return root;
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync(
    'git',
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      '-c',
      'init.templateDir=',
      ...args,
    ],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ).trim();
}

function emptyClone(): string {
  const root = temporaryFolder();
  git(root, 'init', '-q');
  git(root, 'commit', '-q', '--allow-empty', '-m', 'start');
  return root;
}

describe('a cloud branch that is already in this workspace', () => {
  const BRANCH = 'agi/fix-the-flaky-test';
  let here: string;
  let cloud: string;

  function commit(cwd: string, name: string): string {
    fs.writeFileSync(path.join(cwd, name), name);
    git(cwd, 'add', name);
    git(cwd, 'commit', '-q', '-m', name);
    return git(cwd, 'rev-parse', 'HEAD');
  }

  beforeEach(() => {
    const root = temporaryFolder();
    const remote = path.join(root, 'remote.git');
    cloud = path.join(root, 'cloud');
    here = path.join(root, 'here');
    git(root, 'init', '-q', '--bare', '-b', 'main', remote);
    git(root, 'clone', '-q', remote, cloud);
    git(cloud, 'checkout', '-q', '-B', 'main');
    commit(cloud, 'start.txt');
    git(cloud, 'push', '-q', 'origin', 'main');
    git(cloud, 'checkout', '-q', '-b', BRANCH);
    commit(cloud, 'first.txt');
    git(cloud, 'push', '-q', 'origin', BRANCH);
    git(root, 'clone', '-q', remote, here);
  });

  afterEach(() => {
    (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders = undefined;
  });

  async function bringIn() {
    const reported: string[] = [];
    vi.mocked(vscode.window.showInformationMessage).mockImplementation((async (text: string) => {
      reported.push(text);
      return undefined;
    }) as never);
    const changed = git(here, 'status', '--porcelain', '-uno')
      .split('\n')
      .filter(Boolean)
      .map((line) => ({ uri: vscode.Uri.file(path.join(here, line.slice(2).trim())) }));
    const repository = {
      rootUri: vscode.Uri.file(here),
      state: {
        workingTreeChanges: changed,
        indexChanges: [],
        remotes: [{ name: 'origin', fetchUrl: 'https://github.com/acme/widgets.git' }],
        HEAD: { name: git(here, 'rev-parse', '--abbrev-ref', 'HEAD') },
      },
      fetch: async (remote?: string, ref?: string) => {
        try {
          git(here, 'fetch', '-q', ...[remote, ref].filter((part) => part !== undefined));
        } catch (error) {
          throw Object.assign(new Error('Failed to execute git'), {
            stderr: String((error as { stderr?: unknown }).stderr),
          });
        }
      },
      checkout: async (branch: string) => void git(here, 'checkout', '-q', branch),
    };
    (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders = [
      { uri: repository.rootUri },
    ];
    vi.mocked(vscode.extensions.getExtension).mockReturnValueOnce({
      isActive: true,
      exports: { getAPI: () => ({ repositories: [repository] }) },
    } as never);
    const outcome = await pullCloudResultIntoCheckout(HANDOFF, await resolveGitCheckoutHost());
    return { outcome, said: reported.join('\n') };
  }

  const at = (ref: string) => git(here, 'rev-parse', ref);

  it('brings in the newer commits the second time, and says how many', async () => {
    await expect(bringIn()).resolves.toMatchObject({ outcome: { status: 'pulled' } });
    commit(cloud, 'second.txt');
    const newest = commit(cloud, 'third.txt');
    git(cloud, 'push', '-q', 'origin', BRANCH);

    const { outcome, said } = await bringIn();

    expect(outcome).toMatchObject({ status: 'pulled', newCommits: 2 });
    expect(at('HEAD')).toBe(newest);
    expect(fs.existsSync(path.join(here, 'third.txt'))).toBe(true);
    expect(said).toContain(`${here} is now on ${BRANCH}, with 2 new commits from the cloud.`);
  });

  it('brings a branch up to date that is here but not checked out', async () => {
    await bringIn();
    git(here, 'checkout', '-q', 'main');
    const newest = commit(cloud, 'second.txt');
    git(cloud, 'push', '-q', 'origin', BRANCH);

    await bringIn();

    expect(git(here, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe(BRANCH);
    expect(at('HEAD')).toBe(newest);
  });

  it('says when there is nothing newer', async () => {
    await bringIn();
    const { outcome, said } = await bringIn();
    expect(outcome).toMatchObject({ status: 'pulled', newCommits: 0 });
    expect(said).toContain('already has the newest commit from the cloud');
  });

  it('changes nothing when the branch has commits of its own, and says so', async () => {
    await bringIn();
    const own = commit(here, 'mine.txt');
    git(here, 'checkout', '-q', 'main');
    commit(cloud, 'second.txt');
    git(cloud, 'push', '-q', 'origin', BRANCH);

    const { outcome, said } = await bringIn();

    expect(outcome).toEqual({ status: 'own-commits', branch: BRANCH });
    expect(at(BRANCH)).toBe(own);
    expect(git(here, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');
    expect(said).toBe(
      `AGI Code: Nothing was changed, because ${BRANCH} has 1 commit here that the cloud does not have.`,
    );
  });

  it('keeps uncommitted work on the same branch and does not ask to switch to it', async () => {
    await bringIn();
    fs.writeFileSync(path.join(here, 'start.txt'), 'my edit');
    const newest = commit(cloud, 'second.txt');
    git(cloud, 'push', '-q', 'origin', BRANCH);

    await bringIn();

    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
    expect(at('HEAD')).toBe(newest);
    expect(fs.readFileSync(path.join(here, 'start.txt'), 'utf8')).toBe('my edit');
  });

  it('says so when the branch is no longer in the cloud', async () => {
    await bringIn();
    git(cloud, 'push', '-q', 'origin', '--delete', BRANCH);
    const { outcome, said } = await bringIn();
    expect(outcome).toEqual({ status: 'not-in-cloud', branch: BRANCH });
    expect(said).toContain('was not found in the cloud');
  });

  function cloneOnlyMain(): void {
    fs.rmSync(here, { recursive: true, force: true });
    const remote = path.join(path.dirname(here), 'remote.git');
    git(path.dirname(here), 'clone', '-q', '--single-branch', '-b', 'main', remote, here);
  }

  it('finds the branch in a clone that follows only one branch', async () => {
    cloneOnlyMain();

    await expect(bringIn()).resolves.toMatchObject({ outcome: { status: 'pulled' } });
    expect(git(here, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe(BRANCH);
    expect(git(here, 'config', `branch.${BRANCH}.merge`)).toBe(`refs/heads/${BRANCH}`);
    git(here, 'checkout', '-q', 'main');
    const newest = commit(cloud, 'second.txt');
    git(cloud, 'push', '-q', 'origin', BRANCH);

    const { outcome } = await bringIn();
    expect(outcome).toMatchObject({ status: 'pulled', newCommits: 1 });
    expect(at('HEAD')).toBe(newest);
  });

  it('starts the branch from the cloud it asked, though a second remote has one too', async () => {
    const root = path.dirname(here);
    const fork = path.join(root, 'fork.git');
    git(root, 'clone', '-q', '--bare', path.join(root, 'remote.git'), fork);
    git(here, 'remote', 'add', 'fork', fork);
    git(here, 'fetch', '-q', 'fork');

    await expect(bringIn()).resolves.toMatchObject({ outcome: { status: 'pulled' } });
    expect(git(here, 'config', `branch.${BRANCH}.remote`)).toBe('origin');
  });

  it('says that a branch is not in the cloud when it is not here either', async () => {
    git(cloud, 'push', '-q', 'origin', '--delete', BRANCH);
    const { outcome, said } = await bringIn();
    expect(outcome).toEqual({ status: 'not-in-cloud', branch: BRANCH });
    expect(said).not.toContain('pathspec');
  });

  it('leaves no new branch behind when a changed file stops the switch', async () => {
    fs.writeFileSync(path.join(cloud, 'start.txt'), 'cloud edit');
    git(cloud, 'commit', '-q', '-am', 'edit');
    git(cloud, 'push', '-q', 'origin', BRANCH);
    fs.writeFileSync(path.join(here, 'start.txt'), 'my edit');
    vi.mocked(vscode.window.showWarningMessage).mockImplementationOnce(
      (async (_title: string, _options: unknown, answer: string) => answer) as never,
    );

    await expect(bringIn()).resolves.toMatchObject({ outcome: { status: 'failed' } });

    expect(git(here, 'branch', '--list', BRANCH)).toBe('');
    expect(git(here, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');
    expect(fs.readFileSync(path.join(here, 'start.txt'), 'utf8')).toBe('my edit');
  });

  it('gives the reason Git gave when the cloud cannot be reached', async () => {
    git(here, 'remote', 'set-url', 'origin', path.join(path.dirname(here), 'nowhere.git'));
    const { outcome, said } = await bringIn();
    expect(outcome).toMatchObject({ status: 'failed' });
    expect(said).toContain('nowhere.git');
  });
});

describe('the git host picks the repository the cloud task ran on', () => {
  afterEach(() => {
    (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders = undefined;
  });

  function gitRepository(root: string, remote: string) {
    return {
      rootUri: vscode.Uri.file(root),
      state: {
        workingTreeChanges: [],
        indexChanges: [],
        remotes: [{ name: 'origin', fetchUrl: remote }],
      },
      fetch: vi.fn().mockResolvedValue(undefined),
      checkout: vi.fn().mockResolvedValue(undefined),
    };
  }

  function openRepositories(repositories: ReturnType<typeof gitRepository>[]): void {
    (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders = repositories.map(
      (candidate) => ({ uri: candidate.rootUri }),
    );
    vi.mocked(vscode.extensions.getExtension).mockReturnValueOnce({
      isActive: true,
      exports: { getAPI: () => ({ repositories }) },
    } as never);
  }

  it('selects the second root when the first holds an unrelated repository with the same branch', async () => {
    const unrelated = gitRepository('/work/other', 'https://github.com/acme/other.git');
    const clone = emptyClone();
    const match = gitRepository(clone, 'git@github.com:Acme/Widgets.git');
    match.fetch.mockImplementation(async () => {
      git(clone, 'update-ref', 'refs/remotes/origin/agi/fix-the-flaky-test', 'HEAD');
    });
    openRepositories([unrelated, match]);
    const pullHost = await resolveGitCheckoutHost();

    await pullCloudResultIntoCheckout(HANDOFF, pullHost);

    expect(match.fetch).toHaveBeenCalledExactlyOnceWith(
      'origin',
      '+refs/heads/agi/fix-the-flaky-test:refs/remotes/origin/agi/fix-the-flaky-test',
    );
    expect(match.checkout).toHaveBeenCalledWith('agi/fix-the-flaky-test');
    expect(unrelated.fetch).not.toHaveBeenCalled();
    expect(unrelated.checkout).not.toHaveBeenCalled();
  });

  it('does not fall back to the first repository when none matches', async () => {
    const unrelated = gitRepository('/work/other', 'https://github.com/acme/other.git');
    openRepositories([unrelated]);

    await expect(
      pullCloudResultIntoCheckout(HANDOFF, await resolveGitCheckoutHost()),
    ).resolves.toEqual({ status: 'no-repository' });

    expect(unrelated.fetch).not.toHaveBeenCalled();
    expect(unrelated.checkout).not.toHaveBeenCalled();
  });

  it('refuses when two open folders are clones of the same repository', async () => {
    const first = gitRepository('/work/one', 'https://github.com/acme/widgets');
    const second = gitRepository('/work/two', 'https://github.com/acme/widgets.git');
    openRepositories([first, second]);

    await expect(
      pullCloudResultIntoCheckout(HANDOFF, await resolveGitCheckoutHost()),
    ).resolves.toEqual({ status: 'ambiguous-repository' });

    expect(first.checkout).not.toHaveBeenCalled();
    expect(second.checkout).not.toHaveBeenCalled();
  });
});
