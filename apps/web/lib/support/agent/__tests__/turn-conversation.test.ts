/**
 * Whole turns through short conversations, with the model replaced: what the turn does with a
 * thank you, a refusal, an unclear payment and a yes, before and after any model is asked.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

type ModelRouteModule = typeof import('../answer/model-route');
type LoggerModule = typeof import('@/lib/logger');
const callSupportModelMock = vi.fn();
vi.mock('../answer/model-route', async (importOriginal) => ({
  ...(await importOriginal<ModelRouteModule>()),
  SUPPORT_TURN_PROMPT_ID: 'support.turn',
  SUPPORT_TURN_MODEL_FAMILY: 'test/slot',
  mayAskStrongerModel: async () => false,
  callSupportModel: (...args: unknown[]) => callSupportModelMock(...args),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import { createFakeSupportToolInvoker } from '@/lib/support/tools/__tests__/fake-invoker';
import { COPY } from '../turn/copy';
import { runSupportAssistantTurn } from '../turn';
import type { SupportTurnThreadMessage } from '../turn-types';

const CANCEL = 'subscription.cancel_at_period_end';
const card = (actionId: string, title: string) => ({
  proposalId: '11111111-1111-4111-8111-111111111111',
  actionId,
  title,
  summary: title,
  effects: ['Nothing happens until you confirm'],
  facts: [],
  reversible: true,
  expiresAt: null,
});

function invoker() {
  const read = (summary: string, findings: Record<string, unknown>) => ({
    status: 'succeeded' as const,
    summary,
    findings: findings as never,
  });
  const payment = (ref: string, date: string, amount: string) => ({
    ref,
    date,
    amount,
    outcome: 'review',
  });
  const responses = {
    'billing.subscription': read('Read the subscription.', {
      status: 'active',
      subscription_source: 'stripe',
      changeable_here: true,
      cancel_at_period_end: false,
    }),
    'billing.transactions': read('Read 1 web payment.', {
      payments: [{ date: '2026-12-03', amount: '$20.00', status: 'paid', refunded: null }],
    }),
    'refund.eligibility': read('Assessed 3 payments.', {
      payments: [
        payment('charge_dec', 'Dec 3, 2026', '$20.00'),
        payment('charge_nov', 'Nov 3, 2026', '$20.00'),
        payment('charge_oct', 'Oct 3, 2026', '$49.00'),
      ],
    }),
    'refund.status': read('Read 0 refund requests.', { requests: 0, refund_requests: [] }),
    [CANCEL]: {
      ...read('Offered a card.', {}),
      proposal: card(CANCEL, 'Cancel at the end of the period'),
    },
    'refund.request': {
      ...read('Offered a card.', {}),
      proposal: card('request_refund', 'Request a refund'),
    },
  };
  return createFakeSupportToolInvoker({
    definitions: Object.keys(responses).map((name) => ({
      name,
      kind: name === CANCEL || name === 'refund.request' ? ('propose' as const) : ('read' as const),
      description: name,
      inputSchema: { type: 'object' },
    })),
    responses,
  });
}

type Turn = string | { body: string; payload: Record<string, unknown> };

/** Customer and assistant in turn, the customer first and last. */
async function converse(...turns: Turn[]) {
  const thread = turns.map((turn, index): SupportTurnThreadMessage => ({
    seq: index + 1,
    author: index % 2 === 0 ? 'user' : 'ai',
    kind: 'message',
    eventType: null,
    body: typeof turn === 'string' ? turn : turn.body,
    createdAt: '2026-12-26T10:00:00Z',
    payload:
      typeof turn === 'string' ? { turn: turn.includes('?') ? 'ask' : 'answer' } : turn.payload,
  }));
  const tools = invoker();
  const result = await runSupportAssistantTurn({
    conversationId: '00000000-0000-4000-8000-000000000000',
    ticketId: null,
    thread,
    viewer: { isSignedIn: true, userId: 'user_test', organizationId: null },
    surface: 'app',
    page: null,
    admitModelCall: async () => true,
    tools,
  });
  return { result, called: tools.calls };
}

const calledCard = (called: { name: string }[], name: string) =>
  called.some((call) => call.name === name);

beforeEach(() => {
  callSupportModelMock.mockReset();
  callSupportModelMock.mockResolvedValue({
    status: 'ok',
    route: { provider: 'stub', modelKey: 'stub' },
    text: JSON.stringify({ kind: 'ask', answer: 'Which app are you using?' }),
  });
});

describe('a thank you', () => {
  it('is answered with no model call', async () => {
    const { result } = await converse('My export is empty', 'Reload the page.', 'Thanks, it works');
    expect(result.body).toBe(COPY.thanks);
    expect(callSupportModelMock).not.toHaveBeenCalled();
  });

  it.each(['Thanks. My exports come out blank', 'It worked until yesterday', 'Thanks for nothing'])(
    'does not swallow what comes with it: %j',
    async (text) => {
      const { result } = await converse('My export is empty', 'Reload the page.', text);
      expect(result.body).not.toBe(COPY.thanks);
    },
  );
});

describe('which payment a refund is for', () => {
  const START = 'I want a refund, I bought it by accident';

  async function asked(): Promise<string> {
    const { result } = await converse(START);
    expect(result.body).toMatch(/Which one do you mean\?/);
    expect(result.payload.humanOffered).toBe(false);
    return result.body;
  }

  it('ends when the customer lets it go', async () => {
    const question = await asked();
    for (const answer of ['never mind, I will keep it', 'forget it', 'no thanks']) {
      const { result, called } = await converse(START, question, answer);
      expect(result.body, answer).toBe(COPY.subjectDropped);
      expect(called, answer).toEqual([]);
    }
  });

  it('offers a person instead of asking the same thing again', async () => {
    const question = await asked();
    for (const answer of ["I don't know", 'both of them', 'no', 'not the first one']) {
      const { result } = await converse(START, question, answer);
      expect(result.body, answer).toBe(COPY.whichPaymentUnclear);
      expect(result.payload.humanOffered, answer).toBe(true);
      expect(result.recommendation.kind, answer).toBe('offer_human');
    }
    const { result } = await converse(
      START,
      question,
      "I don't know",
      { body: COPY.whichPaymentUnclear, payload: { humanOffered: true, turn: 'ask' } },
      'yes please',
    );
    expect(result.recommendation).toMatchObject({ kind: 'escalate_now', category: 'refund' });
  });

  it.each([
    ['the first one', 'charge_dec'],
    ['the second one please', 'charge_nov'],
    ['number 3', 'charge_oct'],
    ['2', 'charge_nov'],
    ['no, the 3rd one', 'charge_oct'],
    ['the November one', 'charge_nov'],
  ])('reads %j from the list it showed', async (answer, ref) => {
    const { called } = await converse(START, await asked(), answer);
    expect(called.find((call) => call.name === 'refund.request')?.input).toMatchObject({
      chargeRef: ref,
    });
  });

  it('asks again when the answer narrowed it down', async () => {
    const { result } = await converse(START, await asked(), 'the $20 one');
    expect(result.body).toMatch(/Which one do you mean\?/);
    expect(result.body).not.toContain('$49.00');
  });

  it('points into no list when none was shown', async () => {
    const { result, called } = await converse('Refund the second one, I bought it by accident');
    expect(calledCard(called, 'refund.request')).toBe(false);
    expect(result.body).toMatch(/Which one do you mean\?/);
  });
});

describe('the cancellation card', () => {
  const OFFER = 'I can prepare a cancellation card for you. Do you want me to?';
  const ABOUT = 'What happens to my chats when I cancel my subscription?';

  it.each(['I want to cancel my subscription', 'How do I cancel?', 'yes, cancel it please'])(
    'is prepared for %j',
    async (text) => {
      expect(calledCard((await converse(text)).called, CANCEL)).toBe(true);
    },
  );

  it.each([
    ABOUT,
    'How do I unsubscribe from your marketing emails?',
    'I cancelled my subscription last month and you still charged me',
    'Cancel my team invite',
    'I need to cancel my call with your sales team',
    'I cancelled my plan last week, when does it end?',
  ])('is not prepared for %j', async (text) => {
    expect(calledCard((await converse(text)).called, CANCEL)).toBe(false);
  });

  it('reads the payments when money was taken after a cancellation', async () => {
    const { called } = await converse(
      'I cancelled my subscription last month and you still charged me',
    );
    expect(calledCard(called, 'billing.transactions')).toBe(true);
  });

  it.each(['no', 'no, keep it', 'actually leave it as it is'])(
    'is not brought back by %j',
    async (answer) => {
      const { result, called } = await converse(ABOUT, OFFER, answer);
      expect(called).toEqual([]);
      expect(result.body).toBe(COPY.subjectDropped);
      expect(callSupportModelMock).not.toHaveBeenCalled();
    },
  );

  it('is prepared by a yes to its offer', async () => {
    expect(calledCard((await converse(ABOUT, OFFER, 'yes please')).called, CANCEL)).toBe(true);
  });

  it('is prepared by an ok to its offer, which is not a goodbye', async () => {
    const { result, called } = await converse(ABOUT, OFFER, 'ok');
    expect(calledCard(called, CANCEL)).toBe(true);
    expect(result.body).not.toBe(COPY.thanks);
  });
});

describe('an ok after a full answer', () => {
  it('opens no case, whatever button stood beside the answer', async () => {
    const { result } = await converse(
      'My export is empty!!',
      {
        body: 'Open Settings, then Privacy, and choose Export data. The file is ready in a few minutes.',
        payload: { humanOffered: true, turn: 'answer', abstention: null },
      },
      'ok',
    );
    expect(result.recommendation.kind).toBe('none');
    expect(result.body).toBe(COPY.thanks);
  });

  it('is not taken from a question about somebody on their team', async () => {
    const { result } = await converse(
      'My team cannot open the project',
      {
        body: 'Is your team member able to sign in?',
        payload: { humanOffered: true, turn: 'ask' },
      },
      'yes',
    );
    expect(result.recommendation.kind).not.toBe('escalate_now');
  });
});

describe('a claim in the reply while the card is still unconfirmed', () => {
  it.each([
    'I have successfully cancelled your subscription.',
    'Your subscription has been successfully cancelled.',
    "I've gone ahead and cancelled your subscription.",
    "You've been upgraded to Max.",
    'Your refund went through.',
    "I've sent your refund.",
    "I've notified the support team.",
  ])('is withheld: %j', async (claim) => {
    callSupportModelMock.mockImplementation(async (input: { userMessage: string }) => ({
      status: 'ok',
      route: { provider: 'stub', modelKey: 'stub' },
      text: JSON.stringify({
        kind: 'answer',
        answer: `I checked your subscription. ${claim}`,
        citedRunIds: [/\[run: ([^\]]+)\]/.exec(input.userMessage)?.[1]],
      }),
    }));
    const { result } = await converse('I want to cancel my subscription');
    expect(result.trace.rejectedBy).toMatch(/^unrecorded_action/);
    expect(result.body).toBe(COPY.withheld);
  });
});
