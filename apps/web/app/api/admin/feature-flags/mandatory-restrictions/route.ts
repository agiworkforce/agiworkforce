import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { restrictionLiftConfirmation } from '@/features/admin/lib/operator-actions';
import { requirePlatformAdmin } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import {
  imposeMandatoryRestriction,
  liftMandatoryRestriction,
  readMandatoryRestrictions,
} from '@/lib/feature-flags/mandatory-restrictions';
import { withRateLimit } from '@/lib/rate-limit';
import { readLastAuditedChanges } from '@/lib/server/audit-last-change';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const RESTRICTION_EVENT = 'admin_policy_changed';

const ChangeSchema = z
  .object({
    kind: z.enum(['route', 'model', 'developer', 'operator', 'gateway']),
    id: z.string().trim().min(1).max(200),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

const LiftSchema = ChangeSchema.extend({ confirm: z.string().max(300).optional() }).strict();

async function parseChange(request: NextRequest) {
  const parsed = ChangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid mandatory restriction request', parsed.error.flatten());
  }
  return parsed.data;
}

/**
 * The inference restrictions no deploy rollback can reopen, with the store's
 * revision. Every catalog hold appears here once an instance has run it.
 */
async function handleList(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  await requirePlatformAdmin(request);

  const read = await readMandatoryRestrictions();
  if (read.status === 'unverifiable') {
    throw createError.serviceUnavailable('Mandatory restrictions could not be read');
  }
  const lastChanges = await readLastAuditedChanges(
    RESTRICTION_EVENT,
    read.set.subjects.map((subject) => `${subject.kind}:${subject.id}`),
  );
  return NextResponse.json(
    {
      ...read.set,
      subjects: read.set.subjects.map((subject) => ({
        ...subject,
        lastChange: lastChanges.get(`${subject.kind}:${subject.id}`) ?? null,
      })),
    },
    { headers: NO_STORE },
  );
}

async function handleImpose(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const { userId } = await requirePlatformAdmin(request);

  const change = await parseChange(request);
  const result = await imposeMandatoryRestriction({ ...change, actorUserId: userId });
  return NextResponse.json(result, { headers: NO_STORE });
}

/**
 * The audited unset. The running catalog's own restriction, if it still has
 * one, keeps applying: a subject reopens only when the catalog and an
 * administrator both say so.
 */
async function handleLift(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const { userId } = await requirePlatformAdmin(request);

  const parsed = LiftSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid mandatory restriction request', parsed.error.flatten());
  }
  // Lifting reopens a subject held for a legal, privacy or security reason, so
  // the operator types a phrase naming it and the server checks it.
  const { confirm, ...change } = parsed.data;
  const phrase = restrictionLiftConfirmation(change.kind, change.id);
  if (confirm?.trim() !== phrase) throw createError.validation(`Type "${phrase}" to confirm.`);
  const result = await liftMandatoryRestriction({ ...change, actorUserId: userId });
  if (!result.lifted) throw createError.notFound('No active restriction for that subject');
  return NextResponse.json(result, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleImpose);
export const DELETE = withErrorHandler(handleLift);
