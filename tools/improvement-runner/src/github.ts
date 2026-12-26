import { DEFAULT_BRANCH } from './config.ts';
import type { RunnerConfig } from './config.ts';
import { LISTED_FILES, normalizeRepositoryPath, PATH_LENGTH } from './contract.ts';
import type { ImprovementCheckState } from './contract.ts';
import { HttpError, requestJson } from './http.ts';
import type { HttpAnswer, HttpRequest } from './http.ts';

/** The one check the main branch asks for; it is green only when every selected lane is. */
export const REQUIRED_CHECK = 'CI complete';
/** Anyone with a token can post a check under any name. Only Actions runs this one. */
const REQUIRED_CHECK_APP = 'github-actions';

export interface PullRequest {
  readonly number: number;
  readonly url: string;
  readonly nodeId: string;
  readonly state: 'open' | 'closed';
  readonly draft: boolean;
  readonly merged: boolean;
  readonly mergedAt: string | null;
  readonly mergeSha: string | null;
  readonly headSha: string;
  readonly headBranch: string;
  /** `owner/name`, or null when the repository it came from is gone. */
  readonly headRepository: string | null;
  readonly baseBranch: string;
}

export interface MergeFacts {
  readonly headSha: string;
  readonly mergeable: boolean;
  readonly unresolvedThreads: number;
  readonly queued: boolean;
  readonly hasQueue: boolean;
}

interface RawPullRequest {
  number: number;
  html_url: string;
  node_id: string;
  state: 'open' | 'closed';
  draft?: boolean;
  merged?: boolean;
  merged_at?: string | null;
  merge_commit_sha?: string | null;
  head: RawHead;
  base: { ref: string };
}

interface RawHead {
  sha: string;
  ref: string;
  repo?: { full_name: string } | null;
}

interface RawCheckRun {
  name: string;
  status: string;
  conclusion: string | null;
  head_sha: string;
  app?: { slug?: string } | null;
}

const MERGE_FACTS = `query($owner: String!, $name: String!, $number: Int!, $branch: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    mergeQueue(branch: $branch) { id }
    pullRequest(number: $number) {
      headRefOid
      mergeable
      isInMergeQueue
      reviewThreads(first: 100, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { isResolved }
      }
    }
  }
}`;

const ENQUEUE = `mutation($pullRequestId: ID!, $head: GitObjectID!) {
  enqueuePullRequest(input: { pullRequestId: $pullRequestId, expectedHeadOid: $head }) {
    mergeQueueEntry { id }
  }
}`;

interface MergeFactsAnswer {
  repository: {
    mergeQueue: { id: string } | null;
    pullRequest: {
      headRefOid: string;
      mergeable: string;
      isInMergeQueue: boolean;
      reviewThreads: {
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
        nodes: { isResolved: boolean }[];
      };
    } | null;
  } | null;
}

export class GitHub {
  readonly #config: RunnerConfig['github'];
  readonly #repositoryUrl: string;

  constructor(config: RunnerConfig) {
    this.#config = config.github;
    this.#repositoryUrl = `${config.github.apiUrl}/repos/${config.github.repository}`;
  }

  #headers(): Record<string, string> {
    return {
      authorization: `Bearer ${this.#config.token}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
    };
  }

  async #rest(
    method: HttpRequest['method'],
    path: string,
    options: { body?: unknown; retries?: number; allow?: readonly number[] } = {},
  ): Promise<HttpAnswer> {
    const answer = await requestJson({
      method,
      url: `${this.#repositoryUrl}${path}`,
      headers: this.#headers(),
      retries: options.retries ?? (method === 'GET' ? 2 : 0),
      ...(options.body === undefined ? {} : { body: options.body }),
    });
    if (answer.status < 300 || options.allow?.includes(answer.status)) return answer;
    throw new HttpError(answer.status, `GitHub refused: ${messageIn(answer.body)}`);
  }

  async #graphql<T>(
    query: string,
    variables: Record<string, unknown>,
    retries: number,
  ): Promise<T> {
    const answer = await requestJson({
      method: 'POST',
      url: this.#config.graphqlUrl,
      headers: this.#headers(),
      body: { query, variables },
      retries,
    });
    const body = answer.body as { data?: T | null; errors?: { message?: string }[] } | null;
    if (answer.status >= 300 || !body?.data || (body.errors?.length ?? 0) > 0) {
      const reason = body?.errors?.[0]?.message ?? messageIn(answer.body);
      throw new HttpError(answer.status, `GitHub refused: ${reason}`);
    }
    return body.data;
  }

  async repository(): Promise<{
    answer: HttpAnswer;
    mayPush: boolean;
    isPrivate: boolean;
    methods: string[];
  }> {
    const answer = await this.#rest('GET', '');
    const body = answer.body as {
      private?: boolean;
      permissions?: { push?: boolean };
      allow_merge_commit?: boolean;
      allow_squash_merge?: boolean;
      allow_rebase_merge?: boolean;
    };
    return {
      answer,
      mayPush: body.permissions?.push === true,
      isPrivate: body.private === true,
      methods: [
        ...(body.allow_merge_commit === false ? [] : ['merge']),
        ...(body.allow_squash_merge === false ? [] : ['squash']),
        ...(body.allow_rebase_merge === false ? [] : ['rebase']),
      ],
    };
  }

  async pullRequest(number: number): Promise<PullRequest> {
    return readPullRequest((await this.#rest('GET', `/pulls/${number}`)).body as RawPullRequest);
  }

  /**
   * Every path a pull request changes, with the old name of one that moved, as GitHub lists it
   * for the present head commit. Null when they are more, or longer, than can be handed on.
   */
  async pullRequestFiles(number: number): Promise<string[] | null> {
    const names = new Set<string>();
    for (let page = 1; ; page += 1) {
      const query = new URLSearchParams({ per_page: '100', page: String(page) });
      const answer = await this.#rest('GET', `/pulls/${number}/files?${query}`);
      const rows = answer.body as RawChangedFile[];
      for (const { filename, status, previous_filename } of rows) {
        names.add(filename);
        if (status === 'renamed' && previous_filename) names.add(previous_filename);
      }
      if (names.size > LISTED_FILES) return null;
      if (rows.length < 100) break;
    }
    const paths = [...names];
    const usable = (path: string) =>
      path.length <= PATH_LENGTH && normalizeRepositoryPath(path) !== null;
    return paths.every(usable) ? paths : null;
  }

  /** Opens it, or finds the one a lost answer already opened for the same branch. */
  async openPullRequest(input: {
    readonly title: string;
    readonly body: string;
    readonly branch: string;
  }): Promise<PullRequest> {
    const { title, body, branch } = input;
    const answer = await this.#rest('POST', '/pulls', {
      body: { title, body, head: branch, base: DEFAULT_BRANCH, maintainer_can_modify: true },
      allow: [422],
      // GitHub opens one for a branch, so asking again after a lost answer opens no second.
      retries: 2,
    });
    if (answer.status < 300) return readPullRequest(answer.body as RawPullRequest);
    const owner = this.#config.repository.split('/')[0] ?? '';
    const query = new URLSearchParams({ state: 'open', head: `${owner}:${branch}` });
    const open = (await this.#rest('GET', `/pulls?${query}`)).body as RawPullRequest[];
    if (open[0]) return readPullRequest(open[0]);
    throw new HttpError(answer.status, `GitHub refused: ${messageIn(answer.body)}`);
  }

  /**
   * The required check on exactly this commit. No run yet is `pending`: a commit nobody has
   * tested is not a good one.
   */
  async requiredCheck(commit: string): Promise<ImprovementCheckState> {
    const query = new URLSearchParams({
      check_name: REQUIRED_CHECK,
      filter: 'latest',
      per_page: '100',
    });
    const answer = await this.#rest('GET', `/commits/${commit}/check-runs?${query}`);
    const runs = ((answer.body as { check_runs?: RawCheckRun[] }).check_runs ?? []).filter(
      (check) =>
        check.name === REQUIRED_CHECK &&
        check.head_sha === commit &&
        check.app?.slug === REQUIRED_CHECK_APP,
    );
    if (runs.length === 0 || runs.some((check) => check.status !== 'completed')) return 'pending';
    return runs.every((check) => check.conclusion === 'success') ? 'passing' : 'failing';
  }

  async mergeFacts(number: number): Promise<MergeFacts> {
    const [owner, name] = this.#config.repository.split('/');
    let unresolvedThreads = 0;
    let after: string | null = null;
    for (;;) {
      const variables = { owner, name, number, branch: DEFAULT_BRANCH, after };
      const data: MergeFactsAnswer = await this.#graphql(MERGE_FACTS, variables, 2);
      const pull = data.repository?.pullRequest;
      if (!pull) throw new HttpError(404, 'GitHub refused: no such pull request');
      unresolvedThreads += pull.reviewThreads.nodes.filter((thread) => !thread.isResolved).length;
      if (!pull.reviewThreads.pageInfo.hasNextPage) {
        return {
          headSha: pull.headRefOid,
          // GitHub answers UNKNOWN while it works it out; the next pass asks again.
          mergeable: pull.mergeable === 'MERGEABLE',
          unresolvedThreads,
          queued: pull.isInMergeQueue,
          hasQueue: data.repository?.mergeQueue != null,
        };
      }
      after = pull.reviewThreads.pageInfo.endCursor;
    }
  }

  /** Puts exactly this commit in the merge queue. GitHub refuses when the branch has moved. */
  async enqueue(pullRequest: PullRequest, headSha: string): Promise<void> {
    await this.#graphql(ENQUEUE, { pullRequestId: pullRequest.nodeId, head: headSha }, 0);
  }

  /** How many commits the main branch has that this one does not. */
  async commitsBehind(headSha: string): Promise<number> {
    const answer = await this.#rest('GET', `/compare/${DEFAULT_BRANCH}...${headSha}`);
    return (answer.body as { behind_by?: number }).behind_by ?? Number.POSITIVE_INFINITY;
  }

  async mergeCommit(number: number, headSha: string, method: string): Promise<void> {
    await this.#rest('PUT', `/pulls/${number}/merge`, {
      body: { sha: headSha, merge_method: method },
    });
  }

  /** One page of issues and pull requests, last changed first. */
  async recentIssues(page: number): Promise<RawIssue[]> {
    const query = new URLSearchParams({
      state: 'all',
      sort: 'updated',
      direction: 'desc',
      per_page: '100',
      page: String(page),
    });
    return (await this.#rest('GET', `/issues?${query}`)).body as RawIssue[];
  }

  async recentPullRequests(page: number): Promise<RawListedPullRequest[]> {
    const query = new URLSearchParams({
      state: 'all',
      sort: 'updated',
      direction: 'desc',
      per_page: '100',
      page: String(page),
    });
    return (await this.#rest('GET', `/pulls?${query}`)).body as RawListedPullRequest[];
  }
}

export interface RawIssue {
  readonly number: number;
  readonly title: string;
  readonly body: string | null;
  readonly state: 'open' | 'closed';
  readonly created_at: string;
  readonly closed_at: string | null;
  /** OWNER, MEMBER and COLLABORATOR may write to the repository; anybody else only to its issues. */
  readonly author_association: string;
  readonly pull_request?: unknown;
}

interface RawChangedFile {
  readonly filename: string;
  readonly status: string;
  readonly previous_filename?: string;
}

export interface RawListedPullRequest extends Omit<RawIssue, 'pull_request'> {
  readonly merged_at: string | null;
  readonly merge_commit_sha: string | null;
  readonly head: RawHead;
}

function readPullRequest(raw: RawPullRequest): PullRequest {
  const merged = raw.merged === true || typeof raw.merged_at === 'string';
  return {
    number: raw.number,
    url: raw.html_url,
    nodeId: raw.node_id,
    state: raw.state,
    draft: raw.draft === true,
    merged,
    mergedAt: raw.merged_at ?? null,
    // On an open pull request this names a trial merge, which is on no branch.
    mergeSha: merged ? (raw.merge_commit_sha ?? null) : null,
    headSha: raw.head.sha,
    headBranch: raw.head.ref,
    headRepository: raw.head.repo?.full_name ?? null,
    baseBranch: raw.base.ref,
  };
}

/** GitHub takes two spellings that differ only in capitals for one repository. */
export function sameRepository(one: string | null, other: string | null): boolean {
  return one !== null && other !== null && one.toLowerCase() === other.toLowerCase();
}

function messageIn(body: unknown): string {
  const message = (body as { message?: unknown } | null)?.message;
  return typeof message === 'string' ? message : 'no reason given';
}
