import 'server-only';

/**
 * The one repository whose pull requests are followed. It comes from this server's own
 * configuration, so nobody who only holds the runner's credential can point the engine at
 * another. Unset or misspelt, no fix is handed out and no pull request is taken.
 */

export const REPOSITORY_VARIABLE = 'IMPROVEMENT_GITHUB_REPOSITORY';
const NAME = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;

export function improvementRepository(): string | null {
  const value = process.env[REPOSITORY_VARIABLE]?.trim() ?? '';
  return NAME.test(value) ? value : null;
}

/** GitHub treats two spellings that differ only in capitals as one repository. */
export function isImprovementRepository(name: string | null): boolean {
  const own = improvementRepository();
  return own !== null && name !== null && name.toLowerCase() === own.toLowerCase();
}

/** Whether an address is that of this pull request in the configured repository, and nothing else. */
export function isOwnPullRequest(pullRequest: { number: number; url: string }): boolean {
  const own = improvementRepository();
  const address = `https://github.com/${own}/pull/${pullRequest.number}`;
  return own !== null && pullRequest.url.toLowerCase() === address.toLowerCase();
}
