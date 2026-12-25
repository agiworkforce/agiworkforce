import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { MANAGED_CLOUD_ORGANIZATION_HEADER } from '@agiworkforce/cloud-contracts';
import {
  trustModeOrStrictest,
  type ResolvedWorkspaceControls,
  type WorkspaceFeature,
} from '@agiworkforce/types';
import { isAppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { MANAGED_COMPUTE_UNAVAILABLE_MESSAGE } from '@/lib/managed-compute-unavailable';
import { recordAuditEvent } from '@/lib/security-audit';
import {
  evaluateProviderEgress,
  type CrossingRefusalReason,
  type ProviderEgressRequest,
} from '@/lib/server/trust-boundary-crossing';
import {
  evaluateModelAccessForRequest,
  modelPolicyRefusalInit,
} from '@/lib/services/model-policy-gate';
import { evaluateSpendLimit } from '@/lib/services/spend-limit-service';
import { resolveEnterpriseFundingOrganizationId } from '@/lib/services/enterprise-funding-organization';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  evaluateActiveWorkspacePolicy,
  evaluateWorkspacePolicyFor,
  resolveEffectiveWorkspaceControls,
  type PolicyGateResult,
} from '@/lib/services/organization-policy-gate';
import {
  isPolicyUnavailable,
  WORKSPACE_POLICY_UNAVAILABLE_DECISION,
  type PolicyAsk,
  type PolicySurface,
  type RequestOriginRules,
} from '@/lib/services/organization-policy-evaluator';
import { serviceUnavailableRetryHeaders } from '@/lib/service-unavailable-retry';

export const MANAGED_COMPUTE_PRIVATE_BETA_ENV = 'AGI_MANAGED_COMPUTE_PRIVATE_BETA';
export const MANAGED_COMPUTE_BETA_HEADER = 'x-agi-managed-compute-beta';
export const MANAGED_COMPUTE_ORG_HEADER = MANAGED_CLOUD_ORGANIZATION_HEADER;

export interface ManagedComputeDescriptor {
  provider: string;
  model: string;
  feature?: string;
  isFreeTrial?: boolean;
}

function headerValue(request: NextRequest, name: string): string | null {
  return request.headers.get(name);
}

export function isManagedComputePrivateBetaEnabled(): boolean {
  const raw = process.env[MANAGED_COMPUTE_PRIVATE_BETA_ENV]?.trim().toLowerCase();
  return raw !== '0' && raw !== 'false' && raw !== 'off';
}

export function buildManagedComputeGateResponse(
  request: NextRequest,
  descriptor: ManagedComputeDescriptor,
  headers?: HeadersInit,
): NextResponse | null {
  const base = {
    provider: descriptor.provider,
    model: descriptor.model,
    feature: descriptor.feature ?? 'managed_compute',
    organization_id: headerValue(request, MANAGED_COMPUTE_ORG_HEADER) ?? 'unscoped',
    checked_at: new Date().toISOString(),
  };

  if (!isManagedComputePrivateBetaEnabled()) {
    logger.warn(
      { feature: base.feature, model: base.model, isFreeTrial: descriptor.isFreeTrial === true },
      '[managed-compute-gate] kill-switch engaged; refusing managed compute',
    );

    return NextResponse.json(
      {
        error: {
          message: MANAGED_COMPUTE_UNAVAILABLE_MESSAGE,
          type: 'managed_compute_private_beta',
          code: 'public_launch_blocked',
        },
        managed_compute: { ...base, allowed: false },
      },
      { status: 403, headers },
    );
  }

  return null;
}

/**
 * The workspace-policy sibling of the kill-switch gate above.
 *
 * Separate function because the two answer different questions and must not be
 * collapsed: the kill-switch is ours and applies to everyone, while this is the
 * customer administrator's decision and applies only inside their workspace. It
 * is async because that decision lives in the database, which is also why it
 * cannot be folded into `buildManagedComputeGateResponse`.
 *
 * Returns null when the request is unscoped or permitted, so callers keep the
 * same `if (response) return response` shape as the gate above.
 */
export async function buildOrganizationPolicyGateResponse(
  userId: string,
  request: NextRequest,
  descriptor: ManagedComputeDescriptor & { surface: PolicySurface },
  headers?: HeadersInit,
): Promise<NextResponse | null> {
  let decision;
  try {
    decision = await evaluateActiveWorkspacePolicy(
      getNeonDb(),
      userId,
      { resource: 'managed_compute', surface: descriptor.surface },
      request,
    );
  } catch (error) {
    logger.error(
      { error, userId, feature: descriptor.feature ?? 'managed_compute' },
      '[managed-compute-gate] workspace policy unavailable; request denied',
    );
    decision = { ...WORKSPACE_POLICY_UNAVAILABLE_DECISION, organizationId: null };
  }

  if (decision.allowed) return null;

  logger.warn(
    {
      userId,
      organizationId: decision.organizationId,
      code: decision.code,
      feature: descriptor.feature ?? 'managed_compute',
      surface: descriptor.surface,
    },
    '[managed-compute-gate] denied by workspace policy',
  );

  return NextResponse.json(
    {
      error: {
        message: decision.reason,
        type: 'organization_policy',
        code: decision.code,
      },
      managed_compute: {
        provider: descriptor.provider,
        model: descriptor.model,
        feature: descriptor.feature ?? 'managed_compute',
        organization_id: decision.organizationId ?? 'unscoped',
        checked_at: new Date().toISOString(),
        allowed: false,
      },
    },
    { status: isPolicyUnavailable(decision) ? 503 : 403, headers },
  );
}

async function decideWorkspacePolicy(
  userId: string,
  request: NextRequest,
  ask: PolicyAsk,
  logScope: string,
): Promise<PolicyGateResult> {
  try {
    return await evaluateActiveWorkspacePolicy(getNeonDb(), userId, ask, request);
  } catch (error) {
    logger.error(
      { error, userId, resource: ask.resource },
      `[${logScope}] policy unavailable; denied`,
    );
    return { ...WORKSPACE_POLICY_UNAVAILABLE_DECISION, organizationId: null };
  }
}

function workspacePolicyRefusal(
  decision: PolicyGateResult,
  detail: Record<string, unknown>,
  headers?: HeadersInit,
): NextResponse {
  const unavailable = isPolicyUnavailable(decision);
  const responseHeaders = new Headers(headers);
  if (unavailable) {
    for (const [name, value] of Object.entries(serviceUnavailableRetryHeaders())) {
      responseHeaders.set(name, value);
    }
  }
  return NextResponse.json(
    {
      error: {
        message: decision.reason,
        type: 'organization_policy',
        code: decision.code,
        ...detail,
      },
    },
    { status: unavailable ? 503 : 403, headers: responseHeaders },
  );
}

export async function buildWorkspaceFeatureGateResponse(
  userId: string,
  request: NextRequest,
  feature: WorkspaceFeature,
  surface: PolicySurface,
  headers?: HeadersInit,
  options: { originRules?: RequestOriginRules } = {},
): Promise<NextResponse | null> {
  const decision = await decideWorkspacePolicy(
    userId,
    request,
    {
      resource: 'feature',
      feature,
      surface,
      ...(options.originRules ? { originRules: options.originRules } : {}),
    },
    'workspace-feature',
  );
  if (decision.allowed) return null;

  logger.warn(
    { userId, organizationId: decision.organizationId, code: decision.code, feature, surface },
    '[workspace-feature] denied by workspace policy',
  );
  return workspacePolicyRefusal(decision, { feature }, headers);
}

export function evaluateWorkspaceAccess(
  userId: string,
  request: NextRequest,
  surface: PolicySurface,
): Promise<PolicyGateResult> {
  return decideWorkspacePolicy(
    userId,
    request,
    { resource: 'workspace_access', surface },
    'workspace-access',
  );
}

export async function buildWorkspaceAccessGateResponse(
  userId: string,
  request: NextRequest,
  surface: PolicySurface,
  headers?: HeadersInit,
): Promise<NextResponse | null> {
  const decision = await evaluateWorkspaceAccess(userId, request, surface);
  if (decision.allowed) return null;

  logger.warn(
    { userId, organizationId: decision.organizationId, code: decision.code, surface },
    '[workspace-access] denied by workspace policy',
  );
  return workspacePolicyRefusal(decision, {}, headers);
}

export async function buildChatSyncGateResponse(
  userId: string,
  request: NextRequest,
  surface: PolicySurface,
  headers?: HeadersInit,
): Promise<NextResponse | null> {
  const decision = await decideWorkspacePolicy(
    userId,
    request,
    { resource: 'chat_sync', surface },
    'chat-sync',
  );
  if (decision.allowed) return null;

  logger.warn(
    { userId, organizationId: decision.organizationId, code: decision.code, surface },
    '[chat-sync] denied by workspace policy',
  );
  return workspacePolicyRefusal(decision, {}, headers);
}

const PROVIDER_EGRESS_REFUSALS: Readonly<
  Record<CrossingRefusalReason, { status: number; code: string; message: string }>
> = {
  'secret-in-payload': {
    status: 400,
    code: 'secret_in_payload',
    message:
      'This request carries what looks like a credential. Remove it and send it again: a key that reaches a provider is disclosed to that provider whoever owns the route.',
  },
  'platform-key-not-permitted': {
    status: 403,
    code: 'platform_key_not_permitted',
    message:
      'This conversation runs on your own provider key. The available route would have used our platform key instead, so the call was refused rather than served under a weaker promise.',
  },
  'fallback-needs-approval': {
    status: 403,
    code: 'fallback_needs_approval',
    message:
      'The route you chose is unavailable, and Local mode never falls back on its own. Approve a fallback to continue.',
  },
  'fallback-leaves-trust-boundary': {
    status: 403,
    code: 'fallback_leaves_trust_boundary',
    message:
      'The only available fallback sits outside the trust boundary this conversation was started under, so the call was refused.',
  },
};

/**
 * One decision for every provider call, whichever mode the caller chose. The
 * managed and BYOK paths used to be separated here and each answered for
 * itself, so a fallback could serve a BYOK turn on a platform key.
 *
 * Returns null when the crossing is allowed, so a call site reads the same way
 * as the other gates in this file.
 */
export async function buildProviderEgressGateResponse(
  egress: Omit<ProviderEgressRequest, 'mode'> & { mode: string | null | undefined },
  headers?: HeadersInit,
): Promise<NextResponse | null> {
  const mode = trustModeOrStrictest(egress.mode);
  const outcome = evaluateProviderEgress({ ...egress, mode });
  if (outcome.decision === 'allowed' || outcome.reason === null) return null;

  const refusal = PROVIDER_EGRESS_REFUSALS[outcome.reason];
  logger.warn(
    {
      userId: egress.userId,
      trustMode: mode,
      reason: outcome.reason,
      keyAttribution: egress.routeKeyAttribution,
      detections: outcome.secrets.length,
    },
    '[provider-egress] refused by the trust-mode contract',
  );

  await recordAuditEvent({
    eventType: 'provider_egress_refused',
    userId: egress.userId,
    outcome: 'denied',
    severity: 'warning',
    surface: egress.surface,
    detail: { reason: outcome.reason, scope: mode },
    ...(outcome.audit.correlationId === undefined
      ? {}
      : { correlationId: outcome.audit.correlationId }),
    ...(outcome.audit.causationId === undefined ? {} : { causationId: outcome.audit.causationId }),
    ...(outcome.audit.operationRef === undefined
      ? {}
      : { operationRef: outcome.audit.operationRef }),
    retentionClass: outcome.audit.retentionClass,
  });

  return NextResponse.json(
    {
      error: { message: refusal.message, type: 'trust_boundary', code: refusal.code },
      trust_mode: { mode, allowed: false, reason: outcome.reason },
    },
    { status: refusal.status, headers },
  );
}

export type WorkspaceControlsResolution =
  { ok: true; controls: ResolvedWorkspaceControls | null } | { ok: false; response: NextResponse };

export async function resolveWorkspaceControlsForRequest(
  userId: string,
  request: NextRequest,
  headers?: HeadersInit,
): Promise<WorkspaceControlsResolution> {
  try {
    const effective = await resolveEffectiveWorkspaceControls(getNeonDb(), userId, request);
    return { ok: true, controls: effective?.controls ?? null };
  } catch (error) {
    const status = isAppError(error) ? error.statusCode : 503;
    const decision = status < 500 ? null : WORKSPACE_POLICY_UNAVAILABLE_DECISION;
    logger.error({ error, userId }, '[workspace-controls] unresolved; request denied');
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message:
              decision?.reason ??
              'You are not a member of the selected workspace. Choose a workspace you belong to, then try again.',
            type: 'organization_policy',
            code: decision?.code ?? 'workspace_not_accessible',
          },
        },
        { status: status < 500 ? 403 : 503, headers },
      ),
    };
  }
}

/**
 * Refuses a request whose resolved model the workspace does not permit.
 *
 * Separate from `buildOrganizationPolicyGateResponse` because the two answer at
 * different moments. The policy gate runs on admission, before a model exists;
 * this one runs once the route has picked the model it will actually call, and
 * only that second point can catch a model reached through routing or a
 * provider default rather than by name.
 *
 * Returns null when allowed, so a call site reads the same way as the other
 * gates in this file.
 */
export async function buildModelPolicyGateResponse(
  userId: string,
  request: NextRequest,
  model: { provider: string | null; modelId: string | null },
  headers?: HeadersInit,
): Promise<NextResponse | null> {
  const decision = await evaluateModelAccessForRequest(userId, model, request);
  if (decision.allowed) return null;

  logger.warn(
    { userId, provider: model.provider, model: model.modelId, code: decision.code },
    '[model-policy] request refused by workspace model policy',
  );

  return NextResponse.json(
    {
      error: {
        message: decision.reason,
        type: 'invalid_request_error',
        code: decision.code,
      },
    },
    modelPolicyRefusalInit(decision, headers),
  );
}

async function evaluateExternalSharing(
  userId: string,
  request: NextRequest,
  storedOrganizationIds: readonly (string | null)[],
): Promise<PolicyGateResult> {
  const db = getNeonDb();
  const ask = { resource: 'external_sharing' } as const;
  const active = await evaluateActiveWorkspacePolicy(db, userId, ask, request);
  if (!active.allowed) return active;
  for (const organizationId of new Set(storedOrganizationIds)) {
    if (!organizationId || organizationId === active.organizationId) continue;
    const stored = await evaluateWorkspacePolicyFor(db, userId, organizationId, ask, request);
    if (!stored.allowed) return stored;
  }
  return active;
}

/**
 * Refuses a request that would publish to an anonymous public link when the
 * caller's workspace, or a workspace the shared content is stored under, has
 * turned public sharing off. Routes read the stored workspaces from the rows
 * being shared, so a `personal` workspace selector cannot skip them.
 *
 * Only NEW publication is refused. A link already published stays reachable,
 * because revoking published content is a different decision with different
 * consequences, a member who shared a document with a customer last week
 * should not have it break because an administrator changed a setting today.
 * The policy copy says so, and so does the settings panel.
 */
export async function buildExternalSharingGateResponse(
  userId: string,
  request: NextRequest,
  storedOrganizationIds: readonly (string | null)[] = [],
  headers?: HeadersInit,
): Promise<NextResponse | null> {
  let decision: PolicyGateResult;
  try {
    decision = await evaluateExternalSharing(userId, request, storedOrganizationIds);
  } catch (error) {
    logger.error(
      { error, userId },
      '[external-sharing] workspace policy unavailable; request denied',
    );
    decision = { ...WORKSPACE_POLICY_UNAVAILABLE_DECISION, organizationId: null };
  }

  if (decision.allowed) return null;

  logger.warn({ userId, code: decision.code }, '[external-sharing] refused by workspace policy');

  return NextResponse.json(
    { error: { message: decision.reason, type: 'forbidden', code: decision.code } },
    { status: isPolicyUnavailable(decision) ? 503 : 403, headers },
  );
}

/**
 * Refuses a metered turn the workspace's budget cannot admit: a customer limit
 * set to block that is reached, the organization's spend ceiling reached, or
 * managed spend suspended for billing. `notify` limits never refuse.
 *
 * The binding check runs again at reservation, under the organization lock
 * (0436); this one turns the turn away before any model is chosen. When the
 * budget cannot be resolved or read the turn is refused with 503: a turn that
 * cannot be shown to be within budget must not start spending.
 *
 * The budget is resolved against the funding organization, never the workspace
 * the request selected: a member who has reached the cap could otherwise send
 * `x-agi-organization-id: personal` and keep spending.
 */
export async function buildSpendLimitGateResponse(
  userId: string,
  headers?: HeadersInit,
): Promise<NextResponse | null> {
  let decision;
  try {
    const db = getNeonDb();
    const organizationId = await resolveEnterpriseFundingOrganizationId(db, userId);
    decision = await evaluateSpendLimit(organizationId);
  } catch (error) {
    logger.error({ error, userId }, '[spend-limit] unavailable; request refused');
    return NextResponse.json(
      {
        error: {
          message: 'Managed usage billing is temporarily unavailable.',
          type: 'service_unavailable',
          code: 'billing_unavailable',
        },
      },
      { status: 503, headers },
    );
  }

  if (decision.allowed) return null;

  logger.warn(
    { userId, code: decision.code, spentCredits: decision.state?.spentCredits },
    '[spend-limit] request refused by workspace budget',
  );

  if (decision.code === 'unavailable') {
    return NextResponse.json(
      {
        error: {
          message: decision.reason,
          type: 'service_unavailable',
          code: 'billing_unavailable',
        },
      },
      { status: 503, headers },
    );
  }

  return NextResponse.json(
    {
      error: {
        message: decision.reason,
        type: 'insufficient_quota',
        code:
          decision.code === 'billing_restricted'
            ? 'organization_billing_restricted'
            : decision.code,
      },
    },
    { status: 402, headers },
  );
}
