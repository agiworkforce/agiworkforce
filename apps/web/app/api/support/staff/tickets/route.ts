import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { actorRoleOf } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { recordListRead } from '@/lib/support/tickets/read-audit';
import { readDeskInbox } from '@/lib/support/tickets/desk-service';
import { SupportDeskInboxQuerySchema } from '@agiworkforce/cloud-contracts/support';

import { NO_STORE, deskViewerOf, requireDeskActor, translateDeskError } from '../desk-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleInbox(request: NextRequest) {
  const auth = await requireDeskActor(request);
  if (auth instanceof Response) return auth;

  const parsed = SupportDeskInboxQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams.entries()),
  );
  if (!parsed.success) {
    throw createError.validation('The inbox filters are not valid', parsed.error.flatten());
  }

  try {
    const page = await readDeskInbox(getNeonDb(), deskViewerOf(auth), parsed.data);
    await recordListRead(
      { userId: auth.userId, list: `inbox:${parsed.data.view}`, query: parsed.data },
      () =>
        recordAuditEvent({
          userId: auth.userId,
          eventType: 'data_accessed',
          required: true,
          request,
          detail: {
            resourceType: 'support_ticket',
            resourceId: `inbox:${parsed.data.view}`,
            count: page.cases.length,
            status: 'listed',
            actorRole: actorRoleOf(auth),
          },
        }),
    );
    return NextResponse.json(page, { headers: NO_STORE });
  } catch (error) {
    translateDeskError(error);
  }
}

export const GET = withErrorHandler(handleInbox);
