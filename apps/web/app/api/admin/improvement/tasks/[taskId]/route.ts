import 'server-only';

import { ImprovementTaskChangeSchema } from '@agiworkforce/cloud-contracts/improvement';
import { NextResponse, type NextRequest } from 'next/server';

import { auditStaffChange, field, guardFirst } from '@/app/api/admin/staff-actor';
import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import type { IssueActor } from '@/lib/improvement/issue-service';
import { cancelTask, retryTask } from '@/lib/improvement/tasks';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import { getNeonDb } from '@/lib/server/neon-db';

import { NO_STORE, idFrom, translateImprovementError } from '../../improvement-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type TaskContext = { params: Promise<{ taskId: string }> };

async function handleChange(request: NextRequest, context: TaskContext) {
  const auth = await guardFirst(request, () =>
    requireStaffCapability(request, 'improvement.engineer'),
  );
  const csrf = await requireCsrfToken(request);
  if (csrf) return csrf;
  const limited = await withRateLimit(request, 'admin-improvement', `user:${auth.userId}`);
  if (limited) return limited;
  const taskId = idFrom((await context.params).taskId, 'No such task.');
  const { action } = await readValidatedJsonBody(
    request,
    ImprovementTaskChangeSchema,
    'That change is not valid.',
  );

  const actor: IssueActor = { kind: 'staff', id: auth.userId };
  try {
    await getNeonDb().transaction(async (tx) => {
      if (action === 'cancel') await cancelTask(tx, { taskId, actor });
      else await retryTask(tx, { taskId, actor });
      await auditStaffChange(
        auth,
        request,
        {
          action: `improvement_task_${action}`,
          resourceType: 'improvement_task',
          resourceId: taskId,
          before: [],
          after: [field('requested', action)],
          severity: 'medium',
        },
        { db: tx },
      );
    });
    return NextResponse.json({ taskId, action }, { headers: NO_STORE });
  } catch (error) {
    translateImprovementError(error);
  }
}

export const POST = withErrorHandler(handleChange);
