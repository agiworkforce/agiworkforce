import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { OperatorFreeProgramChangeSchema as ChangeSchema } from '@agiworkforce/cloud-contracts';

import { requireStaffCapability } from '@/lib/auth-guards';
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
import { auditViewerOf } from '@/lib/server/audit-last-change';

import { auditStaffChange, field, requireAdminStepUp } from '../staff-actor';

export const runtime = 'nodejs';

/** The one proof target: the programme is a single record. */
const FREE_PROGRAM_TARGET = 'free_program';
const NO_STORE = { 'Cache-Control': 'private, no-store' };

async function handleRead(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'plans.read');
  const viewer = auditViewerOf(auth.staff);
  return NextResponse.json(
    { program: await readFreeProgram(undefined, viewer) },
    { headers: NO_STORE },
  );
}

async function handleChange(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'plans.manage');
  const { userId } = auth;

  const parsed = ChangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid Free program change', parsed.error.flatten());
  }
  const patch = parsed.data.action === 'set' ? validatePatch(parsed.data.settings) : null;
  await requireAdminStepUp(auth, request, 'admin.plan_or_pricing_access', FREE_PROGRAM_TARGET);
  const actor = { userId, request, viewer: auditViewerOf(auth.staff) };
  const stored = (await readFreeProgram(undefined, actor.viewer)).settings as unknown as Record<
    string,
    unknown
  >;
  const program = patch
    ? await updateFreeProgram(actor, patch, parsed.data.confirm)
    : await rollBackFreeProgram(actor, parsed.data.confirm);
  const next = program.settings as unknown as Record<string, unknown>;
  const changed = Object.keys(next).filter(
    (key) => JSON.stringify(stored[key]) !== JSON.stringify(next[key]),
  );
  if (changed.length > 0) {
    await auditStaffChange(auth, request, {
      action: patch ? 'free_program_set' : 'free_program_rolled_back',
      resourceType: 'free_program',
      resourceId: FREE_PROGRAM_TARGET,
      before: changed.map((key) => field(key, stored[key])),
      after: changed.map((key) => field(key, next[key])),
      severity: 'critical',
    });
  }
  return NextResponse.json({ program }, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleRead);
export const POST = withErrorHandler(handleChange);
