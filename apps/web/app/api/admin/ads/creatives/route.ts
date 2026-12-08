import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { AdLanguageSchema } from '@agiworkforce/cloud-contracts';
import { z } from 'zod';

import {
  HOUSE_CREATIVE_STATUSES,
  HouseCreativeInputSchema,
  PLATFORM_ADMIN_REVIEWER,
  approveHouseCreative,
  createHouseCreative,
  describeCreativeChange,
  getHouseCreative,
  listHouseCreatives,
  pauseHouseCreative,
  reviewHouseCreative,
  updateHouseCreative,
  type CreativeTransition,
  type HouseCreative,
} from '@/lib/ads/operator';
import { requirePlatformAdmin } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { getClientIp, logSecurityEvent } from '@/lib/security-audit';
import { readLastAuditedChanges } from '@/lib/server/audit-last-change';
import { getNeonDb } from '@/lib/server/neon-db';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const ADMIN_ACTION_EVENT = 'admin_action';
const CATALOGUE_RESOURCE_TYPE = 'ad_house_creative';
const CATALOGUE_ACTION = 'ad_catalogue_change';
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

type Change = z.infer<typeof ChangeSchema>;

const STATUS_FOR_ACTION = {
  create: 'created',
  update: 'updated',
  review: 'reviewed',
  approve: 'approved',
  pause: 'paused',
} as const satisfies Record<Change['action'], string>;

async function handleList(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  await requirePlatformAdmin(request);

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
      creatives: creatives.map((creative) => ({
        ...creative,
        lastChange: lastChanges.get(creative.id) ?? null,
      })),
    },
    { headers: NO_STORE },
  );
}

async function transition(change: Change): Promise<CreativeTransition> {
  const db = getNeonDb();
  switch (change.action) {
    case 'create':
      return { ok: true, creative: await createHouseCreative(db, change.creative) };
    case 'update':
      return updateHouseCreative(db, change.id, change.creative);
    case 'review':
      return reviewHouseCreative(db, change.id, PLATFORM_ADMIN_REVIEWER);
    case 'approve':
      return approveHouseCreative(db, change.id);
    case 'pause':
      return pauseHouseCreative(db, change.id);
  }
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

async function audit(
  request: NextRequest,
  userId: string,
  change: Change,
  before: HouseCreative | null,
  after: HouseCreative,
): Promise<void> {
  const record = describeCreativeChange(before, after);
  await logSecurityEvent(
    {
      userId,
      eventType: ADMIN_ACTION_EVENT,
      severity: 'medium',
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent') ?? undefined,
      endpoint: ENDPOINT,
      details: {
        action: CATALOGUE_ACTION,
        resource_type: CATALOGUE_RESOURCE_TYPE,
        resource_id: after.id,
        status: STATUS_FOR_ACTION[change.action],
        changedKeys: record.changedKeys,
        changesBefore: record.before,
        changesAfter: record.after,
      },
    },
    { required: true },
  );
}

/**
 * Create, edit, review, approve and pause, one action per request. A refused
 * step changes nothing and writes no audit row. An applied one writes who did
 * it, when, and the fields before and after.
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
  const change = parsed.data;
  const before = change.action === 'create' ? null : await getHouseCreative(getNeonDb(), change.id);
  if (change.action !== 'create' && before === null) {
    throw createError.notFound('No ad has that id.');
  }

  const result = await transition(change);
  if (!result.ok) throw refusal(result, change.action);
  await audit(request, userId, change, before, result.creative);
  return NextResponse.json(
    { creative: result.creative },
    { status: change.action === 'create' ? 201 : 200, headers: NO_STORE },
  );
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleChange);
