import 'server-only';

import type { NextRequest } from 'next/server';
import type { IdentityRequestAuth } from '@agiworkforce/identity';
import { AppError, ErrorCode, createError, isAppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { logAuthFailure } from '@/lib/security-audit';
import { setTenantScope } from '@/lib/observability/trace-context';
import { assertMfaPolicy } from '@/lib/mfa-policy-gate';
import { assertIpAllowList } from '@/lib/ip-allow-list-gate';
import { ApiKeyService } from '@/lib/services/api-key-service';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  isDeveloperTokenRevoked,
  verifyDeveloperTokenSignature,
} from '@/lib/server/developer-token';
import { apiKeyHasScope, type ApiKeyScope } from '@/lib/api-key-scopes';
import { ApiKeyScopeError } from '@/lib/api-key-scope-error';
import { getIdentityProvider, getRequestIdentity } from '@/lib/server/identity';
import {
  resolveAuthenticatedAccount,
  type AuthenticatedAccount,
} from '@/lib/server/identity-account';
import { accountAccessDecision, type AccountStatus } from '@/lib/auth/account-status';
import { readAccountStatus } from '@/lib/auth/account-lifecycle';
import {
  endSessionPastAbsoluteLifetime,
  endSessionPastIdleLimit,
  isSessionPastAbsoluteLifetime,
  isSessionPastPickedIdleLimit,
} from '@/lib/auth/session-age';
import { getKeyValueStore } from '@/lib/server/key-value';
import { resolveOrgMembershipForOrganization } from '@/lib/services/org-sharing-service';
import { resolveActiveOrganizationId } from '@/lib/services/active-workspace-service';
import { assertTenantNotLockedDown } from '@/lib/feature-flags/tenant-lockdown';
import { getCachedAccountStatus, setCachedAccountStatus } from '@/lib/server/request-context-cache';
import {
  bindSurfaceFromClaims,
  bindTemplateSurfaceFromClaims,
  carriesSurfaceClaim,
  resolveCloudChatSurface,
  type BoundSurface,
} from '@/lib/free-chat-surface-policy';
import { bindAuthenticatedSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import { verifyNativeSessionToken } from '@/lib/server/native-session-token';
import { noteSessionSighting } from '@/lib/server/session-sightings';
import { SURFACE_TOKEN_HEADER } from '@agiworkforce/types';
import {
  assertAccountSecurity,
  isPasskeyRequiredError,
  type AccountSecurityPrincipal,
} from '@/lib/server/account-security/gate';

export { getClerkAuthorizedParties } from '@/lib/clerk-authorized-parties';

/**
 * `userId` is this product's own account id, resolved through the identities
 * bridge (0174); `identityId` is the one (provider, subject) pair it came from.
 */
export interface AuthResult {
  userId: string;
  readonly organizationScope?: {
    readonly userId: string;
    readonly organizationId: string | null;
  };
  identityId?: string;
  sessionIdentity?: { readonly subject: string; readonly sessionId: string | null };
  email?: string;
  surfaceClass?: 'developer';
  boundSurface?: BoundSurface;
  apiKeyId?: string;
}

export interface AuthOptions {
  apiKeyScope?: ApiKeyScope;
  mfaGateExemptForOwner?: boolean;
  mfaEnrollment?: boolean;
  accountSecurityVerification?: boolean;
}

const EXEMPT_ORGANIZATION_ROLE = 'owner';

async function isExemptOrganizationOwner(
  scope: NonNullable<AuthResult['organizationScope']>,
): Promise<boolean> {
  const membership = await resolveOrgMembershipForOrganization(
    getNeonDb(),
    scope.userId,
    scope.organizationId,
  );
  return membership?.role === EXEMPT_ORGANIZATION_ROLE;
}

/**
 * The MFA gate is the one an organization owner must be able to relax without
 * outside help: enabling `requireMfa` while unenrolled, or the ip allow list
 * excluding the owner's own network, would otherwise leave the workspace with
 * no self-service way to turn the policy back off. Only the caller's own
 * exemption opt-in and the requester actually being an owner skip it, and so
 * does a route that enrolls the caller's own second factor, which is how any
 * member meets the policy; the ip allow list is never exempted here.
 */
async function assertMfaPolicyUnlessExemptOwner(
  userId: string,
  organizationScope: AuthResult['organizationScope'],
  enrollment = false,
  sessionIdentity?: AuthResult['sessionIdentity'],
): Promise<void> {
  if (enrollment) return;
  if (organizationScope && (await isExemptOrganizationOwner(organizationScope))) return;
  await assertMfaPolicy(userId, sessionIdentity);
}

const ACCOUNT_STATUS_ATTEMPTS = 2;

/**
 * Per-attempt ceiling for the account-status lookup.
 *
 * This runs on EVERY cookie-authenticated request and is fail-closed, so its
 * latency is the floor for every click in the product. The only bound the pool
 * offers is `connectionTimeoutMillis` (10s), which means a starved pool used to
 * turn one slow dependency into a twenty-second wait followed by a 503, on
 * pages that have nothing to do with billing.
 */
const ACCOUNT_STATUS_DEADLINE_MS = 2_000;

const DEADLINE_EXCEEDED = Symbol('account-status-deadline');

async function withDeadline<T>(
  work: Promise<T>,
  ms: number,
): Promise<T | typeof DEADLINE_EXCEEDED> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<typeof DEADLINE_EXCEEDED>((resolve) => {
        timer = setTimeout(() => resolve(DEADLINE_EXCEEDED), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function assertStatusAllowsAccess(status: string | null): void {
  const decision = accountAccessDecision(status);
  if (decision.allowed) return;
  throw new AppError(ErrorCode.ACCOUNT_UNAVAILABLE, decision.message, 403, {
    reason: decision.reason,
    recoveryPath: decision.recoveryPath,
  });
}

export function isAccountUnavailableError(error: unknown): error is AppError {
  return isAppError(error) && error.code === ErrorCode.ACCOUNT_UNAVAILABLE;
}

/**
 * A workspace locked down during an incident reaches no route. Resolution
 * failures answer "not locked", which is the contract tenant-lockdown.ts states:
 * the switch can only ever take something down deliberately, so a flag-store or
 * lookup outage must not take every account down. Each failure is logged.
 */
async function assertWorkspaceNotLockedDown(userId: string, request?: NextRequest): Promise<void> {
  let organizationId: string | null = null;
  try {
    const resolved = await withDeadline(
      resolveActiveOrganizationId(getNeonDb(), userId, request),
      ACCOUNT_STATUS_DEADLINE_MS,
    );
    if (resolved === DEADLINE_EXCEEDED) {
      logger.warn(
        { userId },
        `workspace lookup for the lockdown gate exceeded ${ACCOUNT_STATUS_DEADLINE_MS}ms; not locked`,
      );
    } else {
      organizationId = resolved;
    }
  } catch (error) {
    logger.warn({ error, userId }, 'workspace lookup for the lockdown gate failed; not locked');
  }
  await assertTenantNotLockedDown(organizationId);
}

// The provider's expiry renews on every use, so without this an over-age session works for ever.
async function assertSessionWithinAbsoluteLifetime(
  userId: string,
  sessionIdentity: AuthResult['sessionIdentity'],
): Promise<void> {
  if (!sessionIdentity?.sessionId) return;
  const { subject, sessionId } = sessionIdentity;
  const identity = getIdentityProvider();
  if (!(await isSessionPastAbsoluteLifetime(identity, sessionId, subject, Date.now()))) return;

  await endSessionPastAbsoluteLifetime(identity, sessionId, userId);
  throw createError.unauthorized();
}

// The limit a person picked in their security settings, enforced from the server's own record of
// when the session's page last reported use (`lib/auth/session-age.ts`): the browser timer cannot
// end a session once its tab is gone. A session whose page never reported is not measured.
async function assertSessionWithinPickedIdleLimit(
  userId: string,
  sessionIdentity: AuthResult['sessionIdentity'],
): Promise<void> {
  if (!sessionIdentity?.sessionId) return;
  const { sessionId } = sessionIdentity;
  let store: ReturnType<typeof getKeyValueStore> = null;
  try {
    store = getKeyValueStore();
  } catch (error) {
    logger.warn({ error, userId }, 'shared store unavailable; idle limit not applied');
  }
  const idle = await isSessionPastPickedIdleLimit(
    { db: getNeonDb(), store },
    userId,
    sessionId,
    Date.now(),
  );
  if (!idle) return;

  await endSessionPastIdleLimit(getIdentityProvider(), sessionId, userId);
  throw createError.unauthorized();
}

async function assertAccountSecurityUnlessVerifying(
  auth: AuthResult,
  principal: AccountSecurityPrincipal,
  options: AuthOptions,
  request: NextRequest,
): Promise<void> {
  if (options.accountSecurityVerification) return;
  const { userId, sessionIdentity } = auth;
  try {
    await assertAccountSecurity(userId, principal);
  } catch (error) {
    if (principal.kind === 'session' && sessionIdentity && isPasskeyRequiredError(error)) {
      noteSessionSighting(userId, sessionIdentity.subject, principal.sessionId, request);
    }
    throw error;
  }
}

export async function assertAccountActive(
  userId: string,
  request?: NextRequest,
  options: Pick<AuthOptions, 'mfaGateExemptForOwner'> = {},
): Promise<AuthResult['organizationScope']> {
  await assertAccountLifecycleActive(userId);
  if (!options.mfaGateExemptForOwner) {
    await assertWorkspaceNotLockedDown(userId, request);
    return undefined;
  }
  return bindOrganizationScope(userId, request);
}

async function bindOrganizationScope(
  userId: string,
  request?: NextRequest,
): Promise<AuthResult['organizationScope']> {
  if (!request) throw createError.unauthorized();
  let organizationId: string | null;
  try {
    const resolved = await withDeadline(
      resolveActiveOrganizationId(getNeonDb(), userId, request),
      ACCOUNT_STATUS_DEADLINE_MS,
    );
    if (resolved === DEADLINE_EXCEEDED) {
      throw new Error(`workspace lookup exceeded ${ACCOUNT_STATUS_DEADLINE_MS}ms`);
    }
    organizationId = resolved;
  } catch (error) {
    if (isAppError(error)) throw error;
    logger.error({ error, userId }, 'workspace scope lookup failed; denying request');
    throw createError.serviceUnavailable(
      'Unable to verify workspace scope. Please try again shortly.',
    );
  }
  await assertTenantNotLockedDown(organizationId);
  return { userId, organizationId };
}

async function assertAccountLifecycleActive(userId: string): Promise<void> {
  const cachedStatus = await getCachedAccountStatus(userId);
  if (cachedStatus !== undefined) {
    assertStatusAllowsAccess(cachedStatus);
    return;
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < ACCOUNT_STATUS_ATTEMPTS; attempt++) {
    let status: AccountStatus | null;
    try {
      const raced = await withDeadline(readAccountStatus(userId), ACCOUNT_STATUS_DEADLINE_MS);
      if (raced === DEADLINE_EXCEEDED) {
        lastError = new Error(`account_status lookup exceeded ${ACCOUNT_STATUS_DEADLINE_MS}ms`);
        continue;
      }
      status = raced;
    } catch (lookupError) {
      lastError = lookupError;
      continue;
    }
    await setCachedAccountStatus(userId, status);
    assertStatusAllowsAccess(status);
    return;
  }

  const failOpen = ['1', 'true', 'on'].includes(
    (process.env['ACCOUNT_STATUS_FAIL_OPEN'] ?? '').toLowerCase(),
  );
  if (failOpen) {
    logger.error(
      { error: lastError, userId },
      'account_status lookup failed; ACCOUNT_STATUS_FAIL_OPEN set, allowing request',
    );
    return;
  }
  logger.error(
    { error: lastError, userId },
    'account_status lookup failed after retry; denying request (fail-closed)',
  );
  throw createError.serviceUnavailable(
    'Unable to verify account status. Please try again shortly.',
  );
}

/**
 * Erasure deletes the profile row, so erasure_tombstones (0103) is the only
 * record that can turn away a provider callback still holding the old subject.
 */
async function accountForSubject(
  subject: string,
  request: NextRequest,
): Promise<AuthenticatedAccount | null> {
  const resolution = await resolveAuthenticatedAccount(subject);
  if (resolution.outcome === 'resolved') return resolution.account;
  if (resolution.outcome === 'erased') {
    await logAuthFailure(request, 'erased_account', resolution.accountId);
  }
  return null;
}

function authResultFor(
  account: AuthenticatedAccount,
  sessionId: string | null,
  email?: string | null,
): AuthResult {
  return {
    userId: account.accountId,
    sessionIdentity: { subject: account.subject, sessionId },
    ...(account.identityId ? { identityId: account.identityId } : {}),
    ...(email ? { email } : {}),
  };
}

interface VerifiedBearer {
  auth: AuthResult;
  principal: AccountSecurityPrincipal;
}

async function verifyBearerToken(
  token: string,
  request: NextRequest,
): Promise<VerifiedBearer | null> {
  const developerToken = verifyDeveloperTokenSignature(token);
  if (developerToken) {
    try {
      if (await isDeveloperTokenRevoked(developerToken)) {
        await logAuthFailure(request, 'revoked_developer_token', developerToken.userId);
        return null;
      }
    } catch (error) {
      logger.error(
        { error, userId: developerToken.userId },
        'Developer token revocation lookup failed; denying request',
      );
      throw createError.serviceUnavailable(
        'Unable to verify device session. Please try again shortly.',
      );
    }
    return {
      auth: {
        userId: developerToken.userId,
        ...(developerToken.email ? { email: developerToken.email } : {}),
        surfaceClass: 'developer',
      },
      principal: { kind: 'device', issuedAtSeconds: developerToken.issuedAt ?? null },
    };
  }

  const identity = getIdentityProvider();

  let authorizedParties: readonly string[];
  try {
    authorizedParties = identity.authorizedParties();
  } catch (error) {
    logger.error(
      { error },
      'Identity authorized parties are not configured; rejecting bearer token unverified for origin',
    );
    return null;
  }

  const claims = await identity.verifySessionToken(token, { authorizedParties });
  if (claims) {
    if (carriesSurfaceClaim(claims.raw)) {
      await logAuthFailure(request, 'surface_token_as_bearer');
      return null;
    }
    const surfaceProof = request.headers.get(SURFACE_TOKEN_HEADER);
    let boundSurface: BoundSurface | null;
    if (surfaceProof === null) {
      boundSurface = bindSurfaceFromClaims(claims.raw);
    } else {
      const proofClaims = await identity.verifySessionToken(surfaceProof, { authorizedParties });
      boundSurface =
        proofClaims && proofClaims.subject === claims.subject
          ? bindTemplateSurfaceFromClaims(proofClaims.raw)
          : null;
      if (!boundSurface) {
        await logAuthFailure(request, 'invalid_surface_token');
        return null;
      }
    }
    const account = await accountForSubject(claims.subject, request);
    if (!account) return null;
    return {
      auth: {
        ...authResultFor(account, claims.sessionId, claims.email),
        ...(boundSurface ? { boundSurface } : {}),
      },
      principal: { kind: 'session', sessionId: claims.sessionId },
    };
  }

  const native = await verifyNativeSessionToken(token, request.headers.get(SURFACE_TOKEN_HEADER));
  if (!native.admitted) {
    if (native.refusal) await logAuthFailure(request, native.refusal);
    return null;
  }
  const account = await accountForSubject(native.claims.subject, request);
  if (!account) return null;
  return {
    auth: {
      ...authResultFor(account, native.claims.sessionId, native.claims.email),
      boundSurface: native.boundSurface,
    },
    principal: { kind: 'session', sessionId: native.claims.sessionId },
  };
}

async function verifyApiKey(
  token: string,
): Promise<(AuthResult & { scopes: readonly string[] }) | null> {
  try {
    const apiKey = await ApiKeyService.verifyKey(token);
    if (!apiKey) return null;
    return { userId: apiKey.user_id, apiKeyId: apiKey.id, scopes: apiKey.scopes };
  } catch (error) {
    logger.error({ error }, 'API key verification failed');
    return null;
  }
}

export async function getClerkAuthUser(
  request: NextRequest,
  options: AuthOptions = {},
): Promise<AuthResult> {
  const authHeader = request.headers.get('authorization');

  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.substring(7);

    if (token.startsWith('sk_live_') || token.startsWith('sk_test_')) {
      const result = await verifyApiKey(token);
      if (result) {
        if (!options.apiKeyScope) {
          throw new ApiKeyScopeError('API keys are not permitted for this endpoint');
        }
        if (!apiKeyHasScope(result.scopes, options.apiKeyScope)) {
          throw new ApiKeyScopeError('API key does not have the required scope');
        }
        const organizationScope = await assertAccountActive(result.userId, request, options);
        setTenantScope({ userId: result.userId });
        await assertMfaPolicyUnlessExemptOwner(
          result.userId,
          organizationScope,
          options.mfaEnrollment,
        );
        await assertIpAllowList(result.userId, request);
        bindAuthenticatedSurface(request, 'api');
        return {
          userId: result.userId,
          apiKeyId: result.apiKeyId,
          ...(organizationScope ? { organizationScope } : {}),
        };
      }
      await logAuthFailure(request, 'invalid_api_key');
      throw createError.unauthorized();
    }

    const verified = await verifyBearerToken(token, request);
    if (verified) {
      const { auth, principal } = verified;
      await assertSessionWithinAbsoluteLifetime(auth.userId, auth.sessionIdentity);
      await assertSessionWithinPickedIdleLimit(auth.userId, auth.sessionIdentity);
      const organizationScope = await assertAccountActive(auth.userId, request, options);
      await assertAccountSecurityUnlessVerifying(auth, principal, options, request);
      setTenantScope({ userId: auth.userId });
      await assertMfaPolicyUnlessExemptOwner(
        auth.userId,
        organizationScope,
        options.mfaEnrollment,
        auth.sessionIdentity,
      );
      await assertIpAllowList(auth.userId, request);
      if (auth.sessionIdentity) {
        noteSessionSighting(
          auth.userId,
          auth.sessionIdentity.subject,
          auth.sessionIdentity.sessionId,
          request,
        );
      }
      bindAuthenticatedSurface(
        request,
        resolveCloudChatSurface(request, auth.surfaceClass, auth.boundSurface ?? null),
      );
      return organizationScope ? { ...auth, organizationScope } : auth;
    }

    throw createError.unauthorized();
  }

  return getCookieSessionAuthUser(request, await getRequestIdentity(), options);
}

export async function getCookieSessionAuthUser(
  request: NextRequest,
  session: IdentityRequestAuth,
  options: AuthOptions = {},
): Promise<AuthResult> {
  const { subject, sessionId } = session;
  const account = subject === null ? null : await accountForSubject(subject, request);
  if (account) {
    const userId = account.accountId;
    const auth = authResultFor(account, sessionId);
    await assertSessionWithinAbsoluteLifetime(userId, auth.sessionIdentity);
    await assertSessionWithinPickedIdleLimit(userId, auth.sessionIdentity);
    const organizationScope = await assertAccountActive(userId, request, options);
    await assertAccountSecurityUnlessVerifying(
      auth,
      { kind: 'session', sessionId },
      options,
      request,
    );
    setTenantScope({ userId });
    await assertMfaPolicyUnlessExemptOwner(
      userId,
      organizationScope,
      options.mfaEnrollment,
      auth.sessionIdentity,
    );
    await assertIpAllowList(userId, request);
    noteSessionSighting(userId, account.subject, sessionId, request);
    bindAuthenticatedSurface(request, resolveCloudChatSurface(request, undefined, 'web'));
    return organizationScope ? { ...auth, organizationScope } : auth;
  }

  throw createError.unauthorized();
}

/**
 * For routes that also serve signed-out callers: no credential answers null, a credential
 * answers only through the account and workspace gate, never as a raw provider subject.
 */
export async function getOptionalAuthUser(
  request: NextRequest,
  options: AuthOptions = {},
): Promise<AuthResult | null> {
  const bearer = request.headers.get('authorization')?.startsWith('Bearer ') === true;
  if (!bearer) {
    let subject: string | null;
    try {
      ({ subject } = await getRequestIdentity());
    } catch (error) {
      logger.warn({ error }, 'Request identity lookup failed; treating the caller as signed out');
      return null;
    }
    if (subject === null) return null;
  }
  try {
    return await getClerkAuthUser(request, options);
  } catch (error) {
    // A gated-out session is served as signed out: support and privacy forms stay reachable
    // to a suspended person, and nothing is attributed to the account.
    if (!bearer && isAppError(error) && (error.statusCode === 401 || error.statusCode === 403)) {
      return null;
    }
    throw error;
  }
}

/**
 * Whose session this is, with none of the account or workspace gates applied. Only for acts that
 * take access away or ask for it back: a suspended account, or one that still owes a second factor
 * or a passkey, is refused everywhere else.
 */
export async function getSessionHolder(request: NextRequest): Promise<{ userId: string }> {
  const { subject, sessionId } = await getRequestIdentity();
  const account = subject === null ? null : await accountForSubject(subject, request);
  if (!account) throw createError.unauthorized();
  await assertSessionWithinAbsoluteLifetime(account.accountId, {
    subject: account.subject,
    sessionId,
  });
  return { userId: account.accountId };
}

export async function getSuspendedAccountUser(request: NextRequest): Promise<{ userId: string }> {
  const { userId } = await getSessionHolder(request);
  const decision = accountAccessDecision(await readAccountStatus(userId));
  if (decision.allowed || decision.reason !== 'suspended') {
    throw createError.forbidden('Only a suspended account can appeal its suspension.');
  }
  return { userId };
}
