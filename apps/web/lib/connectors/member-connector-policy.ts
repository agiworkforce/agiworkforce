import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { NextRequest } from 'next/server';

import { createError } from '@/lib/errors';
import { evaluateConnectorPolicyForUser } from '@/lib/services/connector-policy-gate';

/**
 * The workspace connector policy, checked before a member's stored grant is used outside chat:
 * saving or exporting to Drive or OneDrive, the Drive picker and project Drive imports. Chat
 * applies the same gate before it lists or runs a connector's tools, so the allow and block list,
 * an unconfirmed email and the kill switch bind here as they do there.
 */
export async function assertMemberConnectorAllowed(params: {
  db: DatabaseAdapter;
  userId: string;
  organizationId?: string | null;
  request: NextRequest;
  surface?: string | null;
  connectorId: string;
}): Promise<void> {
  const decision = await evaluateConnectorPolicyForUser({
    db: params.db,
    userId: params.userId,
    connectorId: params.connectorId,
    request: params.request,
    surface: params.surface ?? null,
    ...(params.organizationId === undefined ? {} : { organizationId: params.organizationId }),
  });
  if (!decision.allowed) throw createError.forbidden(decision.reason).asUserSafe();
}
