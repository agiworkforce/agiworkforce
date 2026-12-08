import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  TestAccountPlanOverrideRequestSchema,
  TestAccountRegisterRequestSchema,
  TestAccountRemoveRequestSchema,
  testAccountPlanOverrideStepUpScope,
} from '@agiworkforce/cloud-contracts/staff-console';

import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import { requireStepUp } from '@/lib/server/step-up-auth';

import { guardFirst } from '../staff-actor';
import {
  listTestAccounts,
  registerTestAccount,
  removeTestAccount,
  setTestAccountPlanOverride,
  testAccountPlanOptions,
  type TestAccountEntry,
  type TestAccountsView,
} from '@/lib/server/test-accounts-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const ROUTE = '/api/admin/test-accounts';

function view(testAccounts: TestAccountEntry[]): NextResponse {
  const body: TestAccountsView = { testAccounts, planOptions: testAccountPlanOptions() };
  return NextResponse.json(body, { headers: NO_STORE });
}

async function handleList(request: NextRequest): Promise<NextResponse> {
  await guardFirst(request, () => requireStaffCapability(request, 'test_account.manage'));
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;
  return view(await listTestAccounts());
}

async function handleRegister(request: NextRequest): Promise<NextResponse> {
  const { userId, staff } = await guardFirst(request, () =>
    requireStaffCapability(request, 'test_account.manage'),
  );
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;

  const body = await readValidatedJsonBody(
    request,
    TestAccountRegisterRequestSchema,
    'Invalid test account',
  );
  await requireStepUp({
    userId,
    action: 'admin.test_account_change',
    resourceId: body.userId,
    request,
    endpoint: ROUTE,
  });
  const testAccounts = await registerTestAccount(
    { userId, staff, request },
    { targetUserId: body.userId, reason: body.reason },
  );
  return view(testAccounts);
}

async function handleRemove(request: NextRequest): Promise<NextResponse> {
  const { userId, staff } = await guardFirst(request, () =>
    requireStaffCapability(request, 'test_account.manage'),
  );
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;

  const body = await readValidatedJsonBody(
    request,
    TestAccountRemoveRequestSchema,
    'Invalid test account removal',
  );
  await requireStepUp({
    userId,
    action: 'admin.test_account_change',
    resourceId: body.userId,
    request,
    endpoint: ROUTE,
  });
  const testAccounts = await removeTestAccount(
    { userId, staff, request },
    { targetUserId: body.userId },
  );
  return view(testAccounts);
}

/** Set or clear the plan a test account is served as. The proof names the account and the plan. */
async function handlePlanOverride(request: NextRequest): Promise<NextResponse> {
  const { userId, staff } = await guardFirst(request, () =>
    requireStaffCapability(request, 'test_account.manage'),
  );
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;

  const body = await readValidatedJsonBody(
    request,
    TestAccountPlanOverrideRequestSchema,
    'Invalid test account plan',
  );
  await requireStepUp({
    userId,
    action: 'admin.test_account_change',
    resourceId: testAccountPlanOverrideStepUpScope(body.userId, body.planOverride),
    request,
    endpoint: ROUTE,
  });
  return view(
    await setTestAccountPlanOverride(
      { userId, staff, request },
      { targetUserId: body.userId, planOverride: body.planOverride },
    ),
  );
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleRegister);
export const PATCH = withErrorHandler(handlePlanOverride);
export const DELETE = withErrorHandler(handleRemove);
