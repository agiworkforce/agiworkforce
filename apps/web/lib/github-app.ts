import 'server-only';
import { createHmac, timingSafeEqual, randomBytes, createSign } from 'crypto';
import { z } from 'zod';
import { loadKeyRing, openEnvelope, sealEnvelope, type KeyRing } from '@/lib/crypto/envelope';
import { getNeonDb } from '@/lib/server/neon-db';
import { createError, type AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { withRetryAfter } from '@/lib/service-unavailable-retry';
import {
  GITHUB_RECONNECT_REQUIRED_REASON,
  GitHubInstallationAccessError,
  describeGitHubInstallationRefusal,
  gitHubInstallationAccessDenied,
  gitHubInstallationTokenRefused,
  type GitHubAccessRefusal,
  type GitHubPermissionGap,
} from './github-installation-access';
import { collectGitHubRestPages, findInGitHubRestPages } from './github-rest-pagination';

const SAFE_PATH_SEGMENT = /^[a-zA-Z0-9._-]+$/;

function validateGitHubPathSegment(value: string, label: string): string {
  if (!SAFE_PATH_SEGMENT.test(value)) {
    throw new Error(`Invalid ${label}: contains disallowed characters`);
  }
  return value;
}

function buildGitHubApiUrl(path: string): string {
  const url = new URL(path, 'https://api.github.com');
  if (url.origin !== 'https://api.github.com') {
    throw new Error('SSRF blocked: URL does not target api.github.com');
  }
  return url.toString();
}

const GITHUB_APP_ID = process.env['GITHUB_APP_ID'];
const GITHUB_APP_PRIVATE_KEY_BASE64 = process.env['GITHUB_APP_PRIVATE_KEY_BASE64'];
const GITHUB_WEBHOOK_SECRET = process.env['GITHUB_WEBHOOK_SECRET'];
const GITHUB_TOKEN_ENCRYPTION_KEY = process.env['GITHUB_TOKEN_ENCRYPTION_KEY'];
const GITHUB_APP_SLUG = process.env['GITHUB_APP_SLUG'];
const GITHUB_APP_CLIENT_ID = process.env['GITHUB_APP_CLIENT_ID'];
const GITHUB_APP_CLIENT_SECRET = process.env['GITHUB_APP_CLIENT_SECRET'];

const GITHUB_API_VERSION = '2022-11-28';
const GITHUB_REQUEST_TIMEOUT_MS = 10_000;
const GITHUB_INSTALLATIONS_PER_PAGE = 100;
const MAX_GITHUB_INSTALLATION_PAGES = 100;
const GITHUB_REPOSITORIES_PER_PAGE = 100;
const MAX_GITHUB_VERIFIED_REPOSITORY_PAGES = 50;
const MAX_VERIFIED_REPOSITORIES = 5000;

const gitHubOAuthTokenResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().min(1),
});

const gitHubInstallationTokenResponseSchema = z.object({
  token: z.string().min(1),
  expires_at: z.string().datetime({ offset: true }),
});

const gitHubUserInstallationSchema = z.object({
  id: z.number().int().positive().safe(),
  account: z.object({
    id: z.number().int().positive().safe().optional(),
    login: z.string().min(1).max(255),
    type: z.enum(['User', 'Organization']),
  }),
});

const gitHubAuthenticatedUserSchema = z.object({
  id: z.number().int().positive().safe(),
  login: z.string().min(1).max(255),
});
export type GitHubLinkedUser = z.infer<typeof gitHubAuthenticatedUserSchema>;

const gitHubOrganizationMembershipSchema = z.object({
  state: z.string(),
  role: z.string(),
});
type GitHubUserInstallation = z.infer<typeof gitHubUserInstallationSchema>;

const gitHubUserInstallationsResponseSchema = z.object({
  total_count: z.number().int().nonnegative(),
  installations: z.array(gitHubUserInstallationSchema),
});

const gitHubUserInstallationRepositoriesResponseSchema = z.object({
  total_count: z.number().int().nonnegative(),
  repositories: z.array(
    z.object({
      full_name: z.string().min(1).max(512),
      permissions: z
        .object({
          admin: z.boolean().optional(),
          maintain: z.boolean().optional(),
          push: z.boolean().optional(),
        })
        .optional(),
    }),
  ),
});

export interface VerifiedGitHubInstallation {
  installationId: number;
  accountLogin: string;
  accountType: 'User' | 'Organization';
  /**
   * The `owner/name` repositories the OAuth'd account itself can reach through
   * this installation, lowercased. `GET /user/installations` lists an
   * installation to anyone who can see ONE of its repositories, so this set,
   * not the installation, is the caller's authorization.
   */
  verifiedRepositories: string[];
  /**
   * The subset of {@link verifiedRepositories} the account can push to, from the
   * `permissions` GitHub returns per repository. An installation token with
   * write scope acts with the App's rights, not the account's, so visibility
   * alone must never be enough to mint one.
   */
  writableRepositories: string[];
  /**
   * Whether the OAuth'd account may act for the whole installation, which is
   * what uninstalling it does. Seeing a repository under it is not enough.
   */
  installationAuthority: GitHubInstallationAuthority;
  /**
   * The GitHub account that authorized the link, asked about again before each
   * use of a repository. Null only on an install started before it was recorded.
   */
  linkedUser: GitHubLinkedUser | null;
}

/**
 * `account_owner`: the installation is on this user's own account.
 * `org_admin`: GitHub reports this user as an active admin of the organization.
 * `none`: anything else, including any lookup that failed. A stored null is a
 * link made before authority was recorded and means `none`.
 */
export const GITHUB_INSTALLATION_AUTHORITIES = ['account_owner', 'org_admin', 'none'] as const;
export type GitHubInstallationAuthority = (typeof GITHUB_INSTALLATION_AUTHORITIES)[number];

export function holdsInstallationAuthority(value: unknown): boolean {
  return value === 'account_owner' || value === 'org_admin';
}

export interface InstallationAuthorityRow extends Record<string, unknown> {
  account_login: string;
  ownership_verified: boolean;
  installation_authority: string | null;
}

/**
 * Uninstalling acts for the whole GitHub account, so only a proved link whose
 * user owns that account or administers that organization may do it. Every
 * other link is removed from AGI alone, which is safe: a token is minted only
 * for a proved row, so an unlinked installation is unreachable from AGI.
 */
export function mayUninstallGitHubApp(row: InstallationAuthorityRow): boolean {
  return row.ownership_verified === true && holdsInstallationAuthority(row.installation_authority);
}

export const GITHUB_UNLINKED_NOTICE =
  'GitHub is disconnected from AGI. The GitHub App stays installed on that account until an owner or admin removes it on GitHub.';

export function isGitHubAppConfigured(): boolean {
  return Boolean(GITHUB_APP_ID && GITHUB_APP_PRIVATE_KEY_BASE64);
}

/**
 * Whether this deployment can prove that a browser-supplied installation id
 * belongs to the signed-in AGI user.
 *
 * GitHub explicitly warns that a setup URL's `installation_id` can be spoofed
 * and requires a GitHub App user access token to verify the association.
 * Linking is therefore advertised only when both the installation credentials
 * and the separate user-authorization credentials are complete.
 *
 * @see https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-setup-url
 */
export function missingGitHubInstallationLinkingVars(): string[] {
  return Object.entries({
    GITHUB_APP_ID,
    GITHUB_APP_PRIVATE_KEY_BASE64,
    GITHUB_APP_SLUG,
    GITHUB_APP_CLIENT_ID,
    GITHUB_APP_CLIENT_SECRET,
  })
    .filter(([, value]) => !value)
    .map(([name]) => name);
}

let linkingUnavailableLogged = false;

export function isGitHubInstallationLinkingAvailable(): boolean {
  const missing = missingGitHubInstallationLinkingVars();
  if (missing.length === 0) return true;
  if (!linkingUnavailableLogged) {
    linkingUnavailableLogged = true;
    console.warn(
      `[github-app] GitHub connector linking is disabled: missing ${missing.join(', ')}. ` +
        'The /api/connectors route answers 501 until every one of these is set.',
    );
  }
  return false;
}

export function getGitHubAppInstallUrl(): string | null {
  return GITHUB_APP_SLUG
    ? `https://github.com/apps/${encodeURIComponent(GITHUB_APP_SLUG)}/installations/new`
    : null;
}

export function getGitHubUserAuthorizationUrl(
  state: string,
  redirectUri: string,
  codeChallenge?: string,
): string {
  if (!isGitHubInstallationLinkingAvailable() || !GITHUB_APP_CLIENT_ID) {
    throw new Error('GitHub App user authorization is not configured');
  }
  if (!/^[a-f0-9]{64}$/i.test(state)) {
    throw new Error('Invalid GitHub OAuth state');
  }

  const callbackUrl = new URL(redirectUri);
  if (
    callbackUrl.protocol !== 'https:' &&
    !(process.env.NODE_ENV !== 'production' && callbackUrl.protocol === 'http:')
  ) {
    throw new Error('GitHub OAuth callback must use HTTPS');
  }

  const authorizeUrl = new URL('https://github.com/login/oauth/authorize');
  authorizeUrl.searchParams.set('client_id', GITHUB_APP_CLIENT_ID);
  authorizeUrl.searchParams.set('redirect_uri', callbackUrl.toString());
  authorizeUrl.searchParams.set('state', state);
  if (codeChallenge) {
    authorizeUrl.searchParams.set('code_challenge', codeChallenge);
    authorizeUrl.searchParams.set('code_challenge_method', 'S256');
  }
  return authorizeUrl.toString();
}

export async function exchangeGitHubOAuthCode(
  code: string,
  redirectUri: string,
  codeVerifier?: string,
): Promise<string> {
  if (
    !isGitHubInstallationLinkingAvailable() ||
    !GITHUB_APP_CLIENT_ID ||
    !GITHUB_APP_CLIENT_SECRET
  ) {
    throw new Error('GitHub App user authorization is not configured');
  }
  if (!code || code.length > 512) {
    throw new Error('Invalid GitHub OAuth code');
  }

  const response = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: GITHUB_APP_CLIENT_ID,
      client_secret: GITHUB_APP_CLIENT_SECRET,
      code,
      redirect_uri: redirectUri,
      ...(codeVerifier ? { code_verifier: codeVerifier } : {}),
    }),
    signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`GitHub OAuth code exchange failed: ${response.status}`);
  }

  const parsed = gitHubOAuthTokenResponseSchema.safeParse(await response.json());
  if (!parsed.success || parsed.data.token_type.toLowerCase() !== 'bearer') {
    throw new Error('GitHub OAuth code exchange returned an invalid response');
  }
  return parsed.data.access_token;
}

export async function findGitHubInstallationForUser(
  userAccessToken: string,
  targetInstallationId: number,
): Promise<VerifiedGitHubInstallation | null> {
  if (!userAccessToken) throw new Error('GitHub user access token is required');
  if (!Number.isSafeInteger(targetInstallationId) || targetInstallationId <= 0) {
    throw new Error('Invalid GitHub installation id');
  }

  const match = await findInGitHubRestPages<GitHubUserInstallation>({
    perPage: GITHUB_INSTALLATIONS_PER_PAGE,
    maxPages: MAX_GITHUB_INSTALLATION_PAGES,
    matches: (installation) => installation.id === targetInstallationId,
    loadPage: async (page) => {
      const response = await fetch(
        buildGitHubApiUrl(
          `/user/installations?per_page=${GITHUB_INSTALLATIONS_PER_PAGE}&page=${page}`,
        ),
        {
          headers: {
            Authorization: `Bearer ${userAccessToken}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': GITHUB_API_VERSION,
          },
          signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
        },
      );
      if (!response.ok) {
        throw new Error(`Failed to verify GitHub installation ownership: ${response.status}`);
      }

      const parsed = gitHubUserInstallationsResponseSchema.safeParse(await response.json());
      if (!parsed.success) {
        throw new Error('GitHub installation ownership response was invalid');
      }
      return {
        items: parsed.data.installations,
        totalCount: parsed.data.total_count,
        linkHeader: response.headers.get('link'),
      };
    },
  });

  if (!match) return null;

  const reachable = await listUserAccessibleInstallationRepositories(userAccessToken, match.id);
  const linkedUser = await readAuthenticatedUser(userAccessToken);
  return {
    installationId: match.id,
    accountLogin: match.account.login,
    accountType: match.account.type,
    verifiedRepositories: reachable.verified,
    writableRepositories: reachable.writable,
    installationAuthority: await resolveInstallationAuthority(userAccessToken, match, linkedUser),
    linkedUser,
  };
}

async function readAuthenticatedUser(userAccessToken: string): Promise<GitHubLinkedUser> {
  const response = await readWithUserToken(userAccessToken, '/user');
  const parsed = response.ok
    ? gitHubAuthenticatedUserSchema.safeParse(await response.json())
    : null;
  if (!parsed?.success) {
    throw new Error(
      `Failed to read the GitHub account that authorized the link: ${response.status}`,
    );
  }
  return parsed.data;
}

async function readWithUserToken(userAccessToken: string, path: string): Promise<Response> {
  return fetch(buildGitHubApiUrl(path), {
    headers: {
      Authorization: `Bearer ${userAccessToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': GITHUB_API_VERSION,
    },
    signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
  });
}

/**
 * Who the OAuth'd account is to the installation's account. A user account's
 * installation belongs to that user alone. For an organization the answer is
 * `GET /user/memberships/orgs/{org}`, which a GitHub App user token can call
 * only when the App holds the organization "Members" read permission; without
 * it GitHub refuses, and the answer is `none`, so such a link can be removed
 * from AGI but never uninstalls the App.
 *
 * @see https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps
 */
async function resolveInstallationAuthority(
  userAccessToken: string,
  installation: GitHubUserInstallation,
  linkedUser: GitHubLinkedUser,
): Promise<GitHubInstallationAuthority> {
  if (installation.account.type === 'User') {
    return linkedUser.id === installation.account.id ? 'account_owner' : 'none';
  }
  try {
    const org = validateGitHubPathSegment(installation.account.login, 'organization');
    const response = await readWithUserToken(
      userAccessToken,
      `/user/memberships/orgs/${encodeURIComponent(org)}`,
    );
    if (!response.ok) return 'none';
    const parsed = gitHubOrganizationMembershipSchema.safeParse(await response.json());
    return parsed.success && parsed.data.state === 'active' && parsed.data.role === 'admin'
      ? 'org_admin'
      : 'none';
  } catch {
    return 'none';
  }
}

/**
 * The repositories the OAuth'd account can reach through one installation.
 *
 * This is the narrowing `/user/installations` does not do: that endpoint lists
 * an installation to anyone who can see a single repository under it, while the
 * installation credential the link grants covers every repository the
 * installation covers. Truncation is an error rather than a shorter set,
 * because a silently short list would be written as the caller's proved
 * authorization and quietly lock them out of their own repositories.
 */
async function listUserAccessibleInstallationRepositories(
  userAccessToken: string,
  installationId: number,
): Promise<{ verified: string[]; writable: string[] }> {
  const collected = await collectGitHubRestPages({
    perPage: GITHUB_REPOSITORIES_PER_PAGE,
    maxPages: MAX_GITHUB_VERIFIED_REPOSITORY_PAGES,
    maxItems: MAX_VERIFIED_REPOSITORIES,
    loadPage: async (page) => {
      const response = await fetch(
        buildGitHubApiUrl(
          `/user/installations/${encodeURIComponent(String(installationId))}/repositories` +
            `?per_page=${GITHUB_REPOSITORIES_PER_PAGE}&page=${page}`,
        ),
        {
          headers: {
            Authorization: `Bearer ${userAccessToken}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': GITHUB_API_VERSION,
          },
          signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
        },
      );
      if (!response.ok) {
        throw new Error(
          `Failed to read your repositories for this installation: ${response.status}`,
        );
      }
      const parsed = gitHubUserInstallationRepositoriesResponseSchema.safeParse(
        await response.json(),
      );
      if (!parsed.success) {
        throw new Error('GitHub accessible-repository response was invalid');
      }
      return {
        items: parsed.data.repositories,
        totalCount: parsed.data.total_count,
        linkHeader: response.headers.get('link'),
      };
    },
  });

  if (collected.truncated) {
    throw new Error(
      `This account reaches more than ${MAX_VERIFIED_REPOSITORIES} repositories through that installation`,
    );
  }
  const verified = new Set<string>();
  const writable = new Set<string>();
  for (const repository of collected.items) {
    const fullName = repository.full_name.toLowerCase();
    verified.add(fullName);
    const permissions = repository.permissions;
    if (permissions?.admin || permissions?.maintain || permissions?.push) writable.add(fullName);
  }
  return { verified: [...verified], writable: [...writable] };
}

export function verifyGitHubWebhookSignature(
  payload: string,
  signature: string,
  secret: string,
): boolean {
  if (!signature.startsWith('sha256=')) return false;
  const expected = createHmac('sha256', secret).update(payload).digest('hex');
  const expectedBuffer = Buffer.from(`sha256=${expected}`, 'utf8');
  const signatureBuffer = Buffer.from(signature, 'utf8');
  if (expectedBuffer.length !== signatureBuffer.length) return false;
  return timingSafeEqual(expectedBuffer, signatureBuffer);
}

export async function getGitHubAppJwt(): Promise<string> {
  if (!GITHUB_APP_ID || !GITHUB_APP_PRIVATE_KEY_BASE64) {
    throw new Error('GitHub App credentials not configured');
  }

  const privateKey = Buffer.from(GITHUB_APP_PRIVATE_KEY_BASE64, 'base64').toString('utf8');
  const now = Math.floor(Date.now() / 1000);

  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: GITHUB_APP_ID,
      iat: now - 60,
      exp: now + 600,
    }),
  ).toString('base64url');

  const signingInput = `${header}.${payload}`;
  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = signer.sign(privateKey, 'base64url');

  return `${signingInput}.${signature}`;
}

export interface GitHubInstallationAccount {
  accountLogin: string;
  accountType: 'User' | 'Organization';
}

export type GitHubInstallationDeletion =
  | { status: 'deleted' }
  | { status: 'already-absent' }
  | { status: 'unavailable'; reason: string }
  | { status: 'failed'; reason: string };

/**
 * Uninstalls the GitHub App itself, which is the only act that stops GitHub
 * sending us webhooks and stops us minting installation tokens. Deleting our
 * own row leaves the app installed on the account, so the grant survives a
 * disconnect the user believes they completed.
 *
 * A 404 means GitHub has already forgotten the installation, which is the
 * caller's desired end state, so it is reported as absent rather than failed.
 * Every other outcome is a failure the caller must surface: an installation
 * this product can no longer see but GitHub still honours is worse than a
 * disconnect that visibly did not finish.
 */
export async function deleteGitHubAppInstallation(
  installationId: number,
): Promise<GitHubInstallationDeletion> {
  if (!Number.isSafeInteger(installationId) || installationId <= 0) {
    return { status: 'failed', reason: 'Invalid GitHub installation id' };
  }
  if (!isGitHubAppConfigured()) {
    return { status: 'unavailable', reason: 'GitHub App credentials are not configured' };
  }

  let response: Response;
  try {
    const jwt = await getGitHubAppJwt();
    response = await fetch(
      buildGitHubApiUrl(`/app/installations/${encodeURIComponent(String(installationId))}`),
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${jwt}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': GITHUB_API_VERSION,
        },
        signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
      },
    );
  } catch (error) {
    return {
      status: 'failed',
      reason: `GitHub was unreachable: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  if (response.status === 404) return { status: 'already-absent' };
  if (response.ok) return { status: 'deleted' };
  return { status: 'failed', reason: `GitHub returned ${response.status}` };
}

let _devFallbackRing: KeyRing | null = null;

const HEX_64_RE = /^[0-9a-fA-F]{64}$/;

function getKeyRing(): KeyRing {
  const keyHex = GITHUB_TOKEN_ENCRYPTION_KEY;
  if (keyHex && HEX_64_RE.test(keyHex)) {
    return loadKeyRing('GITHUB_TOKEN_ENCRYPTION_KEY');
  }

  if (process.env['NODE_ENV'] === 'production') {
    throw new Error(
      'GITHUB_TOKEN_ENCRYPTION_KEY is missing or malformed (expected 64 hex characters). ' +
        'GitHub App installation tokens cannot be encrypted or decrypted without it.',
    );
  }

  if (!_devFallbackRing) {
    _devFallbackRing = { active: { id: '1', material: randomBytes(32) }, retired: [] };
  }
  return _devFallbackRing;
}

function encryptToken(token: string): string {
  return sealEnvelope(getKeyRing(), token, 'hex-triple');
}

function decryptToken(encryptedValue: string): string {
  return openEnvelope(getKeyRing(), encryptedValue, 'hex-triple').plaintext;
}

/**
 * Narrows a minted installation token to the repositories and permissions a
 * caller actually needs.
 *
 * A token minted with no scope carries every permission and every repository
 * the installation grants, for an hour. That is acceptable inside this process
 * and unacceptable anywhere the token is written down where other code can read
 * it, which is what handing one to a sandbox does.
 */
export interface GitHubTokenScope {
  /** Repository names, not `owner/name`: GitHub scopes by name within the installation account. */
  repositories: readonly string[];
  permissions: Readonly<Record<string, 'read' | 'write'>>;
}

const gitHubErrorBodySchema = z.object({
  message: z.string().optional(),
  documentation_url: z.string().optional(),
});

/** Only GitHub's `message` and `documentation_url`: nothing from the request or its headers. */
async function readGitHubErrorDetail(
  res: Response,
): Promise<{ message: string | null; documentationUrl: string | null }> {
  const parsed = gitHubErrorBodySchema.safeParse(await res.json().catch(() => null));
  return {
    message: parsed.success ? (parsed.data.message ?? null) : null,
    documentationUrl: parsed.success ? (parsed.data.documentation_url ?? null) : null,
  };
}

const gitHubPermissionsResponseSchema = z.object({
  permissions: z.record(z.string(), z.string()).optional(),
});

function permissionCovers(held: Record<string, string> | undefined, name: string, level: string) {
  const have = held?.[name];
  return have === 'write' || (have === 'read' && level === 'read');
}

/**
 * Who lacks a permission a refused scoped token asked for. The App's own
 * declared permissions and this installation's granted ones both come from
 * JWT-authenticated reads that mint no token. Null when neither can be read, so
 * a failure here never hides the refusal itself.
 */
async function readPermissionGap(
  jwt: string,
  installationId: number,
  wanted: Readonly<Record<string, 'read' | 'write'>>,
): Promise<GitHubPermissionGap | null> {
  const read = async (path: string) => {
    const res = await fetch(buildGitHubApiUrl(path), {
      headers: {
        Authorization: `Bearer ${jwt}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': GITHUB_API_VERSION,
      },
      signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const parsed = gitHubPermissionsResponseSchema.safeParse(await res.json().catch(() => null));
    return parsed.success ? (parsed.data.permissions ?? {}) : null;
  };
  try {
    const [app, installation] = await Promise.all([
      read('/app'),
      read(`/app/installations/${encodeURIComponent(String(installationId))}`),
    ]);
    const entries = Object.entries(wanted);
    if (app && entries.some(([name, level]) => !permissionCovers(app, name, level))) return 'app';
    if (
      installation &&
      entries.some(([name, level]) => !permissionCovers(installation, name, level))
    ) {
      return 'installation';
    }
    return null;
  } catch {
    return null;
  }
}

const RATE_LIMIT_WORDING = /rate limit|spam/i;
/** GitHub's documented wait when a rate-limited answer names no time. */
const GITHUB_RATE_LIMIT_DEFAULT_WAIT_SECONDS = 60;
/** GitHub's primary rate-limit window: no documented wait is longer. */
const GITHUB_RETRY_AFTER_MAX_SECONDS = 60 * 60;
const SECONDS_PER_MINUTE = 60;

/**
 * GitHub could not answer an installation request right now: it answered 5xx,
 * 429, or a 403 or 422 that says the endpoint was rate limited, or it did not
 * answer at all. A mint answered 401 is also one: GitHub rejected the App's own
 * JWT, which nothing the reader does changes. Distinct from {@link GitHubInstallationAccessError}, which is
 * GitHub refusing this installation and is never worth retrying.
 */
export class GitHubTemporarilyUnavailableError extends Error {
  /** GitHub's status, or null when no answer arrived. */
  readonly status: number | null;
  /** How long GitHub asked callers to wait, when it said; null when it did not. */
  readonly retryAfterSeconds: number | null;

  constructor(status: number | null, retryAfterSeconds: number | null = null) {
    super(
      status === null
        ? 'GitHub could not be reached'
        : `GitHub could not answer right now: ${status}`,
    );
    this.name = 'GitHubTemporarilyUnavailableError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function boundedWait(seconds: number): number {
  return Math.min(GITHUB_RETRY_AFTER_MAX_SECONDS, Math.max(0, Math.ceil(seconds)));
}

/** `retry-after` (seconds or a date) first, then the primary limit's `x-ratelimit-reset`. */
export function gitHubRetryAfterSeconds(headers: Headers, now = Date.now()): number | null {
  const retryAfter = headers.get('retry-after')?.trim();
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return boundedWait(seconds);
    const at = Date.parse(retryAfter);
    if (Number.isFinite(at)) return boundedWait((at - now) / 1000);
  }
  if (headers.get('x-ratelimit-remaining') === '0') {
    const reset = Number(headers.get('x-ratelimit-reset'));
    if (Number.isFinite(reset) && reset > 0) return boundedWait(reset - now / 1000);
  }
  return null;
}

/**
 * The temporary-failure error for an answer that is an outage or a rate limit,
 * or null when the answer is a statement about the request or the installation.
 * A 401 or 404 is never temporary, so a removed installation is never reported
 * as something to wait out.
 */
function gitHubTemporaryFailure(
  res: Response,
  detailMessage: string | null,
): GitHubTemporarilyUnavailableError | null {
  const rateLimited =
    res.status === 429 ||
    ((res.status === 403 || res.status === 422) &&
      (res.headers.get('x-ratelimit-remaining') === '0' ||
        res.headers.has('retry-after') ||
        RATE_LIMIT_WORDING.test(detailMessage ?? '')));
  if (rateLimited) {
    return new GitHubTemporarilyUnavailableError(
      res.status,
      gitHubRetryAfterSeconds(res.headers) ?? GITHUB_RATE_LIMIT_DEFAULT_WAIT_SECONDS,
    );
  }
  if (res.status >= 500) {
    return new GitHubTemporarilyUnavailableError(res.status, gitHubRetryAfterSeconds(res.headers));
  }
  return null;
}

/** The reader's sentence for a temporary GitHub failure: wait, then try again. */
export function describeGitHubTemporaryFailure(error: GitHubTemporarilyUnavailableError): string {
  const minutes = error.retryAfterSeconds
    ? Math.ceil(error.retryAfterSeconds / SECONDS_PER_MINUTE)
    : 0;
  return minutes > 1
    ? `GitHub is not answering right now. Try again in about ${minutes} minutes.`
    : 'GitHub is not answering right now. Try again shortly.';
}

/** The 503 an API route answers a temporary GitHub failure with: the reader's sentence and GitHub's wait. */
export function gitHubTemporaryFailureError(error: GitHubTemporarilyUnavailableError): AppError {
  return withRetryAfter(
    createError.serviceUnavailable(describeGitHubTemporaryFailure(error)).asUserSafe(),
    error.retryAfterSeconds,
  );
}

/**
 * The installation row is gone or no longer ownership-verified, so this
 * account's link to the installation is broken. Reconnecting is the fix.
 */
export class GitHubInstallationNotLinkedError extends Error {
  constructor(readonly installationId: number) {
    super('GitHub installation ownership has not been verified');
    this.name = 'GitHubInstallationNotLinkedError';
  }
}

/**
 * The GitHub account that made the link can no longer reach the repository, or
 * the link was made before that account was recorded. Reconnecting proves it
 * again.
 */
export class GitHubLinkedAccountAccessError extends Error {
  constructor(repository: string, access: 'read' | 'write', recorded: boolean) {
    super(
      recorded
        ? `Your GitHub account can no longer ${access === 'write' ? 'push to' : 'open'} ${repository}. If your access changed, reconnect GitHub to refresh it.`
        : `Reconnect GitHub to use ${repository}. This connection was made before AGI recorded which GitHub account it belongs to.`,
    );
    this.name = 'GitHubLinkedAccountAccessError';
  }
}

export type GitHubTokenFailure =
  | { kind: 'refused'; refusal: GitHubAccessRefusal }
  | { kind: 'temporary'; message: string; error: GitHubTemporarilyUnavailableError };

/**
 * What the reader is told when an installation token could not be had: the
 * refusal and the action it points to, or "try again" for a temporary failure.
 * Null for any other error: it says nothing about the link, so it must be
 * reported as neither a broken link nor something to wait out.
 */
export function describeGitHubTokenFailure(
  error: unknown,
  repository: string,
  access: 'read' | 'write',
): GitHubTokenFailure | null {
  if (error instanceof GitHubTemporarilyUnavailableError) {
    return { kind: 'temporary', message: describeGitHubTemporaryFailure(error), error };
  }
  if (error instanceof GitHubInstallationAccessError) {
    return {
      kind: 'refused',
      refusal: describeGitHubInstallationRefusal(error, repository, access),
    };
  }
  if (error instanceof GitHubLinkedAccountAccessError) {
    return {
      kind: 'refused',
      refusal: { message: error.message, reason: GITHUB_RECONNECT_REQUIRED_REASON },
    };
  }
  if (error instanceof GitHubInstallationNotLinkedError) {
    return {
      kind: 'refused',
      refusal: {
        message: `The GitHub connection for ${repository} is no longer linked to this account. Reconnect GitHub to continue.`,
        reason: GITHUB_RECONNECT_REQUIRED_REASON,
      },
    };
  }
  return null;
}

const gitHubRepositoryVisibilitySchema = z.object({ private: z.boolean() });

/**
 * A token that can read a public repository, or null when the repository is
 * private or its visibility cannot be read. Metadata read is the one permission
 * every installation holds, and it is enough for anything public, so a
 * permission gap on contents does not stop a public repository being read.
 *
 * Throws {@link GitHubTemporarilyUnavailableError} when GitHub cannot answer
 * right now, so an outage is not read as a private repository.
 */
export async function readPublicRepositoryToken(
  installationId: number,
  owner: string,
  repo: string,
): Promise<string | null> {
  let token: string;
  try {
    token = await getInstallationAccessToken(installationId, {
      repositories: [repo],
      permissions: { metadata: 'read' },
    });
    return (await repositoryIsPublic(token, owner, repo)) ? token : null;
  } catch (error) {
    if (error instanceof GitHubTemporarilyUnavailableError) throw error;
    return null;
  }
}

/** False when GitHub refuses the read, so an unreadable repository is treated as private. */
async function repositoryIsPublic(token: string, owner: string, repo: string): Promise<boolean> {
  const url = buildGitHubApiUrl(
    `/repos/${validateGitHubPathSegment(owner, 'owner')}/${validateGitHubPathSegment(repo, 'repository')}`,
  );
  let res: Response;
  try {
    res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': GITHUB_API_VERSION,
      },
      signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new GitHubTemporarilyUnavailableError(null);
  }
  if (!res.ok) {
    const temporary = gitHubTemporaryFailure(res, (await readGitHubErrorDetail(res)).message);
    if (temporary) throw temporary;
    return false;
  }
  const parsed = gitHubRepositoryVisibilitySchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new GitHubTemporarilyUnavailableError(res.status);
  return !parsed.data.private;
}

interface GitHubInstallationLinkRow {
  access_token_enc: string | null;
  access_token_expires_at: string | null;
  ownership_verified_at: string | null;
  account_login: string;
  installation_authority: string | null;
  linked_github_user_id: string | number | null;
  linked_github_login: string | null;
}

async function readInstallationLink(installationId: number): Promise<GitHubInstallationLinkRow> {
  const rows = await getNeonDb().query<GitHubInstallationLinkRow>(
    `SELECT access_token_enc, access_token_expires_at, ownership_verified_at,
            account_login, installation_authority, linked_github_user_id, linked_github_login
       FROM github_installations
      WHERE installation_id = $1
        AND ownership_verified_at IS NOT NULL
      LIMIT 1`,
    [installationId],
  );
  const link = rows[0];
  if (!link?.ownership_verified_at) throw new GitHubInstallationNotLinkedError(installationId);
  return link;
}

function linkedUserOf(link: GitHubInstallationLinkRow): GitHubLinkedUser | null {
  const id = Number(link.linked_github_user_id);
  return link.linked_github_user_id !== null && Number.isSafeInteger(id) && link.linked_github_login
    ? { id, login: link.linked_github_login }
    : null;
}

const LINKED_ACCESS_CACHE_MS = 5 * 60 * 1000;
const LINKED_ACCESS_CACHE_MAX = 5_000;
const linkedAccessCache = new Map<string, { writes: boolean; expiresAt: number }>();

/** Only a standing the account holds is remembered, so access given back counts at once. */
function rememberLinkedAccess(key: string, writes: boolean): void {
  if (linkedAccessCache.size >= LINKED_ACCESS_CACHE_MAX) linkedAccessCache.clear();
  linkedAccessCache.set(key, { writes, expiresAt: Date.now() + LINKED_ACCESS_CACHE_MS });
}

/**
 * Whether the linked GitHub account holds this standing on the repository now.
 * The user id is compared as well as the login, which another account can take
 * once it is given up. A public repository answers read for every account.
 */
async function linkedUserReaches(input: {
  installationId: number;
  user: GitHubLinkedUser;
  owner: string;
  repo: string;
  access: 'read' | 'write';
  token: () => Promise<string>;
}): Promise<boolean> {
  const { user, owner, repo, access } = input;
  const key = `${input.installationId}:${user.id}:${owner}/${repo}`.toLowerCase();
  const known = linkedAccessCache.get(key);
  if (known && known.expiresAt > Date.now() && (known.writes || access === 'read')) return true;

  const held = await readRepositoryPermission(await input.token(), owner, repo, user.login);
  if (!held || held.userId !== user.id || !GITHUB_READ_PERMISSIONS.has(held.permission)) {
    linkedAccessCache.delete(key);
    return false;
  }
  const writes = GITHUB_WRITE_PERMISSIONS.has(held.permission);
  rememberLinkedAccess(key, writes);
  return writes || access === 'read';
}

/**
 * An installation token acts with the App's rights, so GitHub cannot refuse it
 * on the linked person's behalf once they leave the organization or lose the
 * repository. Their own standing is asked for first. Nobody can be removed from
 * their own account, so an installation there needs no question.
 */
async function assertLinkedAccountReaches(
  installationId: number,
  link: GitHubInstallationLinkRow,
  scope: GitHubTokenScope,
): Promise<void> {
  const levels = Object.entries(scope.permissions).filter(([name]) => name !== 'metadata');
  if (levels.length === 0 || link.installation_authority === 'account_owner') return;
  const access = levels.some(([, level]) => level === 'write') ? 'write' : 'read';
  const owner = link.account_login;
  const user = linkedUserOf(link);
  for (const repo of scope.repositories) {
    const token = async () =>
      (
        await mintInstallationToken(installationId, {
          repositories: [repo],
          permissions: { metadata: 'read' },
        })
      ).token;
    const reaches = user
      ? await linkedUserReaches({ installationId, user, owner, repo, access, token })
      : access === 'read' && (await repositoryIsPublic(await token(), owner, repo));
    if (!reaches) {
      throw new GitHubLinkedAccountAccessError(`${owner}/${repo}`, access, user !== null);
    }
  }
}

/** Rejects unless the linked GitHub account holds this standing on the repository now. */
export async function assertLinkedAccountHolds(
  installationId: number,
  repo: string,
  access: 'read' | 'write',
): Promise<void> {
  await assertLinkedAccountReaches(installationId, await readInstallationLink(installationId), {
    repositories: [repo],
    permissions: { contents: access },
  });
}

export async function getInstallationAccessToken(
  installationId: number,
  scope?: GitHubTokenScope,
): Promise<string> {
  if (!Number.isSafeInteger(installationId) || installationId <= 0) {
    throw new Error('Invalid GitHub installation id');
  }
  if (!isGitHubInstallationLinkingAvailable()) {
    throw new Error(
      'GitHub installation ownership has not been verified; refusing to mint an access token',
    );
  }
  if (scope && scope.repositories.length === 0) {
    throw new Error('A scoped GitHub token must name at least one repository');
  }

  const installation = await readInstallationLink(installationId);

  // The cached token is the unscoped one. Serving it for a scoped request would
  // hand back exactly the credential the scope exists to avoid, and caching a
  // scoped token under the same column would widen the next unscoped caller's
  // answer down to this scope. Scoped tokens are therefore always minted fresh
  // and never written down.
  const fiveMinFromNow = new Date(Date.now() + 5 * 60 * 1000);
  if (scope) {
    await assertLinkedAccountReaches(installationId, installation, scope);
    return (await mintInstallationToken(installationId, scope)).token;
  }
  if (
    installation.access_token_enc &&
    installation.access_token_expires_at &&
    new Date(installation.access_token_expires_at) > fiveMinFromNow
  ) {
    return decryptToken(installation.access_token_enc);
  }

  const minted = await mintInstallationToken(installationId);
  await getNeonDb().execute(
    `UPDATE github_installations
        SET access_token_enc = $1, access_token_expires_at = $2
      WHERE installation_id = $3
        AND ownership_verified_at IS NOT NULL`,
    [encryptToken(minted.token), minted.expires_at, installationId],
  );
  return minted.token;
}

async function mintInstallationToken(
  installationId: number,
  scope?: GitHubTokenScope,
): Promise<z.infer<typeof gitHubInstallationTokenResponseSchema>> {
  const jwt = await getGitHubAppJwt();
  const tokenUrl = buildGitHubApiUrl(
    `/app/installations/${encodeURIComponent(String(installationId))}/access_tokens`,
  );
  let res: Response;
  try {
    res = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': GITHUB_API_VERSION,
        ...(scope ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(scope
        ? {
            body: JSON.stringify({
              repositories: [...scope.repositories],
              permissions: { ...scope.permissions },
            }),
          }
        : {}),
      signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
    });
  } catch {
    // No answer (network failure or the request timeout): nothing says the
    // installation changed, so this is an outage to wait out.
    throw new GitHubTemporarilyUnavailableError(null);
  }

  if (!res.ok) {
    const detail = await readGitHubErrorDetail(res);
    const temporary = gitHubTemporaryFailure(res, detail.message);
    if (temporary) throw temporary;
    if (res.status === 401) {
      // The mint is signed with the App's own JWT, so a 401 rejects our key or
      // clock, never the reader's connection: the reader is told to try again.
      logger.error(
        { installationId, status: res.status, githubMessage: detail.message },
        '[github] GitHub rejected the App JWT while minting an installation token',
      );
      throw new GitHubTemporarilyUnavailableError(res.status);
    }
    if (gitHubInstallationTokenRefused(res.status, detail.message)) {
      const permissionGap =
        scope && res.status === 422 && /permission/i.test(detail.message ?? '')
          ? await readPermissionGap(jwt, installationId, scope.permissions)
          : null;
      throw new GitHubInstallationAccessError(res.status, 'token', { ...detail, permissionGap });
    }
    throw new Error(`Failed to get installation token: ${res.status}`);
  }

  // A success status with a body that is not a token is GitHub (or a proxy in
  // front of it) answering wrongly, which says nothing about the installation.
  const parsed = gitHubInstallationTokenResponseSchema.safeParse(
    await res.json().catch(() => null),
  );
  if (!parsed.success) {
    throw new GitHubTemporarilyUnavailableError(res.status);
  }
  return parsed.data;
}

const gitHubInstallationRepositorySchema = z.object({
  full_name: z.string().min(1).max(512),
  name: z.string().min(1).max(255),
  private: z.boolean(),
  default_branch: z.string().min(1).max(255).nullish(),
  owner: z.object({ login: z.string().min(1).max(255) }),
});

const gitHubInstallationRepositoriesResponseSchema = z.object({
  total_count: z.number().int().nonnegative(),
  repositories: z.array(gitHubInstallationRepositorySchema),
});

export interface GitHubInstallationRepository {
  installationId: number;
  owner: string;
  name: string;
  fullName: string;
  defaultBranch: string | null;
  isPrivate: boolean;
}

export interface ListInstallationRepositoriesResult {
  repositories: GitHubInstallationRepository[];
  truncated: boolean;
  /** Private repositories were left out because the link names no GitHub account to ask about. */
  reconnectRequired: boolean;
}

const LINKED_ACCESS_CONCURRENCY = 10;

/** The private repositories the linked account can still read; public ones need no question. */
async function repositoriesLinkedUserReaches(
  installationId: number,
  token: string,
  user: GitHubLinkedUser,
  repositories: readonly GitHubInstallationRepository[],
): Promise<GitHubInstallationRepository[]> {
  const reached: GitHubInstallationRepository[] = [];
  for (let start = 0; start < repositories.length; start += LINKED_ACCESS_CONCURRENCY) {
    const batch = repositories.slice(start, start + LINKED_ACCESS_CONCURRENCY);
    const answers = await Promise.all(
      batch.map(
        (repository) =>
          !repository.isPrivate ||
          linkedUserReaches({
            installationId,
            user,
            owner: repository.owner,
            repo: repository.name,
            access: 'read',
            token: async () => token,
          }),
      ),
    );
    reached.push(...batch.filter((_, index) => answers[index]));
  }
  return reached;
}

/**
 * Raised when an installation row carries no proved repository set, which is
 * every row linked before 0188. Listing or cloning on such a row would hand the
 * caller the whole installation on the strength of one repository, so it is
 * refused until the owner reconnects.
 */
export class GitHubInstallationUnverifiedError extends Error {
  constructor(readonly installationId: number) {
    super(
      'This GitHub connection was made before repository access was checked. Reconnect it to list its repositories.',
    );
    this.name = 'GitHubInstallationUnverifiedError';
  }
}

export function assertRepositoryIsVerified(
  installationId: number,
  verifiedRepositories: readonly string[] | null,
  fullName: string,
): void {
  if (verifiedRepositories === null) throw new GitHubInstallationUnverifiedError(installationId);
  if (!verifiedRepositories.includes(fullName.toLowerCase())) {
    throw new Error('That repository is not one this GitHub connection proved access to');
  }
}

/**
 * The repositories one installation grants this app, narrowed to the ones the
 * linking account proved it can reach, as the picker lists them.
 *
 * The caller must have already proved the installation belongs to the signed-in
 * account: {@link getInstallationAccessToken} checks only that the row is
 * ownership-verified, so an unchecked id from a request body would mint a token
 * for someone else's installation. `/installation/repositories` then answers at
 * full installation scope, which is wider than the caller's own GitHub access,
 * so `verifiedRepositories` from the same row is the bound applied here. A null
 * set is refused rather than treated as "everything". The set is what the
 * account proved when it linked, so each private repository in it is asked
 * about again.
 */
export async function listInstallationRepositories(
  installationId: number,
  limits: { maxItems: number; maxPages: number; perPage: number },
  verifiedRepositories: readonly string[] | null,
): Promise<ListInstallationRepositoriesResult> {
  if (verifiedRepositories === null) throw new GitHubInstallationUnverifiedError(installationId);
  const allowed = new Set(verifiedRepositories);
  const token = await getInstallationAccessToken(installationId);
  const collected = await collectGitHubRestPages({
    perPage: limits.perPage,
    maxPages: limits.maxPages,
    maxItems: limits.maxItems,
    loadPage: async (page) => {
      let response: Response;
      try {
        response = await fetch(
          buildGitHubApiUrl(`/installation/repositories?per_page=${limits.perPage}&page=${page}`),
          {
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/vnd.github+json',
              'X-GitHub-Api-Version': GITHUB_API_VERSION,
            },
            signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
          },
        );
      } catch {
        throw new GitHubTemporarilyUnavailableError(null);
      }
      if (!response.ok) {
        const temporary = gitHubTemporaryFailure(
          response,
          (await readGitHubErrorDetail(response)).message,
        );
        if (temporary) throw temporary;
        if (gitHubInstallationAccessDenied(response.status)) {
          throw new GitHubInstallationAccessError(response.status, 'repositories');
        }
        throw new Error(`Failed to list GitHub repositories: ${response.status}`);
      }
      const parsed = gitHubInstallationRepositoriesResponseSchema.safeParse(await response.json());
      if (!parsed.success) {
        throw new Error('GitHub repository listing response was invalid');
      }
      return {
        items: parsed.data.repositories,
        totalCount: parsed.data.total_count,
        linkHeader: response.headers.get('link'),
      };
    },
  });

  const proved = collected.items
    .filter((repository) => allowed.has(repository.full_name.toLowerCase()))
    .map((repository) => ({
      installationId,
      owner: repository.owner.login,
      name: repository.name,
      fullName: repository.full_name,
      defaultBranch: repository.default_branch ?? null,
      isPrivate: repository.private,
    }));
  const { truncated } = collected;
  const link = await readInstallationLink(installationId);
  if (
    link.installation_authority === 'account_owner' ||
    !proved.some((repository) => repository.isPrivate)
  ) {
    return { truncated, repositories: proved, reconnectRequired: false };
  }
  const user = linkedUserOf(link);
  if (!user) {
    return {
      truncated,
      repositories: proved.filter((repository) => !repository.isPrivate),
      reconnectRequired: true,
    };
  }
  return {
    truncated,
    repositories: await repositoriesLinkedUserReaches(installationId, token, user, proved),
    reconnectRequired: false,
  };
}

const MAX_GITHUB_ERROR_LENGTH = 500;

/**
 * Carries GitHub's own status and body so the caller can tell a refusal it can
 * answer (a pull request that already exists, a head with no commits on it)
 * from one it cannot.
 */
export class GitHubPullRequestError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
  ) {
    super(`GitHub refused the pull request: ${status}`);
    this.name = 'GitHubPullRequestError';
  }
}

const gitHubRepositorySchema = z.object({
  default_branch: z.string().min(1).max(255),
});

const gitHubPullRequestSchema = z.object({
  number: z.number().int().positive(),
  html_url: z.string().url(),
});

export interface GitHubPullRequest {
  number: number;
  url: string;
}

export interface CreateGitHubPullRequestInput {
  owner: string;
  repo: string;
  title: string;
  body: string;
  head: string;
  base: string;
  /** Opens the pull request as a draft, so nothing requests review yet. */
  draft?: boolean;
  /** Issue numbers this work closes, written into the body as GitHub reads them. */
  linkedIssues?: readonly number[];
}

const LINKED_ISSUE_HEADING = 'Closes';

/**
 * The body GitHub itself parses for issue links, so closing the pull request
 * closes the issues the work was started from.
 */
export function buildPullRequestBody(
  summary: string,
  linkedIssues: readonly number[] = [],
): string {
  const numbers = linkedIssues.filter(
    (issue, index) =>
      Number.isSafeInteger(issue) && issue > 0 && linkedIssues.indexOf(issue) === index,
  );
  if (numbers.length === 0) return summary;
  const links = numbers.map((issue) => `${LINKED_ISSUE_HEADING} #${issue}`).join('\n');
  return summary.trim().length > 0 ? `${summary.trim()}\n\n${links}` : links;
}

export async function getGitHubRepositoryDefaultBranch(
  token: string,
  owner: string,
  repo: string,
): Promise<string> {
  validateGitHubPathSegment(owner, 'owner');
  validateGitHubPathSegment(repo, 'repo');
  const response = await fetch(
    buildGitHubApiUrl(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`),
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': GITHUB_API_VERSION,
      },
      signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
    },
  );
  if (!response.ok) {
    throw new Error(`Failed to read the repository default branch: ${response.status}`);
  }
  const parsed = gitHubRepositorySchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error('GitHub repository response was invalid');
  }
  return parsed.data.default_branch;
}

const gitHubBranchSchema = z.object({
  name: z.string().min(1).max(255),
  protected: z.boolean().optional(),
});

export interface GitHubRepositoryBranch {
  name: string;
  isProtected: boolean;
}

export async function listGitHubRepositoryBranches(
  token: string,
  owner: string,
  repo: string,
  limits: { maxItems: number; maxPages: number; perPage: number },
): Promise<{ branches: GitHubRepositoryBranch[]; truncated: boolean }> {
  validateGitHubPathSegment(owner, 'owner');
  validateGitHubPathSegment(repo, 'repo');
  const collected = await collectGitHubRestPages({
    perPage: limits.perPage,
    maxPages: limits.maxPages,
    maxItems: limits.maxItems,
    loadPage: async (page) => {
      const response = await fetch(
        buildGitHubApiUrl(
          `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=${limits.perPage}&page=${page}`,
        ),
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': GITHUB_API_VERSION,
          },
          signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
        },
      );
      if (!response.ok) {
        throw new Error(`Failed to list the repository branches: ${response.status}`);
      }
      const parsed = z.array(gitHubBranchSchema).safeParse(await response.json());
      if (!parsed.success) {
        throw new Error('GitHub branch listing response was invalid');
      }
      return { items: parsed.data, linkHeader: response.headers.get('link') };
    },
  });
  return {
    truncated: collected.truncated,
    branches: collected.items.map((branch) => ({
      name: branch.name,
      isProtected: branch.protected ?? false,
    })),
  };
}

/**
 * The pull request already open from `head`, if there is one. GitHub refuses a
 * second pull request for the same head with a 422 that carries no id, so this
 * is what turns that refusal into the caller's own already-open answer instead
 * of an error the reader cannot act on.
 *
 * Fails as {@link readGitHubJson} does, so an outage or a rate limit stays
 * something to wait out and a refused token stays a refusal.
 */
export async function findOpenGitHubPullRequest(
  token: string,
  owner: string,
  repo: string,
  head: string,
): Promise<GitHubPullRequest | null> {
  validateGitHubPathSegment(owner, 'owner');
  validateGitHubPathSegment(repo, 'repo');
  const parsed = z
    .array(gitHubPullRequestSchema)
    .safeParse(
      await readGitHubJson(
        token,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=open&head=${encodeURIComponent(`${owner}:${head}`)}`,
        'look up an open pull request',
      ),
    );
  if (!parsed.success) {
    throw new Error('GitHub pull request listing response was invalid');
  }
  const match = parsed.data[0];
  return match ? { number: match.number, url: match.html_url } : null;
}

export async function createGitHubPullRequest(
  token: string,
  input: CreateGitHubPullRequestInput,
): Promise<GitHubPullRequest> {
  validateGitHubPathSegment(input.owner, 'owner');
  validateGitHubPathSegment(input.repo, 'repo');
  const response = await fetch(
    buildGitHubApiUrl(
      `/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repo)}/pulls`,
    ),
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': GITHUB_API_VERSION,
      },
      body: JSON.stringify({
        title: input.title,
        body: buildPullRequestBody(input.body, input.linkedIssues ?? []),
        head: input.head,
        base: input.base,
        draft: input.draft === true,
      }),
      signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
    },
  );
  if (!response.ok) {
    const detail = await response.text();
    throw new GitHubPullRequestError(response.status, detail.slice(0, MAX_GITHUB_ERROR_LENGTH));
  }
  const parsed = gitHubPullRequestSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error('GitHub pull request response was invalid');
  }
  return { number: parsed.data.number, url: parsed.data.html_url };
}

const GITHUB_UNAUTHORIZED_STATUSES = new Set([401, 403]);

/**
 * GitHub refused the credential itself. The installation's permissions can be
 * narrowed or revoked at any time by someone who is not the AGI user, so this
 * is separated from every other failure: it is the one the reader fixes by
 * reauthorizing rather than by retrying.
 */
export class GitHubAuthorizationRevokedError extends Error {
  constructor(
    readonly status: number,
    readonly installUrl: string | null,
  ) {
    super(
      'GitHub refused this connection. Reauthorize the AGI Workforce GitHub App to restore access.',
    );
    this.name = 'GitHubAuthorizationRevokedError';
  }
}

export class GitHubWriteOutcomeUnknownError extends Error {
  constructor(cause: unknown) {
    super('GitHub did not confirm the write before the request ended', { cause });
    this.name = 'GitHubWriteOutcomeUnknownError';
  }
}

async function sendGitHubWrite(url: string, init: Omit<RequestInit, 'signal'>): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS) });
  } catch (error) {
    throw new GitHubWriteOutcomeUnknownError(error);
  }
  if (res.status >= 500) throw new GitHubWriteOutcomeUnknownError(res.status);
  return res;
}

const githubAuthoredBodySchema = z.array(
  z.object({
    body: z.string().nullish(),
    created_at: z.string().optional(),
    submitted_at: z.string().nullish(),
  }),
);

const OUTCOME_LOOKUP_PAGE_SIZE = 100;
const OUTCOME_CLOCK_SKEW_MS = 60_000;

async function githubBodyPostedSince(
  token: string,
  path: string,
  body: string,
  since: Date,
): Promise<boolean> {
  const res = await fetch(buildGitHubApiUrl(path), {
    headers: {
      Authorization: `token ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': GITHUB_API_VERSION,
    },
    signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    assertGitHubResponseAuthorized(res.status);
    throw new Error(`Failed to read back the write: ${res.status}`);
  }
  const earliest = since.getTime() - OUTCOME_CLOCK_SKEW_MS;
  const items = githubAuthoredBodySchema.parse(await res.json());
  const posted = items.some((item) => {
    const at = Date.parse(item.submitted_at ?? item.created_at ?? '');
    return item.body === body && Number.isFinite(at) && at >= earliest;
  });
  if (!posted && items.length >= OUTCOME_LOOKUP_PAGE_SIZE) {
    throw new Error('Too many entries to confirm the write from one page');
  }
  return posted;
}

export function issueCommentPostedSince(
  token: string,
  owner: string,
  repo: string,
  issueNumber: number,
  body: string,
  since: Date,
): Promise<boolean> {
  validateGitHubPathSegment(owner, 'owner');
  validateGitHubPathSegment(repo, 'repo');
  const query = new URLSearchParams({
    since: new Date(since.getTime() - OUTCOME_CLOCK_SKEW_MS).toISOString(),
    per_page: String(OUTCOME_LOOKUP_PAGE_SIZE),
  });
  return githubBodyPostedSince(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${githubNumberSegment(issueNumber, 'issue number')}/comments?${query.toString()}`,
    body,
    since,
  );
}

export function pullRequestReviewPostedSince(
  token: string,
  owner: string,
  repo: string,
  prNumber: number,
  body: string,
  since: Date,
): Promise<boolean> {
  validateGitHubPathSegment(owner, 'owner');
  validateGitHubPathSegment(repo, 'repo');
  const query = new URLSearchParams({ per_page: String(OUTCOME_LOOKUP_PAGE_SIZE) });
  return githubBodyPostedSince(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${githubNumberSegment(prNumber, 'pull request number')}/reviews?${query.toString()}`,
    body,
    since,
  );
}

function assertGitHubResponseAuthorized(status: number): void {
  if (!GITHUB_UNAUTHORIZED_STATUSES.has(status)) return;
  throw new GitHubAuthorizationRevokedError(status, getGitHubAppInstallUrl());
}

function githubNumberSegment(value: number, label: string): string {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`Invalid ${label}`);
  // Encoded as well as checked: a webhook supplies this number, and code scanning
  // accepts only the encoding as proof that it cannot add a path segment.
  return encodeURIComponent(String(value));
}

const gitHubPullRequestStatusSchema = z.object({
  number: z.number().int().positive(),
  state: z.enum(['open', 'closed']),
  draft: z.boolean().optional(),
  merged: z.boolean().optional(),
  mergeable: z.boolean().nullish(),
  mergeable_state: z.string().nullish(),
  head: z.object({ sha: z.string().min(1).max(64) }),
  body: z.string().nullish(),
});

const gitHubReviewsSchema = z.array(
  z.object({ state: z.string().min(1).max(64), submitted_at: z.string().nullish() }),
);

const gitHubCheckRunsSchema = z.object({
  check_runs: z.array(
    z.object({
      name: z.string().min(1).max(255),
      status: z.string().min(1).max(32),
      conclusion: z.string().nullish(),
    }),
  ),
});

export type GitHubChecksState = 'passing' | 'failing' | 'pending' | 'none';
export type GitHubReviewState = 'approved' | 'changes_requested' | 'commented' | 'none';

export interface GitHubPullRequestStatus {
  number: number;
  state: 'open' | 'closed';
  draft: boolean;
  merged: boolean;
  mergeableState: string | null;
  headSha: string;
  reviewState: GitHubReviewState;
  checksState: GitHubChecksState;
  failedChecks: string[];
  linkedIssues: string[];
}

const REVIEW_STATE_RANK: Readonly<Record<string, number>> = Object.freeze({
  CHANGES_REQUESTED: 3,
  APPROVED: 2,
  COMMENTED: 1,
});

const LINKED_ISSUE_RE =
  /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+(?:([A-Za-z0-9._-]+\/[A-Za-z0-9._-]+))?#(\d{1,7})\b/gi;

/** The issues a pull request body says it closes, as GitHub itself reads them. */
export function parseLinkedIssues(body: string): string[] {
  const found: string[] = [];
  for (const match of body.matchAll(LINKED_ISSUE_RE)) {
    const reference = `${match[1] ?? ''}#${match[2]}`;
    if (!found.includes(reference)) found.push(reference);
  }
  return found;
}

/**
 * Throws {@link GitHubTemporarilyUnavailableError} for an outage, a rate limit
 * or no answer, before reading a 401 or 403 as a revoked connection, so a
 * rate-limited 403 is never reported as something to reauthorize.
 */
async function readGitHubJson(token: string, path: string, label: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(buildGitHubApiUrl(path), {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': GITHUB_API_VERSION,
      },
      signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new GitHubTemporarilyUnavailableError(null);
  }
  if (!response.ok) {
    const temporary = gitHubTemporaryFailure(
      response,
      (await readGitHubErrorDetail(response)).message,
    );
    if (temporary) throw temporary;
    assertGitHubResponseAuthorized(response.status);
    throw new Error(`Failed to ${label}: ${response.status}`);
  }
  return response.json();
}

const gitHubTaskPullRequestSchema = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  body: z.string().nullish(),
  head: z.object({
    ref: z.string().min(1).max(255),
    sha: z.string().min(1).max(64),
    repo: z.object({ full_name: z.string().min(1).max(512) }).nullish(),
  }),
});

export interface GitHubTaskPullRequest {
  number: number;
  title: string;
  body: string;
  headRef: string;
  headSha: string;
  headRepository: string | null;
}

export async function getGitHubPullRequestForTask(
  token: string,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<GitHubTaskPullRequest> {
  validateGitHubPathSegment(owner, 'owner');
  validateGitHubPathSegment(repo, 'repo');
  const number = githubNumberSegment(prNumber, 'pull request number');
  const parsed = gitHubTaskPullRequestSchema.safeParse(
    await readGitHubJson(
      token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${number}`,
      'read the pull request',
    ),
  );
  if (!parsed.success) throw new Error('GitHub pull request response was invalid');
  return {
    number: parsed.data.number,
    title: parsed.data.title,
    body: (parsed.data.body ?? '').slice(0, MAX_GITHUB_ISSUE_BODY_LENGTH),
    headRef: parsed.data.head.ref,
    headSha: parsed.data.head.sha,
    headRepository: parsed.data.head.repo?.full_name ?? null,
  };
}

const gitHubFailedCheckRunsSchema = z.object({
  check_runs: z.array(
    z.object({
      id: z.number().int().positive(),
      name: z.string().min(1).max(255),
      conclusion: z.string().nullish(),
      app: z.object({ slug: z.string().nullish() }).nullish(),
      output: z
        .object({
          title: z.string().nullish(),
          summary: z.string().nullish(),
          text: z.string().nullish(),
        })
        .nullish(),
    }),
  ),
});

const gitHubAnnotationsSchema = z.array(
  z.object({
    path: z.string(),
    start_line: z.number().int().nullish(),
    annotation_level: z.string().nullish(),
    title: z.string().nullish(),
    message: z.string(),
  }),
);

const PASSING_CHECK_CONCLUSIONS: ReadonlySet<string> = new Set(['success', 'neutral', 'skipped']);
const ACTIONS_APP_SLUG = 'github-actions';
const MAX_FAILED_CHECKS = 5;
const MAX_CHECK_ANNOTATIONS = 20;
const MAX_CHECK_OUTPUT_LENGTH = 4_000;
const MAX_CHECK_LOG_TAIL_LENGTH = 12_000;

export interface GitHubFailedCheck {
  name: string;
  output: string;
  annotations: string[];
  logTail: string | null;
}

async function readActionsJobLogTail(
  token: string,
  base: string,
  jobId: number,
): Promise<string | null> {
  const response = await fetch(buildGitHubApiUrl(`${base}/actions/jobs/${jobId}/logs`), {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': GITHUB_API_VERSION,
    },
    signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) return null;
  const log = await response.text();
  return log.slice(-MAX_CHECK_LOG_TAIL_LENGTH);
}

export async function listGitHubFailedChecks(
  token: string,
  owner: string,
  repo: string,
  sha: string,
): Promise<GitHubFailedCheck[]> {
  validateGitHubPathSegment(owner, 'owner');
  validateGitHubPathSegment(repo, 'repo');
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const parsed = gitHubFailedCheckRunsSchema.safeParse(
    await readGitHubJson(
      token,
      `${base}/commits/${encodeURIComponent(sha)}/check-runs?per_page=100`,
      'list check runs',
    ),
  );
  if (!parsed.success) throw new Error('GitHub check run response was invalid');
  const failed = parsed.data.check_runs
    .filter((run) => run.conclusion && !PASSING_CHECK_CONCLUSIONS.has(run.conclusion))
    .slice(0, MAX_FAILED_CHECKS);

  return Promise.all(
    failed.map(async (run) => {
      const annotations = await readGitHubJson(
        token,
        `${base}/check-runs/${run.id}/annotations?per_page=${MAX_CHECK_ANNOTATIONS}`,
        'list check annotations',
      )
        .then((raw) => gitHubAnnotationsSchema.safeParse(raw))
        .then((result) => (result.success ? result.data : []))
        .catch(() => []);
      const output = [run.output?.title, run.output?.summary, run.output?.text]
        .filter((part): part is string => Boolean(part))
        .join('\n\n')
        .slice(0, MAX_CHECK_OUTPUT_LENGTH);
      return {
        name: run.name,
        output,
        annotations: annotations.map(
          (annotation) =>
            `${annotation.path}${annotation.start_line ? `:${annotation.start_line}` : ''} ${annotation.annotation_level ?? 'failure'}: ${annotation.title ? `${annotation.title}: ` : ''}${annotation.message}`,
        ),
        logTail:
          run.app?.slug === ACTIONS_APP_SLUG
            ? await readActionsJobLogTail(token, base, run.id).catch(() => null)
            : null,
      };
    }),
  );
}

/**
 * Everything a reader needs to say where a pull request stands: whether it is a
 * draft, what reviewers decided, whether CI is green, and whether it merged.
 */
export async function getGitHubPullRequestStatus(
  token: string,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<GitHubPullRequestStatus> {
  validateGitHubPathSegment(owner, 'owner');
  validateGitHubPathSegment(repo, 'repo');
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const number = githubNumberSegment(prNumber, 'pull request number');
  const parsed = gitHubPullRequestStatusSchema.safeParse(
    await readGitHubJson(token, `${base}/pulls/${number}`, 'read the pull request'),
  );
  if (!parsed.success) throw new Error('GitHub pull request response was invalid');

  const reviews = gitHubReviewsSchema.safeParse(
    await readGitHubJson(
      token,
      `${base}/pulls/${number}/reviews?per_page=100`,
      'list pull request reviews',
    ),
  );
  let reviewRank = 0;
  let reviewState: GitHubReviewState = 'none';
  for (const review of reviews.success ? reviews.data : []) {
    const rank = REVIEW_STATE_RANK[review.state.toUpperCase()] ?? 0;
    if (rank <= reviewRank) continue;
    reviewRank = rank;
    reviewState = review.state.toLowerCase() as GitHubReviewState;
  }

  const checks = gitHubCheckRunsSchema.safeParse(
    await readGitHubJson(
      token,
      `${base}/commits/${encodeURIComponent(parsed.data.head.sha)}/check-runs?per_page=100`,
      'list check runs',
    ),
  );
  const runs = checks.success ? checks.data.check_runs : [];
  const failedChecks = runs
    .filter((run) => run.conclusion !== null && run.conclusion !== undefined)
    .filter((run) => !['success', 'neutral', 'skipped'].includes(run.conclusion ?? ''))
    .map((run) => run.name);
  const pending = runs.some((run) => run.status !== 'completed');
  const checksState: GitHubChecksState =
    runs.length === 0
      ? 'none'
      : failedChecks.length > 0
        ? 'failing'
        : pending
          ? 'pending'
          : 'passing';

  return {
    number: parsed.data.number,
    state: parsed.data.state,
    draft: parsed.data.draft === true,
    merged: parsed.data.merged === true,
    mergeableState: parsed.data.mergeable_state ?? null,
    headSha: parsed.data.head.sha,
    reviewState,
    checksState,
    failedChecks,
    linkedIssues: parseLinkedIssues(parsed.data.body ?? ''),
  };
}

const MAX_GITHUB_ISSUE_BODY_LENGTH = 20_000;
const GITHUB_ISSUES_PER_PAGE_MAX = 100;

const gitHubIssueSchema = z.object({
  number: z.number().int().positive(),
  title: z.string().max(1024),
  body: z.string().nullish(),
  state: z.enum(['open', 'closed']),
  html_url: z.string().url(),
  labels: z.array(z.union([z.string(), z.object({ name: z.string() })])).default([]),
  pull_request: z.unknown().optional(),
});

export interface GitHubIssue {
  number: number;
  title: string;
  body: string;
  state: 'open' | 'closed';
  url: string;
  labels: string[];
}

function toGitHubIssue(raw: z.infer<typeof gitHubIssueSchema>): GitHubIssue {
  return {
    number: raw.number,
    title: raw.title,
    body: (raw.body ?? '').slice(0, MAX_GITHUB_ISSUE_BODY_LENGTH),
    state: raw.state,
    url: raw.html_url,
    labels: raw.labels.map((label) => (typeof label === 'string' ? label : label.name)),
  };
}

/**
 * Open issues on a repository. `/issues` also answers with pull requests, which
 * carry a `pull_request` key; they are dropped so a caller asking for issues
 * never gets a pull request wearing an issue's shape.
 */
export async function listGitHubIssues(
  token: string,
  owner: string,
  repo: string,
  options: { state?: 'open' | 'closed' | 'all'; perPage?: number; labels?: string } = {},
): Promise<GitHubIssue[]> {
  validateGitHubPathSegment(owner, 'owner');
  validateGitHubPathSegment(repo, 'repo');
  const perPage = Math.min(Math.max(options.perPage ?? 30, 1), GITHUB_ISSUES_PER_PAGE_MAX);
  const query = new URLSearchParams({ state: options.state ?? 'open', per_page: String(perPage) });
  if (options.labels) query.set('labels', options.labels);
  const parsed = z
    .array(gitHubIssueSchema)
    .safeParse(
      await readGitHubJson(
        token,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?${query.toString()}`,
        'list issues',
      ),
    );
  if (!parsed.success) throw new Error('GitHub issue listing response was invalid');
  return parsed.data.filter((raw) => raw.pull_request === undefined).map(toGitHubIssue);
}

export async function getGitHubIssue(
  token: string,
  owner: string,
  repo: string,
  issueNumber: number,
): Promise<GitHubIssue> {
  validateGitHubPathSegment(owner, 'owner');
  validateGitHubPathSegment(repo, 'repo');
  const parsed = gitHubIssueSchema.safeParse(
    await readGitHubJson(
      token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${githubNumberSegment(issueNumber, 'issue number')}`,
      'read the issue',
    ),
  );
  if (!parsed.success) throw new Error('GitHub issue response was invalid');
  return toGitHubIssue(parsed.data);
}

const MAX_PR_DIFF_CHARS = 300_000;
const PR_SNAPSHOT_ATTEMPTS = 3;

interface FetchedPrDiff {
  diff: string;
  truncated: boolean;
}

async function fetchPrDiff(
  token: string,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<FetchedPrDiff> {
  validateGitHubPathSegment(owner, 'owner');
  validateGitHubPathSegment(repo, 'repo');
  const res = await fetch(
    buildGitHubApiUrl(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${encodeURIComponent(String(prNumber))}`,
    ),
    {
      headers: {
        Authorization: `token ${token}`,
        Accept: 'application/vnd.github.diff',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
    },
  );

  if (!res.ok) {
    assertGitHubResponseAuthorized(res.status);
    throw new Error(`Failed to fetch PR diff: ${res.status}`);
  }

  const text = await res.text();
  if (text.length <= MAX_PR_DIFF_CHARS) return { diff: text, truncated: false };
  return {
    diff:
      text.substring(0, MAX_PR_DIFF_CHARS) +
      `\n\n[... diff truncated at ${MAX_PR_DIFF_CHARS} characters ...]`,
    truncated: true,
  };
}

export async function getPrDiff(
  token: string,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<string> {
  return (await fetchPrDiff(token, owner, repo, prNumber)).diff;
}

export interface GitHubPrReviewSnapshot {
  diff: string;
  truncated: boolean;
  headSha: string;
}

export async function getPrHeadSha(
  token: string,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<string> {
  return (await getGitHubPullRequestForTask(token, owner, repo, prNumber)).headSha;
}

/**
 * The diff of one named head commit. The diff endpoint cannot be pinned to a
 * commit, so the head is read on both sides of it and the bytes are accepted
 * only when no push landed in between.
 */
export async function getPrReviewSnapshot(
  token: string,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<GitHubPrReviewSnapshot> {
  for (let attempt = 0; attempt < PR_SNAPSHOT_ATTEMPTS; attempt += 1) {
    const headSha = await getPrHeadSha(token, owner, repo, prNumber);
    const { diff, truncated } = await fetchPrDiff(token, owner, repo, prNumber);
    if ((await getPrHeadSha(token, owner, repo, prNumber)) === headSha) {
      return { diff, truncated, headSha };
    }
  }
  throw new Error('Pull request head kept changing while its diff was read');
}

export interface GitHubReviewLineComment {
  path: string;
  /** Line in the head revision. GitHub rejects one that is not in the diff. */
  line: number;
  body: string;
}

export async function postPrReview(
  token: string,
  owner: string,
  repo: string,
  prNumber: number,
  body: string,
  event: 'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES' = 'COMMENT',
  comments: readonly GitHubReviewLineComment[] = [],
  commitId?: string,
): Promise<void> {
  validateGitHubPathSegment(owner, 'owner');
  validateGitHubPathSegment(repo, 'repo');
  const res = await sendGitHubWrite(
    buildGitHubApiUrl(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${encodeURIComponent(String(prNumber))}/reviews`,
    ),
    {
      method: 'POST',
      headers: {
        Authorization: `token ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({
        body,
        event,
        ...(commitId ? { commit_id: commitId } : {}),
        ...(comments.length > 0
          ? {
              comments: comments.map((comment) => ({
                path: comment.path,
                line: comment.line,
                side: 'RIGHT',
                body: comment.body,
              })),
            }
          : {}),
      }),
    },
  );
  if (!res.ok) {
    assertGitHubResponseAuthorized(res.status);
    throw new Error(`Failed to post PR review: ${res.status}`);
  }
}

const REVIEW_COMMENT_PAGE_SIZE = 100;
const MAX_REVIEW_COMMENT_PAGES = 10;

/**
 * Bodies of the line comments already on this pull request.
 *
 * The pull request is the authority on what has been said, not our own attempt
 * table: a redeploy, a lost row or a second installation would otherwise post
 * the same comment again on every push.
 */
export async function listPrReviewCommentBodies(
  token: string,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<string[]> {
  validateGitHubPathSegment(owner, 'owner');
  validateGitHubPathSegment(repo, 'repo');
  const bodies: string[] = [];
  for (let page = 1; page <= MAX_REVIEW_COMMENT_PAGES; page += 1) {
    const res = await fetch(
      buildGitHubApiUrl(
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${encodeURIComponent(String(prNumber))}/comments?per_page=${REVIEW_COMMENT_PAGE_SIZE}&page=${page}`,
      ),
      {
        headers: {
          Authorization: `token ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
      },
    );
    if (!res.ok) throw new Error(`Failed to list PR review comments: ${res.status}`);
    const batch = (await res.json()) as Array<{ body?: unknown }>;
    if (!Array.isArray(batch) || batch.length === 0) break;
    for (const comment of batch) {
      if (typeof comment.body === 'string') bodies.push(comment.body);
    }
    if (batch.length < REVIEW_COMMENT_PAGE_SIZE) break;
  }
  return bodies;
}

export async function postIssueComment(
  token: string,
  owner: string,
  repo: string,
  issueNumber: number,
  body: string,
): Promise<void> {
  validateGitHubPathSegment(owner, 'owner');
  validateGitHubPathSegment(repo, 'repo');
  const res = await sendGitHubWrite(
    buildGitHubApiUrl(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${encodeURIComponent(String(issueNumber))}/comments`,
    ),
    {
      method: 'POST',
      headers: {
        Authorization: `token ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ body }),
    },
  );
  if (!res.ok) {
    assertGitHubResponseAuthorized(res.status);
    throw new Error(`Failed to post comment: ${res.status}`);
  }
}

const gitHubCollaboratorPermissionSchema = z.object({
  permission: z.string(),
  user: z.object({ id: z.number() }).nullish(),
});
const GITHUB_WRITE_PERMISSIONS: ReadonlySet<string> = new Set(['admin', 'write']);
const GITHUB_READ_PERMISSIONS: ReadonlySet<string> = new Set([...GITHUB_WRITE_PERMISSIONS, 'read']);

/**
 * GitHub's own answer about one account on one repository, or null when it
 * names no such collaborator. Throws {@link GitHubTemporarilyUnavailableError}
 * when GitHub cannot answer right now.
 *
 * @see https://docs.github.com/en/rest/collaborators/collaborators#get-repository-permissions-for-a-user
 */
async function readRepositoryPermission(
  token: string,
  owner: string,
  repo: string,
  login: string,
): Promise<{ permission: string; userId: number | null } | null> {
  const url = buildGitHubApiUrl(
    `/repos/${encodeURIComponent(validateGitHubPathSegment(owner, 'owner'))}` +
      `/${encodeURIComponent(validateGitHubPathSegment(repo, 'repository'))}` +
      `/collaborators/${encodeURIComponent(validateGitHubPathSegment(login, 'login'))}/permission`,
  );
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': GITHUB_API_VERSION,
      },
      signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new GitHubTemporarilyUnavailableError(null);
  }
  if (!response.ok) {
    const temporary = gitHubTemporaryFailure(
      response,
      (await readGitHubErrorDetail(response)).message,
    );
    if (temporary) throw temporary;
    return null;
  }
  const parsed = gitHubCollaboratorPermissionSchema.safeParse(
    await response.json().catch(() => null),
  );
  if (!parsed.success) throw new GitHubTemporarilyUnavailableError(response.status);
  return { permission: parsed.data.permission, userId: parsed.data.user?.id ?? null };
}

/**
 * Whether a GitHub account can push to the repository itself. A comment's
 * `author_association` says only that the account belongs to the organization
 * or was invited to the repository, which read-only members and triagers do
 * too. GitHub's `permission` field folds maintain into write and triage into
 * read. Any failure, including an account that is no collaborator, is no.
 */
export async function githubActorCanWrite(
  token: string,
  owner: string,
  repo: string,
  login: string,
): Promise<boolean> {
  try {
    const held = await readRepositoryPermission(token, owner, repo, login);
    return held !== null && GITHUB_WRITE_PERMISSIONS.has(held.permission);
  } catch {
    return false;
  }
}

export function generateGitHubInstallState(): string {
  return randomBytes(32).toString('hex');
}

export { GITHUB_WEBHOOK_SECRET };
