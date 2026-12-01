import 'server-only';

import { NextRequest } from 'next/server';
import { AGENT_COMPUTER_CONTROL_LEASE_MS } from '@agiworkforce/cloud-contracts';

import { startAgentContinuation } from '@/lib/agents/agent-continuation';
import { resumeWaitingRun } from '@/lib/agents/agent-computer-resume';
import { logger } from '@/lib/logger';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { getNeonDb } from '@/lib/server/neon-db';
import { ACTIVE_ORG_HEADER, type UserScopedDb } from '@/lib/server/rls-db';

import { sleepAgentHome } from './agent-home';
import {
  controlLeaseLapsed,
  listOwedContinuations,
  readAgentHomeControl,
  readOwedSince,
  setAgentHomeControl,
} from './agent-home-control';

export interface ComputerControlSweepReport {
  inspected: number;
  returned: number;
  resumed: number;
  retained: number;
  failed: number;
}

async function scopeFor(userId: string, agentId: string): Promise<UserScopedDb | null> {
  const [agent] = await getNeonDb().query<{ organization_id: string | null }>(
    'select organization_id from public.user_agents where id = $1 limit 1',
    [agentId],
  );
  if (!agent) return null;
  const organizationId = agent.organization_id;
  return {
    db: createClaimedUserScopedDb(getNeonDb(), { userId, organizationId }),
    userId,
    organizationId,
  };
}

/**
 * Gives the agent back control the person has stopped renewing, and starts the
 * turn it was waiting for. Control the person holds lasts as long as their page
 * keeps waking the computer; a closed tab, a crash or a lost network stops the
 * wakes, the lease lapses, and this sweep, on the schedule the product already
 * sweeps agent homes on, returns control and claims the owed continuation the
 * same way a return does, so the agent is never left waiting on someone who has
 * gone. It also retries a continuation whose turn could not be started.
 *
 * The computer is paused as control returns: that drops any viewer still
 * connected with full input, and the agent's first step wakes it again.
 */
export async function releaseLapsedComputerControl(
  cronRequest: NextRequest,
  nowMs: number = Date.now(),
): Promise<ComputerControlSweepReport> {
  const report: ComputerControlSweepReport = {
    inspected: 0,
    returned: 0,
    resumed: 0,
    retained: 0,
    failed: 0,
  };
  for (const { userId, agentId } of await listOwedContinuations()) {
    report.inspected += 1;
    try {
      const read = await readAgentHomeControl(userId, agentId);
      if (!read.ok) {
        report.failed += 1;
        continue;
      }
      if (read.control.holder === 'person') {
        if (!controlLeaseLapsed(read.control, nowMs)) {
          report.retained += 1;
          continue;
        }
        if (!(await setAgentHomeControl(userId, agentId, 'agent', nowMs))) {
          report.failed += 1;
          continue;
        }
        await sleepAgentHome({ userId, agentId });
        report.returned += 1;
      } else {
        // Control the agent holds with a continuation owed is a take over still
        // being made or a return whose turn did not start; leave the first its
        // time, and retry the second.
        const since = await readOwedSince(userId, agentId);
        if (since === null || nowMs - since < AGENT_COMPUTER_CONTROL_LEASE_MS) {
          report.retained += 1;
          continue;
        }
      }

      const scope = await scopeFor(userId, agentId);
      if (!scope) {
        report.failed += 1;
        continue;
      }
      // The turn runs in the workspace the agent belongs to, and carries no
      // credential: the sweep has none and needs none.
      const request = new NextRequest(cronRequest.url, {
        method: 'POST',
        headers: scope.organizationId ? { [ACTIVE_ORG_HEADER]: scope.organizationId } : {},
      });
      const outcome = await resumeWaitingRun({
        userId,
        agentId,
        start: () => startAgentContinuation({ request, agentId, scope }),
      });
      if (outcome === 'started' || outcome === 'resuming') report.resumed += 1;
    } catch (error) {
      report.failed += 1;
      logger.error(
        { error, userId, agentId },
        '[agent-home] control lease sweep failed for an agent',
      );
    }
  }
  return report;
}
