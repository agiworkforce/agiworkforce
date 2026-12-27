import { BILLING_PLAN_PRICING, BILLING_PLAN_UNRECOGNIZED_CODE } from '@agiworkforce/types';
import { afterAll, beforeAll, describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  getAllowedModelsForTier,
  getDefaultModelFor,
  getModelMetadataById,
  getRoutingSlotModel,
  listCanonicalModels,
  requireProviderDefaultModel,
  resolveModelFamilySlot,
} from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/free-trial-service');
type ToolApprovalPolicyModule = typeof import('./tool-approval-policy');

const approvalPolicyOverride = vi.hoisted(() => ({
  policy: undefined as 'ask_every_time' | 'auto_approve_read_only' | 'autonomous' | undefined,
}));

vi.mock('./tool-approval-policy', async (importOriginal) => {
  const actual = await importOriginal<ToolApprovalPolicyModule>();
  return {
    ...actual,
    loadToolApprovalPolicy: vi.fn(
      async (...args: Parameters<ToolApprovalPolicyModule['loadToolApprovalPolicy']>) =>
        approvalPolicyOverride.policy ?? actual.loadToolApprovalPolicy(...args),
    ),
  };
});
type ScanModule1 = typeof import('@/lib/services/managed-content-safety-service');

vi.mock('@/lib/services/free-trial-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    beginFreeTrialRequest: vi.fn(async ({ userId, requestId }) => ({
      ok: true,
      reservation: {
        kind: 'free_trial',
        userId,
        requestId,
        reservedMicrousd: 25_000,
      },
    })),
    applyFreeTrialProviderBudget: vi.fn(() => ({ ok: true, maxOutputTokens: 1_024 })),
    settleFreeTrialRequest: vi.fn(async () => undefined),
  };
});

vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return {
    ...actual,
    enforceManagedContentSafetyPreference: vi.fn(async () => ({
      enabled: false,
      allowed: true,
    })),
  };
});

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async (request: NextRequest) => {
    const { createDatabaseAdapterFake } = await import('@/test/database-adapter-fake');
    return {
      organizationId: null,
      db: createDatabaseAdapterFake(),
      userId: request.headers.get('idempotency-key')?.startsWith('free-')
        ? 'user-free'
        : 'user-pro',
    };
  }),
}));

import {
  applyWorkMode,
  getWorkModeEntitlementError,
  appendWebSearchTool,
  isFreeTierBlockedAddOn,
  resolveManagedUsageLeaseSeconds,
  processRequest,
  shouldOfferGenericWebSearchTool,
} from './request-processor';
import { resolveWebCloudModelRoute } from '@/lib/server/managed-cloud-routing/routing-request';
import { webSearchToolOfferPolicyFor } from '@/lib/web-search/required-search';
import * as requestProcessorModule from './request-processor';
import {
  buildApprovalCheckpointRequest,
  checkpointRequestForResume,
  checkpointTurnToolProhibition,
} from './approval-checkpoint-request';
import {
  WEB_SEARCH_INJECTION_PROVIDERS,
  providerInjectsWebSearchTool,
} from '@/lib/web-search-support';
import { EXECUTE_CODE_TOOL } from '@/lib/e2b/execution-tools';

const ZERO_COST_USAGE = { estimatedInputTokens: 0, estimatedOutputTokens: 0 };

function servesManagedResearch(modelId: string): boolean {
  return (
    resolveWebCloudModelRoute(modelId, 'premium', 'research', ZERO_COST_USAGE).status === 'selected'
  );
}

const GENERIC_SEARCH_FALLBACK_MODEL = (() => {
  const candidates = [
    requireProviderDefaultModel('deepseek'),
    ...listCanonicalModels()
      .filter((model) => model.capabilities.tools)
      .map((model) => model.id),
  ];
  const model = candidates.find(
    (id) =>
      !providerInjectsWebSearchTool(getModelMetadataById(id)?.provider) &&
      servesManagedResearch(id),
  );
  if (!model) throw new Error('No managed-servable generic-fallback search fixture exists');
  return model;
})();
const ANTHROPIC_CHAT_MODELS = listCanonicalModels().filter(
  (candidate) => candidate.provider === 'anthropic' && candidate.capabilities.tools !== false,
);
const FREE_CHAT_MODEL = (() => {
  const model = getAllowedModelsForTier('economy')
    .map((modelId) => getModelMetadataById(modelId))
    .find((candidate) => candidate?.tierPolicy?.minTier === 'free');
  if (!model) throw new Error('Canonical Free chat fixture is missing');
  return model.id;
})();

function carriesTool(tools: readonly unknown[] | undefined, name: string): boolean {
  return (tools ?? []).some((tool) => {
    const record = tool as { type?: string; function?: { name?: string } };
    return record.function?.name === name || record.type === name;
  });
}

describe('applyWorkMode', () => {
  it('turns AGI Work into a real tool-using managed-cloud request', () => {
    const request = {
      model: 'test-model',
      messages: [{ role: 'user' as const, content: 'Research this and build a report.' }],
      stream: false,
      work_mode: 'agiwork' as const,
    };

    applyWorkMode(request);

    expect(request).toMatchObject({
      work_mode: 'agiwork',
      web_search: true,
      web_fetch: true,
      code_execution: true,
      stream: true,
    });
    expect(request.messages[0]).toMatchObject({
      role: 'system',
      content: expect.stringMatching(/always call an appropriate available tool/i),
    });
  });

  it('does not change ordinary chat requests', () => {
    const request = {
      model: 'test-model',
      messages: [{ role: 'user' as const, content: 'Hello' }],
      stream: false,
      work_mode: 'chat' as const,
    };

    applyWorkMode(request);

    expect(request).toEqual({
      model: 'test-model',
      messages: [{ role: 'user', content: 'Hello' }],
      stream: false,
      work_mode: 'chat',
    });
  });
});

describe('getWorkModeEntitlementError', () => {
  // fecbc03ffa: an unrecognised stored plan key is refused as billing_plan_unrecognized, never read as Free.
  it('refuses AGI Work for an unrecognised plan key without reading it as any plan', () => {
    expect(() => getWorkModeEntitlementError('agiwork', 'not-a-plan')).toThrow(
      expect.objectContaining({ code: BILLING_PLAN_UNRECOGNIZED_CODE, raw: 'not-a-plan' }),
    );
  });

  it.each(['free', 'local-only', 'byok'])('rejects AGI Work for %s', (planTier) => {
    expect(getWorkModeEntitlementError('agiwork', planTier)).toEqual({
      code: 'agi_work_plan_required',
      message: `Multi-step tasks require ${BILLING_PLAN_PRICING.premium.label} or higher.`,
      requiredTier: 'premium',
    });
  });

  it.each(['premium', 'max', 'ultra', 'team', 'enterprise'])(
    'admits AGI Work for %s',
    (planTier) => {
      expect(getWorkModeEntitlementError('agiwork', planTier)).toBeNull();
    },
  );

  it('does not gate ordinary chat through the AGI Work capability', () => {
    expect(getWorkModeEntitlementError('chat', 'premium')).toBeNull();
    expect(getWorkModeEntitlementError(undefined, 'free')).toBeNull();
  });

  it('returns a structured 403 before any Managed Cloud work starts for Free', async () => {
    const request = new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': 'work-mode-free-1',
        'x-agi-surface': 'web',
      },
      body: JSON.stringify({
        model: 'auto',
        messages: [{ role: 'user', content: 'Build a report.' }],
        work_mode: 'agiwork',
      }),
    });

    const result = await processRequest(request, {
      ok: true,
      userId: 'user-gated',
      token: 'session-token',
      subscription: {
        id: 'sub-gated',
        user_id: 'user-gated',
        plan_tier: 'free',
        status: 'active',
        current_period_start: new Date('2026-07-01T00:00:00Z'),
        current_period_end: new Date('2026-08-01T00:00:00Z'),
        stripe_subscription_id: 'stripe-sub-gated',
        stripe_price_id: 'stripe-price-gated',
      },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(403);
      await expect(result.response.json()).resolves.toMatchObject({
        error: {
          code: 'agi_work_plan_required',
          requiredTier: 'premium',
          type: 'invalid_request_error',
        },
      });
    }
  });

  it('rejects non-streaming web_search on a generic-fallback provider before reserving credits', async () => {
    const request = new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': 'ws-nostream-1',
        'x-agi-surface': 'web',
      },
      body: JSON.stringify({
        model: GENERIC_SEARCH_FALLBACK_MODEL,
        messages: [{ role: 'user', content: 'What is the latest news today?' }],
        web_search: true,
        stream: false,
      }),
    });

    const result = await processRequest(request, {
      ok: true,
      userId: 'user-pro',
      token: 'session-token',
      subscription: {
        id: 'sub-pro',
        user_id: 'user-pro',
        plan_tier: 'premium',
        status: 'active',
        current_period_start: new Date('2026-07-01T00:00:00Z'),
        current_period_end: new Date('2026-08-01T00:00:00Z'),
        stripe_subscription_id: 'stripe-sub-pro',
        stripe_price_id: 'stripe-price-pro',
      },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(422);
      await expect(result.response.json()).resolves.toMatchObject({
        error: { code: 'web_search_stream_required', param: 'stream' },
      });
    }
  });
});

describe('Free capability gate, model-agnostic web search', () => {
  const originalPerplexityApiKey = process.env['PERPLEXITY_API_KEY'];

  beforeAll(() => {
    process.env['PERPLEXITY_API_KEY'] = 'test-key';
  });

  afterAll(() => {
    if (originalPerplexityApiKey === undefined) delete process.env['PERPLEXITY_API_KEY'];
    else process.env['PERPLEXITY_API_KEY'] = originalPerplexityApiKey;
  });

  const freeSubscription = {
    id: 'sub-free',
    user_id: 'user-free',
    plan_tier: 'free',
    status: 'active' as const,
    current_period_start: new Date('2026-07-01T00:00:00Z'),
    current_period_end: new Date('2026-08-01T00:00:00Z'),
    stripe_subscription_id: 'stripe-sub-free',
    stripe_price_id: 'stripe-price-free',
  };
  const freeTrialRequest = (body: Record<string, unknown>, key: string) =>
    new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': key,
        'x-agi-surface': 'web',
      },
      body: JSON.stringify(body),
    });

  it('admits web search on the Free plan model', async () => {
    const result = await processRequest(
      freeTrialRequest(
        {
          model: FREE_CHAT_MODEL,
          messages: [{ role: 'user', content: 'What is the latest news today?' }],
          web_search: true,
          stream: true,
        },
        'free-ws-1',
      ),
      { ok: true, userId: 'user-free', token: 'session-token', subscription: freeSubscription },
    );

    expect(result.ok).toBe(true);
  });

  it('automatically enables web search for a current-information request when the client omits the toggle', async () => {
    const result = await processRequest(
      freeTrialRequest(
        {
          model: FREE_CHAT_MODEL,
          messages: [{ role: 'user', content: 'What are the latest AI headlines today?' }],
          stream: true,
        },
        'free-ws-auto-1',
      ),
      { ok: true, userId: 'user-free', token: 'session-token', subscription: freeSubscription },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.resolvedTaskType).not.toBe('research');
      expect(result.chatRequest.web_search).toBe(true);
      expect(carriesTool(result.llmRequest.tools, 'web_search')).toBe(true);
    }
  });

  it('offers required search for an explicit plural web-search request on the Free plan model', async () => {
    const result = await processRequest(
      freeTrialRequest(
        {
          model: FREE_CHAT_MODEL,
          messages: [
            {
              role: 'user',
              content: 'Run two separate web searches for the official RFC pages.',
            },
          ],
          web_search: true,
          stream: true,
        },
        'free-ws-plural-1',
      ),
      { ok: true, userId: 'user-free', token: 'session-token', subscription: freeSubscription },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(carriesTool(result.llmRequest.tools, 'web_search')).toBe(true);
    }
  });

  it('does not attach ambient Free tools for a turn that explicitly refuses search and code', async () => {
    const result = await processRequest(
      freeTrialRequest(
        {
          model: FREE_CHAT_MODEL,
          messages: [
            {
              role: 'user',
              content:
                'Now reply with exactly FOLLOWUP_FREE_OK. Do not search the web or run code.',
            },
          ],
          web_search: true,
          web_fetch: true,
          stream: true,
        },
        'free-ws-negated-1',
      ),
      {
        ok: true,
        userId: 'user-free',
        token: 'session-token',
        boundSurface: 'web',
        subscription: freeSubscription,
      },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.chatRequest.code_execution).toBe(false);
      for (const name of ['web_search', 'url_fetch', EXECUTE_CODE_TOOL]) {
        expect(result.llmRequest.tools ?? []).not.toContainEqual(
          expect.objectContaining({ function: expect.objectContaining({ name }) }),
        );
      }
    }
  });

  it.each([
    [
      'R10-Q01',
      'AUDIT ROUND10 synthetic renderer fidelity test. Do not use tools, web search, connected services, files, images, video, or artifacts. Reply with exactly the following Markdown.\n\n```\nalpha\n```',
    ],
    [
      'R13-02',
      'Draft an email to Alex about Thursday at 14:00 UTC. Keep it under 100 words. Do not browse, run code, or use external tools.',
    ],
  ])('sends no tool and forces none when the turn refuses every tool (%s)', async (id, prompt) => {
    const result = await processRequest(
      freeTrialRequest(
        {
          model: FREE_CHAT_MODEL,
          messages: [{ role: 'user', content: prompt }],
          web_search: true,
          web_fetch: true,
          stream: true,
        },
        `free-ws-no-tools-${id}`,
      ),
      {
        ok: true,
        userId: 'user-free',
        token: 'session-token',
        boundSurface: 'web',
        subscription: freeSubscription,
      },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.turnToolProhibition).toEqual({
        allTools: true,
        codeExecution: true,
        webSearch: true,
      });
      expect(result.chatRequest).toMatchObject({
        web_search: false,
        web_fetch: false,
        code_execution: false,
        connector_tools_enabled: false,
      });
      expect(result.llmRequest.tools).toBeUndefined();
      expect(result.llmRequest.tool_choice).toBeUndefined();
      expect(result.searchRequirement).toEqual({ required: false, source: null });
      expect(result.executionRequirement).toEqual({ required: false, source: null });
    }
  });

  it.each([
    ['infers', undefined, { required: false, source: null }],
    ['receives', true, { required: true, source: 'toggle' }],
  ] as const)(
    'forces a code run only when the caller turned it on, not when the server %s the flag (PC-F04)',
    async (_origin, codeExecution, requirement) => {
      const result = await processRequest(
        freeTrialRequest(
          {
            model: FREE_CHAT_MODEL,
            messages: [
              {
                role: 'user',
                content: 'Calculate the average of the numbers in this table: 3, 5, 8',
              },
            ],
            ...(codeExecution === undefined ? {} : { code_execution: codeExecution }),
            stream: true,
          },
          `free-ws-code-origin-${String(codeExecution)}`,
        ),
        {
          ok: true,
          userId: 'user-free',
          token: 'session-token',
          boundSurface: 'web',
          subscription: freeSubscription,
        },
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.chatRequest.code_execution).toBe(true);
        expect(result.executionRequirement).toEqual(requirement);
      }
    },
  );

  it.each([
    ['a steer', 'Also mention which one is largest.'],
    ['approval guidance', 'Approved. Keep the summary to one sentence.'],
  ] as const)(
    'keeps a refused code run off when a resumed turn ends on %s (PC-F04)',
    async (_lastMessage, lastUserText) => {
      const refusal = 'Summarise these numbers in words: 3, 5, 8. Do not run any code.';
      const auth = {
        ok: true as const,
        userId: 'user-free',
        token: 'session-token',
        boundSurface: 'web' as const,
        subscription: freeSubscription,
      };
      const began = await processRequest(
        freeTrialRequest(
          {
            model: FREE_CHAT_MODEL,
            messages: [{ role: 'user', content: refusal }],
            code_execution: true,
            stream: true,
          },
          `free-ws-code-refused-${lastUserText.length}`,
        ),
        auth,
      );
      expect(began.ok).toBe(true);
      if (!began.ok) return;
      expect(began.executionRequirement).toEqual({ required: false, source: null });

      const checkpoint = buildApprovalCheckpointRequest(
        began.chatRequest,
        began.callerToolFields,
        [],
        began.modelSelection,
        began.turnToolProhibition,
      );
      const resumed = await processRequest(
        freeTrialRequest(
          {
            ...checkpointRequestForResume(checkpoint, true),
            messages: [
              { role: 'user', content: refusal },
              { role: 'assistant', content: 'Three, five and eight.' },
              { role: 'user', content: lastUserText },
            ],
            stream: true,
          },
          `free-ws-code-refused-resume-${lastUserText.length}`,
        ),
        auth,
        { turnToolProhibition: checkpointTurnToolProhibition(checkpoint) },
      );

      expect(resumed.ok).toBe(true);
      if (!resumed.ok) return;
      expect(resumed.chatRequest.code_execution).toBe(false);
      expect(resumed.executionRequirement).toEqual({ required: false, source: null });
      expect(carriesTool(resumed.llmRequest.tools, EXECUTE_CODE_TOOL)).toBe(false);
    },
  );

  it('does not force a map card on a no-tools Markdown request that mentions a route (R6-03)', async () => {
    const result = await processRequest(
      freeTrialRequest(
        {
          model: FREE_CHAT_MODEL,
          messages: [
            {
              role: 'user',
              content:
                'AUDIT ROUND5 rendering fixture. No search or tools. Return only this content as Markdown, preserving the footnote and task states:\n# Workshop checklist\n- [x] Count 3 boxes\n\nThe route is ready.[^route]\n\n[^route]: Fictional source note: route code CEDAR-482.',
            },
          ],
          x_interactive_cards: { supported: ['map-search.v1'], canRespond: false },
          stream: true,
        },
        'free-ws-no-tools-r6-03',
      ),
      {
        ok: true,
        userId: 'user-free',
        token: 'session-token',
        boundSurface: 'web',
        subscription: freeSubscription,
      },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.turnToolProhibition?.allTools).toBe(true);
      expect(result.llmRequest.tools).toBeUndefined();
      expect(result.llmRequest.tool_choice).toBeUndefined();
    }
  });

  it.each([
    'Last updated: 2026-12-22. pending_step: npm install react@latest',
    'fetch https://example.com/x and make a five-slide PowerPoint deck of it',
    'What are the best coffee shops near me right now?',
  ])('sends no tool for a request that declines them, whatever its text (%s)', async (said) => {
    const check = { person_messages: [said], pending_step: { command: 'npm test' } };
    const declined = {
      tool_choice: 'none',
      memory_enabled: false,
      personalization: false,
      connector_tools_enabled: false,
      web_search: false,
      web_fetch: false,
      code_execution: false,
      office_creation: false,
    };
    const result = await processRequest(
      freeTrialRequest(
        {
          model: FREE_CHAT_MODEL,
          messages: [{ role: 'user', content: JSON.stringify(check) }],
          stream: true,
          ...declined,
        },
        `free-ws-declined-${said.length}`,
      ),
      {
        ok: true,
        userId: 'user-free',
        token: 'session-token',
        boundSurface: 'web',
        subscription: freeSubscription,
      },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.turnToolProhibition?.allTools).toBe(true);
      expect(result.llmRequest.tools).toBeUndefined();
      expect(result.llmRequest.tool_choice).toBeUndefined();
    }
  });

  it('keeps the requested search when Search mode outranks a typed refusal of tools', async () => {
    const result = await processRequest(
      freeTrialRequest(
        {
          model: FREE_CHAT_MODEL,
          messages: [
            { role: 'user', content: 'Latest AI headlines today. Do not use tools or run code.' },
          ],
          web_search: true,
          search_requested: true,
          stream: true,
        },
        'free-ws-no-tools-search-mode',
      ),
      {
        ok: true,
        userId: 'user-free',
        token: 'session-token',
        boundSurface: 'web',
        subscription: freeSubscription,
      },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.turnToolProhibition).toEqual({
        allTools: false,
        codeExecution: true,
        webSearch: false,
      });
      expect(carriesTool(result.llmRequest.tools, 'web_search')).toBe(true);
      expect(carriesTool(result.llmRequest.tools, EXECUTE_CODE_TOOL)).toBe(false);
    }
  });

  it('preserves an explicit web-search opt-out on a current-information request', async () => {
    const result = await processRequest(
      freeTrialRequest(
        {
          model: FREE_CHAT_MODEL,
          messages: [{ role: 'user', content: 'What are the latest AI headlines today?' }],
          web_search: false,
          stream: true,
        },
        'free-ws-auto-opt-out-1',
      ),
      { ok: true, userId: 'user-free', token: 'session-token', subscription: freeSubscription },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.resolvedTaskType).not.toBe('research');
      expect(result.chatRequest.web_search).toBe(false);
      expect(result.llmRequest.tools).toBeUndefined();
    }
  });

  it('does not attach search tools to an ordinary chat request', async () => {
    const result = await processRequest(
      freeTrialRequest(
        {
          model: FREE_CHAT_MODEL,
          messages: [{ role: 'user', content: 'Explain how a binary search works.' }],
          stream: true,
        },
        'free-ws-auto-chat-1',
      ),
      { ok: true, userId: 'user-free', token: 'session-token', subscription: freeSubscription },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.resolvedTaskType).not.toBe('research');
      expect(result.chatRequest.web_search).toBeUndefined();
      expect(result.llmRequest.tools).toBeUndefined();
    }
  });

  it.each([
    [
      'What is the latest Node.js LTS release line, and when does its support end? Cite your source.',
      true,
    ],
    ['What is the current version of PostgreSQL?', true],
    ["What is today's date?", false],
    ['Explain how a binary search works.', false],
  ] as const)(
    'gives a Free website turn on the plan model the search tool for %j: %s',
    async (content, offered) => {
      const result = await processRequest(
        freeTrialRequest(
          {
            model: FREE_CHAT_MODEL,
            messages: [{ role: 'user', content }],
            web_search: true,
            stream: true,
          },
          `free-ws-current-state-${offered ? 'on' : 'off'}-${content.length}`,
        ),
        {
          ok: true,
          userId: 'user-free',
          token: 'session-token',
          subscription: freeSubscription,
          boundSurface: 'web',
        },
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.chatSurface).toBe('web');
        expect(
          webSearchToolOfferPolicyFor({
            model: result.chatRequest.model,
            planTier: freeSubscription.plan_tier,
          }),
        ).toBe('required_only');
        expect(carriesTool(result.llmRequest.tools, 'web_search')).toBe(offered);
      }
    },
  );

  it('does not offer ambient URL fetch to an ordinary Free chat on the plan model', async () => {
    const result = await processRequest(
      freeTrialRequest(
        {
          model: FREE_CHAT_MODEL,
          messages: [{ role: 'user', content: 'Reply with exactly PONG and nothing else.' }],
          web_search: true,
          web_fetch: true,
          stream: true,
        },
        'free-ws-ambient-fetch-1',
      ),
      {
        ok: true,
        userId: 'user-free',
        token: 'session-token',
        subscription: freeSubscription,
        boundSurface: 'web',
      },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.chatSurface).toBe('web');
      expect(
        webSearchToolOfferPolicyFor({
          model: result.chatRequest.model,
          planTier: freeSubscription.plan_tier,
        }),
      ).toBe('required_only');
      expect(result.resolvedTaskType).not.toBe('research');
      expect(result.llmRequest.tools).toBeUndefined();
    }
  });

  it('does not force search on an ordinary follow-up after research turns', async () => {
    const result = await processRequest(
      freeTrialRequest(
        {
          model: FREE_CHAT_MODEL,
          messages: [
            { role: 'user', content: 'Research current IANA guidance and cite sources.' },
            { role: 'assistant', content: 'Earlier answer.' },
            { role: 'user', content: 'Research current example-domain guidance and cite sources.' },
            { role: 'assistant', content: 'Earlier answer.' },
            { role: 'user', content: 'Reply with exactly PONG and nothing else.' },
          ],
          web_search: true,
          web_fetch: true,
          stream: true,
        },
        'free-ws-research-followup-1',
      ),
      {
        ok: true,
        userId: 'user-free',
        token: 'session-token',
        subscription: freeSubscription,
        boundSurface: 'web',
      },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.resolvedTaskType).toBe('research');
      expect(result.searchRequirement).toEqual({ required: false, source: null });
      expect(result.llmRequest.tools).toBeUndefined();
    }
  });

  it.each([
    ['Search the web for current AI headlines', 'web_search'],
    ['Read https://example.com and summarize the page', 'url_fetch'],
  ])('keeps the requested %s tool path available', async (prompt, expectedTool) => {
    const result = await processRequest(
      freeTrialRequest(
        {
          model: FREE_CHAT_MODEL,
          messages: [{ role: 'user', content: prompt }],
          web_search: true,
          web_fetch: true,
          stream: true,
        },
        `free-ws-requested-${expectedTool}`,
      ),
      {
        ok: true,
        userId: 'user-free',
        token: 'session-token',
        subscription: freeSubscription,
        boundSurface: 'web',
      },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(carriesTool(result.llmRequest.tools, expectedTool)).toBe(true);
      const checkpointRequest = buildApprovalCheckpointRequest(
        result.chatRequest,
        result.callerToolFields,
      );
      expect(checkpointRequest).not.toHaveProperty('tools');
      expect(checkpointRequest).not.toHaveProperty('tool_choice');
    }
  });

  it('keeps the Free catalog to the fast OpenAI, fast Anthropic and open-weight flash models, with the fast OpenAI one as the Free plan model', () => {
    const freeModels = getAllowedModelsForTier('economy').filter(
      (modelId) => getModelMetadataById(modelId)?.tierPolicy?.minTier === 'free',
    );
    expect([...freeModels].sort()).toEqual(
      [
        resolveModelFamilySlot('openai/gpt-fast'),
        getRoutingSlotModel('fast_anthropic'),
        resolveModelFamilySlot('qwen/qwen-flash'),
      ].sort(),
    );
    expect(FREE_CHAT_MODEL).toBe(getDefaultModelFor('free', 'chat'));
    expect(FREE_CHAT_MODEL).toBe(resolveModelFamilySlot('openai/gpt-fast'));
    for (const modelId of freeModels) {
      expect(getModelMetadataById(modelId)).toMatchObject({
        capabilities: { streaming: true, tools: true, vision: true, json: true, thinking: true },
      });
    }
  });
});

describe('resolveManagedUsageLeaseSeconds', () => {
  it('keeps ordinary chat leases short', () => {
    expect(resolveManagedUsageLeaseSeconds({})).toBe(900);
    expect(resolveManagedUsageLeaseSeconds({ work_mode: 'chat' })).toBe(900);
  });

  it('protects every turn that can run as a durable workflow from premature recovery', () => {
    expect(resolveManagedUsageLeaseSeconds({ work_mode: 'agiwork' })).toBe(86_400);
    expect(resolveManagedUsageLeaseSeconds({ work_mode: 'chat', web_search: true })).toBe(86_400);
    expect(resolveManagedUsageLeaseSeconds({ code_execution: true })).toBe(86_400);
    expect(
      resolveManagedUsageLeaseSeconds({
        tools: [{ type: 'function', function: { name: 'read_file' } }],
      }),
    ).toBe(86_400);
    expect(resolveManagedUsageLeaseSeconds({ tools: [] })).toBe(900);
  });
});

describe('appendWebSearchTool', () => {
  const caps = { search: true };

  it('injects the current Anthropic web_search server tool with direct callers', () => {
    const tools = appendWebSearchTool('anthropic', undefined, caps);
    expect(tools).toEqual([
      {
        type: 'web_search_20260209',
        name: 'web_search',
        allowed_callers: ['direct'],
        max_uses: 3,
      },
    ]);
  });

  it('allows a larger Anthropic search budget only for Deep Research', () => {
    expect(appendWebSearchTool('anthropic', undefined, caps, { researchMode: true })).toEqual([
      {
        type: 'web_search_20260209',
        name: 'web_search',
        allowed_callers: ['direct'],
        max_uses: 20,
      },
    ]);
  });

  it('drives the Anthropic max_uses from AGI_NATIVE_SEARCH_MAX_USES when set', () => {
    const original = process.env['AGI_NATIVE_SEARCH_MAX_USES'];
    process.env['AGI_NATIVE_SEARCH_MAX_USES'] = '7';
    try {
      const tools = appendWebSearchTool('anthropic', undefined, caps);
      expect(tools).toEqual([
        {
          type: 'web_search_20260209',
          name: 'web_search',
          allowed_callers: ['direct'],
          max_uses: 7,
        },
      ]);
    } finally {
      if (original === undefined) delete process.env['AGI_NATIVE_SEARCH_MAX_USES'];
      else process.env['AGI_NATIVE_SEARCH_MAX_USES'] = original;
    }
  });

  it('injects the Google google_search tool', () => {
    expect(appendWebSearchTool('google', undefined, caps)).toEqual([{ google_search: {} }]);
  });

  it('keeps grounding when the pool is unspecified or available', () => {
    expect(appendWebSearchTool('google', undefined, caps)).toEqual([{ google_search: {} }]);
    expect(
      appendWebSearchTool('google', undefined, caps, { googleGroundingPoolAvailable: true }),
    ).toEqual([{ google_search: {} }]);
  });

  it('routes to the Perplexity fallback once the grounding pool is spent and a key is configured', () => {
    const original = process.env['PERPLEXITY_API_KEY'];
    process.env['PERPLEXITY_API_KEY'] = 'test-key';
    try {
      const tools = appendWebSearchTool('google', undefined, caps, {
        googleGroundingPoolAvailable: false,
      });
      expect(tools).toHaveLength(1);
      expect((tools?.[0] as { type?: string })?.type).toBe('function');
      expect((tools?.[0] as { function?: { name?: string } })?.function?.name).toBe('web_search');
    } finally {
      if (original === undefined) delete process.env['PERPLEXITY_API_KEY'];
      else process.env['PERPLEXITY_API_KEY'] = original;
    }
  });

  it('keeps grounding when the pool is spent but no fallback backend is configured', () => {
    const original = process.env['PERPLEXITY_API_KEY'];
    delete process.env['PERPLEXITY_API_KEY'];
    try {
      expect(
        appendWebSearchTool('google', undefined, caps, { googleGroundingPoolAvailable: false }),
      ).toEqual([{ google_search: {} }]);
    } finally {
      if (original !== undefined) process.env['PERPLEXITY_API_KEY'] = original;
    }
  });

  it('injects the stable OpenAI Responses web_search tool', () => {
    expect(appendWebSearchTool('openai', undefined, caps)).toEqual([{ type: 'web_search' }]);
  });

  it.each(['xai', 'qwen', 'moonshot', 'deepseek', 'perplexity'])(
    'does NOT inject a tool for %s (no native path on this route, WP4 generic tool covers it)',
    (provider) => {
      const existing = [{ type: 'function', function: { name: 'x' } }];
      expect(appendWebSearchTool(provider, existing, caps)).toEqual(existing);
    },
  );

  it('preserves pre-existing tools when injecting', () => {
    const existing = [{ type: 'function', function: { name: 'x' } }];
    const tools = appendWebSearchTool('anthropic', existing, caps);
    expect(tools).toHaveLength(2);
    expect(tools?.[0]).toEqual(existing[0]);
  });

  it('does not inject when the model does not support search (caps.search=false)', () => {
    expect(appendWebSearchTool('anthropic', undefined, { search: false })).toBeUndefined();
  });

  it('stays permissive for unknown/missing caps (never silently drops a real tool)', () => {
    expect(appendWebSearchTool('anthropic', undefined, undefined)).toHaveLength(1);
  });

  it('injection branches match the shared WEB_SEARCH_INJECTION_PROVIDERS source of truth', () => {
    for (const provider of ['anthropic', 'google', 'openai']) {
      expect(WEB_SEARCH_INJECTION_PROVIDERS.has(provider)).toBe(true);
      expect(providerInjectsWebSearchTool(provider)).toBe(true);
      expect(appendWebSearchTool(provider, undefined, caps)).toHaveLength(1);
    }
    for (const provider of ['xai', 'qwen', 'moonshot']) {
      expect(providerInjectsWebSearchTool(provider)).toBe(false);
      expect(appendWebSearchTool(provider, undefined, caps)).toBeUndefined();
    }
  });
});

describe('resolveWebFetchTools', () => {
  type ResolveWebFetchTools = (options: {
    providerLower: string;
    model: string;
    tools: unknown[] | undefined;
    toolsCapable: boolean;
    stream: boolean | undefined;
  }) => unknown[] | undefined;

  it('offers the Anthropic server-side fetch to every current Anthropic chat model', () => {
    const resolveWebFetchTools = (
      requestProcessorModule as unknown as {
        resolveWebFetchTools?: ResolveWebFetchTools;
      }
    ).resolveWebFetchTools;

    expect(resolveWebFetchTools).toBeTypeOf('function');
    expect(ANTHROPIC_CHAT_MODELS.length).toBeGreaterThan(0);
    for (const model of ANTHROPIC_CHAT_MODELS) {
      const tools = resolveWebFetchTools?.({
        providerLower: 'anthropic',
        model: model.id,
        tools: undefined,
        toolsCapable: true,
        stream: true,
      });
      expect(tools, model.id).toContainEqual(expect.objectContaining({ name: 'web_fetch' }));
    }
  });
});

describe('native page fetch beside outside content', () => {
  const anthropicModel = getRoutingSlotModel('fast_anthropic');
  const freeSubscription = {
    id: 'sub-free',
    user_id: 'user-free',
    plan_tier: 'free',
    status: 'active' as const,
    current_period_start: new Date('2026-07-01T00:00:00Z'),
    current_period_end: new Date('2026-08-01T00:00:00Z'),
    stripe_subscription_id: 'stripe-sub-free',
    stripe_price_id: 'stripe-price-free',
  };
  const proSubscription = {
    ...freeSubscription,
    id: 'sub-pro',
    user_id: 'user-pro',
    plan_tier: 'premium',
    stripe_subscription_id: 'stripe-sub-pro',
    stripe_price_id: 'stripe-price-pro',
  };
  const ATTACHED_IMAGE = {
    type: 'image_url',
    image_url: {
      url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    },
  };
  const fetchTurn = (key: string, content: unknown, stream = true) =>
    new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': key,
        'x-agi-surface': 'web',
      },
      body: JSON.stringify({
        model: anthropicModel,
        messages: [{ role: 'user', content }],
        web_fetch: true,
        stream,
      }),
    });
  const FETCH_TEXT = 'Fetch https://example.com/guide and summarize the page.';
  const nativeFetchOffered = (tools: readonly unknown[] | undefined) =>
    (tools ?? []).some((tool) => (tool as { name?: string }).name === 'web_fetch');

  afterAll(() => {
    approvalPolicyOverride.policy = undefined;
  });

  it('falls back to the gated url_fetch when native fetch is not permitted', () => {
    const tools = requestProcessorModule.resolveWebFetchTools({
      providerLower: 'anthropic',
      model: anthropicModel,
      tools: undefined,
      toolsCapable: true,
      stream: true,
      nativeFetchPermitted: false,
    });
    expect(nativeFetchOffered(tools)).toBe(false);
    expect(carriesTool(tools, 'url_fetch')).toBe(true);
  });

  it.each(['auto_approve_read_only', 'autonomous'] as const)(
    'offers an Anthropic turn under %s its native fetch only while the chat holds no upload',
    async (policy) => {
      approvalPolicyOverride.policy = policy;
      const auth = {
        ok: true as const,
        userId: 'user-free',
        token: 'session-token',
        subscription: freeSubscription,
        boundSurface: 'web' as const,
      };

      const plain = await processRequest(fetchTurn(`free-fetch-plain-${policy}`, FETCH_TEXT), auth);
      expect(plain.ok).toBe(true);
      if (plain.ok) expect(nativeFetchOffered(plain.llmRequest.tools)).toBe(true);

      const attached = await processRequest(
        fetchTurn(`free-fetch-attached-${policy}`, [
          { type: 'text', text: FETCH_TEXT },
          ATTACHED_IMAGE,
        ]),
        auth,
      );
      expect(attached.ok).toBe(true);
      if (attached.ok) {
        expect(nativeFetchOffered(attached.llmRequest.tools)).toBe(false);
        expect(carriesTool(attached.llmRequest.tools, 'url_fetch')).toBe(true);
      }
    },
  );

  it.each([
    ['web_fetch', 'web_fetch_stream_required'],
    ['code_execution', 'code_execution_stream_required'],
  ] as const)(
    'refuses a non-streaming native %s under Ask with 422 before reserving credits',
    async (flag, code) => {
      approvalPolicyOverride.policy = 'ask_every_time';
      const request = new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': `nostream-${flag}`,
          'x-agi-surface': 'web',
        },
        body: JSON.stringify({
          model: anthropicModel,
          messages: [{ role: 'user', content: FETCH_TEXT }],
          [flag]: true,
          stream: false,
        }),
      });
      const result = await processRequest(request, {
        ok: true,
        userId: 'user-pro',
        token: 'session-token',
        subscription: proSubscription,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.response.status).toBe(422);
        await expect(result.response.json()).resolves.toMatchObject({
          error: { code, param: 'stream' },
        });
      }
    },
  );

  it('refuses a non-streaming native fetch with 422 when the chat holds an upload under Auto', async () => {
    approvalPolicyOverride.policy = 'autonomous';
    const result = await processRequest(
      fetchTurn(
        'nostream-fetch-attached',
        [{ type: 'text', text: FETCH_TEXT }, ATTACHED_IMAGE],
        false,
      ),
      { ok: true, userId: 'user-pro', token: 'session-token', subscription: proSubscription },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(422);
      await expect(result.response.json()).resolves.toMatchObject({
        error: { code: 'web_fetch_stream_required' },
      });
    }
  });
});

describe('shouldOfferGenericWebSearchTool', () => {
  const baseArgs = {
    providerLower: 'openai',
    toolsCapable: true,
    stream: true,
    freeTrial: false,
    backendConfigured: true,
  };

  it('is false for openai because its native Responses path covers search', () => {
    expect(shouldOfferGenericWebSearchTool(baseArgs)).toBe(false);
  });

  it.each(['xai', 'deepseek', 'qwen', 'moonshot', 'zhipu', 'minimax'])(
    'is true for %s (no native path) with every other condition satisfied',
    (providerLower) => {
      expect(shouldOfferGenericWebSearchTool({ ...baseArgs, providerLower })).toBe(true);
    },
  );

  it.each(['anthropic', 'google', 'openai', 'perplexity', 'managed_cloud'])(
    'is false for %s, native/resolved path already covers it, no fallback needed',
    (providerLower) => {
      expect(shouldOfferGenericWebSearchTool({ ...baseArgs, providerLower })).toBe(false);
    },
  );

  it('is false when the resolved model is not tools-capable', () => {
    expect(shouldOfferGenericWebSearchTool({ ...baseArgs, toolsCapable: false })).toBe(false);
  });

  it('is false on a non-streaming request (offer ⊆ run, only streaming enters the tool loop)', () => {
    expect(shouldOfferGenericWebSearchTool({ ...baseArgs, stream: false })).toBe(false);
    expect(shouldOfferGenericWebSearchTool({ ...baseArgs, stream: undefined })).toBe(false);
  });

  it('is true on a free-tier request when the backend is configured', () => {
    expect(
      shouldOfferGenericWebSearchTool({ ...baseArgs, providerLower: 'xai', freeTrial: true }),
    ).toBe(true);
  });

  it('is false when no search backend is configured, never offer a tool the server cannot execute', () => {
    expect(shouldOfferGenericWebSearchTool({ ...baseArgs, backendConfigured: false })).toBe(false);
  });
});

describe('isFreeTierBlockedAddOn', () => {
  it('keeps Deep Research paid while allowing normal web search', () => {
    expect(isFreeTierBlockedAddOn({ web_search: true })).toBe(false);
    expect(isFreeTierBlockedAddOn({ research: true })).toBe(true);
  });

  it('keeps arbitrary client tool definitions and multi-completion API use out of free chat', () => {
    expect(
      isFreeTierBlockedAddOn({
        tools: [{ type: 'function', function: { name: 'custom_tool', parameters: {} } }],
      }),
    ).toBe(true);
    expect(isFreeTierBlockedAddOn({ tool_choice: 'auto' })).toBe(true);
    expect(isFreeTierBlockedAddOn({ n: 2 })).toBe(true);
  });

  it('keeps the developer-level AGI Work agent on paid plans', () => {
    expect(isFreeTierBlockedAddOn({ work_mode: 'agiwork' })).toBe(true);
    expect(isFreeTierBlockedAddOn({ work_mode: 'chat' })).toBe(false);
  });
});

describe('processRequest CPST route identity', () => {
  const freeSubscription = {
    id: 'sub-free',
    user_id: 'user-free',
    plan_tier: 'free',
    status: 'active' as const,
    current_period_start: new Date('2026-07-01T00:00:00Z'),
    current_period_end: new Date('2026-08-01T00:00:00Z'),
    stripe_subscription_id: 'stripe-sub-free',
    stripe_price_id: 'stripe-price-free',
  };

  it('carries an interim-labelled route plan id and the classified task family', async () => {
    const result = await processRequest(
      new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': 'free-cpst-route-1',
          'x-agi-surface': 'web',
        },
        body: JSON.stringify({
          model: FREE_CHAT_MODEL,
          messages: [{ role: 'user', content: 'Say hello.' }],
          stream: false,
        }),
      }),
      { ok: true, userId: 'user-free', token: 'session-token', subscription: freeSubscription },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.routePlanId).toMatch(/^interim:/);
      expect(result.routePlanId?.split(':').length).toBeGreaterThanOrEqual(4);
      expect(result.resolvedTaskType).toBeTruthy();
      expect(typeof result.classifierConfidence).toBe('number');
      expect(result.retries).toBeUndefined();
    }
  });
});
