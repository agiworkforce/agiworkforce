import 'server-only';

import { randomUUID } from 'node:crypto';

import { NextRequest, NextResponse } from 'next/server';
import { AdLanguageSchema } from '@agiworkforce/cloud-contracts';
import { z } from 'zod';

import {
  HOUSE_CREATIVE_STATUSES,
  HouseCreativeInputSchema,
  applyCreativeChange,
  describeCreativeChange,
  getHouseCreative,
  listHouseCreatives,
  predictCreativeChange,
  type CreativeChange,
  type CreativeTransition,
} from '@/lib/ads/operator';
import { requirePlatformAdmin } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { getClientIp, logSecurityEvent } from '@/lib/security-audit';
import { readLastAuditedChanges } from '@/lib/server/audit-last-change';
import { getNeonDb } from '@/lib/server/neon-db';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const ADMIN_ACTION_EVENT = 'admin_action' as const;
const CATALOGUE_RESOURCE_TYPE = 'ad_house_creative';
const CATALOGUE_ACTION = 'ad_catalogue_change';
const NOT_APPLIED = 'not_applied';
const ENDPOINT = '/api/admin/ads/creatives';

const ListQuerySchema = z
  .object({
    status: z.enum(HOUSE_CREATIVE_STATUSES).optional(),
    locale: AdLanguageSchema.optional(),
  })
  .strict();

const Id = z.string().uuid();

const ChangeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), creative: HouseCreativeInputSchema }).strict(),
  z.object({ action: z.literal('update'), id: Id, creative: HouseCreativeInputSchema }).strict(),
  z.object({ action: z.enum(['review', 'approve', 'pause']), id: Id }).strict(),
]);

const STATUS_FOR_ACTION = {
  create: 'created',
  update: 'updated',
  review: 'reviewed',
  approve: 'approved',
  pause: 'paused',
} as const satisfies Record<CreativeChange['action'], string>;

async function handleList(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const { userId } = await requirePlatformAdmin(request);

  const params = new URL(request.url).searchParams;
  const query = ListQuerySchema.safeParse({
    ...(params.get('status') ? { status: params.get('status') } : {}),
    ...(params.get('locale') ? { locale: params.get('locale') } : {}),
  });
  if (!query.success) throw createError.badRequest('Invalid catalogue filter');

  const db = getNeonDb();
  const all = await listHouseCreatives(db, query.data.status ? { status: query.data.status } : {});
  const creatives = query.data.locale
    ? all.filter((creative) => creative.locale === query.data.locale)
    : all;
  const lastChanges = await readLastAuditedChanges(
    ADMIN_ACTION_EVENT,
    creatives.map((creative) => creative.id),
  );
  return NextResponse.json(
    {
      viewer: userId,
      creatives: creatives.map((creative) => ({
        ...creative,
        lastChange: lastChanges.get(creative.id) ?? null,
      })),
    },
    { headers: NO_STORE },
  );
}

function refusal(result: Extract<CreativeTransition, { ok: false }>, action: string): Error {
  if (result.reason === 'not_found') return createError.notFound('No ad has that id.');
  if (result.reason === 'not_reviewed') {
    return createError.conflict('Review the ad before approving it.');
  }
  return createError.conflict(
    `That ad cannot be ${action === 'review' ? 'reviewed' : `${action}d`} in its current state.`,
  );
}

interface AuditContext {
  request: NextRequest;
  userId: string;
  change: CreativeChange;
}

function auditEvent(
  { request, userId, change }: AuditContext,
  status: string,
  details: { changedKeys: string[]; changesBefore: string[]; changesAfter: string[] },
) {
  return {
    userId,
    eventType: ADMIN_ACTION_EVENT,
    severity: 'medium' as const,
    ipAddress: getClientIp(request),
    userAgent: request.headers.get('user-agent') ?? undefined,
    endpoint: ENDPOINT,
    details: {
      action: CATALOGUE_ACTION,
      resource_type: CATALOGUE_RESOURCE_TYPE,
      resource_id: change.id,
      status,
      ...details,
    },
  };
}

/**
 * Create, edit, review, approve and pause, one action per request. The audit
 * record is written first and must succeed: if it cannot be written nothing
 * changes, and a change is never applied without its record. A step the
 * database then refuses, or that fails, leaves a second record saying it was
 * not applied, so the trail never claims a change that did not happen.
 */
async function handleChange(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const { userId } = await requirePlatformAdmin(request);

  const parsed = ChangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid ad change', parsed.error.flatten());
  }
  const change: CreativeChange =
    parsed.data.action === 'create' ? { ...parsed.data, id: randomUUID() } : parsed.data;
  const db = getNeonDb();
  const before = change.action === 'create' ? null : await getHouseCreative(db, change.id);
  if (change.action !== 'create' && before === null) {
    throw createError.notFound('No ad has that id.');
  }

  const context: AuditContext = { request, userId, change };
  const predicted = predictCreativeChange(before, change, userId, new Date().toISOString());
  const record = describeCreativeChange(before, predicted);
  await logSecurityEvent(
    auditEvent(context, STATUS_FOR_ACTION[change.action], {
      changedKeys: record.changedKeys,
      changesBefore: record.before,
      changesAfter: record.after,
    }),
    { required: true },
  );

  let result: CreativeTransition;
  try {
    result = await applyCreativeChange(db, change, userId);
  } catch (error) {
    await recordNotApplied(context);
    throw error;
  }
  if (!result.ok) {
    await recordNotApplied(context);
    throw refusal(result, change.action);
  }
  return NextResponse.json(
    { creative: result.creative },
    { status: change.action === 'create' ? 201 : 200, headers: NO_STORE },
  );
}

async function recordNotApplied(context: AuditContext): Promise<void> {
  try {
    await logSecurityEvent(
      auditEvent(context, NOT_APPLIED, { changedKeys: [], changesBefore: [], changesAfter: [] }),
    );
  } catch (error) {
    logger.error({ error }, 'The ads catalogue could not record that a change was not applied');
  }
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleChange);
