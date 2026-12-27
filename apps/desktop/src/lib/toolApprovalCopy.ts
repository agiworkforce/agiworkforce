import { TOOL_APPROVAL_RISK_LABELS } from '@agiworkforce/cloud-contracts';
import type { ToolApprovalRequest } from '@agiworkforce/types';

const REASON_COPY: Record<ToolApprovalRequest['reason'], string> = {
  blocked_by_user_permission: 'Your automation permissions block this action.',
  always_allow: 'You have allowed this action.',
  user_requires_approval: 'This action needs your approval before it runs.',
  manual_approval_mode: 'Manual approval is on, so every action is confirmed first.',
  auto_approval_mode: 'Actions like this one are allowed without asking.',
  account_default_read_only: 'This account may only read, so the action was refused.',
  lethal_trifecta: 'Content on screen tried to steer this action, so it was refused.',
  never_rememberable: 'This action always asks fresh and cannot be remembered.',
  risk_tier: 'The safety check does not let this action run on its own.',
  policy_hard_block: 'This target is always blocked and no approval can unblock it.',
  harness_limit: 'The action went past a safety limit, so it was refused.',
};

export function describeApprovalReason(approval: ToolApprovalRequest): string {
  return REASON_COPY[approval.reason];
}

export function describeApprovalRisk(approval: ToolApprovalRequest): string {
  return TOOL_APPROVAL_RISK_LABELS[approval.riskLevel];
}

export function isApprovalAnswerable(approval: ToolApprovalRequest): boolean {
  return approval.reason === 'user_requires_approval';
}
