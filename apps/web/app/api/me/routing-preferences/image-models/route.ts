import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  MeRoutingPreferencesSchema,
  type ImageModelPreferenceOptionsReply,
} from '@agiworkforce/cloud-contracts';
import { resolveImageModelChoice } from '@/app/api/media/image/lib/image-model-choice';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { getUserScopedDb } from '@/lib/server/rls-db';
import type { ProfileRow } from '@/lib/server/neon-types';
import { imageModelOptionsForAccount } from '../image-model-options';

/**
 * What Settings offers for the image model: every catalog image model with
 * whether this account can run it and why not, what Automatic resolves to,
 * and a one-line notice when the saved choice no longer runs.
 */
async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'me');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId } = await getUserScopedDb(request, { resolveOrganization: false });
  const [[row], options] = await Promise.all([
    db.query<ProfileRow>('select routing_preferences from profiles where id = $1 limit 1', [
      userId,
    ]),
    imageModelOptionsForAccount(db, userId),
  ]);
  const stored = MeRoutingPreferencesSchema.safeParse(row?.routing_preferences ?? {});
  const saved = stored.success ? (stored.data.image_model?.trim() ?? '') : '';
  const savedOption = saved ? options.find((option) => option.model_id === saved) : undefined;
  const automatic = resolveImageModelChoice({ savedModelId: null, needsEdit: false });

  const reply: ImageModelPreferenceOptionsReply = {
    automatic_image_model: automatic.ok
      ? { model_id: automatic.model.id, name: automatic.model.name }
      : null,
    image_model_options: options,
    ...(saved && !savedOption?.runnable
      ? {
          image_model_notice: `${savedOption?.name ?? 'Your saved image model'} isn't available, so Automatic is used.`,
        }
      : {}),
  };
  return NextResponse.json(reply, { headers: { 'Cache-Control': 'private, no-store' } });
}

export const GET = withErrorHandler(handleGet);

export async function OPTIONS(request: NextRequest) {
  const preflightResponse = handleCorsPreflightRequest(request);
  return preflightResponse || new NextResponse(null, { status: 204 });
}
