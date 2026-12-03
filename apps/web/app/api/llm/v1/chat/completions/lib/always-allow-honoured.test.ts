import { describe, expect, it } from 'vitest';
import {
  connectorToolPermissionsFromEntries,
  decisionTimeConnectorLevel,
} from './connector-tool-permissions';
import { planScopedToolApprovals, toolApprovalReviewWire } from './connector-tool-session-grants';
import { toolRiskTier } from './tool-metadata';

const SEND = 'mcp__github__post_issue_comment';
const PAYMENT = 'mcp__stripe__create_payment';

describe('Always allow, like a tool set to Always allow in Claude', () => {
  it('is offered on the card for a send and withheld for a payment', () => {
    const send = toolApprovalReviewWire({
      riskTier: toolRiskTier(SEND),
      destructive: true,
      rememberable: true,
    });
    const payment = toolApprovalReviewWire({
      riskTier: toolRiskTier(PAYMENT),
      destructive: true,
      rememberable: true,
    });
    expect(send.approval_scopes).toContain('always');
    expect(payment.approval_scopes).not.toContain('always');
  });

  it('can be saved for a send and is refused for a payment', () => {
    const decisions = [{ tool_call_id: 'call-send', decision: 'approved-always' as const }];
    expect(
      planScopedToolApprovals(decisions, [{ id: 'call-send', qualifiedName: SEND }], 'chat-1').ok,
    ).toBe(true);
    expect(
      planScopedToolApprovals(
        [{ tool_call_id: 'call-pay', decision: 'approved-always' as const }],
        [{ id: 'call-pay', qualifiedName: PAYMENT }],
        'chat-1',
      ).ok,
    ).toBe(false);
  });

  it('is honoured on the next call, so a send is not asked about twice', () => {
    const permissions = connectorToolPermissionsFromEntries([
      { connectorId: 'github', toolName: 'post_issue_comment', level: 'allow' },
      { connectorId: 'stripe', toolName: 'create_payment', level: 'allow' },
    ]);
    expect(decisionTimeConnectorLevel(permissions, SEND, toolRiskTier(SEND))).toBe('allow');
    expect(decisionTimeConnectorLevel(permissions, PAYMENT, toolRiskTier(PAYMENT))).toBe('ask');
  });
});
