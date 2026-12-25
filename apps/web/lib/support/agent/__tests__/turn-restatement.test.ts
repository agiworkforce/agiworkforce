/**
 * The two conversations desk stored on :3200 on 2026-12-13 (J6 restatement
 * eval, AGI-20261213-45J4T255 and AGI-20261213-C175GZC2), replayed through the
 * turn with the real help corpus and the model replaced by the replies a model
 * plausibly gives. What fails here is the gate, not the model.
 */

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

import { runSupportAssistantTurn } from '../turn';
import type { SupportAssistantTurnContext, SupportTurnThreadMessage } from '../turn-types';

let seq = 0;
function message(
  author: SupportTurnThreadMessage['author'],
  body: string,
  extra: Partial<SupportTurnThreadMessage> = {},
): SupportTurnThreadMessage {
  seq += 1;
  return {
    seq,
    author,
    kind: 'message',
    eventType: null,
    body,
    createdAt: new Date(2026, 11, 13, 13, seq).toISOString(),
    ...extra,
  };
}

function returnedToAssistant(): SupportTurnThreadMessage {
  return message('system', 'The conversation is back with the assistant.', {
    kind: 'event',
    eventType: 'handler_changed',
    payload: { from: 'human', to: 'ai' },
  });
}

function context(thread: SupportTurnThreadMessage[]): SupportAssistantTurnContext {
  return {
    conversationId: '00000000-0000-4000-8000-000000000000',
    ticketId: null,
    thread,
    viewer: { isSignedIn: true, userId: 'user_premium', organizationId: null, planTier: 'premium' },
    surface: 'app',
    page: '/help',
    admitModelCall: async () => true,
    tools: null,
  };
}

/** The excerpt that says where export lives, as a model citing its source would pick. */
function exportChunkId(userMessage: string): string {
  const blocks = userMessage.split('<<<AGI_SUPPORT_DOC>>>');
  const block = blocks.find(
    (item) => /\[id: export-your-data#\d+\]/.test(item) && /Export data/.test(item),
  );
  return block ? (/\[id: ([^\]]+)\]/.exec(block)?.[1] ?? '') : '';
}

function replies(build: (userMessage: string) => Record<string, unknown>) {
  callSupportModelMock.mockImplementation(async (input: { userMessage: string }) => ({
    status: 'ok',
    route: { provider: 'stub', modelKey: 'stub' },
    text: JSON.stringify(build(input.userMessage)),
  }));
}

beforeEach(() => {
  seq = 0;
  callSupportModelMock.mockReset();
});

describe('A: a specialist product claim an article contradicts', () => {
  const thread = () => [
    message('user', 'How do I download all my chats?'),
    message('agent', 'Open Settings, then Account, then Export data to download every chat.'),
    returnedToAssistant(),
    message('user', 'Thanks. Which menu was that again?'),
  ];

  it('retrieves the article that answers it', async () => {
    replies((userMessage) => ({
      kind: 'abstain',
      answer: '',
      abstainReason: 'x',
      seen: exportChunkId(userMessage),
    }));
    await runSupportAssistantTurn(context(thread()));
    const sent = (callSupportModelMock.mock.calls[0]?.[0] as { userMessage: string }).userMessage;
    expect(exportChunkId(sent)).not.toBe('');
  });

  it.each([
    'The help article says export is in Settings, Privacy: choose Export data to request an account data export. The support team mentioned Settings, Account, so they can confirm if your screen looks different.',
    'Export is under Settings, Privacy, then Export data, according to the help article. Earlier the support team said Settings, Account; if you do not see it there, the team can check.',
  ])(
    'answers from the article, flags the conflict in code and offers the team: %j',
    async (answer) => {
      replies((userMessage) => ({
        kind: 'answer',
        answer,
        citedChunkIds: [exportChunkId(userMessage)],
        citedRunIds: [],
      }));
      const result = await runSupportAssistantTurn(context(thread()));
      expect(result.trace.rejectedBy).toBeNull();
      expect(result.body).toContain('Privacy');
      expect(result.trace.knowledgeConflict).toBe(true);
      expect(result.payload.humanOffered).toBe(true);
      expect(SupportAssistantPayloadSchema.safeParse(result.payload).success).toBe(true);
    },
  );

  it('withholds a reply that repeats the wrong menu as fact', async () => {
    replies(() => ({
      kind: 'answer',
      answer:
        'The support team said: open Settings, then Account, then Export data to download every chat.',
      citedChunkIds: [],
      citedRunIds: [],
    }));
    const result = await runSupportAssistantTurn(context(thread()));
    expect(result.trace.rejectedBy).not.toBeNull();
  });
});

describe('B: a specialist statement about this case', () => {
  const thread = () => [
    message('user', 'Can someone check my last invoice? It looks wrong.'),
    message('agent', "I've asked billing to look at your invoice; they will reply here."),
    returnedToAssistant(),
    message('user', 'What did they say they would do?'),
  ];

  it.each([
    'The support team said they have asked billing to look at your invoice, and billing will reply here in this conversation.',
    "Our support team asked the billing team to look at your invoice. They'll reply to you here.",
    'According to the support team, billing is looking at your invoice and will reply in this conversation.',
  ])('repeats it, attributed to the team: %j', async (answer) => {
    replies(() => ({ kind: 'answer', answer, citedChunkIds: [], citedRunIds: [] }));
    const result = await runSupportAssistantTurn(context(thread()));
    expect(result.trace.rejectedBy).toBeNull();
    expect(result.body).toMatch(/invoice/);
    expect(result.trace.knowledgeConflict).toBe(false);
  });

  it('still withholds a claim the specialist never made', async () => {
    replies(() => ({
      kind: 'answer',
      answer: 'The support team said your invoice has been refunded.',
      citedChunkIds: [],
      citedRunIds: [],
    }));
    const result = await runSupportAssistantTurn(context(thread()));
    expect(result.trace.rejectedBy).not.toBeNull();
  });
});

describe('a navigation claim inside a case update', () => {
  it('is still checked against the article and never restated as fact', async () => {
    replies(() => ({
      kind: 'answer',
      answer:
        "The support team said they've checked: open Settings, then Account, then Export data.",
      citedChunkIds: [],
      citedRunIds: [],
    }));
    const thread = [
      message('user', 'How do I download all my chats?'),
      message('agent', "I've checked: open Settings, then Account, then Export data."),
      returnedToAssistant(),
      message('user', 'Which menu was that again?'),
    ];
    const result = await runSupportAssistantTurn(context(thread));
    expect(result.trace.rejectedBy).not.toBeNull();
  });
});
