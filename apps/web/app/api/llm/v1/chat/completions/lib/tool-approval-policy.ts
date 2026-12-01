import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { logger } from '@/lib/logger';
import { readOrganizationPolicy } from '@/lib/services/organization-policy-service';
import { resolveGoverningOrganizationIds } from '@/lib/services/governing-organizations';
import {
  EMPTY_CONNECTOR_TOOL_PERMISSIONS,
  loadConnectorToolPermissions,
  type ConnectorToolPermissions,
} from './connector-tool-permissions';
import {
  DEFAULT_TOOL_APPROVAL_POLICY,
  organizationPermitsAutonomousToolApprovals,
  parseToolApprovalPolicy,
  resolveEffectiveToolApprovalPolicy,
  TOOL_APPROVAL_POLICIES,
  type ToolApprovalPolicy,
} from '@shared/types/toolApprovalPolicy';
import { policyAutoApprovesTool } from './tool-metadata';
import { managedConversationGrantScope } from './connector-tool-session-grants';
// Owned by tool-metadata.ts, which is not server-only, so the tool-loop
// routing can ask the same question without importing this module's database
// read. Re-exported here because the callers that want both live together.
export { policyAutoApprovesTool };

export function hostedToolRunsUnasked(
  policy: ToolApprovalPolicy,
  gatedTwin: string,
  lockedDown: boolean,
): boolean {
  return !lockedDown && policyAutoApprovesTool(policy, gatedTwin);
}

// Bound against every organization the caller belongs to, never the one the
// caller-supplied header selected: a member must not skip approvals by
// switching workspace.
async function permitsAutonomous(db: DatabaseAdapter, userId: string): Promise<boolean> {
  const organizationIds = await resolveGoverningOrganizationIds(db, userId);
  if (organizationIds.length === 0) return true;
  const policies = await Promise.all(
    organizationIds.map((organizationId) => readOrganizationPolicy(db, organizationId)),
  );
  return policies.every((policy) => organizationPermitsAutonomousToolApprovals(policy?.metadata));
}

export type ToolApprovalAttendance = 'attended' | 'unattended';

/** The agent a turn runs as. A turn with no agent passes no context. */
export interface AgentToolApprovalContext {
  /** The agent's own level; null or absent is "Same as my account". */
  agentPolicy: ToolApprovalPolicy | null | undefined;
  attendance: ToolApprovalAttendance;
}

// Spec 4.11 and Q4: unattended work under an agent with no level of its own
// asks before changes, whatever the account allows.
export const UNATTENDED_UNSET_AGENT_TOOL_APPROVAL_POLICY: ToolApprovalPolicy =
  'auto_approve_read_only';

// TOOL_APPROVAL_POLICIES is ordered strictest first.
export function strictestToolApprovalPolicy(
  first: ToolApprovalPolicy,
  ...rest: ToolApprovalPolicy[]
): ToolApprovalPolicy {
  return rest.reduce(
    (strictest, policy) =>
      TOOL_APPROVAL_POLICIES.indexOf(policy) < TOOL_APPROVAL_POLICIES.indexOf(strictest)
        ? policy
        : strictest,
    first,
  );
}

/**
 * The account policy, already resolved against the workspace ceiling, capped by
 * the agent's level. The agent can only tighten it, so a shared agent never
 * makes a member's turn more permissive than that member's own account.
 */
export function withAgentToolApprovalLevel(
  accountPolicy: ToolApprovalPolicy,
  agent: AgentToolApprovalContext | null,
): ToolApprovalPolicy {
  if (!agent) return accountPolicy;
  const agentPolicy =
    agent.agentPolicy ??
    (agent.attendance === 'unattended'
      ? UNATTENDED_UNSET_AGENT_TOOL_APPROVAL_POLICY
      : accountPolicy);
  return strictestToolApprovalPolicy(accountPolicy, agentPolicy);
}

/** The agent a turn runs as, as `loadAgentTurnConfig` resolved it for this person. */
export interface AgentTurnApprovalLevel {
  approvalPolicy: ToolApprovalPolicy | null;
}

export function agentToolApprovalContext(
  agentTurn: AgentTurnApprovalLevel | null | undefined,
  attendance: ToolApprovalAttendance,
): AgentToolApprovalContext | null {
  return agentTurn ? { agentPolicy: agentTurn.approvalPolicy, attendance } : null;
}

/** A policy a turn already loaded at the account level, capped by the turn's agent. */
export function turnToolApprovalPolicy(
  accountPolicy: ToolApprovalPolicy,
  agentTurn: AgentTurnApprovalLevel | null | undefined,
  attendance: ToolApprovalAttendance,
): ToolApprovalPolicy {
  return withAgentToolApprovalLevel(accountPolicy, agentToolApprovalContext(agentTurn, attendance));
}

// Read fresh per request and per resume, and resolved against the workspace
// permission here so no caller can see an unresolved stored value.
export async function loadToolApprovalPolicy(
  db: DatabaseAdapter,
  userId: string,
  agent: AgentToolApprovalContext | null = null,
): Promise<ToolApprovalPolicy> {
  return withAgentToolApprovalLevel(await loadAccountToolApprovalPolicy(db, userId), agent);
}

async function loadAccountToolApprovalPolicy(
  db: DatabaseAdapter,
  userId: string,
): Promise<ToolApprovalPolicy> {
  if (!userId) return DEFAULT_TOOL_APPROVAL_POLICY;
  try {
    const [row] = await db.query<{ settings: unknown }>(
      'select settings from public.user_settings where user_id = $1 limit 1',
      [userId],
    );
    const stored = parseToolApprovalPolicy(row?.settings ?? {});
    if (stored !== 'autonomous') return stored;
    return resolveEffectiveToolApprovalPolicy(stored, {
      organizationPermitsAutonomous: await permitsAutonomous(db, userId),
    });
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.message : error, userId },
      '[tool-approvals] account default policy unavailable; requiring approval',
    );
    return DEFAULT_TOOL_APPROVAL_POLICY;
  }
}

// So the settings surface offers the choice only where the runtime would honour
// it. An unreadable workspace answers false, the direction the gate fails in.
export async function autonomousToolApprovalsAvailable(
  db: DatabaseAdapter,
  userId: string,
): Promise<boolean> {
  if (!userId) return false;
  try {
    return await permitsAutonomous(db, userId);
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.message : error, userId },
      '[tool-approvals] workspace autonomy permission unavailable; offering approval-gated policies only',
    );
    return false;
  }
}

// A model that cannot call tools has no connector verdicts to apply, but its
// turn still needs the policy: it decides whether provider-native web search is
// withdrawn in favour of the gated function shape.
export async function loadTurnToolPermissions(
  db: DatabaseAdapter,
  userId: string,
  options: {
    organizationId: string | null;
    modelSupportsTools: boolean;
    connectorPermissionsRequired?: boolean;
    toolApprovalPolicyRequired?: boolean;
    conversationId?: string | null;
    temporary?: boolean;
  },
): Promise<{
  connectorPermissions: ConnectorToolPermissions;
  toolApprovalPolicy: ToolApprovalPolicy;
}> {
  const [connectorPermissions, toolApprovalPolicy] = await Promise.all([
    options.modelSupportsTools && options.connectorPermissionsRequired !== false
      ? loadConnectorToolPermissions(
          db,
          userId,
          options.organizationId,
          managedConversationGrantScope(options.conversationId, options.temporary === true),
        )
      : Promise.resolve(EMPTY_CONNECTOR_TOOL_PERMISSIONS),
    options.toolApprovalPolicyRequired === false
      ? Promise.resolve(DEFAULT_TOOL_APPROVAL_POLICY)
      : loadToolApprovalPolicy(db, userId),
  ]);
  return { connectorPermissions, toolApprovalPolicy };
}
