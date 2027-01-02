import { createHash } from 'node:crypto';

import {
  isApprovingToolDecision,
  parseQualifiedMcpToolName,
  type ToolApprovalDecisionWire,
  type ToolApprovalRequestReason,
} from '@agiworkforce/cloud-contracts';
import { isDeviceStepTool } from '@agiworkforce/local-runtime-contract';
import { isBrowserCommand } from '@agiworkforce/types';
import { sendsMailById } from '@/lib/connectors/gmail-mail-by-id';
import type { ToolApprovalPolicy } from '@shared/types/toolApprovalPolicy';
import type { ToolCallGateReason } from './tool-call-gate';
import { toolPersistsModelText, type ToolRiskTier } from './tool-metadata';

/** The paused point an approval answers. */
export interface ToolApprovalPausePoint {
  sessionId: string;
  turnId: string;
  completedSteps: number;
}

export interface ToolApprovalActionCall {
  id: string;
  qualifiedName: string;
  args: Readonly<Record<string, unknown>>;
  /** Names what the server read for the question, such as the email a draft id stands for. */
  shownContentHash?: string | undefined;
}

// Arguments round-trip through jsonb between the request and the decision, and
// jsonb does not keep key order, so keys are sorted before hashing.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .flatMap((key) => {
          const entry = (value as Record<string, unknown>)[key];
          return entry === undefined ? [] : [[key, canonical(entry)]];
        }),
    );
  }
  return value;
}

export function toolApprovalActionHash(
  pause: ToolApprovalPausePoint,
  call: ToolApprovalActionCall,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify(
        canonical({
          v: 1,
          sessionId: pause.sessionId,
          turnId: pause.turnId,
          completedSteps: pause.completedSteps,
          toolCallId: call.id,
          qualifiedName: call.qualifiedName,
          args: call.args,
          shownContentHash: call.shownContentHash,
        }),
      ),
    )
    .digest('hex');
}

/**
 * The email behind each approved call, when the decision names the very one the checkpoint keeps.
 * A surface can only name it if it was given the email to show, so an approval from one that
 * showed an id alone leaves the call without a hash, and the tool loop does not send it.
 */
export function shownContentHashesFor(
  pending: readonly ToolApprovalActionCall[],
  decisions: readonly Pick<ToolApprovalDecisionWire, 'tool_call_id' | 'mail_hash'>[],
): { shownContentHashes?: Record<string, string>; unreadMail?: string[] } {
  const unread = pending.flatMap(({ id, qualifiedName, args, shownContentHash }) => {
    const tool = shownContentHash ? null : parseQualifiedMcpToolName(qualifiedName);
    return tool && sendsMailById(tool.serverId, tool.toolName, args) ? [id] : [];
  });
  return {
    ...contentHashes(
      pending.filter(({ id, shownContentHash }) =>
        decisions.some(
          (decision) => decision.tool_call_id === id && decision.mail_hash === shownContentHash,
        ),
      ),
    ),
    ...(unread.length > 0 ? { unreadMail: unread } : {}),
  };
}

/** The emails of calls that were approved before the connector's server asked its own question. */
export function contentHashes(
  calls: readonly { id: string; shownContentHash?: string | undefined }[],
): { shownContentHashes?: Record<string, string> } {
  const hashes = calls.flatMap(({ id, shownContentHash }) =>
    shownContentHash ? [[id, shownContentHash] as const] : [],
  );
  return hashes.length > 0 ? { shownContentHashes: Object.fromEntries(hashes) } : {};
}

export type ToolApprovalActionCheck =
  | { ok: true }
  | { ok: false; code: 'tool_approval_action_mismatch' | 'tool_approval_action_required' };

/**
 * An approval counts only for the call it was shown: a hash that does not match
 * the paused call refuses the whole decision. An approving decision with no hash
 * is refused when `requireHash` is set, which is every agent-bound run; a Deny
 * authorises nothing, so it never needs one.
 */
export function checkToolApprovalActions(
  pause: ToolApprovalPausePoint,
  pendingToolCalls: readonly ToolApprovalActionCall[],
  decisions: readonly Pick<ToolApprovalDecisionWire, 'tool_call_id' | 'action_hash' | 'decision'>[],
  options: { requireHash: boolean },
): ToolApprovalActionCheck {
  for (const decision of decisions) {
    const call = pendingToolCalls.find((pending) => pending.id === decision.tool_call_id);
    if (!call) return { ok: false, code: 'tool_approval_action_mismatch' };
    if (decision.action_hash === undefined) {
      if (options.requireHash && isApprovingToolDecision(decision.decision)) {
        return { ok: false, code: 'tool_approval_action_required' };
      }
      continue;
    }
    if (decision.action_hash !== toolApprovalActionHash(pause, call)) {
      return { ok: false, code: 'tool_approval_action_mismatch' };
    }
  }
  return { ok: true };
}

/**
 * Why the card says the call stopped. A memory or a scheduled task held for
 * outside content sends nothing now, so the send sentence would misstate it;
 * its card carries no reason until the contract has one for it.
 */
export function toolApprovalRequestReason(
  gateReason: ToolCallGateReason,
  riskTier: ToolRiskTier,
  qualifiedName: string,
): ToolApprovalRequestReason | undefined {
  if (gateReason === 'lethal_trifecta') {
    return toolPersistsModelText(qualifiedName) ? undefined : 'untrusted_content_can_send';
  }
  if (gateReason === 'user_requires_approval') return 'tool_set_to_ask';
  return riskTier === 'critical' ? 'always_asks' : 'approval_level';
}

/** "Allow for this task": at most this many tools per run, matching 0456's check. */
export const MAX_RUN_TASK_TOOL_GRANTS = 64;

/**
 * Whether "Allow for this task" may cover a tool. It never widens past the
 * agent-capped level: not at Ask every time, not for a critical tool (money,
 * unrecoverable deletes), and not for a step on the person's own computer or
 * browser, which no level runs unasked.
 */
export function runTaskGrantEligible(
  qualifiedName: string,
  riskTier: ToolRiskTier,
  effectivePolicy: ToolApprovalPolicy,
): boolean {
  return (
    effectivePolicy !== 'ask_every_time' &&
    riskTier !== 'critical' &&
    !isDeviceStepTool(qualifiedName) &&
    !isBrowserCommand(qualifiedName)
  );
}
