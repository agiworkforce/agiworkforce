import 'server-only';

import { ImprovementApprovalDecisionSchema } from '@agiworkforce/cloud-contracts/improvement';
import { NextResponse, type NextRequest } from 'next/server';

import {
  actorHolds,
  auditStaffChange,
  field,
  guardFirst,
  requireAdminStepUp,
} from '@/app/api/admin/staff-actor';
import { improvementApprovalResource } from '@/features/admin/lib/step-up-resources';
import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import {
  approvalCapability,
  listApprovals,
  readApprovalForDecision,
} from '@/lib/improvement/console/approvals';
import {
  ApprovalNeedsCeoError,
  ApprovalNotFoundError,
  decideApproval,
} from '@/lib/improvement/delivery';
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

type ApprovalContext = { params: Promise<{ approvalId: string }> };

async function handleDecision(request: NextRequest, context: ApprovalContext) {
  const auth = await guardFirst(request, () =>
    requireStaffCapability(request, 'improvement.approve'),
  );
  const csrf = await requireCsrfToken(request);
  if (csrf) return csrf;
  const limited = await withRateLimit(request, 'admin-improvement', `user:${auth.userId}`);
  if (limited) return limited;
  const approvalId = idFrom((await context.params).approvalId, 'No such approval.');
  const { decision, headSha, note } = await readValidatedJsonBody(
    request,
    ImprovementApprovalDecisionSchema,
    'That decision is not valid.',
  );

  const db = getNeonDb();
  try {
    const approval = await readApprovalForDecision(db, approvalId);
    if (!approval) throw new ApprovalNotFoundError(approvalId);
    if (!actorHolds(auth, approvalCapability(approval))) throw new ApprovalNeedsCeoError();
    // Turning a change down lets nothing through, so only an approval asks for the proof.
    if (decision === 'approved') {
      await requireAdminStepUp(
        auth,
        request,
        'admin.improvement_approval',
        improvementApprovalResource(approvalId, decision, headSha),
      );
    }
    await db.transaction(async (tx) => {
      await decideApproval(tx, {
        approvalId,
        decision,
        headSha,
        note,
        actor: { kind: 'staff', id: auth.userId },
        mayApproveHigh: actorHolds(auth, 'improvement.approve_high'),
      });
      await auditStaffChange(
        auth,
        request,
        {
          action: `improvement_${approval.action}_${decision}`,
          resourceType: 'improvement_approval',
          resourceId: approvalId,
          before: [field('state', approval.state)],
          after: [
            field('state', decision),
            field('headSha', headSha),
            field('riskClass', approval.riskClass),
          ],
          severity: approval.riskClass === 'high' ? 'critical' : 'high',
        },
        { db: tx },
      );
    });
    return NextResponse.json(await listApprovals(db, consoleViewerOf(auth)), {
      headers: NO_STORE,
    });
  } catch (error) {
    translateImprovementError(error);
  }
}

export const POST = withErrorHandler(handleDecision);
