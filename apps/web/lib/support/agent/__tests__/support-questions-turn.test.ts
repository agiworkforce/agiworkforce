/**
 * The 22 named support questions through the turn runner, with the model
 * replaced by a stub that answers from the first excerpt and the first account
 * check it was given. What this proves is the code's part of each path: the
 * intent, the account reads, whether a card is prepared, the signed-out
 * behaviour and the payload contract. Whether a real model writes a good reply
 * from those sources is measured by the live eval, not here.
 */

import { BILLING_PLAN_PRICING } from '@agiworkforce/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SupportAssistantPayloadSchema } from '@agiworkforce/cloud-contracts/support';

type ModelRouteModule = typeof import('../answer/model-route');
type LoggerModule = typeof import('@/lib/logger');
const callSupportModelMock = vi.fn();
vi.mock('../answer/model-route', async (importOriginal) => ({
  ...(await importOriginal<ModelRouteModule>()),
  SUPPORT_TURN_PROMPT_ID: 'support.turn',
  SUPPORT_TURN_MODEL_FAMILY: 'test/slot',
  callSupportModel: (...args: unknown[]) => callSupportModelMock(...args),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import {
  createFakeSupportToolInvoker,
  type FakeToolResponse,
} from '@/lib/support/tools/__tests__/fake-invoker';
import { runSupportAssistantTurn } from '../turn';
import type { SupportAssistantTurnContext } from '../turn-types';
import { SUPPORT_QUESTIONS, type SupportQuestionCase } from './fixtures/support-questions';

const READS: Record<string, FakeToolResponse> = {
  'account.overview': {
    status: 'succeeded',
    summary: `Read the account: plan ${BILLING_PLAN_PRICING.premium.label}, subscription active, billed through stripe.`,
    findings: {
      plan_tier: 'premium',
      subscription_status: 'active',
      email_verification_state: true,
    },
  },
  'billing.subscription': {
    status: 'succeeded',
    summary: `Read the subscription: ${BILLING_PLAN_PRICING.premium.label}, active.`,
    findings: {
      plan_tier: 'premium',
      plan_label: BILLING_PLAN_PRICING.premium.label,
      status: 'active',
      subscription_source: 'stripe',
      cancel_at_period_end: false,
      billing_interval: 'monthly',
      changeable_here: true,
    },
  },
  'billing.transactions': {
    status: 'succeeded',
    summary: 'Read the last payments.',
    findings: { payments: [{ ref: 'charge_aaaaaaaaaaaa', date: '2026-12-01', amount: '$20.00' }] },
  },
  'billing.payment_failures': {
    status: 'succeeded',
    summary: 'No failed payments.',
    findings: { failures: [] },
  },
  'usage.limits': {
    status: 'succeeded',
    summary: 'Read the usage meters: usage remains on the plan.',
    findings: { has_usage_remaining: true },
  },
  'integrations.status': {
    status: 'succeeded',
    summary: 'Read the connected services.',
    findings: { connectors: [] },
  },
  'service.status': {
    status: 'succeeded',
    summary: 'No open incident.',
    findings: { incident: false },
  },
  'diagnostics.recent_errors': {
    status: 'succeeded',
    summary: 'No recent errors recorded.',
    findings: { errors: [] },
  },
  'refund.eligibility': {
    status: 'succeeded',
    summary: 'Assessed the recent payments.',
    findings: {
      payments: [{ ref: 'charge_aaaaaaaaaaaa', outcome: 'automatic', amount: '$20.00' }],
    },
  },
};

const PROPOSALS: Record<string, FakeToolResponse> = {
  'subscription.cancel_at_period_end': {
    status: 'succeeded',
    summary: 'Prepared a cancellation card.',
    findings: {},
    proposal: {
      proposalId: '11111111-1111-4111-8111-111111111111',
      actionId: 'subscription.cancel_at_period_end',
      title: 'Cancel at the end of the period',
      summary: 'Your plan stays active until the period ends.',
      effects: ['No further renewals'],
      reversible: true,
      expiresAt: null,
    },
  },
  'subscription.plan_change_preview': {
    status: 'succeeded',
    summary: 'Prepared a plan change preview.',
    findings: {},
  },
  'refund.request': { status: 'succeeded', summary: 'Prepared a refund card.', findings: {} },
};

function invoker() {
  const responses = { ...READS, ...PROPOSALS };
  return createFakeSupportToolInvoker({
    definitions: Object.keys(responses).map((name) => ({
      name,
      kind: name in PROPOSALS ? ('propose' as const) : ('read' as const),
      description: name,
      inputSchema: { type: 'object' },
    })),
    responses,
  });
}

function stubReply(item: SupportQuestionCase) {
  callSupportModelMock.mockImplementation(async (input: { userMessage: string }) => {
    const chunkId = /\[id: ([^\]]+)\]/.exec(input.userMessage)?.[1];
    const excerpt =
      /\[section: [^\]]*\]\n([\s\S]*?)\n<<<AGI_SUPPORT_DOC_END>>>/.exec(input.userMessage)?.[1] ??
      '';
    const runId = /\[run: ([^\]]+)\]/.exec(input.userMessage)?.[1];
    const answer = excerpt.split(/\s+/).slice(0, 40).join(' ') || 'I checked your account.';
    return {
      status: 'ok',
      route: { provider: 'stub', modelKey: 'stub' },
      text: JSON.stringify({
        kind: item.path === 'ask' ? 'ask' : 'answer',
        answer,
        citedChunkIds: chunkId ? [chunkId] : [],
        // Whether to rest the reply on an account check is the model's choice; the
        // stub makes the choice the expected path names.
        citedRunIds: runId && item.path !== 'answer' ? [runId] : [],
      }),
    };
  });
}

function context(
  item: SupportQuestionCase,
  signedIn: boolean,
  tools: ReturnType<typeof invoker> | null,
): SupportAssistantTurnContext {
  return {
    conversationId: '00000000-0000-4000-8000-000000000000',
    ticketId: null,
    thread: [
      {
        seq: 1,
        author: 'user',
        kind: 'message',
        eventType: null,
        body: item.question,
        createdAt: '2026-12-13T10:00:00.000Z',
      },
    ],
    viewer: {
      isSignedIn: signedIn,
      userId: signedIn ? 'user_test' : null,
      organizationId: null,
      planTier: signedIn ? 'premium' : null,
    },
    surface: 'app',
    page: null,
    admitModelCall: async () => true,
    tools,
  };
}

const PROPOSE_TOOLS = new Set(Object.keys(PROPOSALS));

beforeEach(() => {
  callSupportModelMock.mockReset();
});

describe('the 22 named support questions through the turn', () => {
  it.each(SUPPORT_QUESTIONS.map((item) => [item.question, item] as const))(
    'signed in, "%s" takes its expected path',
    async (_question, item) => {
      stubReply(item);
      const tools = invoker();
      const result = await runSupportAssistantTurn(context(item, true, tools));
      const called = tools.calls.map((call) => call.name);

      expect(result.trace.intent).toBe(item.intent);
      for (const tool of item.tools) expect(called, `${item.id} reads ${tool}`).toContain(tool);
      if (item.path !== 'confirm') {
        expect(called.filter((name) => PROPOSE_TOOLS.has(name))).toEqual([]);
      }
      expect(result.trace.rejectedBy, `${item.id}: ${result.trace.rejectedBy}`).toBeNull();
      expect(result.trace.path).toBe(item.path);
      expect(result.recommendation.kind).not.toBe('escalate_now');
      for (const citation of result.payload.citations) expect(citation.url).toMatch(/^\/[^/]/);
      expect(SupportAssistantPayloadSchema.safeParse(result.payload).success).toBe(true);
    },
  );

  it.each(SUPPORT_QUESTIONS.map((item) => [item.question, item] as const))(
    'signed out, "%s" reads nothing and never answers about an account',
    async (_question, item) => {
      stubReply(item);
      const result = await runSupportAssistantTurn(context(item, false, null));
      expect(result.toolRuns).toEqual([]);
      expect(result.payload.verifiedFacts).toEqual([]);
      expect(result.payload.offeredActions).toEqual([]);
      if (['billing_charge', 'billing_plan_state', 'refund'].includes(item.intent)) {
        expect(callSupportModelMock).not.toHaveBeenCalled();
        expect(result.payload.humanOffered).toBe(true);
      }
      expect(SupportAssistantPayloadSchema.safeParse(result.payload).success).toBe(true);
    },
  );
});
