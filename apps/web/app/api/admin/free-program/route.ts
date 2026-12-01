import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { requirePlatformAdmin } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import {
  readFreeProgram,
  rollBackFreeProgram,
  updateFreeProgram,
  validatePatch,
} from '@/lib/early-access/free-program-admin';
import { withRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

const ChangeSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('set'),
      settings: z.record(z.string(), z.unknown()),
      confirm: z.string().max(200).optional(),
    })
    .strict(),
  z.object({ action: z.literal('rollback'), confirm: z.string().max(200).optional() }).strict(),
]);

async function handleRead(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  await requirePlatformAdmin(request);
  return NextResponse.json({ program: await readFreeProgram() }, { headers: NO_STORE });
}

async function handleChange(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const { userId } = await requirePlatformAdmin(request);

  const parsed = ChangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid Free program change', parsed.error.flatten());
  }
  const actor = { userId, request };
  const program =
    parsed.data.action === 'set'
      ? await updateFreeProgram(actor, validatePatch(parsed.data.settings), parsed.data.confirm)
      : await rollBackFreeProgram(actor, parsed.data.confirm);
  return NextResponse.json({ program }, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleRead);
export const POST = withErrorHandler(handleChange);
