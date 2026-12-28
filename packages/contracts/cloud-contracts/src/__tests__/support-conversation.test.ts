import { describe, expect, it } from 'vitest';
import {
  EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
  OPEN_TICKET_STATUSES,
  SUPPORT_CASE_CUSTOMER_LABEL,
  SUPPORT_CASE_CUSTOMER_STATUSES,
  SUPPORT_CLIENT_ID_PATTERN,
  SUPPORT_CUSTOMER_MESSAGE_MAX_CHARS,
  SupportAssistantPayloadSchema,
  SupportCaseHandoverSchema,
  SupportConversationCreateRequestSchema,
  SupportConversationThreadQuerySchema,
  SupportDeskCasePatchSchema,
  SupportEscalateRequestSchema,
  SupportFeedbackRequestSchema,
  SupportSendMessageRequestSchema,
  TICKET_STATUSES,
  TICKET_STATUS_LABEL,
  TICKET_STATUS_MEANING,
  canDeskTransition,
  isSupportKnownEventType,
  parseSupportEventPayload,
  supportCaseCustomerStatus,
  supportConversationMessagesPath,
  supportConversationStatus,
  supportErrorReason,
} from '../support';

const PROPOSAL_ID = '6f1c1a5e-6a1d-4a43-9d4c-2f6d0f6c2b11';

describe('customer case status', () => {
  it('derives every label in the spec table, with open split by assignment', () => {
    expect(supportCaseCustomerStatus('open', false)).toBe('submitted');
    expect(supportCaseCustomerStatus('open', true)).toBe('assigned');
    expect(supportCaseCustomerStatus('in_progress', false)).toBe('in_progress');
    expect(supportCaseCustomerStatus('awaiting_customer', true)).toBe('waiting_for_you');
    expect(supportCaseCustomerStatus('resolved', true)).toBe('resolved');
    expect(supportCaseCustomerStatus('closed', false)).toBe('closed');
    expect(SUPPORT_CASE_CUSTOMER_LABEL.submitted.label).toBe('Submitted, awaiting review');
    expect(SUPPORT_CASE_CUSTOMER_LABEL.waiting_for_you.label).toBe('Waiting for your reply');
    for (const status of SUPPORT_CASE_CUSTOMER_STATUSES) {
      expect(SUPPORT_CASE_CUSTOMER_LABEL[status].label.length).toBeGreaterThan(0);
    }
  });

  it('labels every stored ticket status, awaiting_customer included', () => {
    for (const status of TICKET_STATUSES) {
      expect(TICKET_STATUS_LABEL[status]).toBeTruthy();
      expect(TICKET_STATUS_MEANING[status]).toBeTruthy();
    }
    expect(OPEN_TICKET_STATUSES).toContain('awaiting_customer');
  });

  it('lets the desk move a case anywhere but where it is, and back to open only once it is finished', () => {
    const offered = (from: (typeof TICKET_STATUSES)[number]) =>
      TICKET_STATUSES.filter((to) => canDeskTransition(from, to));
    expect(offered('open')).toEqual(['in_progress', 'awaiting_customer', 'resolved', 'closed']);
    expect(offered('in_progress')).toEqual(['awaiting_customer', 'resolved', 'closed']);
    expect(offered('awaiting_customer')).toEqual(['in_progress', 'resolved', 'closed']);
    expect(offered('resolved')).toEqual(['open', 'in_progress', 'awaiting_customer', 'closed']);
    expect(offered('closed')).toEqual(['open', 'in_progress', 'awaiting_customer', 'resolved']);
  });

  it('treats a legacy waiting or connected row as an active conversation', () => {
    expect(supportConversationStatus('waiting')).toBe('active');
    expect(supportConversationStatus('connected')).toBe('active');
    expect(supportConversationStatus('timed_out_emailed')).toBe('closed');
  });
});

describe('customer requests', () => {
  it('requires a client message id in the column pattern', () => {
    expect(SUPPORT_CLIENT_ID_PATTERN.test('abcd1234')).toBe(true);
    expect(SUPPORT_CLIENT_ID_PATTERN.test('short')).toBe(false);
    expect(SUPPORT_CLIENT_ID_PATTERN.test('has space in it')).toBe(false);
    expect(
      SupportSendMessageRequestSchema.safeParse({ clientMessageId: 'abcd1234', body: 'hi' })
        .success,
    ).toBe(true);
    expect(SupportSendMessageRequestSchema.safeParse({ body: 'hi' }).success).toBe(false);
    expect(
      SupportSendMessageRequestSchema.safeParse({
        clientMessageId: 'abcd1234',
        body: 'x'.repeat(SUPPORT_CUSTOMER_MESSAGE_MAX_CHARS + 1),
      }).success,
    ).toBe(false);
  });

  it('refuses a client-supplied author, seq or handler on a send', () => {
    expect(
      SupportSendMessageRequestSchema.safeParse({
        clientMessageId: 'abcd1234',
        body: 'hi',
        author: 'agent',
      }).success,
    ).toBe(false);
  });

  it('lets a customer assert only their own escalation reasons', () => {
    expect(SupportEscalateRequestSchema.safeParse({ reason: 'user_requested' }).success).toBe(true);
    expect(SupportEscalateRequestSchema.safeParse({ reason: 'ai_recommended' }).success).toBe(true);
    for (const reason of ['refund_review', 'staff_initiated', 'policy_exception']) {
      expect(SupportEscalateRequestSchema.safeParse({ reason }).success).toBe(false);
    }
  });

  it('mirrors support_feedback_shape', () => {
    expect(
      SupportFeedbackRequestSchema.safeParse({ kind: 'answer', messageSeq: 3, helpful: true })
        .success,
    ).toBe(true);
    expect(SupportFeedbackRequestSchema.safeParse({ kind: 'answer', helpful: true }).success).toBe(
      false,
    );
    expect(SupportFeedbackRequestSchema.safeParse({ kind: 'csat', rating: 6 }).success).toBe(false);
    expect(
      SupportFeedbackRequestSchema.safeParse({ kind: 'csat', rating: 4, helpful: true }).success,
    ).toBe(false);
    expect(
      SupportFeedbackRequestSchema.safeParse({ kind: 'resolution', helpful: false }).success,
    ).toBe(true);
  });

  it('accepts a page path only, never a query string or another origin', () => {
    const base = { clientConversationId: 'conv12345', surface: 'app' as const };
    expect(
      SupportConversationCreateRequestSchema.safeParse({ ...base, pagePath: '/settings' }).success,
    ).toBe(true);
    expect(
      SupportConversationCreateRequestSchema.safeParse({ ...base, pagePath: '/x?token=1' }).success,
    ).toBe(false);
    expect(
      SupportConversationCreateRequestSchema.safeParse({ ...base, pagePath: 'https://evil.test/' })
        .success,
    ).toBe(false);
  });

  it('coerces the thread cursor and rejects a negative one', () => {
    expect(SupportConversationThreadQuerySchema.parse({ after: '7' }).after).toBe(7);
    expect(SupportConversationThreadQuerySchema.safeParse({ after: '-1' }).success).toBe(false);
  });
});

describe('assistant payload', () => {
  it('accepts the empty payload and a card without a token', () => {
    expect(SupportAssistantPayloadSchema.safeParse(EMPTY_SUPPORT_ASSISTANT_PAYLOAD).success).toBe(
      true,
    );
    const card = {
      proposalId: PROPOSAL_ID,
      actionId: 'subscription.cancel_at_period_end',
      title: 'Cancel at period end',
      summary: 'Your plan stays active until the end of the period.',
      effects: ['No further charges'],
      facts: [{ label: 'Ends', value: '3 January 2027' }],
      reversible: true,
      expiresAt: null,
    };
    expect(
      SupportAssistantPayloadSchema.safeParse({
        ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
        offeredActions: [card],
      }).success,
    ).toBe(true);
    expect(
      SupportAssistantPayloadSchema.safeParse({
        ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
        offeredActions: [{ ...card, confirmationToken: 'x'.repeat(40) }],
      }).success,
    ).toBe(false);
  });

  it('refuses fields that are not customer-safe and unsafe citation links', () => {
    expect(
      SupportAssistantPayloadSchema.safeParse({
        ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
        reasoning: 'x',
      }).success,
    ).toBe(false);
    const cite = (url: string) => ({
      ...EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
      citations: [{ id: 'a', title: 'A', url }],
    });
    expect(SupportAssistantPayloadSchema.safeParse(cite('/help/billing')).success).toBe(true);
    expect(
      SupportAssistantPayloadSchema.safeParse(cite('https://agiworkforce.com/help')).success,
    ).toBe(true);
    expect(SupportAssistantPayloadSchema.safeParse(cite('javascript:alert(1)')).success).toBe(
      false,
    );
    expect(SupportAssistantPayloadSchema.safeParse(cite('//evil.test')).success).toBe(false);
    expect(SupportAssistantPayloadSchema.safeParse(cite('http://evil.test')).success).toBe(false);
  });
});

describe('events', () => {
  it('narrows a known event payload and rejects a malformed one', () => {
    expect(isSupportKnownEventType('handler_changed')).toBe(true);
    expect(isSupportKnownEventType('something_new')).toBe(false);
    expect(
      parseSupportEventPayload('handler_changed', { from: 'ai', to: 'human_requested' }),
    ).toEqual({
      from: 'ai',
      to: 'human_requested',
    });
    expect(parseSupportEventPayload('handler_changed', { from: 'ai', to: 'robot' })).toBeNull();
  });
});

describe('staff requests', () => {
  it('needs a version and at least one change on a patch', () => {
    expect(
      SupportDeskCasePatchSchema.safeParse({ expectedVersion: 2, status: 'in_progress' }).success,
    ).toBe(true);
    expect(SupportDeskCasePatchSchema.safeParse({ expectedVersion: 2 }).success).toBe(false);
    expect(SupportDeskCasePatchSchema.safeParse({ status: 'in_progress' }).success).toBe(false);
    expect(
      SupportDeskCasePatchSchema.safeParse({ expectedVersion: 2, assigneeUserId: null }).success,
    ).toBe(true);
  });

  it('defaults every handover field so a partial assistant summary still parses', () => {
    expect(SupportCaseHandoverSchema.parse({ issue: 'Charged twice' })).toEqual({
      issue: 'Charged twice',
      findings: [],
      stepsTried: [],
      actionsTaken: [],
      references: {},
    });
    expect(SupportCaseHandoverSchema.safeParse({ reasoning: 'x' }).success).toBe(false);
  });
});

describe('helpers', () => {
  it('encodes ids in paths and reads only known error reasons', () => {
    expect(supportConversationMessagesPath('a/b')).toBe(
      '/api/support/conversations/a%2Fb/messages',
    );
    expect(supportErrorReason({ reason: 'stale_version', currentVersion: 3 })).toBe(
      'stale_version',
    );
    expect(supportErrorReason({ reason: 'made_up' })).toBeNull();
    expect(supportErrorReason(null)).toBeNull();
  });
});
