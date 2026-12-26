import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { getClerkAuthUser } from '@/lib/api-auth';
import { requireReplyEmail } from '@/lib/auth/email-confirmation';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { readJsonBody } from '@/lib/read-json-body';
import { normalizeDiagnostics } from '@/lib/support/diagnostics/schema';
import { deployEnvironment, releaseSha } from '@/lib/server/hosting';
import { dispatchSupportNotificationsAfterResponse } from '@/lib/support/notifications/after-response';
import {
  productSurfaceOfDiagnostics,
  productSurfaceOfRequest,
} from '@/lib/support/product-surface';
import { listTicketsPage, openTicket } from '@/lib/support/tickets/service';
import {
  SupportTicketCreateRequestSchema,
  SupportTicketListQuerySchema,
  type OpenedSupportTicket,
  type SupportTicketListResponse,
} from '@agiworkforce/cloud-contracts/support';

export const runtime = 'nodejs';

async function handleList(request: NextRequest) {
  const { userId } = await getClerkAuthUser(request);

  const limited = await withRateLimit(request, 'support-tickets-read', `user:${userId}`);
  if (limited) return limited;

  const query = SupportTicketListQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!query.success) {
    throw createError.validation('Invalid support ticket query', query.error);
  }

  const { tickets, nextOffset } = await listTicketsPage(userId, query.data.offset);
  logger.info({ userId, count: tickets.length }, '[support-ticket] listed');

  const body: SupportTicketListResponse = { tickets, nextOffset };
  return NextResponse.json(body, { headers: { 'cache-control': 'no-store' } });
}

async function handleCreate(request: NextRequest) {
  const { userId, email: claimedEmail } = await getClerkAuthUser(request);

  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const limited = await withRateLimit(request, 'support-tickets-write', `user:${userId}`);
  if (limited) return limited;

  const parsed = SupportTicketCreateRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    throw createError.validation('Invalid support ticket', parsed.error);
  }

  const email = await requireReplyEmail(userId, claimedEmail);

  // Validated and re-redacted rather than trusted; a bundle that fails
  // validation is dropped, because losing the machine context must not lose
  // the ticket.
  const diagnostics = normalizeDiagnostics(parsed.data.diagnostics, {
    releaseSha: releaseSha() ?? null,
    deployEnv: deployEnvironment() ?? null,
  });

  const { ticket, staffNotified } = await openTicket({
    userId,
    name: email,
    email,
    subject: parsed.data.subject,
    message: parsed.data.message,
    diagnostics,
    productSurface: productSurfaceOfDiagnostics(diagnostics) ?? productSurfaceOfRequest(request),
  });

  dispatchSupportNotificationsAfterResponse();

  const body: OpenedSupportTicket = { ticket, staffNotified };
  return NextResponse.json(body, { status: 201, headers: { 'cache-control': 'no-store' } });
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleCreate);
