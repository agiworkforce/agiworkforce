import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import { logger } from '@/lib/logger';
import { buildModelPolicyGateResponse } from '@/lib/managed-compute-gate';
import { serviceUnavailableRetryHeaders } from '@/lib/service-unavailable-retry';
import { getNeonDb } from '@/lib/server/neon-db';
import { resolveActiveOrganizationId } from '@/lib/services/active-workspace-service';
import {
  admitManagedCloudRoute,
  fixedModelRefusalMessage,
  FIXED_MODEL_POLICY_UNREADABLE_MESSAGE,
  type ManagedFixedModelAdmission,
} from './admission';
import type { ManagedCloudPolicySource } from './policy-source';

export const MANAGED_ROUTE_POLICY_UNAVAILABLE_CODE = 'policy_unavailable';

function json(status: number, code: string, message: string, headers?: HeadersInit) {
  const merged = new Headers(headers);
  if (status === 503) {
    for (const [name, value] of Object.entries(serviceUnavailableRetryHeaders())) {
      merged.set(name, value);
    }
  }
  return NextResponse.json(
    {
      error: {
        message,
        type: status === 503 ? 'server_error' : 'invalid_request_error',
        code,
      },
    },
    { status, headers: merged },
  );
}

/** The response a refused fixed-model admission gives, or null when admitted. */
export function managedRouteRefusalResponse(
  admission: ManagedFixedModelAdmission,
  modelId: string,
  headers?: HeadersInit,
): NextResponse | null {
  if (admission.status === 'admitted') return null;
  const message = fixedModelRefusalMessage(admission, modelId);
  switch (admission.reason) {
    case 'policy_unreadable':
      return json(503, MANAGED_ROUTE_POLICY_UNAVAILABLE_CODE, message, headers);
    case 'no_training_route':
      return json(403, 'model_may_train', message, headers);
    case 'no_route':
      return json(403, admission.code ?? 'explicit_route_ineligible', message, headers);
  }
}

/**
 * The gate a call that is not a chat completion passes before its provider is
 * called: the workspace model policy as before, then managed admission on the
 * exact route the call dispatches through, which adds zero data retention, the
 * training opt-out, the legal exclusion, a region pin, qualification and the
 * operator kill switches. Returns null when the call may go ahead.
 */
export async function buildManagedRouteGateResponse(
  userId: string,
  request: NextRequest,
  model: { provider: string; modelId: string },
  headers?: HeadersInit,
  source?: ManagedCloudPolicySource,
): Promise<NextResponse | null> {
  const policyResponse = await buildModelPolicyGateResponse(userId, request, model, headers);
  if (policyResponse) return policyResponse;

  let organizationId: string | null;
  try {
    organizationId = await resolveActiveOrganizationId(getNeonDb(), userId, request);
  } catch (error) {
    logger.error({ error, userId }, '[managed-route-gate] workspace unresolved; call refused');
    return json(
      503,
      MANAGED_ROUTE_POLICY_UNAVAILABLE_CODE,
      FIXED_MODEL_POLICY_UNREADABLE_MESSAGE,
      headers,
    );
  }
  const admission = await admitManagedCloudRoute(
    {
      kind: 'fixed_model',
      account: { db: null, userId, organizationId },
      need: { modelKey: model.modelId, provider: model.provider },
    },
    source,
  );
  return managedRouteRefusalResponse(admission, model.modelId, headers);
}
