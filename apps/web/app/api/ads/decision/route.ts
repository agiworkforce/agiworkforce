import 'server-only';

import { AdDecisionRequestSchema, AdDecisionResponseSchema } from '@agiworkforce/cloud-contracts';
import { NextResponse, type NextRequest } from 'next/server';

import { readAdsConfig } from '@/lib/ads/config';
import { decideAd } from '@/lib/ads/decision-service';
import { adsClassifierProviders, modelAdClassifier } from '@/lib/ads/classifier';
import { resolveAdsHoldoutArm } from '@/lib/ads/holdout';
import { createHouseProvider } from '@/lib/ads/house-provider';
import { openAdsRoute } from '@/lib/ads/route-gate';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { readGlobalPrivacyControlHeader } from '@/lib/consent-signals';
import { adultEligibilityForGate } from '@/lib/server/adult-eligibility-gate';

export const runtime = 'nodejs';

async function handlePost(request: NextRequest): Promise<NextResponse> {
  const gate = await openAdsRoute(request, {
    rateLimitKey: 'ads-decision',
    mutating: true,
    ownedRows: false,
    scopedDb: getUserScopedDb,
  });
  if ('response' in gate) return gate.response as NextResponse;

  const body = AdDecisionRequestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) throw createError.badRequest('Invalid ads decision request');

  const { scoped, context, availability } = gate.open;
  const decision = await decideAd(
    {
      db: scoped.db,
      provider: createHouseProvider(scoped.db),
      classifier: modelAdClassifier,
      classifierProviders: adsClassifierProviders,
      resolveArm: (subject) => resolveAdsHoldoutArm(subject),
      readAdultEligibility: (userId) => adultEligibilityForGate(userId, 'ads'),
      config: readAdsConfig(),
    },
    {
      userId: scoped.userId,
      conversationId: body.data.conversationId,
      messageId: body.data.messageId,
      surface: scoped.surface ?? null,
      planTier: context.planTier,
      organizationId: scoped.organizationId,
      optedOut: readGlobalPrivacyControlHeader(request.headers),
      providerHouseOn: availability.providerHouseOn,
      subject: context.subject,
      countryGroup: context.subject.region,
    },
  );
  // A card that does not satisfy the contract (a link off this origin, say) is a
  // catalogue defect, never something to hand a browser: no ad, and the defect is logged.
  const checked = AdDecisionResponseSchema.safeParse(decision);
  if (!checked.success)
    logger.error({ event: 'ads_decision_invalid' }, '[ads] decision failed the contract');
  return NextResponse.json(checked.success ? checked.data : { outcome: 'none' }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export const POST = withErrorHandler(handlePost);
