import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  MAIL_SEND_MAX_REQUEST_BYTES,
  MailSendRequestSchema,
  type MailCapabilityResponse,
  type MailSendResponse,
} from '@agiworkforce/cloud-contracts';

import { resolveMailCapability, sendConversationMail } from '@/lib/connectors/mail-send';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { readIdempotencyKey } from '@/lib/server/idempotency';
import { getUserScopedDb } from '@/lib/server/rls-db';

export const runtime = 'nodejs';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' } as const;

type RouteContext = { params: Promise<{ id: string }> };

async function readConversationId(context: RouteContext): Promise<string> {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    throw createError.notFound('Conversation not found');
  }
  return id;
}

async function readBody(request: NextRequest): Promise<unknown> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > MAIL_SEND_MAX_REQUEST_BYTES) {
    throw createError.validation('This email is too large to send.').asUserSafe();
  }
  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > MAIL_SEND_MAX_REQUEST_BYTES) {
    throw createError.validation('This email is too large to send.').asUserSafe();
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw createError.validation('Invalid JSON in request body');
  }
}

async function handleGet(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const { db, userId, organizationId } = await getUserScopedDb(request);
  const limited = await withRateLimit(request, 'chat-conversation-read', `user:${userId}`);
  if (limited) return limited;
  const conversationId = await readConversationId(context);
  const capability = await resolveMailCapability({
    db,
    userId,
    organizationId,
    conversationId,
    request,
  });
  return NextResponse.json({ capability } satisfies MailCapabilityResponse, {
    headers: NO_STORE_HEADERS,
  });
}

async function handlePost(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const { db, userId, organizationId } = await getUserScopedDb(request);
  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;
  const limited = await withRateLimit(request, 'connector-mail-send', `user:${userId}`);
  if (limited) return limited;

  const conversationId = await readConversationId(context);
  if (!readIdempotencyKey(request)) {
    throw createError
      .validation('An Idempotency-Key header is required to send email.')
      .asUserSafe();
  }
  const parsed = MailSendRequestSchema.safeParse(await readBody(request));
  if (!parsed.success) throw createError.validation('Invalid email', parsed.error);

  const outcome = await sendConversationMail(
    { db, userId, organizationId, conversationId, request },
    { connectorId: parsed.data.connectorId, card: parsed.data.card, draft: parsed.data.draft },
  );
  if (outcome.kind === 'refused') {
    return NextResponse.json(
      {
        error: {
          code: outcome.code,
          message: outcome.message,
          ...(outcome.sentAt ? { sentAt: outcome.sentAt } : {}),
        },
      },
      { status: outcome.status, headers: NO_STORE_HEADERS },
    );
  }
  return NextResponse.json(
    {
      status: 'sent',
      connectorId: outcome.connectorId,
      replayed: outcome.replayed,
      sentAt: outcome.sentAt,
    } satisfies MailSendResponse,
    { headers: NO_STORE_HEADERS },
  );
}

export const GET = withCorsRoute(withErrorHandler(handleGet));
export const POST = withCorsRoute(withErrorHandler(handlePost));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
