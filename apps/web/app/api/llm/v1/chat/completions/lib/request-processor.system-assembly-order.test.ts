import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getDefaultModelFor } from '@agiworkforce/types';
import { SYSTEM_PROMPT_CACHE_BOUNDARY } from '@agiworkforce/provider-protocol';
import type { Skill } from '@agiworkforce/skills';

import {
  instructionOrderProblems,
  isContextOnlyInstructionLayer,
  type InstructionLayer,
} from '@/lib/prompts/instruction-precedence';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule5 = typeof import('@/lib/services/skill-catalog-service');
type ScanModule6 = typeof import('@/lib/services/plugin-installation-service');
type ScanModule7 = typeof import('@/lib/connectors/mcp-context-service');

const PREMIUM_CHAT_MODEL = getDefaultModelFor('premium', 'chat');

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
  managedSkillCatalog: vi.fn(),
  enabledPluginIds: vi.fn(),
  loadMcpContext: vi.fn(),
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

vi.mock('@/lib/services/skill-catalog-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule5>();
  return {
    ...actual,
    getManagedSkillCatalog: mocks.managedSkillCatalog,
    getManagedSkillCatalogForPlugins: mocks.managedSkillCatalog,
    loadSelectableSkillCatalog: async (params: {
      loadEnabledPluginIds: () => Promise<ReadonlySet<string>>;
      loadInstallOverrides: () => Promise<ReadonlyMap<string, boolean>>;
    }) =>
      actual.filterSkillsByInstallOverrides(
        await mocks.managedSkillCatalog(await params.loadEnabledPluginIds()),
        await params.loadInstallOverrides(),
      ),
  };
});

vi.mock('@/lib/services/plugin-installation-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule6>();
  return { ...actual, listEnabledPluginIds: mocks.enabledPluginIds };
});

vi.mock('@/lib/connectors/mcp-context-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule7>();
  return { ...actual, loadSelectedMcpContext: mocks.loadMcpContext };
});

import { CreditService } from '@/lib/services/credit-service';
import { processRequest } from './request-processor';
import {
  CHAT_SYSTEM_PROMPT_PINNED_VERSION,
  chatSystemPromptSections,
} from '@/lib/prompts/chat-system-prompt';

const PINNED_IDENTITY = (() => {
  const identity = chatSystemPromptSections(CHAT_SYSTEM_PROMPT_PINNED_VERSION)['identity'];
  if (!identity) throw new Error('The pinned chat prompt has no identity section');
  return identity;
})();
import type { AuthGateSuccess } from './auth-gate';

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

function catalogSkill(name: string, description: string): Skill {
  return {
    name,
    description,
    body: 'PRIVATE SKILL BODY',
    contentHash: `sha256:${'0'.repeat(64)}`,
    filePath: `/srv/private/skills/${name}/SKILL.md`,
    source: 'managed-local',
    metadata: {},
    frontmatter: {},
  };
}

const CATALOG = [catalogSkill('design-review', 'Review interface polish before a release.')];

function chatRequestFor(key: string, body: Record<string, unknown> = {}) {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model: PREMIUM_CHAT_MODEL,
      messages: [{ role: 'user', content: 'Review the interface polish for this release.' }],
      stream: true,
      ...body,
    }),
  });
}

function auth(): AuthGateSuccess {
  return {
    ok: true,
    userId: 'user-pro',
    token: 'session-token',
    subscription: proSubscription,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  for (const mock of Object.values(mocks)) mock.mockReset();

  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue({
    enabled: false,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
    searchPastChats: false,
  });
  mocks.customInstructions.mockResolvedValue(null);
  mocks.scopedQuery.mockResolvedValue([]);
  mocks.managedSkillCatalog.mockResolvedValue(CATALOG);
  mocks.enabledPluginIds.mockResolvedValue(new Set<string>());
  mocks.loadMcpContext.mockResolvedValue('Connected tool: Linear. Workspace: agiworkforce.');
  mocks.reserveManagedUsage.mockImplementation(
    async ({ estimatedCostCents }: { estimatedCostCents: number }) => ({
      db: {},
      userId: 'user-pro',
      idempotencyKey: 'assembly-order',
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

describe('managed system prompt assembly order', () => {
  it('puts connector-authored MCP context behind the boundary and behind the selected skill', async () => {
    const result = await processRequest(
      chatRequestFor('assembly-order-1', {
        skill_name: 'design-review',
        mcp_context: { resources: [{ connectorId: 'linear', uri: 'linear://issue/AGI-1' }] },
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const systemMessages = result.llmRequest.messages.filter(
      (message) => message.role === 'system',
    );
    const joined = systemMessages.map((message) => message.content).join('\n\n');

    const boundaryIndex = joined.indexOf(SYSTEM_PROMPT_CACHE_BOUNDARY);
    const mcpIndex = joined.indexOf('Connected tool: Linear.');
    const skillIndex = joined.indexOf('<name>design-review</name>');

    expect(boundaryIndex).toBeGreaterThan(-1);
    expect(mcpIndex).toBeGreaterThan(-1);
    expect(skillIndex).toBeGreaterThan(-1);
    expect(skillIndex).toBeGreaterThan(boundaryIndex);
    expect(mcpIndex).toBeGreaterThan(skillIndex);
  });

  it('keeps recalled memory after the boundary and ahead of connector-authored MCP context', async () => {
    mocks.loadPolicy.mockResolvedValue({
      enabled: true,
      generateFromHistory: false,
      allowToolAssistedGeneration: false,
      searchPastChats: false,
    });
    mocks.scopedQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from user_memories')) {
        return [
          { content: 'User prefers morning meetings.', category: 'preference', pinned: true },
        ];
      }
      return [];
    });

    const result = await processRequest(
      chatRequestFor('assembly-order-2', {
        mcp_context: { resources: [{ connectorId: 'linear', uri: 'linear://issue/AGI-1' }] },
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const systemMessages = result.llmRequest.messages.filter(
      (message) => message.role === 'system',
    );
    const joined = systemMessages.map((message) => message.content).join('\n\n');

    const boundaryIndex = joined.indexOf(SYSTEM_PROMPT_CACHE_BOUNDARY);
    const mcpIndex = joined.indexOf('Connected tool: Linear.');
    const memoryIndex = joined.indexOf('User prefers morning meetings.');

    expect(boundaryIndex).toBeGreaterThan(-1);
    expect(mcpIndex).toBeGreaterThan(-1);
    expect(memoryIndex).toBeGreaterThan(-1);
    expect(memoryIndex).toBeGreaterThan(boundaryIndex);
    expect(mcpIndex).toBeGreaterThan(memoryIndex);
  });
  it('keeps recalled past chats after the boundary, behind account memory', async () => {
    mocks.loadPolicy.mockResolvedValue({
      enabled: true,
      generateFromHistory: false,
      allowToolAssistedGeneration: false,
      searchPastChats: true,
    });
    mocks.scopedQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from user_memories')) {
        return [
          { content: 'User prefers morning meetings.', category: 'preference', pinned: true },
        ];
      }
      if (sql.includes('from web_messages')) {
        return [
          {
            id: 'message-1',
            conversation_id: 'conversation-1',
            role: 'user',
            content: 'Remember the interface polish checklist I wrote for the release.',
            created_at: '2026-09-08T10:00:00.000Z',
            title: 'Release polish',
          },
        ];
      }
      return [];
    });

    const result = await processRequest(chatRequestFor('assembly-order-3'), auth());

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const joined = result.llmRequest.messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');

    const boundaryIndex = joined.indexOf(SYSTEM_PROMPT_CACHE_BOUNDARY);
    const memoryIndex = joined.indexOf('User prefers morning meetings.');
    const pastChatIndex = joined.indexOf('<past_chats>');

    expect(boundaryIndex).toBeGreaterThan(-1);
    expect(memoryIndex).toBeGreaterThan(boundaryIndex);
    expect(pastChatIndex).toBeGreaterThan(memoryIndex);
    expect(joined).toContain('Release polish');
  });
});

describe('canonical instruction precedence', () => {
  it('assembles system, personalized and memory in the order the hierarchy declares', async () => {
    mocks.customInstructions.mockResolvedValue('Preferred name: Ada. Keep answers short.');
    mocks.loadPolicy.mockResolvedValue({
      enabled: true,
      generateFromHistory: false,
      allowToolAssistedGeneration: false,
      searchPastChats: false,
    });
    mocks.scopedQuery.mockImplementation(async (sql: string) =>
      sql.includes('from user_memories')
        ? [{ content: 'User prefers morning meetings.', category: 'preference', pinned: true }]
        : [],
    );

    const result = await processRequest(chatRequestFor('precedence-1'), auth());

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const joined = result.llmRequest.messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');

    const markers: Array<{ layer: InstructionLayer; needle: string }> = [
      { layer: 'system', needle: PINNED_IDENTITY },
      { layer: 'personalized', needle: 'Preferred name: Ada' },
      { layer: 'memory', needle: 'User prefers morning meetings.' },
    ];
    for (const marker of markers) {
      expect(joined.indexOf(marker.needle), marker.layer).toBeGreaterThan(-1);
    }

    const observed = [...markers]
      .sort((left, right) => joined.indexOf(left.needle) - joined.indexOf(right.needle))
      .map((marker) => marker.layer);

    expect(observed).toEqual(markers.map((marker) => marker.layer));
    expect(instructionOrderProblems(observed)).toEqual([]);
  });

  it('puts the developer layer ahead of recalled memory inside the dynamic block', async () => {
    mocks.loadPolicy.mockResolvedValue({
      enabled: true,
      generateFromHistory: false,
      allowToolAssistedGeneration: false,
      searchPastChats: false,
    });
    mocks.scopedQuery.mockImplementation(async (sql: string) =>
      sql.includes('from user_memories')
        ? [{ content: 'User prefers morning meetings.', category: 'preference', pinned: true }]
        : [],
    );

    const result = await processRequest(
      chatRequestFor('precedence-3', { skill_name: 'design-review' }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const joined = result.llmRequest.messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');

    const markers: Array<{ layer: InstructionLayer; needle: string }> = [
      { layer: 'developer', needle: '<name>design-review</name>' },
      { layer: 'memory', needle: 'User prefers morning meetings.' },
    ];
    for (const marker of markers) {
      expect(joined.indexOf(marker.needle), marker.layer).toBeGreaterThan(-1);
    }

    const observed = [...markers]
      .sort((left, right) => joined.indexOf(left.needle) - joined.indexOf(right.needle))
      .map((marker) => marker.layer);

    expect(observed).toEqual(markers.map((marker) => marker.layer));
    expect(instructionOrderProblems(observed)).toEqual([]);
  });

  it('keeps every context-only layer behind the cache boundary, where instructions never sit', async () => {
    mocks.customInstructions.mockResolvedValue('Preferred name: Ada. Keep answers short.');
    mocks.loadPolicy.mockResolvedValue({
      enabled: true,
      generateFromHistory: false,
      allowToolAssistedGeneration: false,
      searchPastChats: true,
    });
    mocks.scopedQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from user_memories')) {
        return [
          { content: 'User prefers morning meetings.', category: 'preference', pinned: true },
        ];
      }
      if (sql.includes('from web_messages')) {
        return [
          {
            id: 'message-1',
            conversation_id: 'conversation-1',
            role: 'user',
            content: 'Remember the interface polish checklist I wrote for the release.',
            created_at: '2026-09-08T10:00:00.000Z',
            title: 'Release polish',
          },
        ];
      }
      return [];
    });

    const result = await processRequest(chatRequestFor('precedence-2'), auth());

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const joined = result.llmRequest.messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');
    const boundaryIndex = joined.indexOf(SYSTEM_PROMPT_CACHE_BOUNDARY);

    expect(isContextOnlyInstructionLayer('memory')).toBe(true);
    expect(boundaryIndex).toBeGreaterThan(-1);
    expect(joined.indexOf('Preferred name: Ada')).toBeLessThan(boundaryIndex);
    expect(joined.indexOf('User prefers morning meetings.')).toBeGreaterThan(boundaryIndex);
    expect(joined.indexOf('<past_chats>')).toBeGreaterThan(boundaryIndex);
  });
});
