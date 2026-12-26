import 'server-only';

import type { NextRequest } from 'next/server';
import { COUNCIL_STARTERS, type CouncilOverviewReply } from '@agiworkforce/cloud-contracts';
import { getTierPolicy } from '@agiworkforce/types';

import { withCorsRoute } from '@/lib/cors';
import { prepareCouncil } from '@/lib/council/prepare';
import { listCouncilPresets } from '@/lib/council/presets';
import { publicCouncilRoles } from '@/lib/council/roles';
import { councilCaller, councilJson, councilPreflight } from '@/lib/council/route';
import { councilBounds, withinCouncilBounds } from '@/lib/council/settings';
import { e2bProvisioningReady } from '@/lib/e2b/gate';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 30;

/** Everything the setup screen needs: whether Council is open, its roles, and what it starts from. */
async function handleGet(request: NextRequest) {
  const limited = await withRateLimit(request, 'chat-conversation');
  if (limited) return limited;
  const caller = await councilCaller(request);
  const access = await caller.access();
  const [prepared, presets] = await Promise.all([
    prepareCouncil({
      db: caller.db,
      userId: caller.userId,
      organizationId: caller.organizationId,
      planTier: access.planTier,
      config: null,
      conversationId: null,
      sharedTokens: 0,
    }),
    // Before migration 0489 there is no table of saved councils to read.
    !access.allowed && access.reason === 'not_released'
      ? []
      : listCouncilPresets(caller.db, caller),
  ]);
  const policy = getTierPolicy(access.planTier);
  const reply: CouncilOverviewReply = {
    available: access.allowed,
    unavailable: access.allowed ? null : { reason: access.reason, message: access.message },
    roles: publicCouncilRoles(),
    bounds: councilBounds(prepared.settings, {
      webResearch: policy.allowSearch !== false,
      codeExecution: policy.allowToolUse !== false && e2bProvisioningReady(),
    }),
    defaultCouncil: { config: prepared.config, seats: prepared.seats },
    starters: COUNCIL_STARTERS.map((starter) => ({
      ...starter,
      config: withinCouncilBounds(starter.config, prepared.settings),
    })),
    presets,
  };
  return councilJson(request, reply);
}

export const GET = withCorsRoute(withErrorHandler(handleGet));

export function OPTIONS(request: NextRequest) {
  return councilPreflight(request);
}
