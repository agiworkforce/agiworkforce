import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isPluginId, isPluginSemver } from '@agiworkforce/types';

import { requirePlatformAdmin } from '@/lib/auth-guards';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  changePublishedList,
  PublishedListNotUpdatedError,
  PUBLISHED_LISTS,
} from '@/lib/server/published-list';
import { recordAuditEvent } from '@/lib/security-audit';
import {
  deprecatePluginVersion,
  listPluginLifecycleEvents,
  listPluginVersions,
  publishPluginVersion,
  rollbackPlugin,
  submitPluginVersionForReview,
  suspendPluginVersion,
} from '@/lib/services/plugin-lifecycle';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PluginIdSchema = z.string().refine(isPluginId);
const VersionSchema = z.string().refine(isPluginSemver, 'Invalid semantic version');
const ReasonSchema = z.string().trim().min(1).max(2000);

const ActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('submit'),
    version: VersionSchema,
  }),
  z.object({
    action: z.literal('publish'),
    version: VersionSchema,
    manifestUrl: z.string().url().max(2048).nullable().optional(),
    sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .nullable()
      .optional(),
    declaredSkills: z.array(z.string().min(1).max(200)).max(200).optional(),
    permissions: z.array(z.string().min(1).max(200)).max(200).optional(),
    changelog: z.string().max(8000).optional(),
  }),
  z.object({
    action: z.literal('deprecate'),
    version: VersionSchema,
    reason: ReasonSchema,
  }),
  z.object({
    action: z.literal('suspend'),
    version: VersionSchema,
    reason: ReasonSchema,
  }),
  z.object({
    action: z.literal('rollback'),
    from: VersionSchema,
    to: VersionSchema,
  }),
]);

// A catalogue action reaches every account that installed the pack, so it lands
// in the platform audit trail as well as the registry's own history.
async function auditLifecycleAction(
  request: NextRequest,
  input: {
    userId: string;
    pluginId: string;
    action: string;
    version: string;
    reason?: string;
    count?: number;
  },
): Promise<void> {
  await recordAuditEvent({
    userId: input.userId,
    eventType: 'admin_policy_changed',
    severity: input.action === 'suspend' ? 'warning' : 'info',
    request,
    detail: {
      resourceType: 'plugin',
      resourceId: input.pluginId,
      version: input.version,
      status: input.action,
      changedKeys: ['status'],
      source: 'registry',
      ...(input.reason !== undefined ? { reason: input.reason } : {}),
      ...(input.count !== undefined ? { count: input.count } : {}),
    },
  });
}

function badRequest(message: string): NextResponse {
  return NextResponse.json(
    { error: { code: 'INVALID_LIFECYCLE_ACTION', message } },
    { status: 400 },
  );
}

async function handleGet(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const auth = await requirePlatformAdmin(request);
  const limited = await withRateLimit(request, 'model-catalog', `user:${auth.userId}`);
  if (limited) return limited;

  const parsedId = PluginIdSchema.safeParse((await context.params).id);
  if (!parsedId.success) return badRequest('Name an existing plugin.');

  const db = getNeonDb();
  const [versions, events] = await Promise.all([
    listPluginVersions(db, parsedId.data),
    listPluginLifecycleEvents(db, parsedId.data),
  ]);
  return NextResponse.json(
    { pluginId: parsedId.data, versions, events },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

async function handlePost(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const auth = await requirePlatformAdmin(request);
  const csrf = await requireCsrfToken(request, auth.userId);
  if (csrf) return csrf as NextResponse;
  const limited = await withRateLimit(request, 'plugin-installation-write', `user:${auth.userId}`);
  if (limited) return limited;

  const parsedId = PluginIdSchema.safeParse((await context.params).id);
  if (!parsedId.success) return badRequest('Name an existing plugin.');
  const parsed = ActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return badRequest('Choose publish, submit, deprecate, suspend or rollback.');
  }

  try {
    return await changePublishedList(PUBLISHED_LISTS.pluginRegistry, () =>
      applyLifecycleAction(request, parsed.data, parsedId.data, auth.userId),
    );
  } catch (error) {
    if (!(error instanceof PublishedListNotUpdatedError)) throw error;
    const minutes = Math.round(error.staleForSeconds / 60);
    throw createError
      .serviceUnavailable(
        `The change was made, but the public plugin pages could not be told and may show the earlier state for up to ${minutes} minutes. Make a change to this plugin again to tell them.`,
      )
      .asUserSafe();
  }
}

async function applyLifecycleAction(
  request: NextRequest,
  input: z.infer<typeof ActionSchema>,
  pluginId: string,
  actorUserId: string,
): Promise<NextResponse> {
  const db = getNeonDb();

  switch (input.action) {
    case 'submit': {
      const version = await submitPluginVersionForReview(db, {
        pluginId,
        version: input.version,
        actorUserId,
      });
      await auditLifecycleAction(request, {
        userId: actorUserId,
        pluginId,
        action: 'submit',
        version: version.version,
      });
      return NextResponse.json({ version });
    }
    case 'publish': {
      const version = await publishPluginVersion(db, {
        pluginId,
        version: input.version,
        actorUserId,
        ...(input.manifestUrl !== undefined ? { manifestUrl: input.manifestUrl } : {}),
        ...(input.sha256 !== undefined ? { sha256: input.sha256 } : {}),
        ...(input.declaredSkills !== undefined ? { declaredSkills: input.declaredSkills } : {}),
        ...(input.permissions !== undefined ? { permissions: input.permissions } : {}),
        ...(input.changelog !== undefined ? { changelog: input.changelog } : {}),
      });
      await auditLifecycleAction(request, {
        userId: actorUserId,
        pluginId,
        action: 'publish',
        version: version.version,
      });
      return NextResponse.json({ version });
    }
    case 'deprecate': {
      const version = await deprecatePluginVersion(db, {
        pluginId,
        version: input.version,
        reason: input.reason,
        actorUserId,
      });
      await auditLifecycleAction(request, {
        userId: actorUserId,
        pluginId,
        action: 'deprecate',
        version: version.version,
        reason: input.reason,
      });
      return NextResponse.json({ version });
    }
    case 'suspend': {
      const result = await suspendPluginVersion(db, {
        pluginId,
        version: input.version,
        reason: input.reason,
        actorUserId,
      });
      await auditLifecycleAction(request, {
        userId: actorUserId,
        pluginId,
        action: 'suspend',
        version: result.version.version,
        reason: input.reason,
        count: result.installationsStopped,
      });
      return NextResponse.json(result);
    }
    case 'rollback': {
      const result = await rollbackPlugin(db, {
        pluginId,
        actorUserId,
        from: input.from,
        to: input.to,
      });
      await auditLifecycleAction(request, {
        userId: actorUserId,
        pluginId,
        action: 'rollback',
        version: result.restored.version,
        reason: `Rolled back from ${result.from ?? 'no pinned version'}.`,
        count: result.installationsMoved,
      });
      return NextResponse.json(result);
    }
  }
}

export const GET = withCorsRoute(withErrorHandler(handleGet));
export const POST = withCorsRoute(withErrorHandler(handlePost));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
