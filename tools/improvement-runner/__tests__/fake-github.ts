import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { readBody } from './fake-server.ts';

export interface FakeCheck {
  name: string;
  status: string;
  conclusion: string | null;
  app: string;
}

export interface FakePullRequest {
  number: number;
  title: string;
  body: string;
  branch: string;
  headSha: string;
  base: string;
  state: 'open' | 'closed';
  mergeable: string;
  threads: boolean[];
  queued: boolean;
  mergeSha: string | null;
  repository: string | null;
  files: { filename: string; status?: string; previous_filename?: string }[];
  association: string;
}

/** As much of GitHub as the runner speaks to, over the same bare repository it pushes to. */
export interface FakeGitHub {
  readonly url: string;
  readonly pulls: Map<number, FakePullRequest>;
  readonly checks: Map<string, FakeCheck[]>;
  readonly enqueued: { pullRequestId: string; head: string }[];
  readonly merges: { number: number; sha: string; method: string }[];
  readonly issues: Record<string, unknown>[];
  hasQueue: boolean;
  isPrivate: boolean;
  behindBy: number;
  /** How many opened pull requests are answered with a fault. */
  lostAnswers: number;
  /** Runs before a merge or an enqueue is judged, to move things at the worst moment. */
  beforeMerge: (() => void) | null;
  addPull(changes: Partial<FakePullRequest> & { headSha: string }): FakePullRequest;
  passChecks(commit: string, conclusion?: string): void;
  close(): Promise<void>;
}

export const GREEN: FakeCheck = {
  name: 'CI complete',
  status: 'completed',
  conclusion: 'success',
  app: 'github-actions',
};

export async function startFakeGitHub(
  remote: string,
  repository: string,
  token: string,
): Promise<FakeGitHub> {
  const pulls = new Map<number, FakePullRequest>();
  const checks = new Map<string, FakeCheck[]>();
  let nextNumber = 7;

  const show = (pull: FakePullRequest) => ({
    number: pull.number,
    html_url: `https://github.com/${repository}/pull/${pull.number}`,
    node_id: `PR_${pull.number}`,
    title: pull.title,
    body: pull.body,
    state: pull.state,
    draft: false,
    merged: pull.mergeSha !== null,
    merged_at: pull.mergeSha === null ? null : '2026-12-26T10:00:00Z',
    // GitHub names a trial merge here while the pull request is open.
    merge_commit_sha: pull.mergeSha ?? 'f'.repeat(40),
    created_at: '2026-12-26T09:00:00Z',
    closed_at: null,
    head: {
      sha: pull.headSha,
      ref: pull.branch,
      repo: pull.repository === null ? null : { full_name: pull.repository },
    },
    author_association: pull.association,
    base: { ref: pull.base },
  });

  const fake: Omit<FakeGitHub, 'url' | 'close'> = {
    pulls,
    checks,
    enqueued: [],
    merges: [],
    issues: [],
    hasQueue: true,
    isPrivate: false,
    behindBy: 0,
    lostAnswers: 0,
    beforeMerge: null,
    addPull(changes) {
      const pull: FakePullRequest = {
        number: nextNumber++,
        title: '',
        body: '',
        branch: 'improve/agi-42-1',
        base: 'main',
        state: 'open',
        mergeable: 'MERGEABLE',
        threads: [],
        queued: false,
        mergeSha: null,
        repository,
        files: [{ filename: 'src/a.js' }],
        association: 'OWNER',
        ...changes,
      };
      pulls.set(pull.number, pull);
      return pull;
    },
    passChecks(commit, conclusion = 'success') {
      checks.set(commit, [{ ...GREEN, conclusion }]);
    },
  };

  const headOf = (branch: string): string =>
    execFileSync('git', ['rev-parse', `refs/heads/${branch}`], {
      cwd: remote,
      encoding: 'utf8',
    }).trim();

  const rest = (method: string, url: URL, body: Record<string, string>): [number, unknown] => {
    const path = url.pathname.replace(`/repos/${repository}`, '');
    if (path === '') {
      const answer = { private: fake.isPrivate, permissions: { push: true } };
      return [200, { ...answer, allow_squash_merge: true }];
    }
    if (path === '/issues') return [200, url.searchParams.get('page') === '1' ? fake.issues : []];
    if (path === '/pulls' && method === 'GET') {
      const branch = url.searchParams.get('head')?.split(':')[1];
      const found = [...pulls.values()].filter((pull) => !branch || pull.branch === branch);
      return [200, (url.searchParams.get('page') ?? '1') === '1' ? found.map(show) : []];
    }
    if (path === '/pulls') {
      const branch = body['head'] ?? '';
      if ([...pulls.values()].some((pull) => pull.branch === branch && pull.state === 'open')) {
        return [422, { message: 'A pull request already exists' }];
      }
      const pull = fake.addPull({
        branch,
        headSha: headOf(branch),
        title: body['title'] ?? '',
        body: body['body'] ?? '',
        base: body['base'] ?? '',
      });
      if (fake.lostAnswers > 0) {
        fake.lostAnswers -= 1;
        return [502, null];
      }
      return [201, show(pull)];
    }
    const commit = /^\/commits\/([0-9a-f]{40})\/check-runs$/.exec(path)?.[1];
    if (commit) {
      const runs = (checks.get(commit) ?? []).map(({ app, ...check }) => ({
        ...check,
        head_sha: commit,
        app: { slug: app },
      }));
      return [200, { check_runs: runs }];
    }
    if (path.startsWith('/compare/')) return [200, { behind_by: fake.behindBy }];
    const pull = pulls.get(Number(/^\/pulls\/(\d+)/.exec(path)?.[1]));
    if (!pull) return [404, { message: 'Not Found' }];
    if (path.endsWith('/files')) {
      const start = (Number(url.searchParams.get('page')) - 1) * 100;
      const rows = pull.files.map((file) => ({ status: 'modified', ...file }));
      return [200, rows.slice(start, start + 100)];
    }
    if (method === 'GET') return [200, show(pull)];
    fake.beforeMerge?.();
    if (body['sha'] !== pull.headSha) return [409, { message: 'Head branch was modified' }];
    fake.merges.push({
      number: pull.number,
      sha: body['sha'] ?? '',
      method: body['merge_method'] ?? '',
    });
    pull.state = 'closed';
    pull.mergeSha = pull.headSha;
    return [200, { merged: true }];
  };

  const graphql = (query: string, variables: Record<string, unknown>): unknown => {
    if (query.startsWith('mutation')) {
      fake.beforeMerge?.();
      const id = String(variables['pullRequestId']);
      const head = String(variables['head']);
      const pull = pulls.get(Number(id.slice(3)));
      if (!pull || pull.headSha !== head) {
        return { data: null, errors: [{ message: 'Head sha does not match' }] };
      }
      fake.enqueued.push({ pullRequestId: id, head });
      pull.queued = true;
      return { data: { enqueuePullRequest: { mergeQueueEntry: { id: 'entry' } } } };
    }
    const pull = pulls.get(Number(variables['number']));
    return {
      data: {
        repository: {
          mergeQueue: fake.hasQueue ? { id: 'queue' } : null,
          pullRequest: pull && {
            headRefOid: pull.headSha,
            mergeable: pull.mergeable,
            isInMergeQueue: pull.queued,
            reviewThreads: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: pull.threads.map((isResolved) => ({ isResolved })),
            },
          },
        },
      },
    };
  };

  const server = createServer((request, response) => {
    void (async () => {
      const body = ((await readBody(request)) ?? {}) as Record<string, string>;
      const url = new URL(request.url ?? '', 'http://127.0.0.1');
      const signedIn = request.headers.authorization === `Bearer ${token}`;
      const [status, answer] = !signedIn
        ? [401, { message: 'Bad credentials' }]
        : url.pathname === '/graphql'
          ? [
              200,
              graphql(body['query'] ?? '', body['variables'] as unknown as Record<string, unknown>),
            ]
          : rest(request.method ?? 'GET', url, body);
      response.writeHead(status as number, { 'content-type': 'application/json' });
      response.end(JSON.stringify(answer));
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return Object.assign(fake, {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  });
}
