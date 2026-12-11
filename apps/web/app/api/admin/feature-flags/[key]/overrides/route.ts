import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { flagOverrideResource } from '@/features/admin/lib/step-up-resources';
import { requireStaffCapability, type StaffAuthResult } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { FlagKeySchema, FlagOverrideInputSchema } from '@/lib/feature-flags/flag-definition';
import { removeFlagOverride, setFlagOverride } from '@/lib/feature-flags/flag-admin-service';
import { listFlagOverrides } from '@/lib/feature-flags/flag-store';
import { withRateLimit } from '@/lib/rate-limit';

import {
  assertStaffMayChangeFlag,
  auditStaffChange,
  field,
  requireAdminStepUp,
} from '../../../staff-actor';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

interface OverrideRouteContext {
  params: Promise<{ key: string }>;
}

const RemoveOverrideSchema = z
  .object({
    subject: z.enum(['user', 'workspace']),
    subjectId: z.string().trim().min(1).max(200),
  })
  .strict();

async function authorize(
  request: NextRequest,
  context: OverrideRouteContext,
): Promise<{ auth: StaffAuthResult; key: string } | Response> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'flags.manage');
  const key = FlagKeySchema.safeParse((await context.params).key);
  if (!key.success) throw createError.badRequest('Invalid flag key');
  return { auth, key: key.data };
}

async function handleSet(request: NextRequest, context: OverrideRouteContext): Promise<Response> {
  const authorized = await authorize(request, context);
  if (authorized instanceof Response) return authorized;
  const parsed = FlagOverrideInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid override', parsed.error.flatten());
  }
  assertStaffMayChangeFlag(authorized.auth, authorized.key);
  const resource = flagOverrideResource(authorized.key, parsed.data.subject, parsed.data.subjectId);
  await requireAdminStepUp(authorized.auth, request, 'admin.flag_change', resource);
  const stored = (await listFlagOverrides(authorized.key)).find(
    (override) =>
      override.subject === parsed.data.subject && override.subjectId === parsed.data.subjectId,
  );
  await setFlagOverride({ userId: authorized.auth.userId, request }, authorized.key, parsed.data);
  await auditStaffChange(authorized.auth, request, {
    action: 'flag_override_set',
    resourceType: 'feature_flag',
    resourceId: authorized.key,
    before: [field('variant', stored?.variant ?? null)],
    after: [field('variant', parsed.data.variant)],
    extra: { subject: parsed.data.subject, subjectId: parsed.data.subjectId },
    severity: 'medium',
  });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

async function handleRemove(
  request: NextRequest,
  context: OverrideRouteContext,
): Promise<Response> {
  const authorized = await authorize(request, context);
  if (authorized instanceof Response) return authorized;
  const parsed = RemoveOverrideSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw createError.badRequest('Invalid override');
  assertStaffMayChangeFlag(authorized.auth, authorized.key);
  await requireAdminStepUp(
    authorized.auth,
    request,
    'admin.flag_change',
    flagOverrideResource(authorized.key, parsed.data.subject, parsed.data.subjectId),
  );
  const stored = (await listFlagOverrides(authorized.key)).find(
    (override) =>
      override.subject === parsed.data.subject && override.subjectId === parsed.data.subjectId,
  );
  await removeFlagOverride(
    { userId: authorized.auth.userId, request },
    authorized.key,
    parsed.data.subject,
    parsed.data.subjectId,
  );
  await auditStaffChange(authorized.auth, request, {
    action: 'flag_override_removed',
    resourceType: 'feature_flag',
    resourceId: authorized.key,
    before: [field('variant', stored?.variant ?? null)],
    after: [field('variant', null)],
    extra: { subject: parsed.data.subject, subjectId: parsed.data.subjectId },
    severity: 'medium',
  });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

export const PUT = withErrorHandler(handleSet);
export const DELETE = withErrorHandler(handleRemove);
