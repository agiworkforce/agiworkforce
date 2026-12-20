import 'server-only';

import {
  evaluateConnectorAccess,
  type ConnectorAccessCode,
  type ConnectorAccessDecision,
  type ConnectorAccessPolicy,
} from '@agiworkforce/client-runtime';
import { evaluatePluginAliasesAccess } from '@agiworkforce/client-runtime/plugins';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  CONNECTOR_GOOGLE_ACCOUNT_CAP_CODE,
  CONNECTORS_COMING_SOON_MESSAGE,
  billingPlanCapabilityUpgradeMessage,
  connectorReleased,
  connectorsReleased,
  isUnrecognizedBillingPlanError,
} from '@agiworkforce/types';

import { readPrimaryEmailState, UNCONFIRMED_EMAIL_MESSAGE } from '@/lib/auth/email-confirmation';
import {
  connectorsAllowedWithoutRequest,
  planIncludesConnectors,
} from '@/lib/connectors/connector-capability';
import {
  googleAccountGateRefusalFor,
  withheldGoogleConnectors,
} from '@/lib/connectors/google-account-gate';
import { logger } from '@/lib/logger';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';
import { createError } from '@/lib/errors';
import { resolveActiveOrganizationId } from '@/lib/services/active-workspace-service';
import { readConnectorPolicy } from '@/lib/services/connector-policy-service';

/**
 * @file One place the connect, authorize and create paths ask the same question.
 *
 * The workspace connector policy was consulted only when tools were READ for a
 * chat turn: `applyConnectorPolicy` filtered the offered catalog and
 * `connectorPolicyAllows` gated capability loading. Nothing asked it on the way
 * IN. A member could start an OAuth flow for a connector the policy forbids,
 * complete it, and have credentials exchanged and stored; the policy only
 * caught up later by hiding the resulting tools. An administrator setting
 * "these connectors only" reads that as binding at the point of connection,
 * because that is the point at which their organization's data starts moving.
 *
 * One gate rather than a copy per route, for the reason the register gives:
 * three routes each re-deriving the organization, reading the policy and
 * interpreting the decision is three places for the interpretation to drift.
 *
 * A policy read failure must not turn an administrator's restriction into an
 * unrestricted connection or credential exchange.
 */
type ConnectorGateRefusalCode =
  | 'connectors_unavailable'
  | 'connectors_coming_soon'
  | 'email_unconfirmed'
  | 'plan_upgrade_required'
  | typeof CONNECTOR_GOOGLE_ACCOUNT_CAP_CODE;

export interface ConnectorPolicyGateResult {
  allowed: boolean;
  code: ConnectorAccessCode | ConnectorGateRefusalCode;
  reason: string;
  organizationId: string | null;
  /** Set when the refusal is an outage worth retrying, not a decision. */
  temporary?: true;
}

const UNGOVERNED: ConnectorPolicyGateResult = {
  allowed: true,
  code: 'ungoverned',
  reason: 'No workspace connector policy applies.',
  organizationId: null,
};

interface ScopedRequest {
  headers: { get(name: string): string | null };
}

interface WorkspacePolicyAsk {
  db: DatabaseAdapter;
  userId: string;
  request?: ScopedRequest;
  /**
   * The active workspace, when the caller already has it.
   *
   * `getUserScopedDb` returns it, so the routes that use a scoped database
   * hand it over rather than making this resolve it a second time. `null` is a
   * personal account and answers immediately; omitting it means resolve.
   */
  organizationId?: string | null;
}

async function evaluateWorkspacePolicy(
  params: WorkspacePolicyAsk,
  subject: Record<string, unknown>,
  refusal: string,
  decide: (policy: ConnectorAccessPolicy) => ConnectorAccessDecision,
): Promise<ConnectorPolicyGateResult> {
  const { db, userId } = params;
  if (!userId) throw createError.unauthorized('Sign in to use connectors.');
  if (params.organizationId === null) return UNGOVERNED;

  let organizationId: string | null = params.organizationId ?? null;
  try {
    organizationId ??= await resolveActiveOrganizationId(db, userId, params.request);
    if (!organizationId) return UNGOVERNED;

    const policy = await readConnectorPolicy(db, organizationId);
    if (!policy) return { ...UNGOVERNED, organizationId };

    const decision = decide(policy);
    if (!decision.allowed) {
      logger.info({ userId, organizationId, ...subject, code: decision.code }, refusal);
    }
    return { ...decision, organizationId };
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error), userId, organizationId },
      '[connector-policy] unavailable at connection time; connection refused',
    );
    throw createError.serviceUnavailable('Workspace connector policy is unavailable. Try again.');
  }
}

async function unconfirmedEmailRefusal(userId: string): Promise<ConnectorPolicyGateResult | null> {
  try {
    if ((await readPrimaryEmailState(userId)).confirmed) return null;
  } catch (error) {
    logger.error({ error, userId }, '[connector-policy] account email unreadable');
    return {
      allowed: false,
      code: 'connectors_unavailable',
      reason: 'Your account could not be checked, so nothing was connected. Try again.',
      organizationId: null,
    };
  }
  logger.info({ userId }, '[connector-policy] refused a connection for an unconfirmed email');
  return {
    allowed: false,
    code: 'email_unconfirmed',
    reason: UNCONFIRMED_EMAIL_MESSAGE,
    organizationId: null,
  };
}

export async function evaluateConnectorPolicyForUser(
  params: WorkspacePolicyAsk & {
    connectorId: string | null;
    isCustom?: boolean;
    url?: string | null;
    surface?: string | null;
  },
): Promise<ConnectorPolicyGateResult> {
  if (!connectorsReleased() && !connectorReleased(params.connectorId)) {
    return {
      allowed: false,
      code: 'connectors_coming_soon',
      reason: CONNECTORS_COMING_SOON_MESSAGE,
      organizationId: params.organizationId ?? null,
    };
  }
  if (params.userId) {
    const refusal = await unconfirmedEmailRefusal(params.userId);
    if (refusal) return refusal;
  }
  let organizationId: string | null = params.organizationId ?? null;
  if (params.organizationId === undefined && params.userId) {
    try {
      organizationId = await resolveActiveOrganizationId(params.db, params.userId, params.request);
    } catch (error) {
      logger.error({ error, userId: params.userId }, '[connector-policy] workspace unresolved');
      return {
        allowed: false,
        code: 'connectors_unavailable',
        reason: 'Your workspace could not be confirmed, so nothing was connected. Try again.',
        organizationId: null,
      };
    }
  }
  const planTier = await resolveEntitledPlanTier(params.db, params.userId).catch(
    (error: unknown) => {
      // An unrecognised stored plan is refused as itself, not as an outage.
      if (isUnrecognizedBillingPlanError(error)) throw error;
      logger.error({ error, userId: params.userId }, '[connector-policy] plan unreadable');
      return null;
    },
  );
  if (planTier !== null && !planIncludesConnectors(planTier)) {
    return {
      allowed: false,
      code: 'plan_upgrade_required',
      reason: billingPlanCapabilityUpgradeMessage('connectors'),
      organizationId,
    };
  }

  const connectorsAllowed = await connectorsAllowedWithoutRequest({
    userId: params.userId,
    organizationId,
    planTier,
    surface: params.surface ?? null,
    connectorId: params.connectorId,
  });
  if (!connectorsAllowed) {
    return {
      allowed: false,
      code: 'connectors_unavailable',
      reason: 'Connectors are unavailable right now.',
      organizationId,
    };
  }
  return evaluateWorkspacePolicy(
    { ...params, organizationId },
    { connectorId: params.connectorId },
    '[connector-policy] workspace policy refused a connection before any credential was exchanged',
    (policy) =>
      evaluateConnectorAccess(policy, {
        connectorId: params.connectorId,
        ...(params.isCustom === undefined ? {} : { isCustom: params.isCustom }),
        ...(params.url ? { url: params.url } : {}),
      }),
  );
}

/**
 * The question asked where a NEW authorization starts (the OAuth start route and the connect
 * route), never at the callback, on token refresh or before a tool call: everything
 * `evaluateConnectorPolicyForUser` asks, then Google's limit on users of an unverified OAuth
 * app. A refusal at the callback would come after Google had already counted the account.
 */
export async function evaluateConnectorAuthorizationStart(
  params: Parameters<typeof evaluateConnectorPolicyForUser>[0],
): Promise<ConnectorPolicyGateResult> {
  const decision = await evaluateConnectorPolicyForUser(params);
  if (!decision.allowed || params.isCustom === true) return decision;
  const refusal = await googleAccountGateRefusalFor({
    userId: params.userId,
    connectorId: params.connectorId,
  });
  if (!refusal) return decision;
  return {
    allowed: false,
    code: refusal.code,
    reason: refusal.reason,
    organizationId: decision.organizationId,
    ...(refusal.httpStatus === 503 ? { temporary: true as const } : {}),
  };
}

/**
 * Which of these connectors the member could connect right now, by the same rules as
 * `evaluateConnectorPolicyForUser` but with one email check, one plan read, one kill-switch read
 * and one workspace policy read for the whole list, so a chat turn can say which apps connect now
 * without a refusal waiting at the connect step. Any read that fails answers none, the safe side.
 * Google connectors held back by Google's limit on an unverified app are left out too.
 */
export async function connectableConnectorIdsForUser(
  params: WorkspacePolicyAsk & {
    surface?: string | null;
    connectorIds: readonly string[];
    /** True when the caller already knows the member holds a live Google grant. */
    holdsGoogleGrant?: boolean;
  },
): Promise<Set<string>> {
  const none = new Set<string>();
  const candidates = params.connectorIds.filter(
    (connectorId) => connectorsReleased() || connectorReleased(connectorId),
  );
  if (candidates.length === 0 || !params.userId) return none;
  try {
    if (await unconfirmedEmailRefusal(params.userId)) return none;
    const organizationId =
      params.organizationId === undefined
        ? await resolveActiveOrganizationId(params.db, params.userId, params.request)
        : params.organizationId;
    const planTier = await resolveEntitledPlanTier(params.db, params.userId);
    if (!planIncludesConnectors(planTier)) return none;
    const switchOpen = await connectorsAllowedWithoutRequest({
      userId: params.userId,
      organizationId,
      planTier,
      surface: params.surface ?? null,
      connectorId: candidates[0] ?? null,
    });
    if (!switchOpen) return none;
    const policy = organizationId ? await readConnectorPolicy(params.db, organizationId) : null;
    const permitted = policy
      ? candidates.filter((connectorId) => evaluateConnectorAccess(policy, { connectorId }).allowed)
      : candidates;
    const { offered } = await withheldGoogleConnectors({
      userId: params.userId,
      connectorIds: permitted,
      ...(params.holdsGoogleGrant === undefined
        ? {}
        : { holdsGoogleGrant: params.holdsGoogleGrant }),
    });
    return new Set(offered);
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error), userId: params.userId },
      '[connector-policy] connectable connectors unreadable; none reported',
    );
    return none;
  }
}

/** `pluginKey` may list every alias of one plugin, such as its directory id and slug. */
export async function evaluatePluginPolicyForUser(
  params: WorkspacePolicyAsk & { pluginKey: string | readonly string[] },
): Promise<ConnectorPolicyGateResult> {
  const aliases = typeof params.pluginKey === 'string' ? [params.pluginKey] : params.pluginKey;
  return evaluateWorkspacePolicy(
    params,
    { pluginKey: aliases.join(', ') },
    '[connector-policy] workspace policy refused a plugin before it was installed',
    (policy) => evaluatePluginAliasesAccess(policy, aliases),
  );
}
