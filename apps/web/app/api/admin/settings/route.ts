import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { SettingChangeRequestSchema } from '@agiworkforce/cloud-contracts/staff-console';

import { settingChangeResource } from '@/features/admin/lib/step-up-resources';
import {
  encodeSettingValue,
  validateSettingValue,
} from '@/features/admin/lib/settings-definitions';
import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import {
  listSettings,
  requireChangeableSetting,
  rollBackSetting,
  setSetting,
} from '@/lib/server/settings-registry';

import { guardFirst, requireAdminStepUp } from '../staff-actor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

async function handleRead(request: NextRequest): Promise<NextResponse> {
  const { staff } = await guardFirst(request, () =>
    requireStaffCapability(request, 'settings.view'),
  );
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;
  return NextResponse.json(await listSettings(staff), { headers: NO_STORE });
}

async function handleChange(request: NextRequest): Promise<NextResponse> {
  const auth = await guardFirst(request, () => requireStaffCapability(request, 'settings.view'));
  const { userId, staff } = auth;
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;

  const body = await readValidatedJsonBody(
    request,
    SettingChangeRequestSchema,
    'Invalid setting change',
  );
  // Who may change this setting, and whether the value fits it, are decided before a
  // proof is asked for: a change that is certain to be refused never prompts for one.
  const definition = requireChangeableSetting(body.key, staff);
  if (body.action === 'set') {
    const checked = validateSettingValue(definition, body.value);
    if (!checked.ok) throw createError.validation(checked.message).asUserSafe();
    await requireAdminStepUp(
      auth,
      request,
      'admin.settings_change',
      settingChangeResource(body.key, 'set', encodeSettingValue(checked.value)),
    );
    const setting = await setSetting(
      { userId, staff, request },
      body.key,
      checked.value,
      body.confirm,
    );
    return NextResponse.json({ setting }, { headers: NO_STORE });
  }
  await requireAdminStepUp(
    auth,
    request,
    'admin.settings_change',
    settingChangeResource(
      body.key,
      'rollback',
      body.expected === null ? 'default' : encodeSettingValue(body.expected),
    ),
  );
  const setting = await rollBackSetting(
    { userId, staff, request },
    body.key,
    body.expected,
    body.confirm,
  );
  return NextResponse.json({ setting }, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleRead);
export const POST = withErrorHandler(handleChange);
