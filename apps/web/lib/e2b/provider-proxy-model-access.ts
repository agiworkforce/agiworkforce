import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { canAccessModelForSubscriptionTier, getModelMetadataById } from '@agiworkforce/types';
import {
  admitManagedCloudRoute,
  type ManagedCloudPolicySource,
} from '@/lib/server/managed-cloud-routing/admission';
import { productionPolicySource } from '@/lib/server/managed-cloud-routing/policy-source';
import { managedRouteIdForHop } from '@/lib/server/managed-cloud-routing/routing-request';
import { evaluateModelAccessForOrganization } from '@/lib/services/model-policy-gate';

export const PROVIDER_PROXY_MODEL_NOT_IN_PLAN_CODE = 'provider_proxy_model_not_in_plan';
const PROVIDER_PROXY_POLICY_UNAVAILABLE_CODE = 'policy_unavailable';
const PROVIDER_PROXY_NO_ROUTE_CODE = 'explicit_route_ineligible';

export type ProviderProxyModelAccess =
  { allowed: true } | { allowed: false; code: string; message: string };

export interface ProviderProxyModelAccessInput {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  planTier: string;
  providerId: string;
  model: string;
  requestedModel: string;
}

/**
 * A coding agent picks its own model, so the proxy applies what a chat turn
 * gets before anything is reserved or forwarded: the person's plan includes the
 * model, the model policy of the workspace that owns the session allows it, and
 * managed admission admits it on the route the session credential dispatches
 * through. The owner organization comes from the session, never from the
 * workspace the person has selected since.
 */
export async function evaluateProviderProxyModelAccess(
  input: ProviderProxyModelAccessInput,
  policySource: ManagedCloudPolicySource = productionPolicySource,
): Promise<ProviderProxyModelAccess> {
  if (!canAccessModelForSubscriptionTier(input.model, input.planTier)) {
    return {
      allowed: false,
      code: PROVIDER_PROXY_MODEL_NOT_IN_PLAN_CODE,
      message: `${input.requestedModel} is not included in your plan. Choose a model your plan includes for this agent.`,
    };
  }
  const vendor = getModelMetadataById(input.model)?.provider ?? input.providerId;
  const policy = await evaluateModelAccessForOrganization(input.db, input.organizationId, {
    provider: vendor,
    modelId: input.model,
    ...(vendor !== input.providerId ? { transportProvider: input.providerId } : {}),
  });
  if (!policy.allowed) return { allowed: false, code: policy.code, message: policy.reason };

  // The proxy forwards to the provider the session credential names, so the
  // model is admitted on exactly that route: the rest of managed admission
  // (zero data retention, the legal exclusion, a region pin, qualification, the
  // cost guard, the kill switches) binds a coding agent as it binds chat.
  const unavailable = {
    allowed: false as const,
    code: PROVIDER_PROXY_NO_ROUTE_CODE,
    message: `${input.requestedModel} is not available through this provider for your workspace. Choose another model for this agent.`,
  };
  const routeId = managedRouteIdForHop({ modelKey: input.model, provider: input.providerId });
  if (!routeId) return unavailable;
  const admission = await admitManagedCloudRoute(
    {
      kind: 'background',
      account: { db: null, userId: input.userId, organizationId: input.organizationId },
      planTier: input.planTier,
      need: { selection: input.model, taskType: 'coding', exactSelection: true, routeId },
    },
    policySource,
  );
  if (admission.status === 'admitted') return { allowed: true };
  if (admission.reason === 'policy_unreadable') {
    return {
      allowed: false,
      code: PROVIDER_PROXY_POLICY_UNAVAILABLE_CODE,
      message: 'Model availability could not be confirmed. Try again in a moment.',
    };
  }
  return { ...unavailable, code: admission.code ?? PROVIDER_PROXY_NO_ROUTE_CODE };
}
