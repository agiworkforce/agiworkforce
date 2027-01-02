import 'server-only';

import type { ConnectorAccount, ConnectorAccountScope } from '@agiworkforce/cloud-contracts';
import { connectIntentOfReturnPath } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getNeonDb } from '@/lib/server/neon-db';
import { logger } from '@/lib/logger';
import { decryptConnectorToken, encryptConnectorToken } from '@/lib/custom-connector-crypto';
import { hashOAuthState } from '@/lib/connectors/pkce';
import { normalizeConnectorAccountKey } from '@/lib/connectors/accounts';

export const PENDING_AUTHORIZATION_TTL_SECONDS = 600;

export interface DiscoveredAuthorizationFacts {
  issuer?: string | null;
  authorizationEndpoint?: string | null;
  tokenEndpoint?: string | null;
  resourceUrl?: string | null;
  mcpUrl?: string | null;
  clientId?: string | null;
  discoveryState?: unknown;
}

export interface ConnectorAccountFacts {
  accountKey?: string | null;
  accountLabel?: string | null;
  accountScope?: ConnectorAccountScope | null;
}

export interface PendingAuthorizationInput
  extends DiscoveredAuthorizationFacts, ConnectorAccountFacts {
  userId: string;
  connectorId: string;
  state: string;
  codeVerifier: string;
  codeChallengeMethod: 'S256' | 'plain';
  redirectUri: string;
  requestedScopes: string[];
  returnPath: string;
  ttlSeconds?: number | undefined;
}

export interface PendingAuthorization extends DiscoveredAuthorizationFacts, ConnectorAccountFacts {
  authorizationId: string;
  userId: string;
  connectorId: string;
  codeVerifier: string;
  redirectUri: string;
  requestedScopes: string[];
  returnPath: string;
}

export async function createPendingAuthorization(input: PendingAuthorizationInput): Promise<void> {
  const db = getNeonDb();
  const ttlSeconds = input.ttlSeconds ?? PENDING_AUTHORIZATION_TTL_SECONDS;
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  await db.execute(
    `delete from public.connector_oauth_authorizations
      where user_id = $1
        and (
          expires_at < now()
          or consumed_at < now() - interval '1 hour'
          or connector_id = $2
        )`,
    [input.userId, input.connectorId],
  );
  await db.execute(
    `insert into public.connector_oauth_authorizations (
       user_id, connector_id, state_hash, code_verifier_enc, code_challenge_method,
       redirect_uri, requested_scopes, return_path, expires_at,
       issuer, authorization_endpoint, token_endpoint, resource_url, mcp_url, client_id,
       discovery_state, account_key, account_label, account_scope
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`,
    [
      input.userId,
      input.connectorId,
      hashOAuthState(input.state),
      encryptConnectorToken(input.codeVerifier, 'oauth-code-verifier'),
      input.codeChallengeMethod,
      input.redirectUri,
      input.requestedScopes,
      input.returnPath,
      expiresAt,
      input.issuer ?? null,
      input.authorizationEndpoint ?? null,
      input.tokenEndpoint ?? null,
      input.resourceUrl ?? null,
      input.mcpUrl ?? null,
      input.clientId ?? null,
      input.discoveryState === undefined ? null : JSON.stringify(input.discoveryState),
      normalizeConnectorAccountKey(input.accountKey),
      input.accountLabel ?? null,
      input.accountScope ?? 'personal',
    ],
  );
}

export async function markAppReturn(userId: string, state: string): Promise<boolean> {
  const rows = await getNeonDb().query<{ id: string }>(
    `update public.connector_oauth_authorizations
        set app_return = true
      where state_hash = $1
        and user_id = $2
        and consumed_at is null
        and expires_at > now()
      returning id`,
    [hashOAuthState(state), userId],
  );
  return rows.length > 0;
}

/**
 * Whether this user's own authorization for `connectorId` that carried the
 * continuation nonce `nonce` in its return path was consumed, and a grant for
 * the connector was written no earlier than that. A yes spends the nonce: the
 * consumed row is deleted in the same step, so a nonce answers completed once
 * and a second ask, or a concurrent one, is told no. Starting any other
 * authorization for the same connector deletes this row too
 * (`createPendingAuthorization`), so a connection made elsewhere never answers
 * for the card that minted the nonce.
 */
export async function spendCompletedConnectIntent(
  userId: string,
  connectorId: string,
  nonce: string,
): Promise<boolean> {
  const db = getNeonDb();
  const rows = await db.query<{ id: string; return_path: string; consumed_at: string | Date }>(
    `select id, return_path, consumed_at
       from public.connector_oauth_authorizations
      where user_id = $1
        and connector_id = $2
        and consumed_at is not null
        and consumed_at > now() - interval '1 hour'
      order by consumed_at desc
      limit 5`,
    [userId, connectorId],
  );
  const consumed = rows.find((row) => connectIntentOfReturnPath(row.return_path) === nonce);
  if (!consumed) return false;
  const grants = await db.query<{ id: string }>(
    `select id
       from public.connector_oauth_grants
      where user_id = $1
        and connector_id = $2
        and revoked_at is null
        and connected_at >= $3
      limit 1`,
    [userId, connectorId, consumed.consumed_at],
  );
  if (grants.length === 0) return false;
  const spent = await db.query<{ id: string }>(
    `delete from public.connector_oauth_authorizations
      where id = $1
        and user_id = $2
        and connector_id = $3
        and consumed_at is not null
      returning id`,
    [consumed.id, userId, connectorId],
  );
  return spent.length === 1;
}

export async function appReturnOwner(state: string): Promise<string | null> {
  const rows = await getNeonDb().query<{ user_id: string }>(
    `select user_id
       from public.connector_oauth_authorizations
      where state_hash = $1
        and app_return
        and consumed_at is null
        and expires_at > now()
      limit 1`,
    [hashOAuthState(state)],
  );
  return rows[0]?.user_id ?? null;
}

export async function pendingAuthorizationOwner(
  state: string,
  connectorId: string,
): Promise<string | null> {
  const rows = await getNeonDb().query<{ user_id: string }>(
    `select user_id
       from public.connector_oauth_authorizations
      where state_hash = $1
        and connector_id = $2
        and consumed_at is null
        and expires_at > now()
      limit 1`,
    [hashOAuthState(state), connectorId],
  );
  return rows[0]?.user_id ?? null;
}

interface PendingAuthorizationRow {
  id: string;
  user_id: string;
  connector_id: string;
  code_verifier_enc: string;
  redirect_uri: string;
  requested_scopes: string[] | null;
  return_path: string;
  issuer: string | null;
  authorization_endpoint: string | null;
  token_endpoint: string | null;
  resource_url: string | null;
  mcp_url: string | null;
  client_id: string | null;
  discovery_state: unknown;
  account_key: string | null;
  account_label: string | null;
  account_scope: ConnectorAccountScope | null;
}

/**
 * The connectors an authorization was started for and never finished: a row
 * that has not been consumed and has not expired. `createPendingAuthorization`
 * writes it, `consumePendingAuthorization` clears it, so an unconsumed row is
 * the whole of the evidence that someone walked away mid-flow.
 */
export async function listPendingConnectorIds(userId: string): Promise<string[]> {
  const rows = await getNeonDb().query<{ connector_id: string }>(
    `select distinct connector_id
       from public.connector_oauth_authorizations
      where user_id = $1
        and consumed_at is null
        and expires_at > now()`,
    [userId],
  );
  return rows.map((row) => row.connector_id);
}

export async function consumePendingAuthorization(
  state: string,
  userId: string,
): Promise<PendingAuthorization | null> {
  const rows = await getNeonDb().query<PendingAuthorizationRow>(
    `update public.connector_oauth_authorizations
        set consumed_at = now()
      where state_hash = $1
        and consumed_at is null
        and expires_at > now()
        and user_id = $2
      returning id, user_id, connector_id, code_verifier_enc, redirect_uri,
                requested_scopes, return_path, issuer, authorization_endpoint,
                token_endpoint, resource_url, mcp_url, client_id, discovery_state,
                account_key, account_label, account_scope`,
    [hashOAuthState(state), userId],
  );

  const row = rows[0];
  if (!row) return null;

  let codeVerifier: string;
  try {
    codeVerifier = decryptConnectorToken(row.code_verifier_enc, 'oauth-code-verifier');
  } catch (error) {
    logger.warn(
      { connectorId: row.connector_id, error: error instanceof Error ? error.message : 'unknown' },
      '[connector-oauth] stored PKCE verifier could not be decrypted, refusing the exchange',
    );
    return null;
  }

  return {
    authorizationId: row.id,
    userId: row.user_id,
    connectorId: row.connector_id,
    codeVerifier,
    redirectUri: row.redirect_uri,
    requestedScopes: row.requested_scopes ?? [],
    returnPath: row.return_path,
    issuer: row.issuer,
    authorizationEndpoint: row.authorization_endpoint,
    tokenEndpoint: row.token_endpoint,
    resourceUrl: row.resource_url,
    mcpUrl: row.mcp_url,
    clientId: row.client_id,
    discoveryState:
      typeof row.discovery_state === 'string'
        ? (JSON.parse(row.discovery_state) as unknown)
        : row.discovery_state,
    accountKey: normalizeConnectorAccountKey(row.account_key),
    accountLabel: row.account_label ?? null,
    accountScope: row.account_scope ?? 'personal',
  };
}

export interface StoredGrantTokens {
  accessToken: string;
  refreshToken: string | null;
  tokenType: string;
  grantedScopes: string[];
  accessTokenExpiresAt: Date | null;
  tokenEndpoint: string;
  issuer?: string | null;
  resourceUrl?: string | null;
  mcpUrl?: string | null;
}

export interface ConnectorAccountIdentity {
  accountKey?: string | null;
  accountLabel?: string | null;
  accountScope?: ConnectorAccountScope | null;
}

/** The credentials taken out of live rows, with whether any of them could not be read. */
export interface CapturedConnectorCredentials {
  tokens: RevocableConnectorToken[];
  incomplete: boolean;
}

/**
 * What a sign-in overwrote: the credential of another account of the provider, `unknown` when the
 * provider left either account unnamed, or null for a first sign-in or the same account again.
 */
export type ReplacedConnectorAccount = CapturedConnectorCredentials | 'unknown' | null;

export type ConnectorGrantWrite =
  { stored: false } | { stored: true; replaced: ReplacedConnectorAccount };

/**
 * An `unknown` account gives no credential back to revoke: if it is the same account, revoking its
 * old token can end the grant that was just written.
 *
 * `onAccountReplaced` runs unless the account is shown to be the same, last in the transaction
 * that writes the new grant, so what belonged to the first account goes with it or nothing is
 * stored.
 */
export async function upsertConnectorOAuthGrant(
  userId: string,
  connectorId: string,
  tokens: StoredGrantTokens,
  account: ConnectorAccountIdentity = {},
  authorizationId?: string,
  onAccountReplaced?: (tx: DatabaseAdapter) => Promise<void>,
): Promise<ConnectorGrantWrite> {
  if (authorizationId === undefined) {
    await writeConnectorOAuthGrant(getNeonDb(), userId, connectorId, tokens, account);
    return { stored: true, replaced: null };
  }
  return getNeonDb().transaction(async (tx) => {
    const live = await tx.query<{ id: string }>(
      `select id
         from public.connector_oauth_authorizations
        where id = $1 and user_id = $2 and connector_id = $3 and consumed_at is not null
        for update`,
      [authorizationId, userId, connectorId],
    );
    if (live.length === 0) return { stored: false };
    const held = await tx.query<RevocableGrantRow>(
      `select access_token_enc, refresh_token_enc, issuer, mcp_url, account_key, account_label
         from public.connector_oauth_grants
        where user_id = $1 and connector_id = $2 and account_key = $3 and revoked_at is null
        for update`,
      [userId, connectorId, normalizeConnectorAccountKey(account.accountKey)],
    );
    await writeConnectorOAuthGrant(tx, userId, connectorId, tokens, account);
    const before = normalizedAccountLabel(held[0]?.account_label);
    const after = normalizedAccountLabel(account.accountLabel);
    const named = before !== null && after !== null;
    if (held.length === 0 || (named && before === after)) return { stored: true, replaced: null };
    await onAccountReplaced?.(tx);
    return { stored: true, replaced: named ? decodeRevocableRows(held, connectorId) : 'unknown' };
  });
}

function normalizedAccountLabel(label: string | null | undefined): string | null {
  return label?.trim().toLowerCase() || null;
}

export async function cancelPendingConnectorAuthorizations(
  userId: string,
  connectorId: string,
  accountKey?: string | null,
): Promise<void> {
  const scoped = accountKey !== undefined && accountKey !== null;
  await getNeonDb().execute(
    `delete from public.connector_oauth_authorizations
      where user_id = $1 and connector_id = $2${scoped ? ' and account_key = $3' : ''}`,
    scoped
      ? [userId, connectorId, normalizeConnectorAccountKey(accountKey)]
      : [userId, connectorId],
  );
}

async function writeConnectorOAuthGrant(
  db: DatabaseAdapter,
  userId: string,
  connectorId: string,
  tokens: StoredGrantTokens,
  account: ConnectorAccountIdentity,
): Promise<void> {
  await db.execute(
    `insert into public.connector_oauth_grants (
       user_id, connector_id, access_token_enc, refresh_token_enc, token_type,
       granted_scopes, access_token_expires_at, token_endpoint,
       issuer, resource_url, mcp_url,
       account_key, account_label, account_scope, is_default,
       connected_at, revoked_at, updated_at
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
               not exists (
                 select 1 from public.connector_oauth_grants existing
                  where existing.user_id = $1
                    and existing.connector_id = $2
                    and existing.account_key <> $12
                    and existing.revoked_at is null
                    and existing.is_default
               ),
               now(), null, now())
     on conflict (user_id, connector_id, account_key) do update set
       access_token_enc = excluded.access_token_enc,
       refresh_token_enc = excluded.refresh_token_enc,
       token_type = excluded.token_type,
       granted_scopes = excluded.granted_scopes,
       access_token_expires_at = excluded.access_token_expires_at,
       token_endpoint = excluded.token_endpoint,
       issuer = excluded.issuer,
       resource_url = excluded.resource_url,
       mcp_url = excluded.mcp_url,
       account_label = excluded.account_label,
       account_scope = excluded.account_scope,
       is_default = excluded.is_default or public.connector_oauth_grants.is_default,
       connected_at = now(),
       revoked_at = null,
       updated_at = now()`,
    [
      userId,
      connectorId,
      encryptConnectorToken(tokens.accessToken, 'oauth-access-token'),
      tokens.refreshToken
        ? encryptConnectorToken(tokens.refreshToken, 'oauth-refresh-token')
        : null,
      tokens.tokenType,
      tokens.grantedScopes,
      tokens.accessTokenExpiresAt?.toISOString() ?? null,
      tokens.tokenEndpoint,
      tokens.issuer ?? null,
      tokens.resourceUrl ?? null,
      tokens.mcpUrl ?? null,
      normalizeConnectorAccountKey(account.accountKey),
      account.accountLabel ?? null,
      account.accountScope ?? 'personal',
    ],
  );
}

export async function updateConnectorOAuthGrantTokens(
  userId: string,
  connectorId: string,
  tokens: Omit<StoredGrantTokens, 'tokenEndpoint'>,
  accountKey?: string | null,
  db: DatabaseAdapter = getNeonDb(),
): Promise<void> {
  const values = [
    userId,
    connectorId,
    encryptConnectorToken(tokens.accessToken, 'oauth-access-token'),
    tokens.refreshToken ? encryptConnectorToken(tokens.refreshToken, 'oauth-refresh-token') : null,
    tokens.tokenType,
    tokens.grantedScopes,
    tokens.accessTokenExpiresAt?.toISOString() ?? null,
  ];
  const scoped = accountKey !== undefined && accountKey !== null;
  await db.execute(
    `update public.connector_oauth_grants
        set access_token_enc = $3,
            refresh_token_enc = coalesce($4, refresh_token_enc),
            token_type = $5,
            granted_scopes = $6,
            access_token_expires_at = $7,
            refreshed_at = now(),
            updated_at = now()
      where user_id = $1 and connector_id = $2 and revoked_at is null${
        scoped ? ' and account_key = $8' : ''
      }`,
    scoped ? [...values, normalizeConnectorAccountKey(accountKey)] : values,
  );
}

export interface ConnectorOAuthGrant {
  connectorId: string;
  accessToken: string;
  refreshToken: string | null;
  tokenType: string;
  grantedScopes: string[];
  accessTokenExpiresAt: Date | null;
  tokenEndpoint: string;
  issuer: string | null;
  resourceUrl: string | null;
  mcpUrl: string | null;
  connectedAt: string;
  updatedAt: string;
  accountKey: string;
  accountLabel: string | null;
  accountScope: ConnectorAccountScope;
  isDefault: boolean;
}

interface GrantRow {
  connector_id: string;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  token_type: string;
  granted_scopes: string[] | null;
  access_token_expires_at: string | null;
  token_endpoint: string;
  issuer: string | null;
  resource_url: string | null;
  mcp_url: string | null;
  connected_at: string;
  updated_at: string;
  account_key: string | null;
  account_label: string | null;
  account_scope: ConnectorAccountScope | null;
  is_default: boolean | null;
}

const GRANT_COLUMNS = `connector_id, access_token_enc, refresh_token_enc, token_type,
                granted_scopes, access_token_expires_at, token_endpoint,
                issuer, resource_url, mcp_url,
                connected_at, updated_at`;
const GRANT_ACCOUNT_COLUMNS = 'account_key, account_label, account_scope, is_default';

const PG_QUERY_CANCELED = '57014';
const PG_LOCK_NOT_AVAILABLE = '55P03';

/**
 * How long a caller waits for another refresh of the same grant. The holder is
 * waiting on one provider token request, which gives up at 10 seconds
 * (`TOKEN_REQUEST_TIMEOUT_MS`), so a healthy holder finishes inside the wait and
 * a waiter then reuses its new token. Past this the holder is stuck, and the
 * waiter answers `unreachable`, which the caller may retry, instead of holding a
 * pooled connection open behind it.
 */
const GRANT_LOCK_WAIT_MS = 15_000;

function isLockWaitCut(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as Record<string, unknown>)['code'];
  return code === PG_QUERY_CANCELED || code === PG_LOCK_NOT_AVAILABLE;
}

export class ConnectorGrantDecryptionError extends Error {
  constructor() {
    super('Stored authorization for this connector could not be decrypted');
    this.name = 'ConnectorGrantDecryptionError';
  }
}

export class ConnectorGrantLockTimeoutError extends Error {
  constructor() {
    super('Another refresh of this connector authorization did not finish in time');
    this.name = 'ConnectorGrantLockTimeoutError';
  }
}

export interface LockedConnectorOAuthGrant {
  grant: ConnectorOAuthGrant | null;
  saveTokens(tokens: Omit<StoredGrantTokens, 'tokenEndpoint'>): Promise<void>;
  revoke(): Promise<boolean>;
  markReauthorizationRequired(): Promise<boolean>;
}

export async function withLockedConnectorOAuthGrant<T>(
  userId: string,
  connectorId: string,
  accountKey: string,
  run: (locked: LockedConnectorOAuthGrant) => Promise<T>,
): Promise<T> {
  const key = normalizeConnectorAccountKey(accountKey);
  return getNeonDb().transaction(async (tx) => {
    let rows: GrantRow[];
    try {
      await tx.execute(`set local lock_timeout = ${GRANT_LOCK_WAIT_MS}`);
      rows = await tx.query<GrantRow>(
        `select ${GRANT_COLUMNS}, ${GRANT_ACCOUNT_COLUMNS}
           from public.connector_oauth_grants
          where user_id = $1 and connector_id = $2 and revoked_at is null and account_key = $3
          limit 1
          for update`,
        [userId, connectorId, key],
      );
    } catch (error) {
      if (isLockWaitCut(error)) throw new ConnectorGrantLockTimeoutError();
      throw error;
    }
    const row = rows[0];
    return run({
      grant: row?.access_token_enc ? decodeGrantRow(row) : null,
      saveTokens: (tokens) => updateConnectorOAuthGrantTokens(userId, connectorId, tokens, key, tx),
      revoke: () => revokeConnectorOAuthGrant(userId, connectorId, key, tx),
      markReauthorizationRequired: () =>
        markConnectorOAuthGrantReauthorizationRequired(userId, connectorId, key, tx),
    });
  });
}

export async function getConnectorOAuthGrant(
  userId: string,
  connectorId: string,
  accountKey?: string | null,
): Promise<ConnectorOAuthGrant | null> {
  const scoped = accountKey !== undefined && accountKey !== null;
  const rows = await getNeonDb().query<GrantRow>(
    `select ${GRANT_COLUMNS}, ${GRANT_ACCOUNT_COLUMNS}
       from public.connector_oauth_grants
      where user_id = $1 and connector_id = $2 and revoked_at is null${
        scoped ? ' and account_key = $3' : ''
      }
      order by is_default desc, connected_at desc
      limit 1`,
    scoped
      ? [userId, connectorId, normalizeConnectorAccountKey(accountKey)]
      : [userId, connectorId],
  );

  const row = rows[0];
  if (!row?.access_token_enc) return null;
  return decodeGrantRow(row);
}

function decodeGrantRow(row: GrantRow): ConnectorOAuthGrant {
  try {
    return {
      connectorId: row.connector_id,
      accessToken: decryptConnectorToken(row.access_token_enc as string, 'oauth-access-token'),
      refreshToken: row.refresh_token_enc
        ? decryptConnectorToken(row.refresh_token_enc, 'oauth-refresh-token')
        : null,
      tokenType: row.token_type,
      grantedScopes: row.granted_scopes ?? [],
      accessTokenExpiresAt: row.access_token_expires_at
        ? new Date(row.access_token_expires_at)
        : null,
      tokenEndpoint: row.token_endpoint,
      issuer: row.issuer,
      resourceUrl: row.resource_url,
      mcpUrl: row.mcp_url,
      connectedAt: row.connected_at,
      updatedAt: row.updated_at,
      accountKey: normalizeConnectorAccountKey(row.account_key),
      accountLabel: row.account_label ?? null,
      accountScope: row.account_scope ?? 'personal',
      isDefault: row.is_default ?? true,
    };
  } catch {
    throw new ConnectorGrantDecryptionError();
  }
}

export interface ConnectorOAuthGrantSummary {
  connectorId: string;
  grantedScopes: string[];
  connectedAt: string;
  updatedAt: string;
  needsReauthorization: boolean;
  accountKey: string;
  accountLabel: string | null;
  accountScope: ConnectorAccountScope;
  isDefault: boolean;
}

interface GrantSummaryRow {
  connector_id: string;
  granted_scopes: string[] | null;
  access_token_expires_at: string | null;
  refresh_token_enc: string | null;
  connected_at: string;
  updated_at: string;
  account_key: string | null;
  account_label: string | null;
  account_scope: ConnectorAccountScope | null;
  is_default: boolean | null;
}

function toGrantSummary(row: GrantSummaryRow, nowMs: number): ConnectorOAuthGrantSummary {
  return {
    connectorId: row.connector_id,
    grantedScopes: row.granted_scopes ?? [],
    connectedAt: row.connected_at,
    updatedAt: row.updated_at,
    needsReauthorization:
      !row.refresh_token_enc &&
      row.access_token_expires_at !== null &&
      new Date(row.access_token_expires_at).getTime() <= nowMs,
    accountKey: normalizeConnectorAccountKey(row.account_key),
    accountLabel: row.account_label ?? null,
    accountScope: row.account_scope ?? 'personal',
    isDefault: row.is_default ?? true,
  };
}

async function queryGrantSummaries(
  userId: string,
  connectorId?: string | null,
): Promise<ConnectorOAuthGrantSummary[]> {
  const rows = await getNeonDb().query<GrantSummaryRow>(
    `select connector_id, granted_scopes, access_token_expires_at,
            refresh_token_enc, connected_at, updated_at, ${GRANT_ACCOUNT_COLUMNS}
       from public.connector_oauth_grants
      where user_id = $1 and revoked_at is null
        and ($2::text is null or connector_id = $2::text)
      order by connected_at desc`,
    [userId, connectorId ?? null],
  );
  const now = Date.now();
  return rows.map((row) => toGrantSummary(row, now));
}

export async function getUserConnectorOAuthGrantSummaries(
  userId: string,
): Promise<ConnectorOAuthGrantSummary[]> {
  return queryGrantSummaries(userId);
}

/**
 * Every account connected for one connector, or for all of them.
 */
/** The mail addresses among the names of a person's accounts of one connector. */
export async function connectorAccountAddresses(
  userId: string,
  connectorId: string,
): Promise<string[]> {
  const accounts = await listConnectorAccounts(userId, connectorId);
  return accounts.flatMap(({ accountLabel }) =>
    accountLabel?.includes('@') ? [accountLabel] : [],
  );
}

export async function listConnectorAccounts(
  userId: string,
  connectorId?: string | null,
): Promise<ConnectorAccount[]> {
  const summaries = await queryGrantSummaries(userId, connectorId ?? null);
  return summaries.map((summary) => ({
    connectorId: summary.connectorId,
    accountKey: summary.accountKey,
    accountLabel: summary.accountLabel,
    scope: summary.accountScope,
    isDefault: summary.isDefault,
    grantedScopes: summary.grantedScopes,
    connectedAt: summary.connectedAt,
    updatedAt: summary.updatedAt,
    needsReauthorization: summary.needsReauthorization,
  }));
}

export interface RevocableConnectorToken {
  accountKey: string;
  token: string;
  tokenTypeHint: 'access_token' | 'refresh_token';
  /** The access token issued alongside `token` when `token` is the refresh token. */
  companionAccessToken: string | null;
  issuer: string | null;
  mcpUrl: string | null;
  /** The provider account the grant signs in as, when the provider named it. */
  accountLabel: string | null;
}

type RevocableGrantRow = Pick<
  GrantRow,
  'access_token_enc' | 'refresh_token_enc' | 'account_key' | 'account_label' | 'issuer' | 'mcp_url'
>;

function openRevocable(sealed: string, purpose: 'oauth-access-token' | 'oauth-refresh-token') {
  try {
    return decryptConnectorToken(sealed, purpose);
  } catch {
    return null;
  }
}

/** Readable credentials only; this list does not establish complete upstream revocation. */
export async function listRevocableConnectorTokens(
  userId: string,
  connectorId: string,
  accountKey?: string | null,
): Promise<RevocableConnectorToken[]> {
  const scoped = accountKey !== undefined && accountKey !== null;
  const rows = await getNeonDb().query<RevocableGrantRow>(
    `select access_token_enc, refresh_token_enc, issuer, mcp_url, account_key, account_label
       from public.connector_oauth_grants
      where user_id = $1 and connector_id = $2 and revoked_at is null${
        scoped ? ' and account_key = $3' : ''
      }`,
    scoped
      ? [userId, connectorId, normalizeConnectorAccountKey(accountKey)]
      : [userId, connectorId],
  );

  return decodeRevocableRows(rows, connectorId).tokens;
}

function decodeRevocableRows(
  rows: RevocableGrantRow[],
  connectorId: string,
): CapturedConnectorCredentials {
  const tokens: RevocableConnectorToken[] = [];
  let incomplete = false;
  for (const row of rows) {
    const refreshToken = row.refresh_token_enc
      ? openRevocable(row.refresh_token_enc, 'oauth-refresh-token')
      : null;
    const accessToken = row.access_token_enc
      ? openRevocable(row.access_token_enc, 'oauth-access-token')
      : null;
    if (
      (row.refresh_token_enc != null && refreshToken === null) ||
      (row.access_token_enc != null && accessToken === null)
    ) {
      incomplete = true;
      logger.warn(
        { connectorId },
        '[connector-oauth] a stored credential could not be decrypted for revocation',
      );
    }
    const token = refreshToken ?? accessToken;
    if (token === null) {
      incomplete = true;
      continue;
    }
    if (refreshToken !== null && accessToken === null) {
      incomplete = true;
    }
    tokens.push({
      accountKey: normalizeConnectorAccountKey(row.account_key),
      token,
      tokenTypeHint: refreshToken !== null ? 'refresh_token' : 'access_token',
      companionAccessToken: refreshToken !== null ? accessToken : null,
      issuer: row.issuer ?? null,
      mcpUrl: row.mcp_url ?? null,
      accountLabel: row.account_label ?? null,
    });
  }
  return { tokens, incomplete };
}

/**
 * With no account key this revokes every account of the connector, which is
 * what disconnecting a connector has always meant. Naming one revokes only it
 * and promotes the newest survivor so the connector keeps a default.
 */
export async function revokeConnectorOAuthGrant(
  userId: string,
  connectorId: string,
  accountKey?: string | null,
  db: DatabaseAdapter = getNeonDb(),
): Promise<boolean> {
  const scoped = accountKey !== undefined && accountKey !== null;
  const rows = await db.query<{ connector_id: string }>(
    `update public.connector_oauth_grants
        set revoked_at = now(),
            access_token_enc = null,
            refresh_token_enc = null,
            account_label = null,
            is_default = false,
            results_erased_at = null,
            updated_at = now()
      where user_id = $1 and connector_id = $2 and revoked_at is null${
        scoped ? ' and account_key = $3' : ''
      }
      returning connector_id`,
    scoped
      ? [userId, connectorId, normalizeConnectorAccountKey(accountKey)]
      : [userId, connectorId],
  );
  if (rows.length === 0) return false;
  await promoteConnectorOAuthDefault(userId, connectorId, db);
  return true;
}

/**
 * A grant the provider will no longer refresh stays listed, so the person sees it ask to be
 * reconnected instead of watching it vanish. Its refresh token is dropped and its access token
 * is dated expired, which is what `needsReauthorization` reads; disconnecting still removes it.
 */
export async function markConnectorOAuthGrantReauthorizationRequired(
  userId: string,
  connectorId: string,
  accountKey: string,
  db: DatabaseAdapter = getNeonDb(),
): Promise<boolean> {
  const rows = await db.query<{ connector_id: string }>(
    `update public.connector_oauth_grants
        set refresh_token_enc = null,
            access_token_expires_at = least(coalesce(access_token_expires_at, now()), now()),
            updated_at = now()
      where user_id = $1 and connector_id = $2 and account_key = $3 and revoked_at is null
        and (refresh_token_enc is not null
             or access_token_expires_at is null
             or access_token_expires_at > now())
      returning connector_id`,
    [userId, connectorId, normalizeConnectorAccountKey(accountKey)],
  );
  return rows.length > 0;
}

/**
 * The other connectors this user still has connected through the same OAuth client and on the
 * same provider account, so one revocation would end their access too. A grant whose account
 * the provider never named counts as the same account, the safe side; when any captured grant
 * has no account name, every sibling counts.
 */
export async function listOtherLiveConnectorOAuthGrants(
  userId: string,
  connectorId: string,
  sharing: { connectorIds: readonly string[]; accountLabels: readonly (string | null)[] },
): Promise<string[]> {
  if (sharing.connectorIds.length === 0) return [];
  const labels = sharing.accountLabels.some((label) => label === null)
    ? null
    : [...new Set(sharing.accountLabels.map((label) => (label as string).toLowerCase()))];
  const rows = await getNeonDb().query<{ connector_id: string }>(
    `select distinct connector_id
       from public.connector_oauth_grants
      where user_id = $1 and connector_id <> $2 and revoked_at is null
        and connector_id = any($3::text[])
        and ($4::text[] is null or account_label is null or lower(account_label) = any($4::text[]))
      order by connector_id`,
    [userId, connectorId, [...sharing.connectorIds], labels],
  );
  return rows.map((row) => row.connector_id);
}

async function promoteConnectorOAuthDefault(
  userId: string,
  connectorId: string,
  db: DatabaseAdapter,
): Promise<void> {
  await db.execute(
    `update public.connector_oauth_grants
        set is_default = true, updated_at = now()
      where id = (
        select id from public.connector_oauth_grants
         where user_id = $1 and connector_id = $2 and revoked_at is null
         order by connected_at desc
         limit 1
      )
        and not exists (
          select 1 from public.connector_oauth_grants live
           where live.user_id = $1 and live.connector_id = $2
             and live.revoked_at is null and live.is_default
        )`,
    [userId, connectorId],
  );
}

export async function captureAndRevokeConnectorOAuthGrants(
  userId: string,
  connectorId: string,
  accountKey?: string | null,
): Promise<{ disconnected: boolean; tokens: RevocableConnectorToken[]; incomplete: boolean }> {
  const scoped = accountKey !== undefined && accountKey !== null;
  return getNeonDb().transaction(async (tx) => {
    const rows = await tx.query<RevocableGrantRow & { id: string }>(
      `select id, access_token_enc, refresh_token_enc, issuer, mcp_url, account_key, account_label
         from public.connector_oauth_grants
        where user_id = $1 and connector_id = $2 and revoked_at is null${
          scoped ? ' and account_key = $3' : ''
        }
        order by id
        for update`,
      scoped
        ? [userId, connectorId, normalizeConnectorAccountKey(accountKey)]
        : [userId, connectorId],
    );
    if (rows.length === 0) return { disconnected: false, tokens: [], incomplete: false };
    const captured = decodeRevocableRows(rows, connectorId);
    // Only erase locked rows: a concurrent new authorization was not captured.
    const revoked = await tx.query<{ id: string }>(
      `update public.connector_oauth_grants
          set revoked_at = now(), access_token_enc = null, refresh_token_enc = null,
              account_label = null, is_default = false, results_erased_at = null,
              updated_at = now()
        where user_id = $1 and connector_id = $2 and revoked_at is null
          and id = any($3::uuid[])
        returning id`,
      [userId, connectorId, rows.map((row) => row.id)],
    );
    const capturedIds = new Set(rows.map((row) => row.id));
    const revokedIds = new Set(revoked.map((row) => row.id));
    if (
      revoked.length !== rows.length ||
      capturedIds.size !== rows.length ||
      revokedIds.size !== capturedIds.size ||
      revoked.some((row) => !capturedIds.has(row.id))
    ) {
      throw new Error('Connector grant revocation did not match the locked credentials');
    }
    await promoteConnectorOAuthDefault(userId, connectorId, tx);
    return { disconnected: true, ...captured };
  });
}

/** One row per connector and account, with how many grants carry it. */
export interface ConnectorAccountGrantTally {
  connectorId: string;
  /**
   * A digest of the lower-cased account label, the same for one account on every connector, or
   * null when the provider never named the account. The label itself is not read.
   */
  account: string | null;
  grants: number;
}

/**
 * Every live grant for these connectors across all accounts, grouped by account, plus the
 * people holding an unfinished authorization for one of them while holding no live grant.
 * Returns label digests and counts only, never a label, a token or a user id. Revoked rows stay
 * out, as in every read of this table (check:connector-scopes), although the provider may still
 * count them.
 */
export async function tallyConnectorAccountGrants(connectorIds: readonly string[]): Promise<{
  grants: ConnectorAccountGrantTally[];
  pendingPeople: number;
}> {
  if (connectorIds.length === 0) return { grants: [], pendingPeople: 0 };
  const db = getNeonDb();
  const ids = [...connectorIds];
  const [grants, pending] = await Promise.all([
    db.query<{ connector_id: string; account: string | null; grants: number | string }>(
      `select connector_id, md5(lower(nullif(btrim(account_label), ''))) as account,
              count(*) as grants
         from public.connector_oauth_grants
        where connector_id = any($1::text[]) and revoked_at is null
        group by connector_id, md5(lower(nullif(btrim(account_label), '')))`,
      [ids],
    ),
    db.query<{ people: number | string }>(
      `select count(distinct pending.user_id) as people
         from public.connector_oauth_authorizations pending
        where pending.connector_id = any($1::text[])
          and pending.consumed_at is null
          and pending.expires_at > now()
          and not exists (
            select 1 from public.connector_oauth_grants held
             where held.user_id = pending.user_id
               and held.connector_id = any($1::text[])
               and held.revoked_at is null
          )`,
      [ids],
    ),
  ]);
  return {
    grants: grants.map((row) => ({
      connectorId: row.connector_id,
      account: row.account,
      grants: Number(row.grants),
    })),
    pendingPeople: Number(pending[0]?.people ?? 0),
  };
}

/**
 * Whether this person holds a live grant for one of these connectors, or an unfinished
 * authorization for one.
 */
export async function userHoldsConnectorGrantOrAuthorization(
  userId: string,
  connectorIds: readonly string[],
): Promise<boolean> {
  if (connectorIds.length === 0) return false;
  const rows = await getNeonDb().query<{ held: boolean }>(
    `select exists (
              select 1 from public.connector_oauth_grants
               where user_id = $1 and connector_id = any($2::text[]) and revoked_at is null
            )
         or exists (
              select 1 from public.connector_oauth_authorizations
               where user_id = $1 and connector_id = any($2::text[])
                 and consumed_at is null and expires_at > now()
            ) as held`,
    [userId, [...connectorIds]],
  );
  return rows[0]?.held === true;
}
