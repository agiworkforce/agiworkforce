import 'server-only';

import { ImprovementAgentChangeSchema } from '@agiworkforce/cloud-contracts/improvement';
import { NextResponse, type NextRequest } from 'next/server';

import {
  auditStaffChange,
  field,
  guardFirst,
  requireAdminStepUp,
} from '@/app/api/admin/staff-actor';
import { improvementAgentResource } from '@/features/admin/lib/step-up-resources';
import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { isImprovementAgentKey, updateAgent } from '@/lib/improvement/agents';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import { getNeonDb } from '@/lib/server/neon-db';

import { NO_STORE, translateImprovementError } from '../../improvement-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type AgentContext = { params: Promise<{ key: string }> };

async function handleChange(request: NextRequest, context: AgentContext) {
  const auth = await guardFirst(request, () =>
    requireStaffCapability(request, 'improvement.configure'),
  );
  const csrf = await requireCsrfToken(request);
  if (csrf) return csrf;
  const limited = await withRateLimit(request, 'admin-improvement', `user:${auth.userId}`);
  if (limited) return limited;
  const { key } = await context.params;
  if (!isImprovementAgentKey(key)) throw createError.notFound('No such AI employee.').asUserSafe();
  const change = await readValidatedJsonBody(
    request,
    ImprovementAgentChangeSchema,
    'That change is not valid.',
  );
  await requireAdminStepUp(
    auth,
    request,
    'admin.improvement_agent',
    await improvementAgentResource(key, change),
  );

  try {
    const agent = await getNeonDb().transaction(async (tx) => {
      const updated = await updateAgent(tx, { key, change, actorUserId: auth.userId });
      const { expectedVersion, ...changed } = change;
      await auditStaffChange(
        auth,
        request,
        {
          action: 'improvement_agent_changed',
          resourceType: 'improvement_agent',
          resourceId: key,
          before: [field('version', expectedVersion)],
          after: [
            field('version', updated.version),
            ...Object.entries(changed).map(([name, value]) => field(name, value)),
          ],
        },
        { db: tx },
      );
      return updated;
    });
    return NextResponse.json(agent, { headers: NO_STORE });
  } catch (error) {
    translateImprovementError(error);
  }
}

export const PATCH = withErrorHandler(handleChange);
