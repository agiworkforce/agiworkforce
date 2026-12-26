import 'server-only';

import { logger } from '@/lib/logger';
import { e2bExecutionEnabled } from './gate';
import { meterSandboxComputeInterval } from './compute-metering';
import { PAUSED_SANDBOX_MAX_AGE_MS, SANDBOX_MAX_AGE_MS } from './reclaim-schedule';
import { templateComputeShape } from './templates';
import {
  AGENT_HOME_METADATA_KEY,
  MANAGED_CLOUD_E2B_TENANT_ID,
  lookupE2BSession,
  saveE2BSession,
  deleteE2BSession,
  type E2BSession,
  type E2BSessionScope,
} from './session-store';

const MAX_RECLAIMED_PER_RUN = 200;

export interface SandboxReclaimReport {
  inspected: number;
  reclaimed: number;
  retained: number;
  failed: number;
  meteredCents: number;
  skipped: boolean;
}

async function importSandbox(): Promise<typeof import('@e2b/code-interpreter').Sandbox | null> {
  try {
    const { Sandbox } = await import('@e2b/code-interpreter');
    return Sandbox;
  } catch (err) {
    logger.warn({ err }, '[e2b] @e2b/code-interpreter unavailable; reclaim skipped');
    return null;
  }
}

function scopeFromMetadata(metadata: Record<string, string>): E2BSessionScope | null {
  const userId = metadata['userId'];
  const conversationId = metadata['conversationId'];
  const codeSessionId = metadata['codeSessionId'];
  if (!userId) return null;
  const agentHomeId = metadata[AGENT_HOME_METADATA_KEY];
  if (agentHomeId) {
    return {
      tenantId: MANAGED_CLOUD_E2B_TENANT_ID,
      userId,
      resource: { kind: 'agent_home', id: agentHomeId },
    };
  }
  if (conversationId) {
    return { tenantId: MANAGED_CLOUD_E2B_TENANT_ID, userId, conversationId };
  }
  if (codeSessionId) {
    return {
      tenantId: MANAGED_CLOUD_E2B_TENANT_ID,
      userId,
      resource: { kind: 'code_session', id: codeSessionId },
    };
  }
  const chatRunId = metadata['chatRunId'];
  if (chatRunId) {
    return {
      tenantId: MANAGED_CLOUD_E2B_TENANT_ID,
      userId,
      resource: { kind: 'chat_run', id: chatRunId },
    };
  }
  return null;
}

async function meterOpenInterval(
  scope: E2BSessionScope,
  session: E2BSession,
  startedAtMs: number,
  endedAtMs: number,
): Promise<number> {
  const shape = await templateComputeShape(session.templateId);
  return meterSandboxComputeInterval({
    userId: scope.userId,
    sandboxId: session.sandboxId,
    ...(scope.conversationId ? { conversationId: scope.conversationId } : {}),
    ...(scope.resource?.kind === 'code_session' ? { codeSessionId: scope.resource.id } : {}),
    ...(shape.vcpuCount === null ? {} : { vcpuCount: shape.vcpuCount }),
    ...(shape.memoryGib === null ? {} : { memoryGib: shape.memoryGib }),
    ...(session.computeMicrousdPerSecond === undefined
      ? {}
      : { snapshotMicrousdPerSecond: session.computeMicrousdPerSecond }),
    ...(session.computeReservation === undefined
      ? {}
      : { reservation: session.computeReservation }),
    startedAtMs,
    endedAtMs,
    reason: 'reclaim',
  });
}

export async function reclaimAbandonedE2BSandboxes(
  options: { maxAgeMs?: number; pausedMaxAgeMs?: number; now?: Date } = {},
): Promise<SandboxReclaimReport> {
  const report: SandboxReclaimReport = {
    inspected: 0,
    reclaimed: 0,
    retained: 0,
    failed: 0,
    meteredCents: 0,
    skipped: false,
  };

  if (!e2bExecutionEnabled()) {
    report.skipped = true;
    return report;
  }

  const Sandbox = await importSandbox();
  if (!Sandbox) {
    report.skipped = true;
    return report;
  }

  const maxAgeMs = options.maxAgeMs ?? SANDBOX_MAX_AGE_MS;
  const pausedMaxAgeMs = Math.min(options.pausedMaxAgeMs ?? PAUSED_SANDBOX_MAX_AGE_MS, maxAgeMs);
  const nowMs = (options.now ?? new Date()).getTime();

  let paginator;
  try {
    paginator = Sandbox.list({ query: { state: ['running', 'paused'] } });
  } catch (err) {
    logger.error({ err }, '[e2b] reclaim could not list sandboxes');
    report.skipped = true;
    return report;
  }

  while (paginator.hasNext && report.reclaimed < MAX_RECLAIMED_PER_RUN) {
    let page;
    try {
      page = await paginator.nextItems();
    } catch (err) {
      logger.error({ err }, '[e2b] reclaim list page failed; stopping this run');
      break;
    }

    for (const info of page) {
      report.inspected += 1;

      const ageMs = nowMs - info.startedAt.getTime();
      const scope = scopeFromMetadata(info.metadata ?? {});
      const isCodeSession = scope?.resource?.kind === 'code_session';
      const pastPausedCap = info.state === 'paused' && ageMs >= pausedMaxAgeMs;
      // An agent home is the user's computer, not a cache: age never reclaims
      // it. Its running time is bounded by its own pause-on-timeout lifecycle.
      const isAgentHome = scope?.resource?.kind === 'agent_home';
      const expired = !isAgentHome && (ageMs >= maxAgeMs || (pastPausedCap && !isCodeSession));

      const lookup = scope ? await lookupE2BSession(scope) : null;
      const session = lookup?.status === 'found' ? lookup.session : null;
      const isCurrentMapping = session?.sandboxId === info.sandboxId;
      // A home whose mapping is gone is an orphan like any other sandbox: the
      // mapping goes when the account is erased, and a home left running would
      // keep that person's sign-ins. Only its age never reclaims it. A store
      // that could not answer orphans nothing: read as a missing mapping, one
      // outage would kill every live sandbox.
      const orphaned = lookup !== null && lookup.status !== 'unreadable' && !isCurrentMapping;
      const openSinceMs = isCurrentMapping ? session?.activeSinceMs : undefined;

      if (!expired && !orphaned) {
        report.retained += 1;
        // A Code session outlives the lease of the hold an interrupted run left
        // open, so that interval is settled here instead of at the kill.
        if (
          scope &&
          session &&
          isCodeSession &&
          pastPausedCap &&
          openSinceMs !== undefined &&
          nowMs - openSinceMs >= pausedMaxAgeMs
        ) {
          // Taken off the mapping before it is settled: a person who comes back
          // meanwhile opens an interval with a hold of its own, and writing this
          // copy after the settlement would erase it.
          const { activeSinceMs: _closed, computeReservation: _settled, ...rest } = session;
          await saveE2BSession(scope, rest);
          report.meteredCents += await meterOpenInterval(scope, session, openSinceMs, nowMs);
        }
        continue;
      }

      if (scope && session && openSinceMs !== undefined) {
        report.meteredCents += await meterOpenInterval(scope, session, openSinceMs, nowMs);
      }

      try {
        await Sandbox.kill(info.sandboxId);
        report.reclaimed += 1;
        // Deleting the mapping only when it still points at the sandbox we just
        // killed keeps an orphan's cleanup from severing a DIFFERENT, still-live
        // sandbox's current mapping for the same scope.
        if (scope && isCurrentMapping) await deleteE2BSession(scope);
        logger.info(
          {
            sandboxId: info.sandboxId,
            ageMs,
            expired,
            orphaned,
            userId: scope?.userId,
            conversationId: scope?.conversationId,
            codeSessionId: scope?.resource?.kind === 'code_session' ? scope.resource.id : undefined,
          },
          '[e2b] reclaimed abandoned sandbox',
        );
      } catch (err) {
        report.failed += 1;
        logger.warn({ err, sandboxId: info.sandboxId }, '[e2b] reclaim kill failed; will retry');
      }

      if (report.reclaimed >= MAX_RECLAIMED_PER_RUN) break;
    }
  }

  return report;
}
