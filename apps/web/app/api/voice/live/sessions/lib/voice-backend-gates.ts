import 'server-only';

import type { NextRequest, NextResponse } from 'next/server';
import { getVoiceLiveBackendModel, type ModelMetadata } from '@agiworkforce/types';
import {
  buildManagedComputeGateResponse,
  buildModelPolicyGateResponse,
  buildOrganizationPolicyGateResponse,
} from '@/lib/managed-compute-gate';
import { authenticatedRequestSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import { LIVE_VOICE_FEATURE } from '@/lib/voice/live-voice-billing';

/**
 * The gates a chat turn on this model passes, run for a backend the voice
 * model picker chose: managed compute, the organization's policy and its
 * model policy. The plan's own voice backend is the one the session has
 * always used and is admitted with the live model, so it is not gated again.
 */
export async function liveVoiceBackendGateResponse(input: {
  request: NextRequest;
  userId: string;
  backendModel: ModelMetadata;
  planTier: string;
  gateHeaders: Record<string, string>;
}): Promise<NextResponse | null> {
  const { request, userId, backendModel, gateHeaders } = input;
  if (backendModel.id === getVoiceLiveBackendModel(input.planTier)) return null;
  const provider = String(backendModel.provider);
  const target = { provider, model: backendModel.id, feature: LIVE_VOICE_FEATURE };
  const managed = buildManagedComputeGateResponse(request, target, gateHeaders);
  if (managed) return managed;
  const policy = await buildOrganizationPolicyGateResponse(
    userId,
    request,
    { ...target, surface: authenticatedRequestSurface(request) },
    gateHeaders,
  );
  if (policy) return policy;
  return buildModelPolicyGateResponse(
    userId,
    request,
    { provider, modelId: backendModel.id },
    gateHeaders,
  );
}
