import 'server-only';

import type { ImprovementAgentView } from '@agiworkforce/cloud-contracts/improvement';
import { NextResponse, type NextRequest } from 'next/server';

import { guardFirst } from '@/app/api/admin/staff-actor';
import { requireStaffCapability } from '@/lib/auth-guards';
import { withErrorHandler } from '@/lib/error-handler';
import { listAgents } from '@/lib/improvement/agents';
import type { AgentListPage } from '@/lib/improvement/console/contract';
import { withRateLimit } from '@/lib/rate-limit';
import { getNeonDb } from '@/lib/server/neon-db';

import { NO_STORE } from '../improvement-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleList(request: NextRequest) {
  const auth = await guardFirst(request, () => requireStaffCapability(request, 'improvement.read'));
  const limited = await withRateLimit(request, 'admin-improvement', `user:${auth.userId}`);
  if (limited) return limited;

  const agents: ImprovementAgentView[] = await listAgents(getNeonDb());
  const page: AgentListPage = { agents };
  return NextResponse.json(page, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleList);
