import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { RoutingPreferencesSchema, type RoutingPreferences } from '@agiworkforce/cloud-contracts';

import { getUserScopedDb } from '@/lib/server/rls-db';
import type { ProfileRow } from '@/lib/server/neon-types';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { mediaModelOptionsForAccount } from './media-model-options';

/** Each stored field is read on its own, so one invalid value never hides the rest. */
function readStoredPreferences(value: unknown): RoutingPreferences {
  if (!value || typeof value !== 'object') return {};
  const record = value as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(RoutingPreferencesSchema.shape).flatMap(([key, field]) => {
      const parsed = field.safeParse(record[key]);
      return parsed.success && parsed.data !== undefined ? [[key, parsed.data]] : [];
    }),
  ) as RoutingPreferences;
}

async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'me');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId } = await getUserScopedDb(request, { resolveOrganization: false });

  const [row] = await db.query<ProfileRow>(
    'select routing_preferences from profiles where id = $1 limit 1',
    [userId],
  );
  return NextResponse.json(readStoredPreferences(row?.routing_preferences));
}

async function handlePut(request: NextRequest): Promise<NextResponse> {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'me');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId } = await getUserScopedDb(request, { resolveOrganization: false });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw createError.validation('Invalid JSON body');
  }

  const parsed = RoutingPreferencesSchema.safeParse(raw);
  if (!parsed.success) {
    const messages = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw createError.validation(`Invalid routing preferences: ${messages}`);
  }

  // A write changes the fields it names and keeps the rest, so one setting's
  // save never wipes another's. A null media model means Automatic.
  const [stored] = await db.query<ProfileRow>(
    'select routing_preferences from profiles where id = $1 limit 1',
    [userId],
  );
  const current = readStoredPreferences(stored?.routing_preferences);
  const next: RoutingPreferences = { ...current, ...parsed.data };
  const changedMedia: Array<'image' | 'video'> = [];
  for (const kind of ['image', 'video'] as const) {
    const key = kind === 'image' ? 'image_model' : 'video_model';
    if (next[key] === null) delete next[key];
    else if (typeof next[key] === 'string' && next[key] !== current[key]) changedMedia.push(kind);
  }
  if (changedMedia.length > 0) {
    // Re-sending a saved model that went stale is not a new pick; only a change is checked.
    const options = await mediaModelOptionsForAccount(db, userId);
    for (const kind of changedMedia) {
      const chosen = kind === 'image' ? next.image_model : next.video_model;
      const option = options[kind].find((candidate) => candidate.model_id === chosen);
      if (!option?.runnable) {
        throw createError.validation(
          option?.reason ?? `That ${kind} model is not one this account can use.`,
        );
      }
    }
  }

  const count = await db.execute(
    'update profiles set routing_preferences = $1::jsonb, updated_at = now() where id = $2',
    [JSON.stringify(next), userId],
  );

  if (count === 0) {
    logger.warn({ userId }, '[routing-preferences] no profile row matched');
    throw createError.notFound('Profile not found');
  }

  return NextResponse.json(next);
}

export const GET = withErrorHandler(handleGet);
export const PUT = withErrorHandler(handlePut);

export async function OPTIONS(request: NextRequest) {
  const preflightResponse = handleCorsPreflightRequest(request);
  return preflightResponse || new NextResponse(null, { status: 204 });
}
