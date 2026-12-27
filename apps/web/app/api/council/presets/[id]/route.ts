import 'server-only';

import type { NextRequest } from 'next/server';
import { CouncilPresetWriteSchema } from '@agiworkforce/cloud-contracts';

import { withCorsRoute } from '@/lib/cors';
import { deleteCouncilPreset, updateCouncilPreset } from '@/lib/council/presets';
import { screenCouncilConfig } from '@/lib/council/screen';
import {
  councilCaller,
  councilId,
  councilJson,
  councilPreflight,
  refuseUnreleased,
} from '@/lib/council/route';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';

export const runtime = 'nodejs';
export const maxDuration = 30;

type RouteContext = { params: Promise<{ id: string }> };
const NOT_FOUND = 'This saved council was not found';

async function handlePatch(request: NextRequest, context: RouteContext) {
  const limited = await withRateLimit(request, 'chat-conversation');
  if (limited) return limited;
  const caller = await councilCaller(request);
  const csrfError = await requireCsrfToken(request, caller.userId);
  if (csrfError) return csrfError;
  const unreleased = await refuseUnreleased(request, caller);
  if (unreleased) return unreleased;
  const id = councilId((await context.params).id, NOT_FOUND);
  const body = await readValidatedJsonBody(
    request,
    CouncilPresetWriteSchema,
    'This council is not set up correctly.',
  );
  return councilJson(request, {
    preset: await updateCouncilPreset(caller.db, caller, id, {
      ...body,
      config: await screenCouncilConfig(caller.userId, body.config),
    }),
  });
}

async function handleDelete(request: NextRequest, context: RouteContext) {
  const limited = await withRateLimit(request, 'chat-conversation');
  if (limited) return limited;
  const caller = await councilCaller(request);
  const csrfError = await requireCsrfToken(request, caller.userId);
  if (csrfError) return csrfError;
  const unreleased = await refuseUnreleased(request, caller);
  if (unreleased) return unreleased;
  await deleteCouncilPreset(caller.db, caller, councilId((await context.params).id, NOT_FOUND));
  return councilJson(request, { deleted: true });
}

export const PATCH = withCorsRoute(withErrorHandler(handlePatch));
export const DELETE = withCorsRoute(withErrorHandler(handleDelete));

export function OPTIONS(request: NextRequest) {
  return councilPreflight(request);
}
