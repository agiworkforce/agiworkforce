import 'server-only';

import { ImprovementIssueChangeSchema } from '@agiworkforce/cloud-contracts/improvement';
import { NextResponse, type NextRequest } from 'next/server';

import { actorHolds, auditStaffChange, field, guardFirst } from '@/app/api/admin/staff-actor';
import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { assertMayBeAssigned, changeIssue } from '@/lib/improvement/console/issue-changes';
import { readIssueDetail } from '@/lib/improvement/console/issue-detail';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import { getNeonDb } from '@/lib/server/neon-db';

import {
  NO_STORE,
  consoleViewerOf,
  idFrom,
  translateImprovementError,
} from '../../improvement-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type IssueContext = { params: Promise<{ issueId: string }> };

const NO_SUCH_ISSUE = 'No such problem.';

async function handleRead(request: NextRequest, context: IssueContext) {
  const auth = await guardFirst(request, () => requireStaffCapability(request, 'improvement.read'));
  const limited = await withRateLimit(request, 'admin-improvement', `user:${auth.userId}`);
  if (limited) return limited;
  const issueId = idFrom((await context.params).issueId, NO_SUCH_ISSUE);

  const detail = await readIssueDetail(getNeonDb(), issueId, consoleViewerOf(auth));
  if (!detail) throw createError.notFound(NO_SUCH_ISSUE).asUserSafe();
  return NextResponse.json(detail, { headers: NO_STORE });
}

async function handleChange(request: NextRequest, context: IssueContext) {
  const auth = await guardFirst(request, () =>
    requireStaffCapability(request, 'improvement.triage'),
  );
  const csrf = await requireCsrfToken(request);
  if (csrf) return csrf;
  const limited = await withRateLimit(request, 'admin-improvement', `user:${auth.userId}`);
  if (limited) return limited;
  const issueId = idFrom((await context.params).issueId, NO_SUCH_ISSUE);
  const change = await readValidatedJsonBody(
    request,
    ImprovementIssueChangeSchema,
    'That change is not valid.',
  );

  try {
    if (change.action === 'assign' && change.assigneeUserId !== null) {
      await assertMayBeAssigned(change.assigneeUserId);
    }
    const db = getNeonDb();
    await db.transaction(async (tx) => {
      const outcome = await changeIssue(tx, {
        issueId,
        change,
        actorUserId: auth.userId,
        holds: (capability) => actorHolds(auth, capability),
      });
      await auditStaffChange(
        auth,
        request,
        {
          action: `improvement_issue_${change.action}`,
          resourceType: 'improvement_issue',
          resourceId: issueId,
          before: Object.entries(outcome.before).map(([name, value]) => field(name, value)),
          after: Object.entries(outcome.after).map(([name, value]) => field(name, value)),
          severity: 'medium',
        },
        { db: tx },
      );
    });
    return NextResponse.json(await readIssueDetail(db, issueId, consoleViewerOf(auth)), {
      headers: NO_STORE,
    });
  } catch (error) {
    translateImprovementError(error);
  }
}

export const GET = withErrorHandler(handleRead);
export const PATCH = withErrorHandler(handleChange);
