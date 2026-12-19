import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getDefaultModelFor } from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');

const PREMIUM_CHAT_MODEL = getDefaultModelFor('premium', 'chat');

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: { query: mocks.scopedQuery },
    userId: 'user-pro',
    organizationId: null,
  })),
}));

vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, enforceManagedContentSafetyPreference: mocks.enforceSafety };
});

vi.mock('./chat-attachment-hydration', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return { ...actual, hydrateChatAttachments: mocks.hydrate };
});

vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule2>();
  return { ...actual, loadManagedMemoryPolicy: mocks.loadPolicy };
});

vi.mock('@/lib/server/user-identity', async (importOriginal) => {
  const actual = await importOriginal<ScanModule3>();
  return { ...actual, buildCustomInstructionsPreamble: mocks.customInstructions };
});

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule4>();
  return { ...actual, reserveManagedUsageRequest: mocks.reserveManagedUsage };
});

import { CreditService } from '@/lib/services/credit-service';
import { CLARIFY_TOOL_NAME } from '@/lib/services/clarify-tool-service';
import { MAP_SEARCH_TOOL_NAME } from '@/lib/services/map-search-tool-service';
import { QUIZ_CARD_KIND, QUIZ_TOOL_NAME } from '@/lib/services/quiz-tool-service';
import { isMemoryTool, memoryToolDefinitions } from '@/lib/server/tools/memory-tools';
import type { AuthGateSuccess } from './auth-gate';
import { toCanonicalChatRequest } from './canonical-request';
import { applyAnswerUiCapability, processRequest } from './request-processor';
import { ANSWER_UI_TOOL_NAME, ITINERARY_TOOL_NAME } from '@agiworkforce/types';
import { withheldToolsTurnNotice } from './turn-tool-offer';
import { STABLE_TURN_TOOLS_ENV } from './stable-turn-tools';
import { EMPTY_ASSISTANT_TURN_HISTORY_TEXT } from '@agiworkforce/unified-chat/tool-history-replay';

const DISABLED_POLICY = {
  enabled: false,
  generateFromHistory: false,
  allowToolAssistedGeneration: false,
};

const proSubscription = {
  id: 'sub-pro',
  user_id: 'user-pro',
  plan_tier: 'premium',
  status: 'active' as const,
  current_period_start: new Date('2026-07-01T00:00:00Z'),
  current_period_end: new Date('2026-08-01T00:00:00Z'),
  stripe_subscription_id: 'stripe-sub-pro',
  stripe_price_id: 'stripe-price-pro',
};

const CARD_KINDS = [
  'answer-ui.v1',
  'clarify.v1',
  'map-search.v1',
  'itinerary.v1',
  'product-comparison.v1',
];

type ChatTurnMessage = { role: 'user' | 'assistant'; content: string };

function chatRequest(
  key: string,
  surface: string,
  message: string | ChatTurnMessage[],
): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': surface,
    },
    body: JSON.stringify({
      model: PREMIUM_CHAT_MODEL,
      messages: typeof message === 'string' ? [{ role: 'user', content: message }] : message,
      stream: true,
      x_interactive_cards: { supported: CARD_KINDS, canRespond: true },
    }),
  });
}

function auth(overrides: Partial<AuthGateSuccess> = {}): AuthGateSuccess {
  return {
    ok: true,
    userId: 'user-pro',
    token: 'session-token',
    subscription: proSubscription,
    boundSurface: 'web',
    ...overrides,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  for (const mock of Object.values(mocks)) mock.mockReset();

  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue(DISABLED_POLICY);
  mocks.customInstructions.mockResolvedValue(null);
  mocks.scopedQuery.mockResolvedValue([]);
  mocks.reserveManagedUsage.mockImplementation(
    async ({ estimatedCostCents }: { estimatedCostCents: number }) => ({
      db: {},
      userId: 'user-pro',
      idempotencyKey: 'surface-binding',
      requestHash: 'hash',
      leaseToken: 'lease',
      estimatedCostCents,
    }),
  );

  vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
    account_id: 'acct-pro',
    credits_allocated_cents: 100_000,
    credits_remaining_cents: 90_000,
    credits_used_cents: 10_000,
  } as Awaited<ReturnType<typeof CreditService.getBalance>>);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function switchStableTurnToolsOff(): void {
  beforeEach(() => {
    vi.stubEnv(STABLE_TURN_TOOLS_ENV, '0');
  });
}

function listsTool(inventoryLines: readonly string[], name: string): boolean {
  return inventoryLines.some((line) => line === `- ${name}` || line.startsWith(`- ${name}, `));
}

function toolNames(tools: readonly unknown[] | undefined): Array<string | undefined> {
  return (tools ?? []).map((tool) => (tool as { function?: { name?: string } }).function?.name);
}

const SHORT_QUESTION = 'Help me pick a name.';
const SUMMARY_REQUEST =
  'Summarize the following note: the team met on Tuesday and agreed to move the launch.';

describe.each(['chrome', 'web', 'mobile'] as const)(
  'the server tool list on the %s surface, held to the turn with stable turn tools off',
  (surface) => {
    switchStableTurnToolsOff();

    async function turn(key: string, message: string | ChatTurnMessage[]) {
      const result = await processRequest(
        chatRequest(`${surface}-${key}`, surface, message),
        auth({ boundSurface: surface }),
      );
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('request was refused');
      expect(result.chatSurface).toBe(surface);
      return result;
    }

    it('offers a card tool only to the turn that calls for it', async () => {
      const question = await turn('stable-1', SHORT_QUESTION);
      const summary = await turn('stable-2', SUMMARY_REQUEST);

      const questionNames = toolNames(question.llmRequest.tools);
      const summaryNames = toolNames(summary.llmRequest.tools);
      expect(questionNames).toContain(CLARIFY_TOOL_NAME);
      expect(questionNames).toContain(ANSWER_UI_TOOL_NAME);
      expect(summaryNames).not.toContain(CLARIFY_TOOL_NAME);
      expect(summaryNames).toContain(ANSWER_UI_TOOL_NAME);
    });

    it('never sends a tool-only assistant turn as an empty message the next turn re-answers', async () => {
      const placeholder = String.fromCharCode(0x200b);
      for (const empty of ['', placeholder]) {
        const result = await turn(`empty-${empty.length}`, [
          { role: 'user', content: 'find 3 coffee shops near Union Square and show them on a map' },
          { role: 'assistant', content: empty },
          { role: 'user', content: 'what is 17 times 23' },
        ]);
        const assistant = result.llmRequest.messages.find((m) => m.role === 'assistant');
        expect(assistant?.content).toBe(EMPTY_ASSISTANT_TURN_HISTORY_TEXT);
      }
    });

    it('withholds nothing, because a tool the turn does not call for is never offered', async () => {
      const result = await turn('withheld-1', SUMMARY_REQUEST);
      expect(result.turnWithheldTools).toBeUndefined();
      const names = toolNames(result.llmRequest.tools);
      for (const name of [CLARIFY_TOOL_NAME, MAP_SEARCH_TOOL_NAME, ITINERARY_TOOL_NAME]) {
        expect(names).not.toContain(name);
      }
      const wire = toCanonicalChatRequest(result);
      const notice = withheldToolsTurnNotice([CLARIFY_TOOL_NAME])!;
      expect(JSON.stringify(wire)).not.toContain(notice.slice(0, 32));
    });

    it('keeps history byte-identical and the turn text where the user wrote it', async () => {
      const history: ChatTurnMessage[] = [
        { role: 'user', content: 'Which language is the repo in?' },
        { role: 'assistant', content: 'TypeScript and Rust.' },
      ];
      const question = await turn('notice-1', [
        ...history,
        { role: 'user', content: SHORT_QUESTION },
      ]);
      const summary = await turn('notice-2', [
        ...history,
        { role: 'user', content: SUMMARY_REQUEST },
      ]);

      expect(summary.turnWithheldTools).toBeUndefined();
      expect(question.turnWithheldTools).toBeUndefined();
      expect(toolNames(question.llmRequest.tools)).toContain(CLARIFY_TOOL_NAME);
      expect(toolNames(summary.llmRequest.tools)).not.toContain(CLARIFY_TOOL_NAME);

      const questionWire = toCanonicalChatRequest(question);
      const summaryWire = toCanonicalChatRequest(summary);
      const prefix = (wire: typeof questionWire) =>
        JSON.stringify({ messages: wire.messages.slice(0, -1) });
      expect(prefix(summaryWire)).toBe(prefix(questionWire));

      const last = JSON.stringify(summaryWire.messages.at(-1));
      expect(last.indexOf(SUMMARY_REQUEST)).toBeGreaterThan(-1);
    });
  },
);

describe('the memory tools offer with Memory on and stable turn tools off', () => {
  switchStableTurnToolsOff();
  const MEMORY_TOOL_NAMES = memoryToolDefinitions().map((tool) => tool.function.name);

  async function memoryTurn(key: string, message: string) {
    mocks.loadPolicy.mockResolvedValue({ ...DISABLED_POLICY, enabled: true });
    const result = await processRequest(chatRequest(`memory-${key}`, 'web', message), auth());
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('request was refused');
    const inventory = result.llmRequest.messages.find(
      (message) => (message as { name?: string }).name === 'managed_tool_inventory',
    );
    const inventoryLines = String(inventory?.content ?? '').split('\n');
    return {
      offered: toolNames(result.llmRequest.tools).filter((name) => isMemoryTool(name ?? '')),
      toldModel: MEMORY_TOOL_NAMES.filter((name) => listsTool(inventoryLines, name)),
    };
  }

  it('sends a plain message without the memory tools and without telling the model it has them', async () => {
    const { offered, toldModel } = await memoryTurn('plain', 'Explain compound interest.');
    expect(offered).toEqual([]);
    expect(toldModel).toEqual([]);
  });

  it.each([
    ['recalls something from Memory', 'What do you remember about my coffee order?'],
    ['remembers something', 'Remember that I prefer metric units.'],
    ['forgets something', 'Forget my old home address.'],
    ['updates Memory', 'Update my memory: I moved to Austin last month.'],
  ])('offers the memory tools and says so to a message that %s', async (_label, message) => {
    const { offered, toldModel } = await memoryTurn(message.length.toString(), message);
    expect(offered).toEqual(MEMORY_TOOL_NAMES);
    expect(toldModel).toEqual(MEMORY_TOOL_NAMES);
  });
});

describe.each(['chrome', 'web', 'mobile'] as const)(
  'the server tool list on the %s surface, held to the conversation with stable turn tools on',
  (surface) => {
    async function turn(key: string, message: string | ChatTurnMessage[]) {
      const result = await processRequest(
        chatRequest(`${surface}-on-${key}`, surface, message),
        auth({ boundSurface: surface }),
      );
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('request was refused');
      return result;
    }

    it('offers every card tool the client renders to every turn, whatever it says', async () => {
      const question = await turn('stable-1', SHORT_QUESTION);
      const summary = await turn('stable-2', SUMMARY_REQUEST);

      expect(toolNames(summary.llmRequest.tools)).toEqual(toolNames(question.llmRequest.tools));
      expect(JSON.stringify(summary.llmRequest.tools)).toBe(
        JSON.stringify(question.llmRequest.tools),
      );
      for (const name of [CLARIFY_TOOL_NAME, MAP_SEARCH_TOOL_NAME, ANSWER_UI_TOOL_NAME]) {
        expect(toolNames(summary.llmRequest.tools)).toContain(name);
      }
      expect(summary.turnWithheldTools).toBeUndefined();
    });

    it('keeps history byte-identical and the turn text where the user wrote it', async () => {
      const history: ChatTurnMessage[] = [
        { role: 'user', content: 'Which language is the repo in?' },
        { role: 'assistant', content: 'TypeScript and Rust.' },
      ];
      const question = await turn('notice-1', [
        ...history,
        { role: 'user', content: SHORT_QUESTION },
      ]);
      const summary = await turn('notice-2', [
        ...history,
        { role: 'user', content: SUMMARY_REQUEST },
      ]);

      const questionWire = toCanonicalChatRequest(question);
      const summaryWire = toCanonicalChatRequest(summary);
      expect(JSON.stringify(summaryWire.tools)).toBe(JSON.stringify(questionWire.tools));
      expect(summaryWire.system).toBe(questionWire.system);
      const prefix = (wire: typeof questionWire) =>
        JSON.stringify({ messages: wire.messages.slice(0, -1) });
      expect(prefix(summaryWire)).toBe(prefix(questionWire));
      expect(JSON.stringify(summaryWire.messages.at(-1))).toContain(SUMMARY_REQUEST);
    });
  },
);

describe('the memory tools offer with Memory on and stable turn tools on', () => {
  const MEMORY_TOOL_NAMES = memoryToolDefinitions().map((tool) => tool.function.name);

  it.each([
    ['a plain message', 'Explain compound interest.'],
    ['a message that asks to remember something', 'Remember that I prefer metric units.'],
  ])('offers the memory tools to %s and says so', async (_label, message) => {
    mocks.loadPolicy.mockResolvedValue({ ...DISABLED_POLICY, enabled: true });
    const result = await processRequest(
      chatRequest(`memory-on-${message.length}`, 'web', message),
      auth(),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('request was refused');
    const inventory = result.llmRequest.messages.find(
      (entry) => (entry as { name?: string }).name === 'managed_tool_inventory',
    );
    const inventoryLines = String(inventory?.content ?? '').split('\n');
    expect(toolNames(result.llmRequest.tools).filter((name) => isMemoryTool(name ?? ''))).toEqual(
      MEMORY_TOOL_NAMES,
    );
    expect(MEMORY_TOOL_NAMES.filter((name) => listsTool(inventoryLines, name))).toEqual(
      MEMORY_TOOL_NAMES,
    );
  });
});

describe('the answer UI tool offer', () => {
  function request(supported: string[] | undefined, stream = true) {
    return {
      model: PREMIUM_CHAT_MODEL,
      messages: [{ role: 'user' as const, content: 'What is 17 times 23?' }],
      stream,
      ...(supported ? { x_interactive_cards: { supported, canRespond: true } } : {}),
    };
  }

  it('is offered only to a client that declares it can render answer UI', () => {
    const declared = request(['answer-ui.v1']);
    expect(applyAnswerUiCapability(declared as never, { toolsCapable: true })).toBe(true);
    expect(
      (declared as { tools?: Array<{ function: { name: string } }> }).tools?.map(
        (tool) => tool.function.name,
      ),
    ).toEqual([ANSWER_UI_TOOL_NAME]);

    for (const undeclared of [request(undefined), request(['clarify.v1', 'map-search.v1'])]) {
      expect(applyAnswerUiCapability(undeclared as never, { toolsCapable: true })).toBe(false);
      expect((undeclared as { tools?: unknown[] }).tools).toBeUndefined();
    }
  });

  it('is not offered to a model without tools or a request that does not stream', () => {
    expect(
      applyAnswerUiCapability(request(['answer-ui.v1']) as never, { toolsCapable: false }),
    ).toBe(false);
    expect(
      applyAnswerUiCapability(request(['answer-ui.v1'], false) as never, { toolsCapable: true }),
    ).toBe(false);
  });
});

describe('card tools on a Work turn with stable turn tools on', () => {
  function workTurn(key: string, message: string, workMode: 'agiwork' | 'chat') {
    return processRequest(
      new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': `work-cards-${key}`,
          'x-agi-surface': 'web',
        },
        body: JSON.stringify({
          model: PREMIUM_CHAT_MODEL,
          messages: [{ role: 'user', content: message }],
          stream: true,
          work_mode: workMode,
          ...(workMode === 'agiwork' ? { agi_work_goal: { goal: message } } : {}),
          x_interactive_cards: { supported: [...CARD_KINDS, QUIZ_CARD_KIND], canRespond: true },
        }),
      }),
      auth(),
    );
  }

  async function offered(key: string, message: string, workMode: 'agiwork' | 'chat') {
    const result = await workTurn(key, message, workMode);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('request was refused');
    expect(result.chatRequest.work_mode).toBe(workMode);
    return toolNames(result.llmRequest.tools);
  }

  it('does not offer a card to a Work task that never asked for one', async () => {
    const names = await offered('haiku', 'Write one haiku about herons.', 'agiwork');
    for (const name of [QUIZ_TOOL_NAME, MAP_SEARCH_TOOL_NAME, ITINERARY_TOOL_NAME]) {
      expect(names).not.toContain(name);
    }
    expect(names).toContain(CLARIFY_TOOL_NAME);
  });

  it('offers the quiz card to a Work task that asks for a quiz', async () => {
    expect(await offered('quiz', 'Quiz me on herons with three questions.', 'agiwork')).toContain(
      QUIZ_TOOL_NAME,
    );
  });

  it('keeps the quiz card on every chat turn', async () => {
    expect(await offered('chat', 'Write one haiku about herons.', 'chat')).toContain(
      QUIZ_TOOL_NAME,
    );
  });
});
