import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  assertLinkedAccountHolds,
  describeGitHubTokenFailure,
  getInstallationAccessToken,
  type GitHubTokenScope,
} from './github-app';
import { GITHUB_RECONNECT_REQUIRED_REASON } from './github-installation-access';

export class GitHubWriteAccessError extends Error {
  readonly reason = GITHUB_RECONNECT_REQUIRED_REASON;

  constructor(
    readonly installationId: number,
    readonly recorded: boolean,
    fullName: string,
  ) {
    super(
      recorded
        ? `Your GitHub account cannot push to ${fullName}, so AGI will not push or open pull requests there for you. If your access changed, reconnect GitHub to refresh it.`
        : 'Reconnect GitHub to push or open pull requests. This connection was made before AGI recorded which repositories your GitHub account can write to.',
    );
    this.name = 'GitHubWriteAccessError';
  }
}

/**
 * Refuses a write-scoped installation token for a repository the linking
 * account cannot itself push to. A missing set is a link made before the set
 * was recorded: it is refused, never read as "everything is writable".
 */
export function assertRepositoryIsWritable(
  installationId: number,
  writableRepositories: readonly string[] | null | undefined,
  fullName: string,
): void {
  if (!writableRepositories) throw new GitHubWriteAccessError(installationId, false, fullName);
  if (!writableRepositories.includes(fullName.toLowerCase())) {
    throw new GitHubWriteAccessError(installationId, true, fullName);
  }
}

export type GitHubRepositoryAct = 'read_issue' | 'read_pull_request' | 'comment' | 'review';

const READING_ACTS: ReadonlySet<GitHubRepositoryAct> = new Set(['read_issue', 'read_pull_request']);

/** GitHub refuses the whole token when the App lacks any one of these, so ask for nothing an act does not use. */
const ACT_PERMISSIONS: Readonly<Record<GitHubRepositoryAct, GitHubTokenScope['permissions']>> = {
  read_issue: { issues: 'read' },
  read_pull_request: { pull_requests: 'read' },
  comment: { issues: 'write', pull_requests: 'write' },
  review: { pull_requests: 'write' },
};

export interface GitHubRepositoryLink {
  installationId: number;
  verifiedRepositories: readonly string[] | null;
  writableRepositories: readonly string[] | null;
}

export interface GitHubRepositoryToken {
  installationId: number;
  token: string;
}

/**
 * The installation token for one act on one repository, on the linked
 * account's own standing there. A write posts as the App, so it needs the
 * repository in the set the account can push to, not merely the set it can
 * see; and the token is narrowed to that repository and that act, so it can do
 * nothing else. Null when no link proved the account can reach the repository.
 */
export async function resolveRepositoryToken(
  links: readonly GitHubRepositoryLink[],
  owner: string,
  repo: string,
  act: GitHubRepositoryAct,
): Promise<GitHubRepositoryToken | null> {
  const fullName = `${owner}/${repo}`;
  const key = fullName.toLowerCase();
  const visible = links.filter((link) => link.verifiedRepositories?.includes(key));
  const first = visible[0];
  if (!first) return null;

  let link = first;
  if (!READING_ACTS.has(act)) {
    const writable = visible.find((candidate) => candidate.writableRepositories?.includes(key));
    if (!writable) {
      assertRepositoryIsWritable(first.installationId, first.writableRepositories, fullName);
      return null;
    }
    link = writable;
  }

  const token = await getInstallationAccessToken(link.installationId, {
    repositories: [repo],
    permissions: ACT_PERMISSIONS[act],
  });
  return { installationId: link.installationId, token };
}

/**
 * Why the GitHub account this person linked cannot read a repository now, or
 * null when it can, for work that hands them its content without a token of
 * their own. Throws when GitHub cannot answer, so the caller can try again.
 */
export async function linkedOwnerReadRefusal(
  db: DatabaseAdapter,
  userId: string,
  fullName: string,
  notLinked = `Connect a GitHub account that can open ${fullName}.`,
): Promise<string | null> {
  const [link] = await db.query<{ installation_id: string | number }>(
    `select installation_id
       from github_installations
      where user_id = $1
        and ownership_verified_at is not null
        and $2 = any (verified_repositories)
      limit 1`,
    [userId, fullName.toLowerCase()],
  );
  const repo = fullName.split('/')[1];
  if (!link || !repo) return notLinked;
  try {
    await assertLinkedAccountHolds(Number(link.installation_id), repo, 'read');
    return null;
  } catch (error) {
    const failure = describeGitHubTokenFailure(error, fullName, 'read');
    if (failure?.kind === 'refused') return failure.refusal.message;
    throw error;
  }
}
