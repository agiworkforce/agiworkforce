import 'server-only';

import { GITHUB_INSTALL_APP_LINK_RETURN_URL } from '@agiworkforce/cloud-contracts';
import { generatePkcePair, hashOAuthState } from '@/lib/connectors/pkce';
import { decryptConnectorToken, encryptConnectorToken } from '@/lib/custom-connector-crypto';
import {
  exchangeGitHubOAuthCode,
  findGitHubInstallationForUser,
  generateGitHubInstallState,
  holdsInstallationAuthority,
  type GitHubInstallationAccount,
  type GitHubInstallationAuthority,
  type VerifiedGitHubInstallation,
} from '@/lib/github-app';
import { getNeonDb } from '@/lib/server/neon-db';

const APP_INSTALL_TTL_MINUTES = 10;

export const GITHUB_INSTALL_STATE_COOKIE = 'github_install_state';
export const GITHUB_OAUTH_STATE_COOKIE = 'github_oauth_state';
export const GITHUB_PENDING_INSTALLATION_COOKIE = 'github_pending_installation_id';
export const GITHUB_STATE_COOKIE_MAX_AGE_SECONDS = 600;

const VERIFIER_PURPOSE = 'oauth-code-verifier';

export interface AppInstallAuthorization {
  oauthState: string;
  codeChallenge: string;
}

export async function startAppInstall(userId: string): Promise<string> {
  const state = generateGitHubInstallState();
  const db = getNeonDb();
  await db.query(
    `delete from public.github_install_authorizations
      where user_id = $1
        and (expires_at < now() or consumed_at is not null)`,
    [userId],
  );
  await db.query(
    `insert into public.github_install_authorizations (user_id, install_state_hash, expires_at)
     values ($1, $2, now() + make_interval(mins => $3))`,
    [userId, hashOAuthState(state), APP_INSTALL_TTL_MINUTES],
  );
  return state;
}

export async function recordAppInstallation(
  installState: string,
  installationId: number,
): Promise<AppInstallAuthorization | null> {
  const oauthState = generateGitHubInstallState();
  const pkce = generatePkcePair();
  const rows = await getNeonDb().query<{ user_id: string }>(
    `update public.github_install_authorizations
        set installation_id = $2,
            oauth_state_hash = $3,
            code_verifier_enc = $4
      where install_state_hash = $1
        and installation_id is null
        and consumed_at is null
        and expires_at > now()
      returning user_id`,
    [
      hashOAuthState(installState),
      installationId,
      hashOAuthState(oauthState),
      encryptConnectorToken(pkce.verifier, VERIFIER_PURPOSE),
    ],
  );
  return rows.length > 0 ? { oauthState, codeChallenge: pkce.challenge } : null;
}

export async function appInstallOwner(oauthState: string): Promise<string | null> {
  const rows = await getNeonDb().query<{ user_id: string }>(
    `select user_id
       from public.github_install_authorizations
      where oauth_state_hash = $1
        and consumed_at is null
        and expires_at > now()
      limit 1`,
    [hashOAuthState(oauthState)],
  );
  return rows[0]?.user_id ?? null;
}

export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return '***';
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

export async function appInstallRequester(installState: string): Promise<string | null> {
  const db = getNeonDb();
  const rows = await db.query<{ user_id: string }>(
    `select user_id
       from public.github_install_authorizations
      where install_state_hash = $1
        and installation_id is null
        and consumed_at is null
        and expires_at > now()
      limit 1`,
    [hashOAuthState(installState)],
  );
  const userId = rows[0]?.user_id;
  if (!userId) return null;
  const profiles = await db.query<{ email: string | null }>(
    'select email from public.profiles where id = $1 limit 1',
    [userId],
  );
  const email = profiles[0]?.email;
  return email ? maskEmail(email) : 'an AGI account';
}

export type AppInstallVerification = 'verified' | 'ownership_failed' | 'invalid_state';

/**
 * Proves the app install for the signed-in user who started it, with the code
 * GitHub handed back to that user's own app. The exchange runs only for the
 * row's own user: the authorization callback is reachable by anyone a link is
 * sent to, so a code arriving there proves nothing about who started the row.
 * Until this proof is recorded, nothing about the installation is shown: an
 * installation id from the setup URL alone is attacker-chosen.
 */
export async function verifyAppInstall(
  userId: string,
  oauthState: string,
  code: string,
  redirectUri: string,
): Promise<AppInstallVerification> {
  const db = getNeonDb();
  const rows = await db.query<{
    installation_id: string | number;
    code_verifier_enc: string | null;
    verified_at: string | Date | null;
  }>(
    `select installation_id, code_verifier_enc, verified_at
       from public.github_install_authorizations
      where oauth_state_hash = $1
        and user_id = $2
        and installation_id is not null
        and code_verifier_enc is not null
        and consumed_at is null
        and expires_at > now()
      limit 1`,
    [hashOAuthState(oauthState), userId],
  );
  const row = rows[0];
  if (row?.verified_at) return 'verified';
  const installationId = Number(row?.installation_id);
  if (!row?.code_verifier_enc || !Number.isSafeInteger(installationId) || installationId <= 0) {
    return 'invalid_state';
  }
  let codeVerifier: string;
  try {
    codeVerifier = decryptConnectorToken(row.code_verifier_enc, VERIFIER_PURPOSE);
  } catch {
    return 'invalid_state';
  }

  const userAccessToken = await exchangeGitHubOAuthCode(code, redirectUri, codeVerifier);
  const verified = await findGitHubInstallationForUser(userAccessToken, installationId);
  if (!verified) return 'ownership_failed';

  const updated = await db.query<{ id: string }>(
    `update public.github_install_authorizations
        set verified_account_login = $3,
            verified_account_type = $4,
            verified_repositories = $5,
            verified_writable_repositories = $6,
            verified_installation_authority = $7,
            verified_github_user_id = $9,
            verified_github_login = $10,
            verified_at = now()
      where oauth_state_hash = $1
        and user_id = $2
        and installation_id = $8
        and verified_at is null
        and consumed_at is null
        and expires_at > now()
      returning id`,
    [
      hashOAuthState(oauthState),
      userId,
      verified.accountLogin,
      verified.accountType,
      verified.verifiedRepositories,
      verified.writableRepositories,
      verified.installationAuthority,
      installationId,
      verified.linkedUser?.id ?? null,
      verified.linkedUser?.login ?? null,
    ],
  );
  return updated.length > 0 ? 'verified' : 'invalid_state';
}

interface VerifiedSnapshotRow {
  installation_id: string | number;
  verified_account_login: string | null;
  verified_account_type: string | null;
  verified_repositories: string[] | null;
  verified_writable_repositories: string[] | null;
  verified_installation_authority: string | null;
  verified_github_user_id: string | number | null;
  verified_github_login: string | null;
  verified_at: string | Date | null;
}

function verifiedSnapshot(row: VerifiedSnapshotRow | undefined): VerifiedGitHubInstallation | null {
  const installationId = Number(row?.installation_id);
  if (
    !row?.verified_at ||
    !Number.isSafeInteger(installationId) ||
    installationId <= 0 ||
    !row.verified_account_login ||
    (row.verified_account_type !== 'User' && row.verified_account_type !== 'Organization') ||
    !row.verified_repositories ||
    !row.verified_writable_repositories
  ) {
    return null;
  }
  return {
    installationId,
    accountLogin: row.verified_account_login,
    accountType: row.verified_account_type,
    verifiedRepositories: row.verified_repositories,
    writableRepositories: row.verified_writable_repositories,
    installationAuthority: holdsInstallationAuthority(row.verified_installation_authority)
      ? (row.verified_installation_authority as GitHubInstallationAuthority)
      : 'none',
    linkedUser:
      row.verified_github_user_id && row.verified_github_login
        ? { id: Number(row.verified_github_user_id), login: row.verified_github_login }
        : null,
  };
}

const SNAPSHOT_COLUMNS = `installation_id,
       verified_account_login,
       verified_account_type,
       verified_repositories,
       verified_writable_repositories,
       verified_installation_authority,
       verified_github_user_id,
       verified_github_login,
       verified_at`;

/** The installation's account, only once GitHub has proved this user can reach it. */
export async function pendingAppInstallation(
  userId: string,
  oauthState: string,
): Promise<GitHubInstallationAccount | null> {
  const rows = await getNeonDb().query<VerifiedSnapshotRow>(
    `select ${SNAPSHOT_COLUMNS}
       from public.github_install_authorizations
      where oauth_state_hash = $1
        and user_id = $2
        and verified_at is not null
        and consumed_at is null
        and expires_at > now()
      limit 1`,
    [hashOAuthState(oauthState), userId],
  );
  const snapshot = verifiedSnapshot(rows[0]);
  return snapshot
    ? { accountLogin: snapshot.accountLogin, accountType: snapshot.accountType }
    : null;
}

export interface ConsumedAppInstall {
  /** Null when GitHub never proved this user can reach the installation. */
  verified: VerifiedGitHubInstallation | null;
}

/** Spends the starter's open row once, returning the proof recorded on it, if any. */
export async function consumeAppInstall(
  userId: string,
  oauthState: string,
): Promise<ConsumedAppInstall | null> {
  const rows = await getNeonDb().query<VerifiedSnapshotRow>(
    `update public.github_install_authorizations
        set consumed_at = now()
      where oauth_state_hash = $1
        and user_id = $2
        and installation_id is not null
        and consumed_at is null
        and expires_at > now()
      returning ${SNAPSHOT_COLUMNS}`,
    [hashOAuthState(oauthState), userId],
  );
  if (rows.length === 0) return null;
  return { verified: verifiedSnapshot(rows[0]) };
}

export function appInstallReturnUrl(params: Readonly<Record<string, string | null>>): URL {
  const target = new URL(GITHUB_INSTALL_APP_LINK_RETURN_URL);
  for (const [key, value] of Object.entries(params)) {
    if (value) target.searchParams.set(key, value);
  }
  return target;
}

/**
 * Binds a proved installation to this user. A row another user already proved
 * is kept, except that a link with installation authority displaces one
 * without it, so someone who can merely see one repository cannot hold an
 * organization's installation against its owner. A row that changes hands
 * starts with automatic review off: that consent belonged to the previous user.
 */
export async function linkVerifiedGitHubInstallation(
  userId: string,
  installation: VerifiedGitHubInstallation,
): Promise<boolean> {
  const rows = await getNeonDb().query<{ id: string }>(
    `insert into github_installations (
       user_id,
       installation_id,
       account_login,
       account_type,
       verified_repositories,
       writable_repositories,
       installation_authority,
       linked_github_user_id,
       linked_github_login,
       ownership_verified_at
     )
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
     on conflict (installation_id)
     do update set
       user_id = excluded.user_id,
       account_login = excluded.account_login,
       account_type = excluded.account_type,
       verified_repositories = excluded.verified_repositories,
       writable_repositories = excluded.writable_repositories,
       installation_authority = excluded.installation_authority,
       linked_github_user_id = excluded.linked_github_user_id,
       linked_github_login = excluded.linked_github_login,
       pr_review_enabled = case
         when github_installations.user_id = excluded.user_id
           then github_installations.pr_review_enabled
         else false
       end,
       ownership_verified_at = now(),
       access_token_enc = null,
       access_token_expires_at = null
     where github_installations.ownership_verified_at is null
        or github_installations.user_id = excluded.user_id
        or (
          excluded.installation_authority in ('account_owner', 'org_admin')
          and coalesce(github_installations.installation_authority, 'none')
            not in ('account_owner', 'org_admin')
        )
     returning id`,
    [
      userId,
      installation.installationId,
      installation.accountLogin,
      installation.accountType,
      installation.verifiedRepositories,
      installation.writableRepositories,
      installation.installationAuthority,
      installation.linkedUser?.id ?? null,
      installation.linkedUser?.login ?? null,
    ],
  );
  return rows.length > 0;
}
