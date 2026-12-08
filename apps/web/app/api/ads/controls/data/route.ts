import 'server-only';

import { ADS_CONTROLS_DATA_PATH } from '@agiworkforce/cloud-contracts';
import { NextResponse, type NextRequest } from 'next/server';

import { deleteAdsData } from '@/lib/ads/controls';
import { openAdsRoute } from '@/lib/ads/route-gate';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { withErrorHandler } from '@/lib/error-handler';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';

/**
 * "Delete ads data": the person's rows in all four per-user tables. Reachable
 * while ads are off for a person who still holds ads data, because a right to
 * delete outranks the switch.
 */
async function handleDelete(request: NextRequest): Promise<NextResponse> {
  const gate = await openAdsRoute(request, {
    rateLimitKey: 'ads-controls',
    mutating: true,
    ownedRows: true,
    scopedDb: getUserScopedDb,
  });
  if ('response' in gate) return gate.response as NextResponse;
  const deleted = await deleteAdsData(gate.open.scoped.db, gate.open.scoped.userId);
  // The count only: whose rows they were is not for a log.
  logger.info(
    { route: ADS_CONTROLS_DATA_PATH, event: 'ads_data_deleted', deleted },
    '[ads] ads data deleted',
  );
  return new NextResponse(null, { status: 204 });
}

export const DELETE = withErrorHandler(handleDelete);
