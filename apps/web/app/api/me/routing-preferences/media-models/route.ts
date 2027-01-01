import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  MeRoutingPreferencesSchema,
  type ImageModelPreferenceOption,
  type MediaModelPreferenceOptionsReply,
} from '@agiworkforce/cloud-contracts';
import { findRoutingSlotModel, getModelMetadataById } from '@agiworkforce/types';
import { resolveImageModelChoice } from '@/app/api/media/image/lib/image-model-choice';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { chosenMediaModel } from '@/lib/server/platform-services';
import { getUserScopedDb } from '@/lib/server/rls-db';
import type { ProfileRow } from '@/lib/server/neon-types';
import { mediaModelOptionsForAccount } from '../media-model-options';

function staleNotice(
  saved: string,
  options: readonly ImageModelPreferenceOption[],
  label: string,
): string | undefined {
  if (!saved) return undefined;
  const option = options.find((candidate) => candidate.model_id === saved);
  if (option?.runnable) return undefined;
  return `${option?.name ?? `Your saved ${label} model`} isn't available, so Automatic is used.`;
}

function automaticVideo(
  options: readonly ImageModelPreferenceOption[],
  chosenModelId: string | null,
): { model_id: string; name: string } | null {
  const modelId = chosenModelId ?? findRoutingSlotModel('video_generation');
  const model = modelId ? getModelMetadataById(modelId) : null;
  if (!model || !options.some((option) => option.model_id === model.id && option.runnable)) {
    return null;
  }
  return { model_id: model.id, name: model.name };
}

/**
 * What Settings offers for the image and video models: every catalog model of
 * each kind with whether this account can run it and why not, what Automatic
 * resolves to, and a one-line notice when a saved choice no longer runs.
 */
async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'me');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId } = await getUserScopedDb(request, { resolveOrganization: false });
  const [[row], options, chosenImage, chosenVideo] = await Promise.all([
    db.query<ProfileRow>('select routing_preferences from profiles where id = $1 limit 1', [
      userId,
    ]),
    mediaModelOptionsForAccount(db, userId),
    chosenMediaModel('image'),
    chosenMediaModel('video'),
  ]);
  const stored = MeRoutingPreferencesSchema.safeParse(row?.routing_preferences ?? {});
  const savedImage = stored.success ? (stored.data.image_model?.trim() ?? '') : '';
  const savedVideo = stored.success ? (stored.data.video_model?.trim() ?? '') : '';
  const automaticImage = resolveImageModelChoice({
    savedModelId: null,
    needsEdit: false,
    chosenModelId: chosenImage,
  });
  const imageNotice = staleNotice(savedImage, options.image, 'image');
  const videoNotice = staleNotice(savedVideo, options.video, 'video');

  const reply: MediaModelPreferenceOptionsReply = {
    image: {
      automatic: automaticImage.ok
        ? { model_id: automaticImage.model.id, name: automaticImage.model.name }
        : null,
      options: options.image,
      ...(imageNotice ? { notice: imageNotice } : {}),
    },
    video: {
      automatic: automaticVideo(options.video, chosenVideo),
      options: options.video,
      ...(videoNotice ? { notice: videoNotice } : {}),
    },
  };
  return NextResponse.json(reply, { headers: { 'Cache-Control': 'private, no-store' } });
}

export const GET = withErrorHandler(handleGet);

export async function OPTIONS(request: NextRequest) {
  const preflightResponse = handleCorsPreflightRequest(request);
  return preflightResponse || new NextResponse(null, { status: 204 });
}
