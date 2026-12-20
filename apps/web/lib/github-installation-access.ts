import { AppError, ErrorCode } from '@/lib/errors';

/**
 * Why GitHub refused to mint an installation token, as far as its own answer
 * tells.
 *
 * - `credential_refused` (403 on a mint, 401 or 403 on a read with an
 *   installation token): GitHub no longer accepts the connection.
 * - `installation_gone` (404): the installation was removed.
 * - `app_permission_missing` (422): the App itself does not declare a
 *   permission the token asked for, so no installation can be given it. Ours to
 *   fix in the App's settings; nothing the reader can do.
 * - `installation_permission_pending` (422): the App declares the permission
 *   but this installation has not accepted it yet. The reader approves it.
 * - `permission_not_granted` (422): the permission was refused and the cause
 *   could not be read from the App or the installation.
 * - `repository_not_accessible` (422): the installation cannot reach the repository.
 * - `refused` (422 whose wording is neither): GitHub refused the scope and said no more.
 */
export type GitHubInstallationRefusalKind =
  | 'credential_refused'
  | 'installation_gone'
  | 'app_permission_missing'
  | 'installation_permission_pending'
  | 'permission_not_granted'
  | 'repository_not_accessible'
  | 'refused';

/** GitHub's own explanation of a refusal: its `message` and `documentation_url`, never headers or tokens. */
export interface GitHubInstallationRefusalDetail {
  message: string | null;
  documentationUrl: string | null;
}

/** Who lacks a permission a refused token asked for: the App, or only this installation. */
export type GitHubPermissionGap = 'app' | 'installation';

const DETAIL_MAX_LENGTH = 300;
const PERMISSION_WORDING = /permission/i;
const ACCESS_WORDING = /not accessible|not found|does not exist|repositor/i;

/**
 * GitHub refused to mint or use an installation token.
 *
 * 403 means the credential is no longer accepted, as does a 401 answered to
 * an installation token. 404 means the installation is gone. A scoped mint answered 422 means the installation
 * cannot give the token the scope asked for. None of these are a transient
 * outage, and the message carries only the status, never the token.
 */
export class GitHubInstallationAccessError extends Error {
  readonly status: number;
  readonly kind: GitHubInstallationRefusalKind;
  readonly detail: GitHubInstallationRefusalDetail;

  constructor(
    status: number,
    action: 'token' | 'repositories',
    detail: Partial<GitHubInstallationRefusalDetail> & {
      permissionGap?: GitHubPermissionGap | null;
    } = {},
  ) {
    super(
      action === 'token'
        ? `Failed to get installation token: ${status}`
        : `Failed to list GitHub repositories: ${status}`,
    );
    this.name = 'GitHubInstallationAccessError';
    this.status = status;
    this.detail = {
      message: capDetail(detail.message),
      documentationUrl: capDetail(detail.documentationUrl),
    };
    this.kind = classifyGitHubInstallationRefusal(
      status,
      this.detail.message,
      detail.permissionGap ?? null,
    );
  }
}

function capDetail(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, DETAIL_MAX_LENGTH) : null;
}

export function classifyGitHubInstallationRefusal(
  status: number,
  message: string | null,
  permissionGap: GitHubPermissionGap | null = null,
): GitHubInstallationRefusalKind {
  if (status === 404) return 'installation_gone';
  if (status !== 422) return 'credential_refused';
  if (message && PERMISSION_WORDING.test(message)) {
    if (permissionGap === 'app') return 'app_permission_missing';
    if (permissionGap === 'installation') return 'installation_permission_pending';
    return 'permission_not_granted';
  }
  if (message && ACCESS_WORDING.test(message)) return 'repository_not_accessible';
  return 'refused';
}

export function gitHubInstallationAccessDenied(status: number): boolean {
  return status === 401 || status === 403 || status === 404;
}

/**
 * Whether a refused mint is a statement about this installation rather than an
 * outage. A 422 is one only when it is not GitHub saying the endpoint was
 * hit too often. A 401 is never one: the mint is signed with the App's own
 * JWT, so a 401 rejects that signature, which reconnecting cannot change, and
 * the mint answers it as a temporary failure.
 */
export function gitHubInstallationTokenRefused(
  status: number,
  detailMessage: string | null,
): boolean {
  if (status === 403 || status === 404) return true;
  return status === 422 && !/spam|rate limit/i.test(detailMessage ?? '');
}

export const GITHUB_RECONNECT_REQUIRED_REASON = 'github_reconnect_required';
/** The installation has to be given access on GitHub; reconnecting alone does not change it. */
export const GITHUB_ACCESS_REVIEW_REQUIRED_REASON = 'github_access_review_required';
/** The App lacks a permission, so no reader action helps; the message says so and offers none. */
export const GITHUB_APP_ACCESS_UNAVAILABLE_REASON = 'github_app_access_unavailable';
/** The App declares the permission and the installation has an update waiting for the reader to approve. */
export const GITHUB_ACCESS_APPROVAL_REQUIRED_REASON = 'github_access_approval_required';
export const GITHUB_APP_INSTALLATIONS_SETTINGS_URL = 'https://github.com/settings/installations';

const GITHUB_ACCESS_REFUSAL_STATUS = 422;

export interface GitHubAccessRefusal {
  message: string;
  reason:
    | typeof GITHUB_RECONNECT_REQUIRED_REASON
    | typeof GITHUB_ACCESS_REVIEW_REQUIRED_REASON
    | typeof GITHUB_ACCESS_APPROVAL_REQUIRED_REASON
    | typeof GITHUB_APP_ACCESS_UNAVAILABLE_REASON;
}

/** A refusal about a missing permission, whichever side lacks it, as opposed to a refused connection. */
export function isGitHubPermissionGap(kind: GitHubInstallationRefusalKind): boolean {
  return (
    kind === 'app_permission_missing' ||
    kind === 'installation_permission_pending' ||
    kind === 'permission_not_granted'
  );
}

/**
 * The one-line reader message and the action it points to for a refused
 * installation token. `repository` is the bare repository name; `access` is
 * whether the act reads or changes it.
 */
export function describeGitHubInstallationRefusal(
  error: GitHubInstallationAccessError,
  repository: string,
  access: 'read' | 'write',
): GitHubAccessRefusal {
  if (error.kind === 'credential_refused') {
    return {
      message: `GitHub no longer accepts AGI's connection for ${repository}. Reconnect GitHub to continue.`,
      reason: GITHUB_RECONNECT_REQUIRED_REASON,
    };
  }
  if (error.kind === 'installation_gone') {
    return {
      message: `The AGI app is no longer installed on GitHub for ${repository}. Reconnect GitHub to continue.`,
      reason: GITHUB_RECONNECT_REQUIRED_REASON,
    };
  }
  if (error.kind === 'app_permission_missing') {
    return {
      message:
        access === 'write'
          ? "AGI Code can't push or open pull requests right now. Public repositories can still be read."
          : "AGI Code can't open private repositories right now. Public repositories work.",
      reason: GITHUB_APP_ACCESS_UNAVAILABLE_REASON,
    };
  }
  if (error.kind === 'installation_permission_pending') {
    return {
      message: `Approve AGI's updated access on GitHub to let it ${access === 'write' ? 'change' : 'read'} ${repository}.`,
      reason: GITHUB_ACCESS_APPROVAL_REQUIRED_REASON,
    };
  }
  return {
    message: `GitHub has not given AGI access to ${access === 'write' ? 'change' : 'read'} ${repository}. Review the AGI app's access on GitHub.`,
    reason: GITHUB_ACCESS_REVIEW_REQUIRED_REASON,
  };
}

/** The reader-facing 422 an API route answers with, typed by `details.reason` for the client to act on. */
export function githubAccessRefusalError(refusal: GitHubAccessRefusal): AppError {
  return new AppError(ErrorCode.VALIDATION_ERROR, refusal.message, GITHUB_ACCESS_REFUSAL_STATUS, {
    reason: refusal.reason,
  }).asUserSafe();
}
