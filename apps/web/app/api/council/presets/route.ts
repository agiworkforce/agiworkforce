import 'server-only';

import type { NextRequest } from 'next/server';
import { CouncilPresetWriteSchema } from '@agiworkforce/cloud-contracts';

import { withCorsRoute } from '@/lib/cors';
import { createCouncilPreset, listCouncilPresets } from '@/lib/council/presets';
import { screenCouncilConfig } from '@/lib/council/screen';
import {
  councilCaller,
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

async function handleGet(request: NextRequest) {
  const limited = await withRateLimit(request, 'chat-conversation');
  if (limited) return limited;
  const caller = await councilCaller(request);
  const unreleased = await refuseUnreleased(request, caller);
  if (unreleased) return unreleased;
  return councilJson(request, { presets: await listCouncilPresets(caller.db, caller) });
}

async function handlePost(request: NextRequest) {
  const limited = await withRateLimit(request, 'chat-conversation');
  if (limited) return limited;
  const caller = await councilCaller(request);
  const csrfError = await requireCsrfToken(request, caller.userId);
  if (csrfError) return csrfError;
  const unreleased = await refuseUnreleased(request, caller);
  if (unreleased) return unreleased;
  const body = await readValidatedJsonBody(
    request,
    CouncilPresetWriteSchema,
    'This council is not set up correctly.',
  );
  return councilJson(
    request,
    {
      preset: await createCouncilPreset(caller.db, caller, {
        ...body,
        config: await screenCouncilConfig(caller.userId, body.config),
      }),
    },
    201,
  );
}

export const GET = withCorsRoute(withErrorHandler(handleGet));
export const POST = withCorsRoute(withErrorHandler(handlePost));

export function OPTIONS(request: NextRequest) {
  return councilPreflight(request);
}
