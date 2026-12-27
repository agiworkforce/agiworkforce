import 'server-only';

import type { ImprovementOverview } from '@agiworkforce/cloud-contracts/improvement';
import { NextResponse, type NextRequest } from 'next/server';

import {
  auditStaffChange,
  field,
  guardFirst,
  requireAdminStepUp,
} from '@/app/api/admin/staff-actor';
import { improvementAreaResource } from '@/features/admin/lib/step-up-resources';
import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { readPausedAreas } from '@/lib/improvement/console/areas';
import {
  AreaChangeSchema,
  AreaNameSchema,
  type AreaListPage,
} from '@/lib/improvement/console/contract';
import { pauseArea, resumeArea } from '@/lib/improvement/delivery';
import type { IssueActor } from '@/lib/improvement/issue-service';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import { getNeonDb } from '@/lib/server/neon-db';

import { NO_STORE, translateImprovementError } from '../../improvement-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type AreaContext = { params: Promise<{ area: string }> };

async function handleChange(request: NextRequest, context: AreaContext) {
  const auth = await guardFirst(request, () =>
    requireStaffCapability(request, 'improvement.configure'),
  );
  const csrf = await requireCsrfToken(request);
  if (csrf) return csrf;
  const limited = await withRateLimit(request, 'admin-improvement', `user:${auth.userId}`);
  if (limited) return limited;
  const named = AreaNameSchema.safeParse((await context.params).area);
  if (!named.success) throw createError.notFound('No such area.').asUserSafe();
  const area = named.data;
  const change = await readValidatedJsonBody(
    request,
    AreaChangeSchema,
    'That change is not valid.',
  );
  // Stopping agents is always safe to do at once; letting them back in needs a fresh proof.
  if (change.action === 'resume') {
    await requireAdminStepUp(
      auth,
      request,
      'admin.improvement_agent',
      improvementAreaResource(area),
    );
  }

  const actor: IssueActor = { kind: 'staff', id: auth.userId };
  const db = getNeonDb();
  try {
    await db.transaction(async (tx) => {
      if (change.action === 'resume') await resumeArea(tx, { area, actor });
      else await pauseArea(tx, { area, reason: change.reason, actor });
      await auditStaffChange(
        auth,
        request,
        {
          action: `improvement_area_${change.action}`,
          resourceType: 'improvement_area',
          resourceId: area,
          before: [field('paused', change.action === 'resume')],
          after: [field('paused', change.action === 'pause')],
        },
        { db: tx },
      );
    });
    const page: AreaListPage = { paused: await readPausedAreas(db) };
    return NextResponse.json<{ paused: ImprovementOverview['engine']['pausedAreas'] }>(page, {
      headers: NO_STORE,
    });
  } catch (error) {
    translateImprovementError(error);
  }
}

export const POST = withErrorHandler(handleChange);
