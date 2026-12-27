import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import { SupportMetricsQuerySchema } from '@agiworkforce/cloud-contracts/support';

import { actorRoleOf } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { readSupportMetrics } from '@/lib/support/analytics/metrics';
import { recordListRead } from '@/lib/support/tickets/read-audit';

import { NO_STORE, requireDeskActor } from '../desk-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** A year and a day: every window query stays bounded by the indexes it uses. */
const MAX_WINDOW_MS = 366 * 24 * 60 * 60 * 1000;

async function handleMetrics(request: NextRequest) {
  const auth = await requireDeskActor(request, { write: false, capability: 'overview.support' });
  if (auth instanceof Response) return auth;

  const parsed = SupportMetricsQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams.entries()),
  );
  if (!parsed.success) throw createError.validation('Invalid metrics window', parsed.error);
  const from = new Date(parsed.data.from);
  const to = new Date(parsed.data.to);
  if (to.getTime() - from.getTime() > MAX_WINDOW_MS) {
    throw createError.validation('The metrics window is at most a year');
  }

  const metrics = await readSupportMetrics(getNeonDb(), { from, to });
  // The overview quotes the customer questions the assistant could not answer, so
  // reading it is a read of customer text, recorded like the desk lists.
  await recordListRead({ userId: auth.userId, list: 'metrics:unanswered' }, () =>
    recordAuditEvent({
      userId: auth.userId,
      eventType: 'data_accessed',
      required: true,
      request,
      detail: {
        resourceType: 'support_conversation',
        resourceId: 'metrics:unanswered',
        count: metrics.unansweredQuestions.recent.length,
        status: 'listed',
        actorRole: actorRoleOf(auth),
      },
    }),
  );
  return NextResponse.json(metrics, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleMetrics);
