import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { requirePlatformAdmin } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import {
  listPlatformLevers,
  rollBackPlatformLever,
  setPlatformLever,
} from '@/lib/feature-flags/platform-lever-admin';
import { withRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

const ChangeSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('set'),
      key: z.string().trim().min(1).max(120),
      setting: z.enum(['on', 'off']),
      confirm: z.string().max(200).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('rollback'),
      key: z.string().trim().min(1).max(120),
      confirm: z.string().max(200).optional(),
    })
    .strict(),
]);

async function handleList(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  await requirePlatformAdmin(request);
  return NextResponse.json({ levers: await listPlatformLevers() }, { headers: NO_STORE });
}

async function handleChange(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const { userId } = await requirePlatformAdmin(request);

  const parsed = ChangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid lever change', parsed.error.flatten());
  }
  const actor = { userId, request };
  const lever =
    parsed.data.action === 'set'
      ? await setPlatformLever(actor, parsed.data.key, parsed.data.setting, parsed.data.confirm)
      : await rollBackPlatformLever(actor, parsed.data.key, parsed.data.confirm);
  return NextResponse.json({ lever }, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleChange);
