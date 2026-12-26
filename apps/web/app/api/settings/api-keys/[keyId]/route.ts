import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { requireCsrfToken } from '@/lib/csrf';
import { getUserScopedDb } from '@/lib/server/rls-db';
import type { ApiKeyRow } from '@/lib/server/neon-types';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { ApiKeyService } from '@/lib/services/api-key-service';
import { recordAuditEvent } from '@/lib/security-audit';
import { notifyIdentitySecurityEvent } from '@/lib/services/account-activity-notifications';
import { queueDeveloperWebhookEvent } from '@/lib/services/developer-webhook-service';

async function handleRevoke(request: NextRequest, context: { params: Promise<{ keyId: string }> }) {
  const rateLimitResponse = await withRateLimit(request, 'api-keys-delete');
  if (rateLimitResponse) return rateLimitResponse;

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const { db, userId } = await getUserScopedDb(request);
  const { keyId } = await context.params;

  if (!keyId || typeof keyId !== 'string') {
    throw createError.validation('Invalid key ID');
  }

  const [existing] = await db.query<
    Pick<ApiKeyRow, 'id' | 'user_id' | 'name' | 'project_id' | 'revoked_at'>
  >(`select id, user_id, name, project_id, revoked_at from public.api_keys where id = $1 limit 1`, [
    keyId,
  ]);

  if (!existing) {
    throw createError.notFound('API key not found');
  }

  if (existing.user_id !== userId) {
    throw createError.forbidden('You do not own this API key');
  }

  if (existing.revoked_at) {
    return NextResponse.json({ message: 'API key was already revoked' });
  }

  await ApiKeyService.revokeApiKey(db, keyId, userId);

  logger.info({ userId, keyId }, 'API key revoked');

  await recordAuditEvent({
    userId,
    eventType: 'api_key_revoked',
    request,
    detail: { resourceType: 'api_key', resourceId: keyId },
  });

  await notifyIdentitySecurityEvent(db, {
    userId,
    event: 'api_key_revoked',
    subjectRef: keyId,
    context: `The key was named “${existing.name}”.`,
  }).catch((error: unknown) => {
    logger.warn({ error, userId, keyId }, 'API key revocation notice failed');
  });

  await queueDeveloperWebhookEvent(db, userId, 'api_key.revoked', {
    id: keyId,
    name: existing.name,
    project_id: existing.project_id ?? null,
    reason: 'deleted',
  });

  return NextResponse.json({ message: 'API key revoked' });
}

export const DELETE = withErrorHandler(handleRevoke);

export async function OPTIONS(request: NextRequest) {
  const preflightResponse = handleCorsPreflightRequest(request);
  return preflightResponse || new NextResponse(null, { status: 204 });
}
