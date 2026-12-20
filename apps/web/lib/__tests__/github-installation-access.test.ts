import { describe, expect, it } from 'vitest';
import {
  GITHUB_ACCESS_APPROVAL_REQUIRED_REASON,
  GITHUB_ACCESS_REVIEW_REQUIRED_REASON,
  GITHUB_APP_ACCESS_UNAVAILABLE_REASON,
  GITHUB_RECONNECT_REQUIRED_REASON,
  GitHubInstallationAccessError,
  describeGitHubInstallationRefusal,
  githubAccessRefusalError,
  gitHubInstallationTokenRefused,
} from '../github-installation-access';

describe('describeGitHubInstallationRefusal', () => {
  it('names the repository and sends a 422 to GitHub access, as one line with no code', () => {
    const refusal = describeGitHubInstallationRefusal(
      new GitHubInstallationAccessError(422, 'token', {
        message: 'The permissions requested are not granted to this installation.',
      }),
      'HxF',
      'read',
    );

    expect(refusal).toEqual({
      message:
        "GitHub has not given AGI access to read HxF. Review the AGI app's access on GitHub.",
      reason: GITHUB_ACCESS_REVIEW_REQUIRED_REASON,
    });
    expect(refusal.message).not.toMatch(/\d{3}|\n/);
    expect(refusal.message).not.toContain(String.fromCharCode(0x2014));
  });

  it('says change, not read, for a write', () => {
    const refusal = describeGitHubInstallationRefusal(
      new GitHubInstallationAccessError(422, 'token', {}),
      'HxF',
      'write',
    );

    expect(refusal.message).toContain('access to change HxF');
    expect(refusal.reason).toBe(GITHUB_ACCESS_REVIEW_REQUIRED_REASON);
  });

  it.each([401, 403, 404])('sends a %i to reconnect', (status) => {
    const refusal = describeGitHubInstallationRefusal(
      new GitHubInstallationAccessError(status, 'token'),
      'HxF',
      'read',
    );

    expect(refusal.reason).toBe(GITHUB_RECONNECT_REQUIRED_REASON);
    expect(refusal.message).toContain('HxF');
    expect(refusal.message).toContain('Reconnect GitHub');
  });
});

describe('a permission the App or the installation lacks', () => {
  const refused = (permissionGap: 'app' | 'installation' | null) =>
    new GitHubInstallationAccessError(422, 'token', {
      message: 'The permissions requested are not granted to this installation.',
      permissionGap,
    });

  it('tells the reader, without a button, that private repositories are not open right now when the App lacks it', () => {
    const refusal = describeGitHubInstallationRefusal(refused('app'), 'HxF', 'read');

    expect(refusal).toEqual({
      message: "AGI Code can't open private repositories right now. Public repositories work.",
      reason: GITHUB_APP_ACCESS_UNAVAILABLE_REASON,
    });
  });

  it('says pushing and pull requests are unavailable when the App lacks write access', () => {
    const refusal = describeGitHubInstallationRefusal(refused('app'), 'HxF', 'write');

    expect(refusal.message).toBe(
      "AGI Code can't push or open pull requests right now. Public repositories can still be read.",
    );
    expect(refusal.reason).toBe(GITHUB_APP_ACCESS_UNAVAILABLE_REASON);
  });

  it('asks the reader to approve the updated access when only the installation lacks it', () => {
    const refusal = describeGitHubInstallationRefusal(refused('installation'), 'HxF', 'read');

    expect(refusal).toEqual({
      message: "Approve AGI's updated access on GitHub to let it read HxF.",
      reason: GITHUB_ACCESS_APPROVAL_REQUIRED_REASON,
    });
  });
});

describe('gitHubInstallationTokenRefused', () => {
  it('counts a 422 as a refusal and a spam 422 as an outage', () => {
    expect(gitHubInstallationTokenRefused(422, 'The permissions requested are not granted')).toBe(
      true,
    );
    expect(gitHubInstallationTokenRefused(422, null)).toBe(true);
    expect(gitHubInstallationTokenRefused(422, 'the endpoint has been spammed')).toBe(false);
    expect(gitHubInstallationTokenRefused(500, null)).toBe(false);
  });

  it('counts a 403 or 404 as a refusal but not a 401, which rejects the App signature', () => {
    expect(gitHubInstallationTokenRefused(403, null)).toBe(true);
    expect(gitHubInstallationTokenRefused(404, null)).toBe(true);
    expect(gitHubInstallationTokenRefused(401, 'Bad credentials')).toBe(false);
  });
});

describe('githubAccessRefusalError', () => {
  it('is a 422 the boundary delivers as written, typed by reason', () => {
    const error = githubAccessRefusalError({
      message: 'GitHub has not given AGI access to read HxF.',
      reason: GITHUB_ACCESS_REVIEW_REQUIRED_REASON,
    });

    expect(error.statusCode).toBe(422);
    expect(error.userSafe).toBe(true);
    expect(error.details).toEqual({ reason: GITHUB_ACCESS_REVIEW_REQUIRED_REASON });
  });
});
