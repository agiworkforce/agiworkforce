import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  CLOUD_CODE_NETWORK_ACCESS,
  type CloudCodeNetworkAccess,
  type CreateCloudCodeSessionInput,
} from '@agiworkforce/types';
import { createError } from '@/lib/errors';
import { InvalidExtraEgressHostsError, normalizeExtraEgressHosts } from '@/lib/e2b/egress-hosts';
import { e2bProvisioningReady } from '@/lib/e2b/gate';
import {
  HARNESS_CREDENTIAL_UNAVAILABLE_CODE,
  NETWORK_ACCESS_REQUIRES_PROXY_CODE,
  egressNeedsProxy,
  harnessCredentialIsAvailable,
} from '@/lib/e2b/network-policy';
import { harnessTemplates } from '@/lib/e2b/templates';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  createCloudCodeSession,
  type CloudCodeOwner,
  type OpenedCloudCodeSession,
} from '@/lib/services/cloud-code-session-service';
import { rethrowCloudCodeError } from '@/lib/services/cloud-code-session-errors';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import {
  buildWorkspaceFeatureGateResponse,
  isManagedComputePrivateBetaEnabled,
} from '@/lib/managed-compute-gate';
import { MANAGED_COMPUTE_UNAVAILABLE_MESSAGE } from '@/lib/managed-compute-unavailable';
import { buildWorkspaceCodeGateResponse } from '@/lib/services/organization-policy-code-gate';
import { authenticatedRequestSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import {
  buildManagedComputeAccessGateResponse,
  evaluateManagedComputeAccess,
} from '@/lib/services/managed-compute-access';

export async function openCloudCodeSession(
  request: NextRequest,
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  body: Record<string, unknown>,
): Promise<Response | OpenedCloudCodeSession> {
  if (!e2bProvisioningReady()) {
    throw createError.capabilityUnavailable(
      'Managed Code is not enabled for this deployment. Use the desktop app for local code.',
    );
  }
  if (!isManagedComputePrivateBetaEnabled()) {
    throw createError.capabilityUnavailable(MANAGED_COMPUTE_UNAVAILABLE_MESSAGE);
  }

  const requestedNetworkAccess = (CLOUD_CODE_NETWORK_ACCESS as readonly unknown[]).includes(
    body['networkAccess'],
  )
    ? (body['networkAccess'] as CloudCodeNetworkAccess)
    : null;
  const requestedRuntimeId =
    typeof body['runtimeId'] === 'string' ? body['runtimeId'].trim() || null : null;
  let requestedExtraHosts: string[];
  try {
    requestedExtraHosts = normalizeExtraEgressHosts(body['extraHosts']);
  } catch (error) {
    if (error instanceof InvalidExtraEgressHostsError) throw createError.validation(error.message);
    throw error;
  }
  const requestedExtraHostCount = requestedExtraHosts.length;
  const hasExplicitHarnessCredential =
    typeof body['harnessCredential'] === 'string' && body['harnessCredential'].trim().length > 0;
  if (
    requestedNetworkAccess &&
    egressNeedsProxy(
      requestedNetworkAccess,
      requestedRuntimeId,
      hasExplicitHarnessCredential,
      requestedExtraHostCount,
    )
  ) {
    return NextResponse.json(
      {
        error: {
          message:
            "Full internet access and extra hosts aren't available for this coding agent yet. Choose Trusted hosts or Isolated, or an environment without a coding agent.",
          type: 'invalid_request_error',
          code: NETWORK_ACCESS_REQUIRES_PROXY_CODE,
        },
      },
      { status: 422 },
    );
  }
  if (
    requestedRuntimeId &&
    !harnessCredentialIsAvailable(requestedRuntimeId, hasExplicitHarnessCredential)
  ) {
    const harnessName =
      harnessTemplates().find((harness) => harness.id === requestedRuntimeId)?.name ??
      requestedRuntimeId;
    return NextResponse.json(
      {
        error: {
          message: `${harnessName} isn't available here with AGI Cloud. Use your own key for ${harnessName} or choose another coding agent.`,
          type: 'invalid_request_error',
          code: HARNESS_CREDENTIAL_UNAVAILABLE_CODE,
        },
      },
      { status: 422 },
    );
  }
  const featureGate = await buildWorkspaceFeatureGateResponse(
    owner.userId,
    request,
    'code',
    authenticatedRequestSurface(request),
  );
  if (featureGate) return featureGate;

  const codeGate = await buildWorkspaceCodeGateResponse(
    db,
    owner.userId,
    { act: 'open_cloud_session', surface: authenticatedRequestSurface(request) },
    request,
  );
  if (codeGate) return codeGate;

  for (const host of requestedExtraHosts) {
    const hostGate = await buildWorkspaceCodeGateResponse(
      db,
      owner.userId,
      { act: 'reach_host', host },
      request,
    );
    if (hostGate) return hostGate;
  }

  const entitlement = await resolveEntitlementBundle(db, owner.userId);
  const accessDecision = await evaluateManagedComputeAccess(
    db,
    owner.userId,
    entitlement.subscription,
    authenticatedRequestSurface(request),
    { request },
    'code',
  );
  const accessGateResponse = buildManagedComputeAccessGateResponse(accessDecision);
  if (accessGateResponse) return accessGateResponse;
  const planTier = entitlement.plan;
  try {
    return await createCloudCodeSession(
      db,
      owner,
      body as unknown as CreateCloudCodeSessionInput,
      planTier,
    );
  } catch (error) {
    rethrowCloudCodeError(error);
  }
}
