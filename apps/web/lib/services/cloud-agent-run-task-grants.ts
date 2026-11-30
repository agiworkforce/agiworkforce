import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { TERMINAL_AGENT_TASK_STATES } from '@agiworkforce/types';

import type { ConnectorToolPermissions } from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';
import {
  MAX_RUN_TASK_TOOL_GRANTS,
  runTaskGrantEligible,
} from '@/app/api/llm/v1/chat/completions/lib/tool-approval-action';
import { toolRiskTier } from '@/app/api/llm/v1/chat/completions/lib/tool-metadata';
import type { ToolApprovalPolicy } from '@shared/types/toolApprovalPolicy';

const MAX_TOOL_NAME_LENGTH = 512;

const TERMINAL_STATES: string[] = [...TERMINAL_AGENT_TASK_STATES];

// A run that has ended, or whose cancellation was requested, holds no grant:
// the grant ends with the run.
const RUN_IS_ACTIVE = `state <> all($3::text[]) and cancellation_requested_at is null`;

export class RunTaskGrantRefusedError extends Error {
  constructor(message = 'This run has ended, so a tool can no longer be allowed for it.') {
    super(message);
    this.name = 'RunTaskGrantRefusedError';
  }
}

export async function loadRunTaskToolGrants(
  db: DatabaseAdapter,
  input: { userId: string; runId: string },
): Promise<ReadonlySet<string>> {
  const [row] = await db.query<{ task_tool_grants: string[] | null }>(
    `select task_tool_grants from public.cloud_agent_runs
      where id = $1 and user_id = $2 and ${RUN_IS_ACTIVE}`,
    [input.runId, input.userId, TERMINAL_STATES],
  );
  return new Set(row?.task_tool_grants ?? []);
}

export async function saveRunTaskToolGrants(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; toolNames: readonly string[] },
): Promise<ReadonlySet<string>> {
  const toolNames = [...new Set(input.toolNames)];
  if (
    toolNames.length === 0 ||
    toolNames.some((name) => name.length === 0 || name.length > MAX_TOOL_NAME_LENGTH)
  ) {
    throw new RunTaskGrantRefusedError('A tool allowed for this task needs a name.');
  }
  const rows = await db.query<{ task_tool_grants: string[] }>(
    `update public.cloud_agent_runs
        set task_tool_grants = array(
              select distinct name from unnest(task_tool_grants || $4::text[]) as name order by name
            ),
            updated_at = now()
      where id = $1 and user_id = $2 and ${RUN_IS_ACTIVE}
        and cardinality(array(
              select distinct name from unnest(task_tool_grants || $4::text[]) as name
            )) <= $5
      returning task_tool_grants`,
    [input.runId, input.userId, TERMINAL_STATES, toolNames, MAX_RUN_TASK_TOOL_GRANTS],
  );
  if (!rows[0]) throw new RunTaskGrantRefusedError();
  return new Set(rows[0].task_tool_grants);
}

/**
 * The turn's verdicts with the run's task grants laid over them. A grant lets a
 * tool run without asking only where the person made no choice of their own
 * for it (no saved Allow, Ask or Block), and never while the agent-capped level
 * is Ask every time. Everything after the saved verdict is unchanged: a critical
 * tool still asks every call and an injection escalation still asks.
 */
export function withRunTaskToolGrants(
  permissions: ConnectorToolPermissions,
  grants: ReadonlySet<string>,
  effectivePolicy: ToolApprovalPolicy,
): ConnectorToolPermissions {
  if (grants.size === 0 || effectivePolicy === 'ask_every_time') return permissions;
  const granted = (qualifiedName: string) =>
    grants.has(qualifiedName) &&
    runTaskGrantEligible(qualifiedName, toolRiskTier(qualifiedName), effectivePolicy) &&
    !permissions.isDenied(qualifiedName) &&
    permissions.levelFor(qualifiedName) === undefined &&
    permissions.isSessionGranted?.(qualifiedName) !== true;
  return {
    entries: permissions.entries,
    size: permissions.size,
    levelFor: (qualifiedName) =>
      granted(qualifiedName) ? 'allow' : permissions.levelFor(qualifiedName),
    levelForConnectorTool: (connectorId, toolName) =>
      permissions.levelForConnectorTool(connectorId, toolName),
    isDenied: (qualifiedName) => permissions.isDenied(qualifiedName),
    isConnectorToolDenied: (connectorId, toolName) =>
      permissions.isConnectorToolDenied(connectorId, toolName),
    isConnectorDenied: (connectorId) => permissions.isConnectorDenied(connectorId),
    ...(permissions.isSessionGranted
      ? { isSessionGranted: permissions.isSessionGranted.bind(permissions) }
      : {}),
    ...(permissions.canRememberApproval
      ? { canRememberApproval: permissions.canRememberApproval.bind(permissions) }
      : {}),
    ...(permissions.permissionGenerationFor
      ? { permissionGenerationFor: permissions.permissionGenerationFor.bind(permissions) }
      : {}),
    ...(permissions.sessionGrantsAvailable !== undefined
      ? { sessionGrantsAvailable: permissions.sessionGrantsAvailable }
      : {}),
  };
}
