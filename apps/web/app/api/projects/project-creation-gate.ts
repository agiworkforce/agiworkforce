import 'server-only';

import type { NextRequest, NextResponse } from 'next/server';

import { buildWorkspaceFeatureGateResponse } from '@/lib/managed-compute-gate';
import type { PolicySurface } from '@/lib/services/organization-policy-evaluator';

/**
 * The workspace's Projects switch, with its country and surface rules, for
 * every route that creates a project: create, duplicate and sync push.
 */
export function refuseProjectCreation(
  userId: string,
  request: NextRequest,
  surface: PolicySurface | null | undefined,
): Promise<NextResponse | null> {
  return buildWorkspaceFeatureGateResponse(userId, request, 'projects', surface ?? 'unknown');
}
