import {
  ServerSentEventDecoder,
  ServerSentEventFrameLimitError,
  splitJoinedServerSentEventData,
  SSE_DONE_DATA,
  type ServerSentEvent,
} from '@agiworkforce/client-runtime';
import * as vscode from 'vscode';
import * as http from 'http';
import { randomBytes, randomUUID } from 'crypto';
import * as https from 'https';
import { URL } from 'url';
import { getModelMetrics } from '../features/model-picker/modelMetrics';
import { cloudUtilityModel, LocalModelSelectedError } from '../core/cloudModelBoundary';
import {
  TierInfoSchema,
  TurnSettlementSchema,
  UsageHistorySchema,
  type TierInfoResponse,
  type UsageHistory,
} from '../protocol/apiResponses';
import { notifyAccountTierMayHaveChanged } from '../integrations/tierRevalidation';
import { planDisplayLabel } from '../features/account-auth/planLabel';
import {
  classifyManagedQuotaErrorCode,
  effectivePlanTier,
  isInAppPath,
  isTeamPlanTier,
  normalizeUsagePercentage,
  type AccountAuthState,
  type ManagedQuotaBlockPresentation,
  type ManagedUsageBucket,
  type ManagedUsageBucketReading,
  ErrorCode,
  PRODUCT_BRAND,
  PRODUCT_NAMES,
} from '@agiworkforce/types';
import { MeResponseSchema } from '@agiworkforce/cloud-contracts/me';
import {
  MINIMUM_API_VERSION_RESPONSE_HEADER,
  type EffectiveCapabilityDocumentWire,
} from '@agiworkforce/cloud-contracts';
import { Config, __CONFIG_DEFAULTS, type ExtensionAgentEffort } from '../platform/config';
import { platformRequestHeaders } from '../platform/platformHeaders';
import { t } from '../l10n';
import { accountRefusalKind, boundedRefusalText, parseRetryAfterMs } from './accountRefusal';
import {
  accountStandingFromDeviceRefusal,
  clearAccountStanding,
  currentAccountStanding,
  reportAccountStanding,
  reportAccountStandingFromBody,
} from '../features/account-notice/accountStanding';

export interface LlmChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CloudUtilityChatCompletionRequest {
  model: string;
  messages: LlmChatMessage[];
  stream: true;
  thinking_mode: boolean;
  effort: ExtensionAgentEffort;
}

interface ChatCompletionChunk {
  id: string;
  object: 'chat.completion.chunk';
  created: number;
  model: string;
  choices: Array<{
    index: number;
    delta: {
      role?: string;
      content?: string;
    };
    finish_reason: string | null;
  }>;
}

export class AgiWorkforceApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly code?: string,
    public readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'AgiWorkforceApiError';
  }
}

/**
 * The deployment no longer answers the API contract this build speaks. The
 * message is delivered rather than replaced, because a client that is told
 * nothing retries forever.
 */
export class AgiWorkforceClientUpdateRequiredError extends Error {
  public readonly kind = 'client-update-required' as const;

  constructor(
    public readonly serverMessage: string,
    public readonly minimumApiVersion: string | undefined,
  ) {
    super(serverMessage);
    this.name = 'AgiWorkforceClientUpdateRequiredError';
  }
}

export class AgiWorkforcePaywallError extends Error {
  public readonly kind = 'paywall' as const;
  public readonly recoveryAction: 'upgrade' | 'manage_billing';

  constructor(
    public readonly feature: string,
    public readonly requiredTier: string,
    public readonly reason: string,
    public readonly code?: string,
  ) {
    super(
      `Upgrade to ${planDisplayLabel(requiredTier) ?? requiredTier} required for ${feature}: ${reason}`,
    );
    this.name = 'AgiWorkforcePaywallError';
    this.recoveryAction = code === 'subscription_inactive' ? 'manage_billing' : 'upgrade';
  }
}

export type ManagedQuotaRecoveryAction = 'top_up' | 'upgrade' | 'view_usage' | 'contact_support';

export interface ManagedQuotaRecovery {
  action: ManagedQuotaRecoveryAction;
  href: string;
}

const QUOTA_RECOVERY_ACTIONS: ReadonlySet<string> = new Set<ManagedQuotaRecoveryAction>([
  'top_up',
  'upgrade',
  'view_usage',
  'contact_support',
]);

function readQuotaRecovery(value: unknown): ManagedQuotaRecovery | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const action = record['action'];
  const href = record['href'];
  if (typeof action !== 'string' || !QUOTA_RECOVERY_ACTIONS.has(action)) return undefined;
  if (typeof href !== 'string' || !isInAppPath(href)) return undefined;
  return { action: action as ManagedQuotaRecoveryAction, href };
}

export class AgiWorkforceUsageLimitError extends AgiWorkforceApiError {
  public readonly kind = 'usage-limit' as const;

  constructor(
    message: string,
    statusCode: number,
    code: string,
    public readonly block: ManagedQuotaBlockPresentation,
    public readonly recovery: ManagedQuotaRecovery | undefined,
  ) {
    super(message, statusCode, code);
    this.name = 'AgiWorkforceUsageLimitError';
  }
}

const MAX_RETRY_AFTER_MS = 30_000;

function cancelledRequestError(): AgiWorkforceApiError {
  return new AgiWorkforceApiError('Request was cancelled', undefined, 'CANCELLED');
}

function waitUnlessCancelled(
  waitMs: number,
  cancellation: vscode.CancellationToken,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (cancellation.isCancellationRequested) {
      reject(cancelledRequestError());
      return;
    }
    const boundedWaitMs = waitMs < MAX_RETRY_AFTER_MS ? waitMs : MAX_RETRY_AFTER_MS;
    const timer = setTimeout(() => {
      listener.dispose();
      resolve();
    }, boundedWaitMs);
    const listener = cancellation.onCancellationRequested(() => {
      clearTimeout(timer);
      listener.dispose();
      reject(cancelledRequestError());
    });
  });
}

async function withRetry<T>(
  fn: () => Promise<T>,
  canRetry: () => boolean,
  cancellation: vscode.CancellationToken,
  retries = 2,
  delayMs = 1000,
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (
      retries <= 0 ||
      !canRetry() ||
      err instanceof AgiWorkforcePaywallError ||
      err instanceof AgiWorkforceClientUpdateRequiredError ||
      (err instanceof AgiWorkforceApiError &&
        (err.code === 'CANCELLED' || (err.statusCode !== undefined && err.statusCode < 500)))
    ) {
      throw err;
    }
    const stated = err instanceof AgiWorkforceApiError ? err.retryAfterMs : undefined;
    const waitMs = Math.max(delayMs, Math.min(stated ?? 0, MAX_RETRY_AFTER_MS));
    await waitUnlessCancelled(waitMs, cancellation);
    if (cancellation.isCancellationRequested) throw cancelledRequestError();
    return withRetry(fn, canRetry, cancellation, retries - 1, delayMs * 2);
  }
}

const SECRET_KEY = 'agiWorkforce.apiKey';
const ACCOUNT_TOKEN_KEY = 'agiWorkforce.accountToken';
const ACCOUNT_TOKEN_EXPIRES_AT_KEY = 'agiWorkforce.accountTokenExpiresAt';
const ACCOUNT_TOKEN_EXPIRED_KEY = 'agiWorkforce.accountTokenExpired';
const ACCOUNT_REFRESH_TOKEN_KEY = 'agiWorkforce.accountRefreshToken';
const SHARED_ACCOUNT_SESSION_KEY = 'agiWorkforce.sharedAccountSession';
const SHARED_ACCOUNT_DISABLED = 'disabled';
const ACCOUNT_RENEWAL_LEASE_KEY = 'agiWorkforce.accountRenewalLease';
const ACCOUNT_SESSION_EPOCH_KEY = 'agiWorkforce.accountSessionEpoch';
const DEFAULT_ENDPOINT = __CONFIG_DEFAULTS.apiEndpoint;

export async function getApiKey(secrets: vscode.SecretStorage): Promise<string | undefined> {
  return secrets.get(SECRET_KEY);
}

export async function setApiKey(secrets: vscode.SecretStorage, apiKey: string): Promise<void> {
  await secrets.store(SECRET_KEY, apiKey);
}

export async function clearApiKey(secrets: vscode.SecretStorage): Promise<void> {
  await secrets.delete(SECRET_KEY);
}

export interface SharedAccountCredential {
  token: string;
  expiresAtMs?: number;
}

/**
 * The AGI CLI on this machine holds the account session that chat runs on. When
 * the editor has no session of its own, it borrows that one, so a single sign-in
 * in the terminal or in VS Code covers both, as one login cache does for Claude
 * Code and Codex. A refusal is remembered briefly so a signed-out editor does not
 * ask the CLI on every request.
 */
type SharedAccountCredentialSource = () => Promise<SharedAccountCredential | undefined>;

const SHARED_CREDENTIAL_REFUSAL_TTL_MS = 30_000;
let sharedAccountCredentialSource: SharedAccountCredentialSource | undefined;
let sharedCredentialRefusedAt: number | undefined;
let rejectedAccountToken: string | undefined;

export function shareAccountCredentialFrom(
  source: SharedAccountCredentialSource | undefined,
): void {
  sharedAccountCredentialSource = source;
  sharedCredentialRefusedAt = undefined;
}

export function forgetSharedCredentialRefusal(): void {
  sharedCredentialRefusedAt = undefined;
}

/**
 * Whether the last refused adoption of the CLI's session failed because AGI
 * Cloud did not answer the account check (unreachable, unreadable or a 5xx),
 * which says nothing about the session itself. Asking the person to sign in
 * again would hit the same outage, so the caller offers a retry instead.
 */
let sharedAdoptionServiceFault = false;

export function sharedAdoptionFailedOnServiceFault(): boolean {
  return sharedAdoptionServiceFault;
}

interface SharedAccountSession {
  ownerId: string;
  /** Whose session it is; absent from one stored before this was kept. */
  email?: string;
  token: string;
  expiresAtMs?: number;
}

function parseSharedAccountSession(raw: string | undefined): SharedAccountSession | null {
  try {
    const value = JSON.parse(raw ?? 'null') as Partial<SharedAccountSession> | null;
    return value &&
      typeof value.ownerId === 'string' &&
      value.ownerId !== '' &&
      typeof value.token === 'string' &&
      (value.email === undefined || typeof value.email === 'string') &&
      (value.expiresAtMs === undefined ||
        (typeof value.expiresAtMs === 'number' && Number.isFinite(value.expiresAtMs)))
      ? (value as SharedAccountSession)
      : null;
  } catch {
    return null;
  }
}

function sharedTokenIsCurrent(session: SharedAccountSession): boolean {
  return (
    session.token !== '' && (session.expiresAtMs === undefined || session.expiresAtMs > Date.now())
  );
}

async function adoptSharedAccountCredential(
  secrets: vscode.SecretStorage,
  observed: string | undefined,
  pinned: SharedAccountSession | null,
  generation: number,
): Promise<string | undefined> {
  sharedAdoptionServiceFault = false;
  const source = sharedAccountCredentialSource;
  if (!source || (observed !== undefined && pinned === null)) return undefined;
  if (
    sharedCredentialRefusedAt !== undefined &&
    Date.now() - sharedCredentialRefusedAt < SHARED_CREDENTIAL_REFUSAL_TTL_MS
  ) {
    return undefined;
  }
  const credential = await source().catch(() => undefined);
  if (
    credential === undefined ||
    credential.token === rejectedAccountToken ||
    (credential.expiresAtMs !== undefined && credential.expiresAtMs <= Date.now())
  ) {
    sharedCredentialRefusedAt = Date.now();
    return undefined;
  }
  if (source !== sharedAccountCredentialSource || generation !== custodyOf(secrets).generation) {
    return undefined;
  }
  const url = new URL('/api/me?surface=vscode', getCloudWebOrigin()).toString();
  const response = await getCloudJson(url, credential.token).catch(
    () => ({ kind: 'unreachable' }) as const,
  );
  sharedAdoptionServiceFault =
    response.kind === 'unreachable' ||
    response.kind === 'unreadable' ||
    (response.kind === 'http-error' && response.status >= 500);
  const identity = MeResponseSchema.pick({ id: true, email: true })
    .partial({ email: true })
    .safeParse(response.kind === 'ok' ? response.body : undefined);
  const ownerId = identity.success ? identity.data.id.trim() : '';
  const email = identity.success ? identity.data.email?.trim() : undefined;
  if (!ownerId || (pinned && pinned.ownerId !== ownerId)) {
    sharedCredentialRefusedAt = Date.now();
    return undefined;
  }
  return runExclusive(secrets, async () => {
    if (
      (await secrets.get(SHARED_ACCOUNT_SESSION_KEY)) !== observed ||
      (await secrets.get(ACCOUNT_TOKEN_KEY)) ||
      (await secrets.get(ACCOUNT_TOKEN_EXPIRED_KEY)) === '1' ||
      (await getAccountRefreshToken(secrets)) ||
      source !== sharedAccountCredentialSource ||
      generation !== custodyOf(secrets).generation
    )
      return undefined;
    const session = { ...credential, ownerId, ...(email ? { email } : {}) };
    if (!sharedTokenIsCurrent(session)) return undefined;
    await secrets.store(SHARED_ACCOUNT_SESSION_KEY, JSON.stringify(session));
    sharedCredentialRefusedAt = undefined;
    notifyAccountTierMayHaveChanged();
    return credential.token;
  });
}

function borrowSharedAccountCredential(
  secrets: vscode.SecretStorage,
  observed: string | undefined,
  pinned: SharedAccountSession | null,
  generation: number,
): Promise<string | undefined> {
  const custody = custodyOf(secrets);
  const pending = custody.sharedAdoption;
  if (pending?.generation === generation && pending.observed === observed) return pending.promise;
  const promise = adoptSharedAccountCredential(secrets, observed, pinned, generation).finally(
    () => {
      if (custody.sharedAdoption?.promise === promise) custody.sharedAdoption = undefined;
    },
  );
  custody.sharedAdoption = { generation, observed, promise };
  return promise;
}

export function getAccountToken(
  secrets: vscode.SecretStorage,
  options: { renew?: boolean; includeShared?: boolean } = {},
): Promise<string | undefined> {
  return readAccountToken(secrets, options, TORN_READ_RETRIES);
}

/**
 * The session is several secrets, written one at a time, so a window reading
 * while another invalidates or renews can see the access token in one read and
 * gone in the next. Reading again settles it on whichever state the other
 * window reached.
 */
const TORN_READ_RETRIES = 2;

async function readAccountToken(
  secrets: vscode.SecretStorage,
  options: { renew?: boolean; includeShared?: boolean },
  tornReadRetries: number,
): Promise<string | undefined> {
  const generation = custodyOf(secrets).generation;
  let state = await getEditorAccountAuthState(secrets);
  if (state.status === 'expired' && options.renew !== false) {
    const renewal = await renewAccountSession(secrets);
    if (renewal === 'renewed' || renewal === 'superseded') {
      state = await getEditorAccountAuthState(secrets);
      // Superseded while still expired means the renewing window had not yet
      // written the new session when this read ran, not that nobody renewed it.
      if (renewal === 'superseded' && state.status === 'expired' && tornReadRetries > 0) {
        return readAccountToken(secrets, options, tornReadRetries - 1);
      }
    }
  }
  if (state.status === 'signed-in') {
    const token = await secrets.get(ACCOUNT_TOKEN_KEY);
    if (token !== undefined && token !== '') return token;
    if (tornReadRetries > 0) return readAccountToken(secrets, options, tornReadRetries - 1);
    return undefined;
  }
  if (options.includeShared === false || state.status === 'expired') return undefined;
  if (await getAccountRefreshToken(secrets)) {
    // A renewal credential without an access token or an expired mark is a session
    // another window is rewriting, not one that is signed out.
    if (tornReadRetries > 0) return readAccountToken(secrets, options, tornReadRetries - 1);
    return undefined;
  }
  const observed = await secrets.get(SHARED_ACCOUNT_SESSION_KEY);
  if (generation !== custodyOf(secrets).generation) return undefined;
  const shared = parseSharedAccountSession(observed);
  if (shared && sharedTokenIsCurrent(shared)) return shared.token;
  if (options.renew === false) return undefined;
  return borrowSharedAccountCredential(secrets, observed, shared, generation);
}

export async function canBeginSharedAccountSignIn(secrets: vscode.SecretStorage): Promise<boolean> {
  return (
    (await getEditorAccountAuthState(secrets)).status === 'signed-out' &&
    !(await getAccountRefreshToken(secrets)) &&
    (await secrets.get(SHARED_ACCOUNT_SESSION_KEY)) === undefined
  );
}

/**
 * An explicit sign-out leaves a marker that stops the editor borrowing the
 * CLI's old session on its own. A person asking to sign in again is the one
 * case that must go through the CLI, so that the editor and the agent end up
 * on one account: signed out and no leftover session, with the marker allowed.
 */
export async function canBeginExplicitCliSignIn(secrets: vscode.SecretStorage): Promise<boolean> {
  if ((await getEditorAccountAuthState(secrets)).status !== 'signed-out') return false;
  if (await getAccountRefreshToken(secrets)) return false;
  const shared = await secrets.get(SHARED_ACCOUNT_SESSION_KEY);
  return shared === undefined || shared === SHARED_ACCOUNT_DISABLED;
}

/**
 * The session the editor borrowed from the CLI, when it is the only one it
 * holds (no editor-issued token or renewal grant of its own).
 */
export async function borrowedSession(
  secrets: vscode.SecretStorage,
): Promise<(Pick<SharedAccountSession, 'ownerId' | 'email'> & { current: boolean }) | undefined> {
  if (await secrets.get(ACCOUNT_TOKEN_KEY)) return undefined;
  if (await getAccountRefreshToken(secrets)) return undefined;
  const shared = parseSharedAccountSession(await secrets.get(SHARED_ACCOUNT_SESSION_KEY));
  return shared === null
    ? undefined
    : {
        ownerId: shared.ownerId,
        ...(shared.email === undefined ? {} : { email: shared.email }),
        current: sharedTokenIsCurrent(shared),
      };
}

export async function holdsBorrowedSessionOnly(secrets: vscode.SecretStorage): Promise<boolean> {
  return (await borrowedSession(secrets)) !== undefined;
}

/**
 * Drops a session the editor borrowed from the CLI once the CLI no longer
 * holds it (signed out, or its grant is refused for this server). The editor
 * would otherwise keep showing an account the agent cannot run on. Unlike an
 * explicit sign-out this leaves no marker, so the CLI's next sign-in is adopted
 * as usual. Returns true when a borrowed session was dropped.
 */
export async function releaseBorrowedSession(secrets: vscode.SecretStorage): Promise<boolean> {
  const released = await runExclusive(secrets, async () => {
    if (!(await holdsBorrowedSessionOnly(secrets))) return false;
    await secrets.delete(SHARED_ACCOUNT_SESSION_KEY);
    custodyOf(secrets).generation += 1;
    sharedCredentialRefusedAt = Date.now();
    return true;
  });
  if (released) notifyAccountTierMayHaveChanged();
  return released;
}

/**
 * Exchanges a session borrowed as `ownerId` for the CLI's present one, once the
 * CLI is known to have signed in as someone else. The borrowed token stays good
 * for its account until it runs out, so nothing else would end it. A session
 * another window already exchanged is left alone.
 */
export async function replaceBorrowedSession(
  secrets: vscode.SecretStorage,
  ownerId: string,
): Promise<void> {
  const dropped = await runExclusive(secrets, async () => {
    if ((await borrowedSession(secrets))?.ownerId !== ownerId) return false;
    await secrets.delete(SHARED_ACCOUNT_SESSION_KEY);
    custodyOf(secrets).generation += 1;
    sharedCredentialRefusedAt = undefined;
    return true;
  });
  if (!dropped) return;
  notifyAccountTierMayHaveChanged();
  await getAccountToken(secrets);
}

/**
 * Called once the CLI has confirmed a fresh sign-in the person approved, so the
 * editor may adopt that session. A real borrowed session is never touched.
 */
export async function liftSharedAccountDisable(secrets: vscode.SecretStorage): Promise<void> {
  await runExclusive(secrets, async () => {
    if ((await secrets.get(SHARED_ACCOUNT_SESSION_KEY)) === SHARED_ACCOUNT_DISABLED) {
      await secrets.delete(SHARED_ACCOUNT_SESSION_KEY);
    }
  });
}

interface AccountSessionCustody {
  generation: number;
  renewal: { generation: number; promise: Promise<AccountSessionRenewal> } | undefined;
  sharedAdoption:
    | {
        generation: number;
        observed: string | undefined;
        promise: Promise<string | undefined>;
      }
    | undefined;
  writes: Promise<void>;
}

const accountSessionCustody = new WeakMap<vscode.SecretStorage, AccountSessionCustody>();

function custodyOf(secrets: vscode.SecretStorage): AccountSessionCustody {
  let custody = accountSessionCustody.get(secrets);
  if (custody === undefined) {
    custody = {
      generation: 0,
      renewal: undefined,
      sharedAdoption: undefined,
      writes: Promise.resolve(),
    };
    accountSessionCustody.set(secrets, custody);
  }
  return custody;
}

function runExclusive<T>(secrets: vscode.SecretStorage, task: () => Promise<T>): Promise<T> {
  const custody = custodyOf(secrets);
  const run = custody.writes.then(task, task);
  custody.writes = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function storeAccountSession(
  secrets: vscode.SecretStorage,
  token: string,
  expiresAt?: number,
  refreshToken?: string,
): Promise<void> {
  await secrets.store(ACCOUNT_TOKEN_KEY, token);
  await secrets.delete(ACCOUNT_TOKEN_EXPIRED_KEY);
  if (expiresAt !== undefined) {
    await secrets.store(ACCOUNT_TOKEN_EXPIRES_AT_KEY, String(expiresAt));
  } else {
    await secrets.delete(ACCOUNT_TOKEN_EXPIRES_AT_KEY);
  }
  // Always rewritten: a sign-in that returned no renewal credential must not
  // inherit the previous device session's, which belongs to another grant.
  if (refreshToken !== undefined && refreshToken !== '') {
    await secrets.store(ACCOUNT_REFRESH_TOKEN_KEY, refreshToken);
  } else {
    await secrets.delete(ACCOUNT_REFRESH_TOKEN_KEY);
  }
  await secrets.delete(SHARED_ACCOUNT_SESSION_KEY);
}

async function wipeAccountSession(secrets: vscode.SecretStorage): Promise<void> {
  await secrets.store(SHARED_ACCOUNT_SESSION_KEY, SHARED_ACCOUNT_DISABLED);
  await secrets.delete(ACCOUNT_TOKEN_KEY);
  await secrets.delete(ACCOUNT_TOKEN_EXPIRES_AT_KEY);
  await secrets.delete(ACCOUNT_TOKEN_EXPIRED_KEY);
  await secrets.delete(ACCOUNT_REFRESH_TOKEN_KEY);
}

export async function setAccountToken(
  secrets: vscode.SecretStorage,
  token: string,
  expiresAt?: number,
  refreshToken?: string,
): Promise<void> {
  releaseAccountRefusal();
  custodyOf(secrets).generation += 1;
  await runExclusive(secrets, async () => {
    // Every sign-in is a new session: the next one to ask names it afresh, so what
    // was applied under the last one is not this one's.
    await secrets.delete(ACCOUNT_SESSION_EPOCH_KEY);
    await storeAccountSession(secrets, token, expiresAt, refreshToken);
  });
}

const ACCOUNT_SESSION_KEYS: ReadonlySet<string> = new Set([
  ACCOUNT_SESSION_EPOCH_KEY,
  ACCOUNT_REFRESH_TOKEN_KEY,
  ACCOUNT_TOKEN_EXPIRED_KEY,
  SHARED_ACCOUNT_SESSION_KEY,
]);

/** Whether a secret that changed can change which account session is signed in. */
export function isAccountSessionKey(key: string): boolean {
  return ACCOUNT_SESSION_KEYS.has(key);
}

/**
 * Names the account session that is signed in, for state that belongs to one
 * session, such as a project applied in a workspace. Renewing keeps the name; a
 * new sign-in, a sign-out, a revocation and an expiry that cannot be renewed
 * each end it. The editor's own session has no account id, so its name is the
 * sign-in itself; a borrowed CLI session is named by its verified account.
 */
export async function resolveAccountSessionOwner(
  secrets: vscode.SecretStorage,
): Promise<string | undefined> {
  const holdsEditorSession = async (): Promise<boolean> =>
    ((await secrets.get(ACCOUNT_TOKEN_KEY)) ?? '') !== '' ||
    (await getAccountRefreshToken(secrets)) !== undefined;
  if (await holdsEditorSession()) {
    const epoch = await secrets.get(ACCOUNT_SESSION_EPOCH_KEY);
    if (epoch) return `editor:${epoch}`;
    // A session stored before sessions were named is named now, once.
    return runExclusive(secrets, async () => {
      const current = await secrets.get(ACCOUNT_SESSION_EPOCH_KEY);
      if (current) return `editor:${current}`;
      if (!(await holdsEditorSession())) return undefined;
      const minted = randomBytes(16).toString('hex');
      await secrets.store(ACCOUNT_SESSION_EPOCH_KEY, minted);
      return `editor:${minted}`;
    });
  }
  const shared = parseSharedAccountSession(await secrets.get(SHARED_ACCOUNT_SESSION_KEY));
  return shared ? `cli:${shared.ownerId}` : undefined;
}

export async function getAccountRefreshToken(
  secrets: vscode.SecretStorage,
): Promise<string | undefined> {
  const stored = await secrets.get(ACCOUNT_REFRESH_TOKEN_KEY);
  return stored === undefined || stored === '' ? undefined : stored;
}

export async function clearAccountToken(secrets: vscode.SecretStorage): Promise<void> {
  releaseAccountRefusal();
  custodyOf(secrets).generation += 1;
  await runExclusive(secrets, () => wipeAccountSession(secrets));
}

/**
 * The renewal credential survives here on purpose: an access token that expired
 * or was rejected is exactly when the rotation below should run, silently.
 */
async function invalidateAccountToken(
  secrets: vscode.SecretStorage,
  observedToken: string,
): Promise<void> {
  await runExclusive(secrets, async () => {
    const currentToken = await secrets.get(ACCOUNT_TOKEN_KEY);
    if (currentToken !== observedToken) {
      const shared = parseSharedAccountSession(await secrets.get(SHARED_ACCOUNT_SESSION_KEY));
      if (shared?.token === observedToken) {
        rejectedAccountToken = observedToken;
        await secrets.store(
          SHARED_ACCOUNT_SESSION_KEY,
          // Whose session it was stays known, so a later comparison with the agent needs no token.
          JSON.stringify({ ownerId: shared.ownerId, email: shared.email, token: '' }),
        );
      }
      return;
    }
    rejectedAccountToken = observedToken;
    await secrets.delete(ACCOUNT_TOKEN_KEY);
    await secrets.delete(ACCOUNT_TOKEN_EXPIRES_AT_KEY);
    await secrets.store(ACCOUNT_TOKEN_EXPIRED_KEY, '1');
  });
}

export type AccountSessionRenewal =
  'renewed' | 'unavailable' | 'revoked' | 'terms-required' | 'account-unavailable' | 'superseded';

/**
 * An account the server refused stays refused until the person signs in or out
 * again: retrying the rotation on every request would only repeat the refusal
 * and the warning.
 */
let heldAccountUnavailable: string | undefined;

/** The refusal is over: a different account, or the same one proved usable. */
function releaseAccountRefusal(): void {
  heldAccountUnavailable = undefined;
  clearAccountStanding();
}

const STANDING_RECHECK_MIN_INTERVAL_MS = 30_000;
let lastStandingRecheckAt = 0;

/**
 * While the notice is up the composer is gone, so no turn can prove the account
 * usable again after an appeal is upheld or a password is reset. The sidebar
 * calls this when it is shown again: it lets one renewal and one account read
 * through, and a success clears the notice. A refusal that stands is reported
 * again unchanged.
 */
export async function recheckAccountStanding(
  secrets: vscode.SecretStorage,
  now = Date.now(),
): Promise<void> {
  if (currentAccountStanding() === undefined) return;
  if (now - lastStandingRecheckAt < STANDING_RECHECK_MIN_INTERVAL_MS) return;
  lastStandingRecheckAt = now;
  heldAccountUnavailable = undefined;
  await fetchAccountIdentity(secrets).catch(() => undefined);
}

/**
 * Rotates the device session in place so an expired editor never has to repeat
 * the device-code flow. deviceAuth is loaded here rather than imported at the
 * top because it owns the device endpoints and already imports this module.
 */
export function renewAccountSession(
  secrets: vscode.SecretStorage,
  rejectedToken?: string,
): Promise<AccountSessionRenewal> {
  const custody = custodyOf(secrets);
  const pending = custody.renewal;
  if (pending !== undefined && pending.generation === custody.generation) return pending.promise;

  const generation = custody.generation;
  const promise: Promise<AccountSessionRenewal> = rotateAccountSession(
    secrets,
    generation,
    rejectedToken,
  ).finally(() => {
    if (custody.renewal?.promise === promise) custody.renewal = undefined;
  });
  custody.renewal = { generation, promise };
  return promise;
}

/**
 * The server rotates the renewal credential on first use and revokes the whole
 * session family when a used one comes back. Every editor window shares one
 * SecretStorage, so two windows that find the session expired and renew
 * together would sign each other out. The window that holds this lease is the
 * only one that renews; the rest wait, then find the session already renewed.
 * SecretStorage has no atomic write, so a window confirms its claim after a
 * short settle, and a lease left by a window that died expires on its own. The
 * settle is load-bearing: the check after the lease (rotate only if the access
 * token and the renewal credential are still the ones it saw) does not make a
 * late claimant safe on its own, and with no settle the jittered sweep in
 * accountRenewalAcrossWindows.test.ts revokes the session family. It narrows the
 * window and does not close it: at a storage latency of 100 ms a call or more,
 * both windows may still win the lease. The complete fix is a replay grace
 * window on the server's refresh route. The settle is not scaled to a measured
 * keychain latency, which only the packaged two-window run can give.
 */
const RENEWAL_LEASE_TTL_MS = 30_000;
const RENEWAL_LEASE_SETTLE_MS = 100;
const RENEWAL_LEASE_POLL_MS = 200;
const RENEWAL_LEASE_MAX_POLLS = 200;

interface RenewalLease {
  owner: string;
  expiresAt: number;
}

function parseRenewalLease(raw: string | undefined): RenewalLease | null {
  try {
    const value = JSON.parse(raw ?? 'null') as Partial<RenewalLease> | null;
    return value && typeof value.owner === 'string' && typeof value.expiresAt === 'number'
      ? (value as RenewalLease)
      : null;
  } catch {
    return null;
  }
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function acquireRenewalLease(
  secrets: vscode.SecretStorage,
  owns: () => boolean,
): Promise<{ release: () => Promise<void> } | 'busy' | 'superseded'> {
  const owner = randomBytes(16).toString('hex');
  try {
    for (let poll = 0; poll < RENEWAL_LEASE_MAX_POLLS; poll++) {
      const held = parseRenewalLease(await secrets.get(ACCOUNT_RENEWAL_LEASE_KEY));
      if (held !== null && held.expiresAt > Date.now()) {
        await pause(RENEWAL_LEASE_POLL_MS);
        if (!owns()) return 'superseded';
        continue;
      }
      await secrets.store(
        ACCOUNT_RENEWAL_LEASE_KEY,
        JSON.stringify({ owner, expiresAt: Date.now() + RENEWAL_LEASE_TTL_MS }),
      );
      await pause(RENEWAL_LEASE_SETTLE_MS);
      if (!owns()) {
        await releaseRenewalLease(secrets, owner);
        return 'superseded';
      }
      if (parseRenewalLease(await secrets.get(ACCOUNT_RENEWAL_LEASE_KEY))?.owner === owner) {
        return { release: () => releaseRenewalLease(secrets, owner) };
      }
    }
    return 'busy';
  } catch {
    // A secret store that cannot hold the lease must not stop the renewal.
    return { release: () => Promise.resolve() };
  }
}

async function releaseRenewalLease(secrets: vscode.SecretStorage, owner: string): Promise<void> {
  try {
    if (parseRenewalLease(await secrets.get(ACCOUNT_RENEWAL_LEASE_KEY))?.owner === owner) {
      await secrets.delete(ACCOUNT_RENEWAL_LEASE_KEY);
    }
  } catch {
    // The lease expires on its own.
  }
}

async function rotateAccountSession(
  secrets: vscode.SecretStorage,
  generation: number,
  rejectedToken?: string,
): Promise<AccountSessionRenewal> {
  if (heldAccountUnavailable !== undefined) return 'account-unavailable';
  const owns = (): boolean => custodyOf(secrets).generation === generation;

  const state = await getEditorAccountAuthState(secrets);
  const observedToken = await secrets.get(ACCOUNT_TOKEN_KEY);
  const stillRejected =
    rejectedToken !== undefined && state.status === 'signed-in' && observedToken === rejectedToken;
  if (state.status !== 'expired' && !stillRejected) return 'superseded';
  // An expired session has no access token. One that has appeared since the state
  // was read is another window's renewal, and rotating it again would spend a
  // renewal credential for nothing.
  if (state.status === 'expired' && observedToken !== undefined && observedToken !== '') {
    return 'superseded';
  }
  const refreshToken = await getAccountRefreshToken(secrets);
  if (refreshToken === undefined) return 'unavailable';

  const { refreshDeviceSession } = await import('../features/account-auth/deviceAuth');
  if (!owns()) return 'superseded';
  const lease = await acquireRenewalLease(secrets, owns);
  if (lease === 'superseded') return 'superseded';
  if (lease === 'busy') return 'unavailable';
  try {
    if (
      (await secrets.get(ACCOUNT_TOKEN_KEY)) !== observedToken ||
      (await getAccountRefreshToken(secrets)) !== refreshToken
    ) {
      return 'superseded';
    }
    const result = await refreshDeviceSession(getCloudWebOrigin(), refreshToken);

    if (result.kind === 'renewed') {
      const applied = await runExclusive(secrets, async () => {
        if (!owns()) return false;
        await storeAccountSession(secrets, result.token, result.expiresAt, result.refreshToken);
        releaseAccountRefusal();
        return true;
      });
      return applied ? 'renewed' : 'superseded';
    }
    if (result.kind === 'revoked') {
      const applied = await runExclusive(secrets, async () => {
        if (!owns() || (await getAccountRefreshToken(secrets)) !== refreshToken) return false;
        await wipeAccountSession(secrets);
        await secrets.store(ACCOUNT_TOKEN_EXPIRED_KEY, '1');
        return true;
      });
      if (!applied) return 'superseded';
      notifyAccountTierMayHaveChanged();
      return 'revoked';
    }
    if (result.kind === 'account-unavailable') {
      if (!owns()) return 'superseded';
      // Signing in again only meets the same refusal, so nothing here offers it:
      // the sidebar shows the notice and the page that resolves it.
      heldAccountUnavailable = result.message;
      reportAccountStanding(
        accountStandingFromDeviceRefusal(result.message, result.recoveryUrl, result.reason),
      );
      return 'account-unavailable';
    }
    if (!owns()) return 'superseded';
    return result.kind === 'terms-required' ? 'terms-required' : 'unavailable';
  } finally {
    await lease.release();
  }
}

export type RejectedAccountTokenReview =
  | { kind: 'retry'; token: string }
  | { kind: 'rejected' }
  | { kind: 'unconfirmed' }
  /** `unavailable` is a suspended, locked or deleted account; otherwise terms need accepting. */
  | { kind: 'account-refused'; message: string; unavailable: boolean };

const TERMS_ACCEPTANCE_REQUIRED_MESSAGE =
  'Accept the updated Terms of Service to keep using AGI Cloud. Sign in again to review them.';
const ACCOUNT_UNAVAILABLE_MESSAGE = 'Your AGI Cloud account cannot be used right now.';

/**
 * A single 401 from a data route does not prove the credential is gone. The
 * session is only dropped after the credential was renewed and the renewed one
 * was refused too, or when the renewal itself says the grant is revoked.
 */
export async function reviewRejectedAccountToken(
  secrets: vscode.SecretStorage,
  rejectedToken: string,
): Promise<RejectedAccountTokenReview> {
  if ((await getAccountRefreshToken(secrets)) === undefined) {
    return { kind: 'retry', token: rejectedToken };
  }
  const renewal = await renewAccountSession(secrets, rejectedToken);
  if (renewal === 'revoked') return { kind: 'rejected' };
  if (renewal === 'account-unavailable') {
    return {
      kind: 'account-refused',
      message: heldAccountUnavailable ?? ACCOUNT_UNAVAILABLE_MESSAGE,
      unavailable: true,
    };
  }
  if (renewal === 'terms-required') {
    return {
      kind: 'account-refused',
      message: TERMS_ACCEPTANCE_REQUIRED_MESSAGE,
      unavailable: false,
    };
  }
  if (renewal === 'renewed' || renewal === 'superseded') {
    const current = await secrets.get(ACCOUNT_TOKEN_KEY);
    if (current === undefined || current === '') return { kind: 'rejected' };
    return current === rejectedToken ? { kind: 'unconfirmed' } : { kind: 'retry', token: current };
  }
  return { kind: 'unconfirmed' };
}

export async function confirmAccountTokenRejected(
  secrets: vscode.SecretStorage,
  token: string,
): Promise<void> {
  notifyAccountTierMayHaveChanged();
  await invalidateAccountToken(secrets, token);
}

async function getEditorAccountAuthState(secrets: vscode.SecretStorage): Promise<AccountAuthState> {
  const token = await secrets.get(ACCOUNT_TOKEN_KEY);
  if (token === undefined || token === '') {
    return (await secrets.get(ACCOUNT_TOKEN_EXPIRED_KEY)) === '1'
      ? { status: 'expired' }
      : { status: 'signed-out' };
  }

  const rawExpiresAt = await secrets.get(ACCOUNT_TOKEN_EXPIRES_AT_KEY);
  if (rawExpiresAt === undefined || rawExpiresAt === '') {
    return { status: 'signed-in' };
  }
  const expiresAt = Number(rawExpiresAt);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    await invalidateAccountToken(secrets, token);
    return { status: 'expired' };
  }
  return { status: 'signed-in', expiresAt };
}

export async function getAccountAuthState(
  secrets: vscode.SecretStorage,
): Promise<AccountAuthState> {
  const editor = await getEditorAccountAuthState(secrets);
  if (editor.status !== 'signed-out') return editor;
  if (await getAccountRefreshToken(secrets)) return { status: 'expired' };
  const shared = parseSharedAccountSession(await secrets.get(SHARED_ACCOUNT_SESSION_KEY));
  if (!shared) return editor;
  if (!sharedTokenIsCurrent(shared)) return { status: 'expired' };
  return shared.expiresAtMs === undefined
    ? { status: 'signed-in' }
    : { status: 'signed-in', expiresAt: shared.expiresAtMs };
}

type CloudCredential =
  | { kind: 'account'; token: string }
  | { kind: 'api-key'; token: string }
  | { kind: 'none'; accountStatus: 'signed-out' | 'expired' };

async function getCloudCredential(secrets: vscode.SecretStorage): Promise<CloudCredential> {
  const shared = parseSharedAccountSession(await secrets.get(SHARED_ACCOUNT_SESSION_KEY));
  const accountToken = await getAccountToken(secrets, { includeShared: shared !== null });
  if (accountToken) return { kind: 'account', token: accountToken };
  const accountState = await getAccountAuthState(secrets);
  const apiKey = await getApiKey(secrets);
  if (apiKey !== undefined && apiKey !== '') return { kind: 'api-key', token: apiKey };
  return {
    kind: 'none',
    accountStatus: accountState.status === 'expired' ? 'expired' : 'signed-out',
  };
}

const ENDPOINT_ALLOWED_HOSTS = new Set([
  'agiworkforce.com',
  'api.agiworkforce.com',
  'staging.agiworkforce.com',
]);

export function validateEndpointUrl(raw: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return undefined;
  }

  // `ftp://localhost` and `ws://localhost` are loopback too, but not an API the CLI can use.
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;

  const isHttps = parsed.protocol === 'https:';
  // URL.hostname keeps the brackets on IPv6 literals, so '::1' would never match.
  const isLocalhost =
    parsed.hostname === 'localhost' ||
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === '[::1]';

  if (!isHttps && !isLocalhost) {
    return undefined;
  }

  if (!isLocalhost && !ENDPOINT_ALLOWED_HOSTS.has(parsed.hostname)) {
    return undefined;
  }

  return raw.replace(/\/+$/, '');
}

function getCloudApiEndpoint(): string {
  return validateEndpointUrl(Config.apiEndpoint()) ?? DEFAULT_ENDPOINT;
}

export function getCloudWebOrigin(): string {
  try {
    return new URL(getCloudApiEndpoint()).origin;
  } catch {
    return new URL(DEFAULT_ENDPOINT).origin;
  }
}

function getModel(): string {
  const selected = cloudUtilityModel();
  if (selected.route === 'local') throw new LocalModelSelectedError(selected.model);
  return selected.model;
}

export function buildCloudUtilityChatCompletionRequest(
  messages: LlmChatMessage[],
  overrideModel?: string,
): CloudUtilityChatCompletionRequest {
  return {
    model: overrideModel ?? getModel(),
    messages,
    stream: true,
    thinking_mode: Config.agentThinking(),
    effort: Config.agentEffort(),
  };
}

const PLAN_GATE_CODES = new Set([
  'developer_surface_plan_required',
  'managed_api_plan_required',
  'managed_chat_plan_required',
  'model_not_available',
  'plan_upgrade_required',
  'subscription_required',
  'subscription_inactive',
]);

export const CLIENT_UPDATE_REQUIRED_STATUS = 426;
const CLIENT_UPDATE_REQUIRED_CODE = 'CLIENT_UPDATE_REQUIRED';

export function parseCloudCompletionError(
  statusCode: number,
  body: string,
  responseHeaders: Record<string, string | string[] | undefined> = {},
): Error {
  let parsed: Record<string, unknown> | undefined;
  try {
    const candidate = JSON.parse(body) as unknown;
    if (candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate)) {
      parsed = candidate as Record<string, unknown>;
    }
  } catch {
    // HTML/proxy responses fall through to a bounded generic message.
  }

  if (
    statusCode === 429 &&
    parsed?.['kind'] === 'paywall' &&
    typeof parsed['feature'] === 'string' &&
    typeof parsed['requiredTier'] === 'string' &&
    typeof parsed['reason'] === 'string'
  ) {
    notifyAccountTierMayHaveChanged();
    return new AgiWorkforcePaywallError(
      parsed['feature'],
      parsed['requiredTier'],
      parsed['reason'],
    );
  }

  const nested =
    parsed?.['error'] !== null &&
    typeof parsed?.['error'] === 'object' &&
    !Array.isArray(parsed?.['error'])
      ? (parsed['error'] as Record<string, unknown>)
      : undefined;
  const code = typeof nested?.['code'] === 'string' ? nested['code'] : undefined;
  if (statusCode === 403) reportAccountStandingFromBody(parsed);
  const message =
    (typeof nested?.['message'] === 'string' ? boundedRefusalText(nested['message']) : undefined) ??
    (typeof parsed?.['message'] === 'string' ? boundedRefusalText(parsed['message']) : undefined);
  const requiredTier =
    typeof nested?.['requiredTier'] === 'string'
      ? nested['requiredTier']
      : typeof nested?.['required_tier'] === 'string'
        ? nested['required_tier']
        : undefined;

  if (statusCode === CLIENT_UPDATE_REQUIRED_STATUS || code === CLIENT_UPDATE_REQUIRED_CODE) {
    const advertised = responseHeaders[MINIMUM_API_VERSION_RESPONSE_HEADER];
    return new AgiWorkforceClientUpdateRequiredError(
      message ??
        `This version of ${PRODUCT_NAMES.code} is older than ${PRODUCT_BRAND} now supports. Update the extension to continue.`,
      typeof advertised === 'string' ? advertised : advertised?.[0],
    );
  }

  const planGateCode = code?.toLowerCase();
  if (statusCode === 403 && planGateCode !== undefined && PLAN_GATE_CODES.has(planGateCode)) {
    notifyAccountTierMayHaveChanged();
    return new AgiWorkforcePaywallError(
      planGateCode.replace(/_(?:plan_)?required$/u, '') || 'managed_cloud',
      requiredTier ?? 'premium',
      message ??
        (planGateCode === 'subscription_inactive'
          ? 'Your AGI Cloud subscription needs billing attention.'
          : 'This AGI Cloud capability is unavailable on your current plan.'),
      planGateCode,
    );
  }

  if (statusCode === 401 || statusCode === 402) notifyAccountTierMayHaveChanged();

  const quotaBlock = classifyManagedQuotaErrorCode(code);
  if (code !== undefined && quotaBlock !== null && quotaBlock.kind !== 'rate_limit') {
    return new AgiWorkforceUsageLimitError(
      message ?? quotaBlock.reason,
      statusCode,
      code,
      quotaBlock,
      readQuotaRecovery(nested?.['recovery']),
    );
  }

  const retryAfter = responseHeaders['retry-after'];
  const retryAfterMs = parseRetryAfterMs(Array.isArray(retryAfter) ? retryAfter[0] : retryAfter);

  return new AgiWorkforceApiError(
    message ??
      (statusCode === 429
        ? 'Too many requests right now. Please wait a moment and try again.'
        : `AGI Cloud request failed (HTTP ${statusCode}).`),
    statusCode,
    code ?? (statusCode === 429 ? 'RATE_LIMITED' : 'HTTP_ERROR'),
    retryAfterMs,
  );
}

function readStreamErrorFields(value: unknown): AgiWorkforceApiError | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const record = value as { message?: unknown; code?: unknown };
  const message =
    (typeof record.message === 'string' ? boundedRefusalText(record.message) : undefined) ??
    'AGI Cloud could not finish this response.';
  const code = typeof record.code === 'string' && record.code !== '' ? record.code : 'STREAM_ERROR';
  return new AgiWorkforceApiError(message, undefined, code);
}

function streamFailure(frame: unknown): AgiWorkforceApiError | undefined {
  if (typeof frame !== 'object' || frame === null) return undefined;
  const record = frame as {
    type?: unknown;
    error?: unknown;
    choices?: Array<{ delta?: { x_stream_error?: unknown }; finish_reason?: unknown }>;
  };
  const topLevel = readStreamErrorFields(record.type === 'error' ? record : record.error);
  if (topLevel !== undefined) return topLevel;
  const choice = Array.isArray(record.choices) ? record.choices[0] : undefined;
  const inBand = readStreamErrorFields(choice?.delta?.x_stream_error);
  if (inBand !== undefined) return inBand;
  return choice?.finish_reason === 'error'
    ? new AgiWorkforceApiError(
        'AGI Cloud could not finish this response.',
        undefined,
        'STREAM_ERROR',
      )
    : undefined;
}

function httpsPostStream(
  urlString: string,
  headers: Record<string, string>,
  body: string,
  onChunk: (chunk: ChatCompletionChunk) => void,
  token: vscode.CancellationToken,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (token.isCancellationRequested) {
      reject(cancelledRequestError());
      return;
    }
    const parsed = new URL(urlString);
    const isHttps = parsed.protocol === 'https:';
    const lib = isHttps ? https : http;

    const options: https.RequestOptions = {
      hostname: parsed.hostname,
      port: parsed.port !== '' ? parseInt(parsed.port, 10) : isHttps ? 443 : 80,
      path: parsed.pathname + parsed.search,
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        Accept: 'text/event-stream',
      },
    };

    const req = lib.request(options, (res) => {
      if ((res.statusCode ?? 0) >= 400) {
        const errorChunks: Buffer[] = [];
        res.on('data', (c: Buffer) => errorChunks.push(c));
        res.on('end', () => {
          cancelListener.dispose();
          const errBody = Buffer.concat(errorChunks).toString('utf8');
          reject(parseCloudCompletionError(res.statusCode ?? 500, errBody, res.headers));
        });
        return;
      }

      const text = new TextDecoder();
      const frames = new ServerSentEventDecoder();
      let finished = false;
      let failure: AgiWorkforceApiError | undefined;
      const deliver = (events: readonly ServerSentEvent[]) => {
        for (const event of events) {
          for (const data of splitJoinedServerSentEventData(event.data)) {
            if (failure !== undefined) return;
            if (data === SSE_DONE_DATA) {
              finished = true;
              continue;
            }
            let frame: unknown;
            try {
              frame = JSON.parse(data);
            } catch {
              continue;
            }
            failure = streamFailure(frame);
            if (failure !== undefined) {
              cancelListener.dispose();
              req.destroy();
              reject(failure);
              return;
            }
            const chunk = frame as ChatCompletionChunk;
            if (typeof chunk.choices?.[0]?.finish_reason === 'string') finished = true;
            onChunk(chunk);
          }
        }
      };

      res.on('data', (chunk: Buffer) => {
        try {
          deliver(frames.push(text.decode(chunk, { stream: true })));
        } catch (error) {
          if (!(error instanceof ServerSentEventFrameLimitError)) throw error;
          cancelListener.dispose();
          req.destroy();
          reject(
            new AgiWorkforceApiError('SSE buffer overflow (malformed stream)', 400, 'HTTP_ERROR'),
          );
        }
      });

      res.on('end', () => {
        cancelListener.dispose();
        deliver(frames.push(text.decode()));
        deliver(frames.finish({ acceptUnterminatedFrame: true }).events);
        if (failure !== undefined) return;
        if (!finished) {
          reject(
            new AgiWorkforceApiError(
              'The AGI Cloud response stopped before it finished, so this result is incomplete and was not used. Try again.',
              undefined,
              'STREAM_INCOMPLETE',
            ),
          );
          return;
        }
        resolve();
      });
      res.on('error', (err) => {
        cancelListener.dispose();
        reject(err);
      });
    });

    req.on('error', (err) => {
      cancelListener.dispose();
      reject(err);
    });

    const cancelListener = token.onCancellationRequested(() => {
      cancelListener.dispose();
      req.destroy(new Error('Request cancelled'));
      reject(cancelledRequestError());
    });

    req.write(body);
    req.end();
  });
}

interface StreamCallbacks {
  onToken: (token: string) => void;
  onDone: () => void;
}

export type ManagedRequestBilling = 'settle-now' | 'deferred';
export type CloudRequestAttempts = 'retry-server-failures' | 'single';

export interface ManagedRequestCompletion {
  requestId: string;
  billing: ManagedRequestBilling;
}

const managedRequestCompleted = new vscode.EventEmitter<ManagedRequestCompletion>();

export const onDidCompleteManagedRequest = managedRequestCompleted.event;

export async function streamChatCompletion(
  secrets: vscode.SecretStorage,
  messages: LlmChatMessage[],
  callbacks: StreamCallbacks,
  cancellationToken: vscode.CancellationToken,
  overrideModel?: string,
  billing: ManagedRequestBilling = 'settle-now',
  attempts: CloudRequestAttempts = 'retry-server-failures',
): Promise<void> {
  const requestBody = buildCloudUtilityChatCompletionRequest(messages, overrideModel);
  const credential = await getCloudCredential(secrets);
  if (credential.kind === 'none') {
    throw new AgiWorkforceApiError(
      credential.accountStatus === 'expired'
        ? 'Your AGI Cloud session expired. Sign in again to continue.'
        : 'Sign in to AGI Cloud to use cloud-backed editor utilities.',
      401,
      'ACCOUNT_AUTH_REQUIRED',
    );
  }

  const endpoint = getCloudApiEndpoint();
  const model = requestBody.model;

  const bodyStr = JSON.stringify(requestBody);

  const idempotencyKey = `agi.vscode.chat.${randomUUID()}`;

  const headersFor = (bearer: string): Record<string, string> => ({
    Authorization: `Bearer ${bearer}`,
    ...platformRequestHeaders(),
    'Idempotency-Key': idempotencyKey,
  });

  const requestStartTime = Date.now();

  if (cancellationToken.isCancellationRequested) throw cancelledRequestError();
  let tokenDelivered = false;
  const send = (bearer: string): Promise<void> =>
    withRetry(
      () =>
        httpsPostStream(
          `${endpoint}/chat/completions`,
          headersFor(bearer),
          bodyStr,
          (chunk) => {
            const content = chunk.choices[0]?.delta?.content;
            if (content !== undefined && content !== '') {
              tokenDelivered = true;
              callbacks.onToken(content);
            }
          },
          cancellationToken,
        ),
      () => !tokenDelivered && !cancellationToken.isCancellationRequested,
      cancellationToken,
      attempts === 'single' ? 0 : undefined,
    );
  const isUnauthorized = (error: unknown): boolean =>
    error instanceof AgiWorkforceApiError && error.statusCode === 401;
  try {
    try {
      await send(credential.token);
    } catch (error) {
      if (!isUnauthorized(error) || credential.kind !== 'account') throw error;
      notifyAccountTierMayHaveChanged();
      const review = await reviewRejectedAccountToken(secrets, credential.token);
      if (review.kind === 'account-refused') {
        throw new AgiWorkforceApiError(
          review.message,
          403,
          review.unavailable ? ErrorCode.ACCOUNT_UNAVAILABLE : 'ACCOUNT_AUTH_REQUIRED',
        );
      }
      if (review.kind === 'unconfirmed') {
        throw new AgiWorkforceApiError(
          t('chatError.couldNotReach', { provider: PRODUCT_BRAND }),
          503,
          'SESSION_CHECK_UNAVAILABLE',
        );
      }
      if (review.kind === 'rejected') throw error;
      try {
        await send(review.token);
      } catch (retryError) {
        if (isUnauthorized(retryError)) await confirmAccountTokenRejected(secrets, review.token);
        throw retryError;
      }
    }
  } catch (error) {
    if (isUnauthorized(error)) {
      notifyAccountTierMayHaveChanged();
      if (credential.kind === 'account') {
        throw new AgiWorkforceApiError(
          'Your AGI Cloud session expired or was revoked. Sign in again to continue.',
          401,
          'ACCOUNT_AUTH_REQUIRED',
        );
      }
      throw new AgiWorkforceApiError(
        'The saved AGI API key was rejected. Check or replace the key.',
        401,
        'INVALID_API_KEY',
      );
    }
    throw error;
  }
  if (credential.kind === 'account') releaseAccountRefusal();
  if (!cancellationToken.isCancellationRequested) {
    callbacks.onDone();
    getModelMetrics().recordRequest(model, Date.now() - requestStartTime);
    managedRequestCompleted.fire({ requestId: idempotencyKey, billing });
  }
}

const TURN_SETTLEMENT_POLL_DELAYS_MS = [0, 500, 1_000, 2_000] as const;

export async function fetchBilledCredits(
  secrets: vscode.SecretStorage,
  requestId: string,
): Promise<number | null> {
  for (const delayMs of TURN_SETTLEMENT_POLL_DELAYS_MS) {
    if (delayMs > 0) await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
    const response = await getAccountJson(
      secrets,
      `/api/usage/turns/${encodeURIComponent(requestId)}`,
    );
    if (response?.kind !== 'ok') return null;
    const parsed = TurnSettlementSchema.safeParse(response.body);
    if (!parsed.success) return null;
    if (parsed.data.status === 'settled') return parsed.data.credits ?? 0;
  }
  return null;
}

export async function chatCompletion(
  secrets: vscode.SecretStorage,
  messages: LlmChatMessage[],
  cancellationToken: vscode.CancellationToken,
  overrideModel?: string,
  billing: ManagedRequestBilling = 'settle-now',
  attempts: CloudRequestAttempts = 'retry-server-failures',
): Promise<string> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const safeResolve = (value: string): void => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    const safeReject = (err: unknown): void => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    };

    const tokens: string[] = [];
    streamChatCompletion(
      secrets,
      messages,
      {
        onToken: (t) => tokens.push(t),
        onDone: () => safeResolve(tokens.join('')),
      },
      cancellationToken,
      overrideModel,
      billing,
      attempts,
    ).catch(safeReject);
  });
}

export interface TierInfo {
  tier: string;
  accountPlanTier?: string;
  subscriptionStatus?: string;
  usagePercentage?: number;
  resetsAt?: string;
  hasUsageRemaining?: boolean;
  usageBuckets?: ManagedUsageBucketReading[];
  creditBalanceCents?: number;
  overageEnabled?: boolean;
}

export interface AccountIdentity {
  displayName: string;
  email: string | null;
  accountType: 'Personal account' | 'Organization account';
  planName: string;
  tier: string;
  subscriptionStatus?: string;
  currentPeriodEnd?: string;
  cancelAtPeriodEnd?: boolean;
  subscriptionSource?: 'none' | 'stripe' | 'apple' | 'google' | 'manual';
  /** Who owns the plan: an organization (a Team or Enterprise seat) or the person. */
  billingOwner?: 'organization' | 'personal';
  capabilityDocument?: EffectiveCapabilityDocumentWire;
}

export function accountIdentityForDisplay(identity: AccountIdentity): AccountIdentity {
  const { capabilityDocument: _capabilityDocument, ...shown } = identity;
  return shown;
}

function unixSecondsToIso(value: number | null): string | undefined {
  if (value === null || !Number.isFinite(value)) return undefined;
  const date = new Date(value * 1_000);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function accountTypeForTier(tier: string): AccountIdentity['accountType'] {
  return isTeamPlanTier(tier) || tier === 'enterprise'
    ? 'Organization account'
    : 'Personal account';
}

export function parseAccountIdentityResponse(raw: unknown): AccountIdentity | undefined {
  const parsed = MeResponseSchema.safeParse(raw);
  if (!parsed.success) return undefined;

  const tier = parsed.data.plan.tier.trim().toLowerCase();
  const email = parsed.data.email?.trim() || null;
  const displayName =
    parsed.data.profile?.display_name?.trim() ||
    parsed.data.name.trim() ||
    email ||
    'AGI Cloud account';
  const planName = parsed.data.plan.display_name.trim() || planDisplayLabel(tier) || 'Unknown';

  const currentPeriodEnd = unixSecondsToIso(parsed.data.plan.current_period_end);
  return {
    displayName,
    email,
    accountType: accountTypeForTier(tier),
    planName,
    tier,
    subscriptionStatus: parsed.data.plan.status,
    ...(currentPeriodEnd === undefined ? {} : { currentPeriodEnd }),
    cancelAtPeriodEnd: parsed.data.plan.cancel_at_period_end === true,
    subscriptionSource: parsed.data.plan.subscription_source ?? 'none',
    ...(parsed.data.plan.billing_owner === undefined
      ? {}
      : { billingOwner: parsed.data.plan.billing_owner }),
    ...(parsed.data.capability_handshake === undefined
      ? {}
      : { capabilityDocument: parsed.data.capability_handshake }),
  };
}

/**
 * Each plan window as a percentage used and its reset; never its allowance in
 * credits (owner decision 2026-12-02). An older server's `credits` block is
 * read only for which windows the plan has (a null five-hour window means
 * none), never for its amounts.
 */
function readUsageBuckets(summary: TierInfoResponse): ManagedUsageBucketReading[] {
  const legacy = summary.credits;
  const windows: ReadonlyArray<{
    bucket: ManagedUsageBucket;
    usedPercentage: number | undefined;
    resetAt: string | null | undefined;
    present: boolean;
  }> = [
    {
      bucket: 'session',
      usedPercentage: summary.session_usage_percentage,
      resetAt: summary.session_reset_at,
      present: legacy === undefined || Boolean(legacy.five_hour),
    },
    {
      bucket: 'weekly',
      usedPercentage: summary.weekly_usage_percentage,
      resetAt: summary.weekly_reset_at,
      present: legacy === undefined || Boolean(legacy.weekly),
    },
    {
      bucket: 'weeklyFlagship',
      usedPercentage: summary.flagship_weekly_usage_percentage,
      resetAt: summary.flagship_weekly_reset_at,
      present: legacy === undefined || Boolean(legacy.flagship_weekly),
    },
    {
      bucket: 'period',
      usedPercentage: summary.usage_percentage,
      resetAt: summary.usage_reset_at,
      present: legacy === undefined || Boolean(legacy.monthly),
    },
  ];

  return windows
    .filter((window) => typeof window.usedPercentage === 'number' && window.present)
    .map((window) => ({
      bucket: window.bucket,
      percentRemaining: 100 - normalizeUsagePercentage(window.usedPercentage),
      resetAt: window.resetAt ?? null,
    }));
}

export function parseTierInfoResponse(raw: unknown): TierInfo | undefined {
  const parsed = TierInfoSchema.safeParse(raw);
  if (!parsed.success) return undefined;

  const effectiveTier = effectivePlanTier(parsed.data.plan_tier, parsed.data.subscription_status);
  const tierInfo: TierInfo = {
    tier: effectiveTier,
    subscriptionStatus: parsed.data.subscription_status,
  };
  if (effectiveTier !== parsed.data.plan_tier) {
    tierInfo.accountPlanTier = parsed.data.plan_tier;
  }
  if (typeof parsed.data.usage_percentage === 'number') {
    tierInfo.usagePercentage = parsed.data.usage_percentage;
  }
  if (typeof parsed.data.usage_reset_at === 'string') {
    tierInfo.resetsAt = parsed.data.usage_reset_at;
  }
  if (typeof parsed.data.has_usage_remaining === 'boolean') {
    tierInfo.hasUsageRemaining = parsed.data.has_usage_remaining;
  }
  const usageBuckets = readUsageBuckets(parsed.data);
  if (usageBuckets.length > 0) {
    tierInfo.usageBuckets = usageBuckets;
  }
  if (typeof parsed.data.credit_balance_cents === 'number') {
    tierInfo.creditBalanceCents = parsed.data.credit_balance_cents;
    tierInfo.overageEnabled = parsed.data.overage_enabled === true;
  }
  return tierInfo;
}

export async function fetchAccountIdentity(
  secrets: vscode.SecretStorage,
): Promise<AccountIdentity | undefined> {
  const accountToken = await getAccountToken(secrets);
  if (accountToken === undefined || accountToken === '') return undefined;

  const url = new URL('/api/me?surface=vscode', getCloudWebOrigin()).toString();
  const response = await sendAccountRequest(
    secrets,
    { kind: 'account', token: accountToken },
    (bearer) => getCloudJson(url, bearer),
  );
  return response.kind === 'ok' ? parseAccountIdentityResponse(response.body) : undefined;
}

type CloudJsonResponse =
  | { kind: 'ok'; body: unknown }
  | { kind: 'http-error'; status: number; message?: string; code?: string; retryAfterMs?: number }
  | { kind: 'unreadable' }
  | { kind: 'unreachable' };

function readHttpErrorBody(
  status: number,
  headers: http.IncomingHttpHeaders,
  raw: string,
): CloudJsonResponse {
  let error: { code?: unknown; message?: unknown } | undefined;
  try {
    const parsed = JSON.parse(raw) as { error?: unknown } | null;
    if (status === 403) reportAccountStandingFromBody(parsed);
    if (parsed?.error !== null && typeof parsed?.error === 'object') {
      error = parsed.error as { code?: unknown; message?: unknown };
    }
  } catch {
    error = undefined;
  }
  const message =
    typeof error?.message === 'string' ? boundedRefusalText(error.message) : undefined;
  const code = typeof error?.code === 'string' ? error.code : undefined;
  const retryAfter = headers['retry-after'];
  const retryAfterMs = parseRetryAfterMs(Array.isArray(retryAfter) ? retryAfter[0] : retryAfter);
  return {
    kind: 'http-error',
    status,
    ...(message === undefined ? {} : { message }),
    ...(code === undefined ? {} : { code }),
    ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
  };
}

function isUnauthorizedResponse(response: CloudJsonResponse): boolean {
  return response.kind === 'http-error' && response.status === 401;
}

/** A usable answer to an account credential proves the account is usable again. */
function settleAccountResponse(
  credential: { kind: 'account' | 'api-key' },
  response: CloudJsonResponse,
): CloudJsonResponse {
  if (credential.kind === 'account' && response.kind === 'ok') releaseAccountRefusal();
  return response;
}

async function sendAccountRequest(
  secrets: vscode.SecretStorage,
  credential: { kind: 'account' | 'api-key'; token: string },
  send: (token: string) => Promise<CloudJsonResponse>,
): Promise<CloudJsonResponse> {
  const first = await send(credential.token);
  if (!isUnauthorizedResponse(first)) return settleAccountResponse(credential, first);
  notifyAccountTierMayHaveChanged();
  if (credential.kind !== 'account') return first;

  const review = await reviewRejectedAccountToken(secrets, credential.token);
  if (review.kind === 'unconfirmed') return { kind: 'unreachable' };
  if (review.kind === 'account-refused') {
    return {
      kind: 'http-error',
      status: 403,
      code: ErrorCode.ACCOUNT_UNAVAILABLE,
      message: review.message,
    };
  }
  if (review.kind === 'rejected') return first;

  const second = await send(review.token);
  if (isUnauthorizedResponse(second)) await confirmAccountTokenRejected(secrets, review.token);
  return settleAccountResponse(credential, second);
}

function getCloudJson(url: string, token: string): Promise<CloudJsonResponse> {
  return new Promise((resolve) => {
    const parsed = new URL(url);
    const isHttps = parsed.protocol === 'https:';
    const lib = isHttps ? https : http;

    const options: https.RequestOptions = {
      hostname: parsed.hostname,
      port: parsed.port !== '' ? parseInt(parsed.port, 10) : isHttps ? 443 : 80,
      path: parsed.pathname + parsed.search,
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...platformRequestHeaders(),
      },
    };

    const req = lib.request(options, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        const status = res.statusCode ?? 0;
        if (status >= 400) {
          resolve(readHttpErrorBody(status, res.headers, Buffer.concat(chunks).toString('utf8')));
          return;
        }
        try {
          resolve({ kind: 'ok', body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
        } catch {
          resolve({ kind: 'unreadable' });
        }
      });
      res.on('error', () => resolve({ kind: 'unreachable' }));
    });

    req.on('error', () => resolve({ kind: 'unreachable' }));
    req.setTimeout(5_000, () => {
      req.destroy();
      resolve({ kind: 'unreachable' });
    });
    req.end();
  });
}

function cloudAccountApiUrl(path: string): string {
  const rootOrigin = getCloudApiEndpoint()
    .replace(/\/api\/llm\/v1$/, '')
    .replace(/\/api\/llm$/, '');
  return `${rootOrigin}${path}`;
}

async function getAccountJson(
  secrets: vscode.SecretStorage,
  path: string,
): Promise<CloudJsonResponse | undefined> {
  const credential = await getCloudCredential(secrets);
  if (credential.kind === 'none') return undefined;
  const url = cloudAccountApiUrl(path);
  return sendAccountRequest(secrets, credential, (bearer) => getCloudJson(url, bearer));
}

export async function fetchTierInfo(secrets: vscode.SecretStorage): Promise<TierInfo | undefined> {
  const response = await getAccountJson(secrets, '/api/usage');
  return response?.kind === 'ok' ? parseTierInfoResponse(response.body) : undefined;
}

export type UsageHistoryResult =
  { kind: 'ready'; history: UsageHistory } | { kind: 'unavailable'; reason: string };

export async function fetchUsageHistory(
  secrets: vscode.SecretStorage,
): Promise<UsageHistoryResult> {
  const response = await getAccountJson(secrets, '/api/usage/history');
  if (response === undefined) {
    return { kind: 'unavailable', reason: 'Sign in to AGI Cloud to see your usage history.' };
  }
  if (response.kind === 'ok') {
    const parsed = UsageHistorySchema.safeParse(response.body);
    return parsed.success
      ? { kind: 'ready', history: parsed.data }
      : {
          kind: 'unavailable',
          reason: 'AGI Cloud returned usage history this editor cannot read.',
        };
  }
  if (response.kind === 'http-error') {
    const serverText =
      response.message !== undefined &&
      (response.status === 503 || accountRefusalKind(response.code) !== undefined)
        ? response.message
        : undefined;
    return {
      kind: 'unavailable',
      reason:
        serverText ??
        (response.status === 401
          ? 'Your AGI Cloud session expired. Sign in again to see usage history.'
          : `Usage history is unavailable right now (HTTP ${response.status}).`),
    };
  }
  return { kind: 'unavailable', reason: 'AGI Cloud could not be reached for usage history.' };
}
