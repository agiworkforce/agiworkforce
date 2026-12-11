import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { killSwitchConfirmation } from '@/features/admin/lib/operator-actions';
import { requireStaffCapability, type StaffAuthResult } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { flagConfigProblems } from '@/lib/feature-flags/config-schema';
import { FlagDefinitionInputSchema, FlagKeySchema } from '@/lib/feature-flags/flag-definition';
import {
  archiveFlag,
  toggleFlagKillSwitch,
  updateFlag,
} from '@/lib/feature-flags/flag-admin-service';
import { getFlagDefinition, listFlagOverrides } from '@/lib/feature-flags/flag-store';
import { withRateLimit } from '@/lib/rate-limit';

import {
  assertStaffMayChangeFlag,
  auditStaffChange,
  field,
  requireAdminStepUp,
} from '../../staff-actor';
import { flagFieldChanges } from '../flag-change-audit';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

interface FlagRouteContext {
  params: Promise<{ key: string }>;
}

const UpdateSchema = z
  .object({ expectedVersion: z.number().int().min(1), flag: FlagDefinitionInputSchema })
  .strict();

const KillSwitchSchema = z
  .object({ killSwitch: z.boolean(), confirm: z.string().max(300).optional() })
  .strict();

async function flagKey(context: FlagRouteContext): Promise<string> {
  const parsed = FlagKeySchema.safeParse((await context.params).key);
  if (!parsed.success) throw createError.badRequest('Invalid flag key');
  return parsed.data;
}

async function authorizeMutation(request: NextRequest): Promise<StaffAuthResult | Response> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  return requireStaffCapability(request, 'flags.manage');
}

async function handleGet(request: NextRequest, context: FlagRouteContext): Promise<Response> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  await requireStaffCapability(request, 'flags.read');

  const key = await flagKey(context);
  const flag = await getFlagDefinition(key);
  if (!flag) throw createError.notFound('No flag by that name');
  return NextResponse.json(
    { flag, overrides: await listFlagOverrides(key) },
    { headers: NO_STORE },
  );
}

async function handleUpdate(request: NextRequest, context: FlagRouteContext): Promise<Response> {
  const authorized = await authorizeMutation(request);
  if (authorized instanceof Response) return authorized;
  const key = await flagKey(context);
  assertStaffMayChangeFlag(authorized, key);

  const parsed = UpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid flag definition', parsed.error.flatten());
  }
  if (parsed.data.flag.key !== key) throw createError.badRequest('A flag cannot be renamed');
  const problems = flagConfigProblems(parsed.data.flag);
  if (problems.length > 0) {
    throw createError.badRequest('The definition contradicts its flag namespace', { problems });
  }
  await requireAdminStepUp(authorized, request, 'admin.flag_change', key);
  const stored = await getFlagDefinition(key);
  const flag = await updateFlag(
    { userId: authorized.userId, request },
    parsed.data.flag,
    parsed.data.expectedVersion,
  );
  await auditStaffChange(authorized, request, {
    action: 'flag_updated',
    resourceType: 'feature_flag',
    resourceId: key,
    ...flagFieldChanges(stored, parsed.data.flag),
    severity: 'medium',
  });
  return NextResponse.json({ flag }, { headers: NO_STORE });
}

async function handleKillSwitch(
  request: NextRequest,
  context: FlagRouteContext,
): Promise<Response> {
  const authorized = await authorizeMutation(request);
  if (authorized instanceof Response) return authorized;
  const key = await flagKey(context);
  assertStaffMayChangeFlag(authorized, key);

  const parsed = KillSwitchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw createError.badRequest('Invalid kill switch payload');
  // Engaging serves the flag as off to everyone it reaches, so the operator types a
  // phrase naming it and the server checks it; the page's button is not the gate.
  // Releasing restores targeting that was already configured and needs only the proof.
  if (parsed.data.killSwitch && parsed.data.confirm?.trim() !== killSwitchConfirmation(key)) {
    throw createError.validation(`Type "${killSwitchConfirmation(key)}" to confirm.`);
  }
  await requireAdminStepUp(authorized, request, 'admin.kill_switch', key);
  const stored = await getFlagDefinition(key);
  const flag = await toggleFlagKillSwitch(
    { userId: authorized.userId, request },
    key,
    parsed.data.killSwitch,
  );
  await auditStaffChange(authorized, request, {
    action: parsed.data.killSwitch ? 'flag_kill_switch_engaged' : 'flag_kill_switch_released',
    resourceType: 'feature_flag',
    resourceId: key,
    before: [field('killSwitch', stored?.killSwitch ?? null)],
    after: [field('killSwitch', flag.killSwitch)],
  });
  return NextResponse.json({ flag }, { headers: NO_STORE });
}

async function handleArchive(request: NextRequest, context: FlagRouteContext): Promise<Response> {
  const authorized = await authorizeMutation(request);
  if (authorized instanceof Response) return authorized;
  const key = await flagKey(context);
  assertStaffMayChangeFlag(authorized, key);
  await requireAdminStepUp(authorized, request, 'admin.flag_change', key);
  const flag = await archiveFlag({ userId: authorized.userId, request }, key);
  await auditStaffChange(authorized, request, {
    action: 'flag_archived',
    resourceType: 'feature_flag',
    resourceId: key,
    before: [field('archived', false)],
    after: [field('archived', true)],
  });
  return NextResponse.json({ flag }, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleGet);
export const PUT = withErrorHandler(handleUpdate);
export const PATCH = withErrorHandler(handleKillSwitch);
export const DELETE = withErrorHandler(handleArchive);
