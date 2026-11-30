import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  EFFECTIVE_WORKSPACE_POLICY_SCHEMA_VERSION,
  type EffectiveWorkspacePolicy,
  type EffectiveWorkspacePolicyResponse,
} from '@agiworkforce/types';

import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { getNeonDb } from '@/lib/server/neon-db';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { resolveEffectiveWorkspaceControls } from '@/lib/services/organization-policy-gate';

export const runtime = 'nodejs';

/**
 * Every member's client reads this, and route restrictions (operators,
 * gateways, processing and storage locations) are enforced on the server for
 * managed traffic, so they are left out: ordinary members never see regions.
 * Administrators read them through the policy route.
 */
function memberVisibleControls(controls: EffectiveWorkspacePolicy): EffectiveWorkspacePolicy {
  const { inference: _serverEnforced, ...visible } = controls;
  if (!Array.isArray(controls.blockingRules)) return visible;
  return {
    ...visible,
    blockingRules: controls.blockingRules.filter((rule) => rule.control !== 'inference'),
  };
}

async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'settings-org');
  if (rateLimitResponse) return rateLimitResponse;

  const { userId } = await getUserScopedDb(request);
  const effective = await resolveEffectiveWorkspaceControls(getNeonDb(), userId, request);

  const etag = effective
    ? `"v${EFFECTIVE_WORKSPACE_POLICY_SCHEMA_VERSION}:${effective.organizationId}:${effective.revision}:${effective.controls.appliedOverrideIds.join(',')}"`
    : `"v${EFFECTIVE_WORKSPACE_POLICY_SCHEMA_VERSION}:unscoped"`;
  const headers = { ETag: etag, 'Cache-Control': 'private, no-cache' };

  if (request.headers.get('if-none-match') === etag) {
    return new NextResponse(null, { status: 304, headers });
  }

  const body: EffectiveWorkspacePolicyResponse = effective
    ? {
        schemaVersion: EFFECTIVE_WORKSPACE_POLICY_SCHEMA_VERSION,
        organizationId: effective.organizationId,
        governed: true,
        revision: effective.revision,
        controls: memberVisibleControls(effective.controls),
        code: {
          ...effective.code,
          // Older clients ignore the restriction discriminator but understand the MCP switch.
          allowMcpServers:
            effective.code.allowMcpServers &&
            !(effective.code.mcpRestrictionActive && effective.code.allowedMcpServers.length === 0),
        },
      }
    : {
        schemaVersion: EFFECTIVE_WORKSPACE_POLICY_SCHEMA_VERSION,
        organizationId: null,
        governed: false,
        revision: 0,
        controls: null,
        code: null,
      };

  return NextResponse.json(body, { headers });
}

export const GET = withErrorHandler(handleGet);

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
