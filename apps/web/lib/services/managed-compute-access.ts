import 'server-only';

import {
  BILLING_UNAVAILABLE_CODE,
  managedComputeAccessRefusalStatus,
} from './managed-compute-refusal-status';
import { NextResponse } from 'next/server';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { isEnterprisePlanTier, type WorkspaceFeature } from '@agiworkforce/types';
import {
  MANAGED_CLOUD_ORGANIZATION_HEADER,
  MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
} from '@agiworkforce/cloud-contracts';
import { logger } from '@/lib/logger';
import { isFreePlanTier } from '@/lib/services/free-trial-service';
import { readOrganizationCollectionState } from '@/lib/services/enterprise-collection-state';
import { resolveEnterpriseFundingOrganizationId } from '@/lib/services/enterprise-funding-organization';
import {
  evaluateActiveWorkspacePolicy,
  type PolicyGateResult,
} from '@/lib/services/organization-policy-gate';
import {
  type PolicyAsk,
  type PolicySurface,
  type RequestOriginRules,
} from '@/lib/services/organization-policy-evaluator';
import { evaluateSpendLimit } from '@/lib/services/spend-limit-service';
import {
  resolveSubscriptionAccess,
  type EnterpriseCollectionAccessState,
} from '@/lib/services/subscription-access-policy';
import type { SubscriptionInfo } from '@/lib/services/subscription-service';

interface ScopedRequest {
  headers: { get(name: string): string | null };
}

export type ManagedComputeAccessScope =
  | { request: ScopedRequest }
  | {
      organizationId: string | null;
      /** Skipped by work whose origin was judged when a person started it. */
      originRules?: RequestOriginRules;
    };

export interface ManagedComputeAccessDecision {
  allowed: boolean;
  code: string;
  reason: string;
  organizationId: string | null;
}

const SUBSCRIPTION_ALLOWED: ManagedComputeAccessDecision = Object.freeze({
  allowed: true,
  code: 'allowed',
  reason: 'Subscription is entitled to managed compute.',
  organizationId: null,
});

const BILLING_UNAVAILABLE_REASON = 'Managed usage billing is temporarily unavailable.';

/**
 * Null when the funding organization or its collection state cannot be read:
 * the caller refuses rather than entitling an account whose invoices may have
 * put it past the read-only threshold (D-2026-11-30-26).
 */
async function resolveEnterpriseCollectionAccessState(
  db: DatabaseAdapter,
  userId: string,
): Promise<EnterpriseCollectionAccessState | null> {
  try {
    const organizationId = await resolveEnterpriseFundingOrganizationId(db, userId);
    if (!organizationId) return { readOnly: false };
    const state = await readOrganizationCollectionState(db, organizationId);
    return { readOnly: state.readOnly };
  } catch (error) {
    logger.error(
      { error, userId },
      '[managed-compute-access] enterprise collection state read failed; request refused',
    );
    return null;
  }
}

export async function evaluateManagedComputeSubscriptionAccess(
  db: DatabaseAdapter,
  userId: string,
  subscription: SubscriptionInfo | null,
): Promise<ManagedComputeAccessDecision> {
  if (!subscription || isFreePlanTier(subscription.plan_tier)) return SUBSCRIPTION_ALLOWED;

  const enterpriseCollection = isEnterprisePlanTier(subscription.plan_tier?.toLowerCase())
    ? await resolveEnterpriseCollectionAccessState(db, userId)
    : undefined;
  if (enterpriseCollection === null) {
    return {
      allowed: false,
      code: BILLING_UNAVAILABLE_CODE,
      reason: BILLING_UNAVAILABLE_REASON,
      organizationId: null,
    };
  }

  const access = resolveSubscriptionAccess(
    subscription.status,
    subscription.plan_tier,
    enterpriseCollection,
  );
  if (access.managedExecution) return SUBSCRIPTION_ALLOWED;

  const billingReadOnly = enterpriseCollection?.readOnly === true;
  return {
    allowed: false,
    code: billingReadOnly ? 'billing_read_only' : 'subscription_inactive',
    reason: billingReadOnly
      ? 'Your workspace is read-only: enterprise billing collection is past the read-only threshold. Ask your billing owner to resolve the outstanding invoice.'
      : `Subscription is ${subscription.status}. Please update your payment method.`,
    organizationId: null,
  };
}

/** Stands for a request where there is none: it names the workspace and nothing else. */
export function scopedRequestForOrganization(organizationId: string | null): ScopedRequest {
  const value = organizationId ?? MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE;
  return {
    headers: {
      get(name: string) {
        return name === MANAGED_CLOUD_ORGANIZATION_HEADER ? value : null;
      },
    },
  };
}

/**
 * The workspaces whose budget binds this request: the selected one and the one
 * that funds the caller. Null when the funding workspace cannot be read, so the
 * caller refuses rather than checking a budget that may not be the one paying.
 */
async function resolveBudgetOrganizationIds(
  db: DatabaseAdapter,
  userId: string,
  selectedOrganizationId: string | null,
): Promise<string[] | null> {
  const organizationIds = selectedOrganizationId ? [selectedOrganizationId] : [];
  try {
    const fundingOrganizationId = await resolveEnterpriseFundingOrganizationId(db, userId);
    if (fundingOrganizationId && fundingOrganizationId !== selectedOrganizationId) {
      organizationIds.push(fundingOrganizationId);
    }
  } catch (error) {
    logger.error(
      { error, userId },
      '[managed-compute-access] funding organization unreadable; request refused',
    );
    return null;
  }
  return organizationIds;
}

async function withSpendLimit(
  db: DatabaseAdapter,
  userId: string,
  policyDecision: PolicyGateResult,
): Promise<ManagedComputeAccessDecision> {
  if (!policyDecision.allowed) return policyDecision;
  const organizationIds = await resolveBudgetOrganizationIds(
    db,
    userId,
    policyDecision.organizationId,
  );
  if (organizationIds === null) {
    return {
      allowed: false,
      code: BILLING_UNAVAILABLE_CODE,
      reason: BILLING_UNAVAILABLE_REASON,
      organizationId: policyDecision.organizationId,
    };
  }
  for (const organizationId of organizationIds) {
    const spend = await evaluateSpendLimit(organizationId);
    if (!spend.allowed) {
      const unavailable = spend.code === 'unavailable';
      return {
        allowed: false,
        code: unavailable ? BILLING_UNAVAILABLE_CODE : spend.code,
        reason: unavailable ? BILLING_UNAVAILABLE_REASON : spend.reason,
        organizationId: policyDecision.organizationId,
      };
    }
  }
  return policyDecision;
}

export async function evaluateManagedComputeWorkspaceAccess(
  db: DatabaseAdapter,
  userId: string,
  surface: PolicySurface,
  scope: ManagedComputeAccessScope,
  feature?: WorkspaceFeature,
): Promise<ManagedComputeAccessDecision> {
  const originRules = 'originRules' in scope ? scope.originRules : undefined;
  const origin = originRules ? { originRules } : {};
  const ask: PolicyAsk = { resource: 'managed_compute', surface, ...origin };
  const request =
    'request' in scope ? scope.request : scopedRequestForOrganization(scope.organizationId);
  const policyDecision = await evaluateActiveWorkspacePolicy(db, userId, ask, request);
  if (policyDecision.allowed && feature) {
    const featureDecision = await evaluateActiveWorkspacePolicy(
      db,
      userId,
      { resource: 'feature', feature, surface, ...origin },
      request,
    );
    if (!featureDecision.allowed) return featureDecision;
  }
  return withSpendLimit(db, userId, policyDecision);
}

export async function evaluateManagedComputeAccess(
  db: DatabaseAdapter,
  userId: string,
  subscription: SubscriptionInfo | null,
  surface: PolicySurface,
  scope: ManagedComputeAccessScope,
  feature?: WorkspaceFeature,
): Promise<ManagedComputeAccessDecision> {
  const subscriptionDecision = await evaluateManagedComputeSubscriptionAccess(
    db,
    userId,
    subscription,
  );
  if (!subscriptionDecision.allowed) return subscriptionDecision;
  return evaluateManagedComputeWorkspaceAccess(db, userId, surface, scope, feature);
}

/**
 * The HTTP status for a refused decision: a rule or billing state that could
 * not be read is a retryable outage (503), anything else a refusal (403).
 */
export function buildManagedComputeAccessGateResponse(
  decision: ManagedComputeAccessDecision,
  headers?: HeadersInit,
): NextResponse | null {
  if (decision.allowed) return null;
  return NextResponse.json(
    {
      error: {
        message: decision.reason,
        type: 'invalid_request_error',
        code: decision.code,
      },
    },
    { status: managedComputeAccessRefusalStatus(decision), headers },
  );
}
