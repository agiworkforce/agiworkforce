import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getDefaultModelFor } from '@agiworkforce/types';
import { SKILL_TOOL_NAME, type Skill } from '@agiworkforce/skills';
import { SYSTEM_PROMPT_CACHE_BOUNDARY } from '@agiworkforce/provider-protocol';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule5 = typeof import('@/lib/services/skill-catalog-service');
type ScanModule6 = typeof import('@/lib/services/plugin-installation-service');
type ScanModule7 = typeof import('@/lib/services/free-trial-service');

const PREMIUM_CHAT_MODEL = getDefaultModelFor('premium', 'chat');
const FREE_CHAT_MODEL = getDefaultModelFor('free', 'chat');

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
  managedSkillCatalog: vi.fn(),
  enabledPluginIds: vi.fn(),
  catalogParams: vi.fn(),
  beginFree: vi.fn(),
  fitFree: vi.fn(),
  settleFree: vi.fn(),
  freeResetAt: vi.fn(),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    organizationId: null,
    db: { query: mocks.scopedQuery },
    userId: 'user-pro',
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
      includeNetworkBackedDirectorySkills?: boolean;
    }) =>
      mocks.catalogParams(params) ??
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

vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule7>()),
  beginFreeTrialRequest: mocks.beginFree,
  applyFreeTrialProviderBudget: mocks.fitFree,
  settleFreeTrialRequest: mocks.settleFree,
  freeTrialResetAt: mocks.freeResetAt,
}));

import { CreditService } from '@/lib/services/credit-service';
import {
  applyImplicitManagedSkillOffer,
  attachSkillIndexToToolTurn,
  processRequest,
  type ChatCompletionRequest,
  type ProcessedRequest,
} from './request-processor';
import { imageGenerationPlanLine } from '@/lib/prompts/plan-locked-request';
import {
  CLIENT_CAPABILITIES_REQUEST_HEADER,
  PLAN_UPGRADE_CAPABILITY,
} from '@agiworkforce/cloud-contracts';
import { modelNeedsPreloadedFormatSkill, skillIndexRidesOnTurn } from './skill-offer';
import type { AuthGateSuccess } from './auth-gate';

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

const OFFICE_TOOL_NAME = 'create_office_file';
const CATALOG = [
  catalogSkill('design-review', 'Review interface polish before a release.'),
  catalogSkill('sales-forecast', 'Model quarterly pipeline revenue.'),
  {
    ...catalogSkill('document-creation', 'Draft a formatted document.'),
    metadata: { requires: { tools: [OFFICE_TOOL_NAME] } },
  },
];

function chatRequestFor(
  key: string,
  content: string,
  body: Record<string, unknown> = {},
  headers: Record<string, string> = {},
) {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
      ...headers,
    },
    body: JSON.stringify({
      model: PREMIUM_CHAT_MODEL,
      messages: [{ role: 'user', content }],
      stream: true,
      ...body,
    }),
  });
}

function auth(overrides: Partial<AuthGateSuccess> = {}): AuthGateSuccess {
  return {
    ok: true,
    userId: 'user-pro',
    token: 'session-token',
    subscription: proSubscription,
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
  mocks.managedSkillCatalog.mockResolvedValue(CATALOG);
  mocks.enabledPluginIds.mockResolvedValue(new Set<string>());
  mocks.beginFree.mockImplementation(async ({ requestId }: { requestId: string }) => ({
    ok: true,
    reservation: {
      kind: 'free_trial' as const,
      userId: 'user-pro',
      requestId,
      reservedMicrousd: 7_500,
    },
  }));
  mocks.fitFree.mockReturnValue({ ok: true, maxOutputTokens: 1_024 });
  mocks.settleFree.mockResolvedValue(undefined);
  mocks.freeResetAt.mockResolvedValue(null);
  mocks.reserveManagedUsage.mockImplementation(
    async ({ estimatedCostCents }: { estimatedCostCents: number }) => ({
      db: {},
      userId: 'user-pro',
      idempotencyKey: 'skill-offer',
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

function skillIndexOf(messages: readonly { role: string; content?: unknown }[]) {
  return messages
    .filter((message) => message.role === 'system')
    .map((message) => String(message.content))
    .find((content) => content.startsWith('<skill_index>'));
}

function cachedSystemPrefix(messages: readonly { role: string; content?: unknown }[]) {
  const joined = messages
    .filter((message) => message.role === 'system')
    .map((message) => String(message.content))
    .join('\n\n');
  const boundary = joined.indexOf(SYSTEM_PROMPT_CACHE_BOUNDARY);
  return boundary === -1 ? joined : joined.slice(0, boundary);
}

const TOOL_TURN = { office_creation: true } as const;

const toolNames = (tools: readonly unknown[] | undefined) =>
  (tools ?? []).map((tool) => (tool as { function?: { name?: string } }).function?.name);

describe('skill index on a turn that already runs the tool loop', () => {
  it('offers every skill as an index and the skill tool on a turn with another tool attached', async () => {
    const result = await processRequest(
      chatRequestFor('skill-offer-1', 'Review the interface polish for this release.', TOOL_TURN),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(toolNames(result.llmRequest.tools)).toEqual(
      expect.arrayContaining([OFFICE_TOOL_NAME, SKILL_TOOL_NAME]),
    );
    const index = skillIndexOf(result.llmRequest.messages);
    expect(index).toContain('- design-review: Review interface polish before a release.');
    expect(index).toContain('- sales-forecast: Model quarterly pipeline revenue.');
    expect(index).toContain('- document-creation: Draft a formatted document.');
    expect(JSON.stringify(result.llmRequest.messages)).not.toContain('PRIVATE SKILL BODY');
    expect(result.chatRequest.tool_choice).toBeUndefined();
  });

  it('gives a plain turn neither the index nor the skill tool, so it stays inline', async () => {
    const result = await processRequest(
      chatRequestFor('skill-offer-plain', 'Review the interface polish for this release.'),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.llmRequest.tools ?? []).toEqual([]);
    expect(skillIndexOf(result.llmRequest.messages)).toBeUndefined();
  });

  it('gives an unrelated prompt the same index, so the model decides what to load', async () => {
    const first = await processRequest(
      chatRequestFor('skill-offer-2a', 'Review the interface polish for this release.', TOOL_TURN),
      auth(),
    );
    const second = await processRequest(
      chatRequestFor('skill-offer-2b', 'What time does the museum close tomorrow?', TOOL_TURN),
      auth(),
    );

    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(toolNames(second.llmRequest.tools)).toContain(SKILL_TOOL_NAME);
    expect(skillIndexOf(second.llmRequest.messages)).toBe(skillIndexOf(first.llmRequest.messages));
  });

  it('keeps the index byte-identical and ahead of the cache boundary across two turns of one chat', async () => {
    const followUp = (key: string, content: string) =>
      new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': key,
          'x-agi-surface': 'web',
        },
        body: JSON.stringify({
          model: PREMIUM_CHAT_MODEL,
          stream: true,
          ...TOOL_TURN,
          messages: [
            { role: 'user', content: 'Review the interface polish for this release.' },
            { role: 'assistant', content: 'The spacing on the settings page is uneven.' },
            { role: 'user', content },
          ],
        }),
      });
    const turnOne = await processRequest(
      chatRequestFor(
        'skill-offer-cache-1',
        'Review the interface polish for this release.',
        TOOL_TURN,
      ),
      auth(),
    );
    const turnTwo = await processRequest(
      followUp('skill-offer-cache-2', 'Which page is the worst?'),
      auth(),
    );

    expect(turnOne.ok && turnTwo.ok).toBe(true);
    if (!turnOne.ok || !turnTwo.ok) return;
    const indexOne = skillIndexOf(turnOne.llmRequest.messages);
    expect(indexOne).toBeDefined();
    expect(skillIndexOf(turnTwo.llmRequest.messages)).toBe(indexOne);

    const prefixOne = cachedSystemPrefix(turnOne.llmRequest.messages);
    const prefixTwo = cachedSystemPrefix(turnTwo.llmRequest.messages);
    const throughIndex = (prefix: string) =>
      prefix.slice(0, prefix.indexOf(indexOne!) + indexOne!.length);
    expect(prefixOne).toContain(indexOne!);
    expect(throughIndex(prefixTwo)).toBe(throughIndex(prefixOne));
  });

  it('lists the person’s own skills first, then plugin skills, then built-in ones by name', async () => {
    mocks.managedSkillCatalog.mockResolvedValue([
      ...CATALOG,
      { ...catalogSkill('weekly-digest', 'Summarize my week.'), source: 'personal' },
      {
        ...catalogSkill('plugin-review', 'Review plugin output.'),
        frontmatter: { plugin: 'demo-plugin' },
      },
    ]);
    const result = await processRequest(
      chatRequestFor(
        'skill-offer-always-listed',
        'What time does the museum close tomorrow?',
        TOOL_TURN,
      ),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(toolNames(result.llmRequest.tools)).toContain(SKILL_TOOL_NAME);
    const names = (skillIndexOf(result.llmRequest.messages) ?? '')
      .split('\n')
      .filter((line) => line.startsWith('- '))
      .map((line) => line.slice(2, line.indexOf(':')));
    expect(names).toEqual([
      'weekly-digest',
      'plugin-review',
      'design-review',
      'document-creation',
      'sales-forecast',
    ]);
    expect(result.chatRequest.tool_choice).toBeUndefined();
  });

  it('does not inject an unrequested tool into a developer API request', async () => {
    const request = new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': 'skill-offer-3',
        'x-agi-surface': 'cli',
      },
      body: JSON.stringify({
        model: PREMIUM_CHAT_MODEL,
        messages: [{ role: 'user', content: 'Review the interface polish for this release.' }],
        stream: true,
      }),
    });

    const result = await processRequest(request, auth({ surfaceClass: 'developer' }));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chatRequest.tools?.map((tool) => tool.function.name) ?? []).not.toContain(
      SKILL_TOOL_NAME,
    );
  });

  it('still forces the explicitly selected skill instead of the matched one', async () => {
    const result = await processRequest(
      chatRequestFor('skill-offer-4', 'Review the interface polish for this release.', {
        skill_name: 'sales-forecast',
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chatRequest.tool_choice).toEqual({
      type: 'function',
      function: { name: SKILL_TOOL_NAME },
    });
    expect(String(result.chatRequest.messages[0]?.content)).toContain(
      '<selected_skill>sales-forecast</selected_skill>',
    );
  });
});

describe('per-user skill install overrides', () => {
  it('hides an uninstalled skill from the implicit offer', async () => {
    mocks.scopedQuery.mockImplementation(async (sql: string) =>
      sql.includes('user_settings')
        ? [{ settings: { skills: { installs: { 'design-review': false } } } }]
        : [],
    );

    const result = await processRequest(
      chatRequestFor(
        'skill-offer-overrides-1',
        'Review the interface polish for this release.',
        TOOL_TURN,
      ),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const index = skillIndexOf(result.llmRequest.messages);
    expect(index).not.toContain('design-review');
    expect(index).toContain('- sales-forecast:');
  });

  it('refuses to load an uninstalled skill by explicit name with the standard not-found response', async () => {
    mocks.scopedQuery.mockImplementation(async (sql: string) =>
      sql.includes('user_settings')
        ? [{ settings: { skills: { installs: { 'design-review': false } } } }]
        : [],
    );

    const result = await processRequest(
      chatRequestFor('skill-offer-overrides-2', 'Review the interface polish for this release.', {
        skill_name: 'design-review',
      }),
      auth(),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(422);
    const body = (await result.response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('skill_not_found');
    expect(body.error.message).toBe('The selected skill is not available.');
  });

  it('keeps a plugin-owned skill loadable even when the entry is overridden false', async () => {
    const pluginSkill: Skill = {
      name: 'plugin-review',
      description: 'Plugin-provided review helper.',
      body: 'PLUGIN SKILL BODY',
      contentHash: `sha256:${'1'.repeat(64)}`,
      filePath: '/srv/private/skills/plugin-review/SKILL.md',
      source: 'managed-local',
      metadata: {},
      frontmatter: { plugin: 'demo-plugin' },
    };
    mocks.managedSkillCatalog.mockResolvedValue([...CATALOG, pluginSkill]);
    mocks.scopedQuery.mockImplementation(async (sql: string) =>
      sql.includes('user_settings')
        ? [{ settings: { skills: { installs: { 'plugin-review': false } } } }]
        : [],
    );

    const result = await processRequest(
      chatRequestFor('skill-offer-overrides-3', 'Use the plugin review helper.', {
        skill_name: 'plugin-review',
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
  });

  it('leaves a default-installed skill with no override entry unchanged', async () => {
    const result = await processRequest(
      chatRequestFor('skill-offer-overrides-4', 'Review the interface polish for this release.', {
        skill_name: 'design-review',
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
  });
});

describe('selected skill requirements', () => {
  it('refuses a selected skill whose declared tool the turn never offers', async () => {
    const result = await processRequest(
      chatRequestFor('skill-requirements-1', 'Draft the offer letter.', {
        skill_name: 'document-creation',
        office_creation: false,
      }),
      auth(),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(422);
    const body = await result.response.json();
    expect(body.error.code).toBe('skill_requirements_unmet');
    expect(body.error.param).toBe('skill_name');
    expect(body.error.message).toContain(OFFICE_TOOL_NAME);
  });

  it('allows the same skill once office creation is on', async () => {
    const result = await processRequest(
      chatRequestFor('skill-requirements-2', 'Draft the offer letter.', {
        skill_name: 'document-creation',
        office_creation: true,
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chatRequest.tools?.map((tool) => tool.function.name)).toContain(OFFICE_TOOL_NAME);
  });
});

describe('format skills load before the first call', () => {
  const formatCatalog = [
    ...CATALOG.filter((skill) => skill.name !== 'document-creation'),
    {
      ...catalogSkill('document-creation', 'Draft a formatted document.'),
      body: 'DOCX SKILL BODY',
      metadata: { formats: ['docx'], requires: { tools: [OFFICE_TOOL_NAME] } },
    },
    {
      ...catalogSkill('presentation-creation', 'Build a deck.'),
      body: 'PPTX SKILL BODY',
      metadata: { formats: ['pptx'], requires: { tools: [OFFICE_TOOL_NAME] } },
    },
  ];

  const systemText = (messages: readonly { role: string; content?: unknown }[]) =>
    messages
      .filter((message) => message.role === 'system')
      .map((message) => String(message.content))
      .join('\n');

  const officeTurn = (prompt: string, format?: string): ChatCompletionRequest =>
    ({
      model: PREMIUM_CHAT_MODEL,
      stream: true,
      office_creation: true,
      ...(format ? { office_format: format } : {}),
      messages: [{ role: 'user', content: prompt }],
    }) as ChatCompletionRequest;

  const offerContext = (prompt: string, preloadFormatSkill: boolean) => ({
    prompt,
    surface: 'web' as const,
    toolsCapable: true,
    preloadFormatSkill,
    loadCatalog: async () => formatCatalog,
  });

  it('leaves the deck skill to the model’s own skill call when the model chains tool calls', async () => {
    mocks.managedSkillCatalog.mockResolvedValue(formatCatalog);
    const result = await processRequest(
      chatRequestFor('format-skill-1', 'Make a 6-slide deck on our launch plan.', {
        office_creation: true,
        office_format: 'pptx',
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const system = systemText(result.llmRequest.messages);
    expect(system).toContain('- presentation-creation: Build a deck.');
    expect(system).not.toContain('PPTX SKILL BODY');
    expect(toolNames(result.llmRequest.tools)).toContain(SKILL_TOOL_NAME);
  });

  it('preloads the pptx body behind the index for a model that does not chain tool calls', async () => {
    const request = officeTurn('Make a 6-slide deck on our launch plan.', 'pptx');
    const offer = await applyImplicitManagedSkillOffer(
      request,
      offerContext('Make a 6-slide deck on our launch plan.', true),
    );

    expect(offer.preloaded).toEqual(['presentation-creation']);
    expect(request.messages[0]).toBe(offer.turnMessage);
    const body = String(offer.turnMessage?.content);
    expect(body).toContain('The presentation-creation skill is already loaded for this turn');
    expect(body).toContain('PPTX SKILL BODY');
    expect(body).not.toContain('DOCX SKILL BODY');
    expect(offer.indexText).toMatch(/^<skill_index>/);
    expect(offer.indexText).not.toContain('SKILL BODY');
  });

  it('reads the format from the prompt for the preload when the client did not set one', async () => {
    const request = officeTurn('Put the offer letter in a Word document.');
    const offer = await applyImplicitManagedSkillOffer(
      request,
      offerContext('Put the offer letter in a Word document.', true),
    );

    expect(offer.preloaded).toEqual(['document-creation']);
    expect(String(offer.turnMessage?.content)).toContain('DOCX SKILL BODY');
    expect(String(offer.turnMessage?.content)).not.toContain('PPTX SKILL BODY');
  });

  it('preloads nothing when the model chains tool calls, and the index is the same either way', async () => {
    const chaining = officeTurn('Make a 6-slide deck on our launch plan.', 'pptx');
    const preloading = officeTurn('Make a 6-slide deck on our launch plan.', 'pptx');
    const offer = await applyImplicitManagedSkillOffer(
      chaining,
      offerContext('Make a 6-slide deck on our launch plan.', false),
    );
    const preloadedOffer = await applyImplicitManagedSkillOffer(
      preloading,
      offerContext('Make a 6-slide deck on our launch plan.', true),
    );

    expect(offer.preloaded).toEqual([]);
    expect(offer.turnMessage).toBeNull();
    expect(JSON.stringify(chaining.messages)).not.toContain('SKILL BODY');
    expect(offer.indexText).toBe(preloadedOffer.indexText);
  });

  it('attaches the index and the skill tool only when the turn’s tools run the loop', () => {
    const officeTool = { type: 'function', function: { name: OFFICE_TOOL_NAME, parameters: {} } };
    const withTools: ProcessedRequest['llmRequest']['messages'] = [{ role: 'user', content: 'hi' }];
    const attached = attachSkillIndexToToolTurn(
      { indexText: '<skill_index>\n- a: A.\n</skill_index>' },
      withTools,
      [officeTool],
    );
    expect(toolNames(attached)).toEqual([OFFICE_TOOL_NAME, SKILL_TOOL_NAME]);
    expect(withTools[0]).toMatchObject({
      role: 'system',
      content: expect.stringMatching(/^<skill_index>/),
    });

    const plain: ProcessedRequest['llmRequest']['messages'] = [{ role: 'user', content: 'hi' }];
    expect(
      attachSkillIndexToToolTurn({ indexText: '<skill_index>' }, plain, undefined),
    ).toBeUndefined();
    expect(plain).toHaveLength(1);
    expect(skillIndexRidesOnTurn([{ type: 'web_search' }])).toBe(false);
    expect(skillIndexRidesOnTurn([officeTool])).toBe(true);
  });

  it.each([
    [{ tools: true, agentic: false }, true],
    [{ tools: true, agentic: true }, false],
    [{ tools: false, agentic: false }, false],
    [undefined, false],
  ])('preloads for capabilities %j: %s', (capabilities, expected) => {
    expect(modelNeedsPreloadedFormatSkill(capabilities)).toBe(expected);
  });

  it('loads no skill body on a turn that creates no file', async () => {
    mocks.managedSkillCatalog.mockResolvedValue(formatCatalog);
    const result = await processRequest(
      chatRequestFor('format-skill-3', 'Give me tips for presenting my slides.', {
        office_creation: false,
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(JSON.stringify(result.chatRequest.messages)).not.toContain('SKILL BODY');
  });
});

describe('a deck turn on a paid plan with the office template', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('offers the file tool, the sandbox, the page check, the skill tool and every document skill', async () => {
    vi.stubEnv('AGI_E2B_CHAT_TEMPLATE', 'office-template');
    vi.stubEnv('AGI_E2B_EXECUTION', '1');
    vi.stubEnv('E2B_API_KEY', 'e2b-test-key');
    const actual = await vi.importActual<ScanModule5>('@/lib/services/skill-catalog-service');
    mocks.managedSkillCatalog.mockImplementation(() => actual.getManagedSkillCatalog());

    const result = await processRequest(
      chatRequestFor(
        'office-sandbox-deck-1',
        'Make a five-slide PowerPoint deck introducing a neighborhood composting program.',
      ),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chatRequest.office_creation).toBe(true);
    expect(result.chatRequest.code_execution).toBe(true);
    expect(toolNames(result.llmRequest.tools)).toEqual(
      expect.arrayContaining([OFFICE_TOOL_NAME, 'execute_code', 'render_pages', SKILL_TOOL_NAME]),
    );
    const index = skillIndexOf(result.llmRequest.messages) ?? '';
    for (const name of [
      'document-creation',
      'presentation-creation',
      'spreadsheet-creation',
      'pdf-creation',
    ]) {
      expect(index).toContain(`- ${name}: `);
    }
  });

  it('does not force the file tool first when the person picked PowerPoint and the sandbox is on', async () => {
    vi.stubEnv('AGI_E2B_CHAT_TEMPLATE', 'office-template');
    vi.stubEnv('AGI_E2B_EXECUTION', '1');
    vi.stubEnv('E2B_API_KEY', 'e2b-test-key');

    const result = await processRequest(
      chatRequestFor('office-sandbox-deck-2', 'Make a deck about composting.', {
        office_creation: true,
        office_format: 'pptx',
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(toolNames(result.llmRequest.tools)).toContain('execute_code');
    expect(result.llmRequest.tool_choice).toBeUndefined();
    expect(JSON.stringify(result.llmRequest.messages)).toContain('Load the skill for .pptx files');
  });

  it('still forces the file tool on a deck turn when no sandbox can start', async () => {
    vi.stubEnv('AGI_E2B_CHAT_TEMPLATE', 'office-template');
    const result = await processRequest(
      chatRequestFor('office-sandbox-deck-3', 'Make a deck about composting.', {
        office_creation: true,
        office_format: 'pptx',
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(toolNames(result.llmRequest.tools)).not.toContain('execute_code');
    expect(result.llmRequest.tool_choice).toEqual({
      type: 'function',
      function: { name: OFFICE_TOOL_NAME },
    });
  });
});

describe('format skills by plan', () => {
  const OFFICE_SKILL_NAMES = [
    'document-creation',
    'presentation-creation',
    'spreadsheet-creation',
    'pdf-creation',
  ];
  const formatSkill = (name: string, formats: string[]): Skill => ({
    ...catalogSkill(name, `Make ${name}.`),
    metadata: { formats } as Skill['metadata'],
  });

  beforeEach(() => {
    mocks.managedSkillCatalog.mockResolvedValue([
      ...CATALOG.filter((skill) => skill.name !== 'document-creation'),
      formatSkill('document-creation', ['docx']),
      formatSkill('presentation-creation', ['pptx']),
      formatSkill('spreadsheet-creation', ['xlsx', 'csv']),
      formatSkill('pdf-creation', ['pdf']),
    ]);
  });

  it('offers the Office skills on a Free turn, as on a paid one (D-2026-12-07-04)', async () => {
    const result = await processRequest(
      chatRequestFor('skill-plan-free', 'Make a Word document with a 3-line poem.', {
        ...TOOL_TURN,
        model: FREE_CHAT_MODEL,
      }),
      auth({ subscription: { ...proSubscription, plan_tier: 'free' } }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const index = skillIndexOf(result.llmRequest.messages) ?? '';
    expect(index).toContain('- design-review: ');
    for (const name of OFFICE_SKILL_NAMES) expect(index).toContain(`- ${name}: `);
  });

  it.each(['free', 'premium'])(
    'gives a %s file turn the Office, PDF, text and Markdown formats',
    async (plan) => {
      const result = await processRequest(
        chatRequestFor(`file-formats-${plan}`, 'Save these notes as a file.', {
          ...(plan === 'free' ? { model: FREE_CHAT_MODEL } : {}),
          office_creation: true,
        }),
        auth({ subscription: { ...proSubscription, plan_tier: plan } }),
      );

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const officeTool = (result.llmRequest.tools ?? []).find(
        (tool) => (tool as { function?: { name?: string } }).function?.name === OFFICE_TOOL_NAME,
      ) as { function: { parameters: { properties: { format: { enum: string[] } } } } } | undefined;
      expect(officeTool?.function.parameters.properties.format.enum).toEqual([
        'docx',
        'pptx',
        'xlsx',
        'pdf',
        'csv',
        'txt',
        'md',
      ]);
    },
  );

  it('gives a Free Word turn the Office file tool and no plan refusal', async () => {
    const result = await processRequest(
      chatRequestFor('skill-plan-free-docx', 'Make a Word document with a 3-line poem.', {
        model: FREE_CHAT_MODEL,
        office_creation: true,
        office_format: 'docx',
      }),
      auth({ subscription: { ...proSubscription, plan_tier: 'free' } }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const officeTool = (result.llmRequest.tools ?? []).find(
      (tool) => (tool as { function?: { name?: string } }).function?.name === OFFICE_TOOL_NAME,
    ) as { function: { parameters: { properties: { format: { enum: string[] } } } } } | undefined;
    expect(officeTool?.function.parameters.properties.format.enum).toEqual(['docx']);
    expect(JSON.stringify(result.llmRequest.messages)).not.toContain('not on this plan');
  });

  it('offers the Office skills on a paid turn', async () => {
    const result = await processRequest(
      chatRequestFor('skill-plan-paid', 'Make a Word document with a 3-line poem.', TOOL_TURN),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const index = skillIndexOf(result.llmRequest.messages) ?? '';
    for (const name of OFFICE_SKILL_NAMES) expect(index).toContain(`- ${name}: `);
  });
});

describe('a picture request on a plan without image generation', () => {
  const PICTURE = 'Generate an image of a red bicycle leaning against a white wall.';
  const inMessages = (messages: unknown, line: string) =>
    JSON.stringify(messages).includes(JSON.stringify(line).slice(1, -1));
  const freeTurn = (key: string, headers: Record<string, string> = {}) =>
    processRequest(
      chatRequestFor(key, PICTURE, { model: FREE_CHAT_MODEL }, headers),
      auth({ subscription: { ...proSubscription, plan_tier: 'free' } }),
    );

  it('gives a web client, which can offer a plan, the line with Upgrade', async () => {
    const result = await freeTurn('image-free-web', {
      [CLIENT_CAPABILITIES_REQUEST_HEADER]: PLAN_UPGRADE_CAPABILITY,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(inMessages(result.llmRequest.messages, imageGenerationPlanLine(true))).toBe(true);
  });

  it.each([
    ['a store build that sells nothing', { 'x-agi-surface': 'mobile' }],
    ['a client that sends no capability', {}],
  ])('gives %s the line with no plan or upgrade', async (_label, headers) => {
    const result = await freeTurn(`image-free-neutral-${Object.keys(headers).length}`, headers);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(inMessages(result.llmRequest.messages, imageGenerationPlanLine(false))).toBe(true);
    expect(inMessages(result.llmRequest.messages, imageGenerationPlanLine(true))).toBe(false);
  });

  it('adds no plan notice to a paid turn', async () => {
    const result = await processRequest(chatRequestFor('image-paid', PICTURE), auth());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(inMessages(result.llmRequest.messages, imageGenerationPlanLine(true))).toBe(false);
    expect(inMessages(result.llmRequest.messages, imageGenerationPlanLine(false))).toBe(false);
  });
});

describe('directory skills on the implicit offer path', () => {
  it('keeps the network-backed directory lookup off a turn that selects no skill', async () => {
    await processRequest(
      chatRequestFor('skill-offer-network-1', 'Review the interface polish for this release.'),
      auth(),
    );

    expect(mocks.catalogParams).toHaveBeenCalledWith(
      expect.objectContaining({ includeNetworkBackedDirectorySkills: false }),
    );
  });

  it('keeps the full catalogue for an explicit selection', async () => {
    await processRequest(
      chatRequestFor('skill-offer-network-2', 'Review the interface polish.', {
        skill_name: 'design-review',
      }),
      auth(),
    );

    expect(mocks.catalogParams).toHaveBeenCalledWith(
      expect.not.objectContaining({ includeNetworkBackedDirectorySkills: false }),
    );
  });
});

describe('a deck asked for without naming a file format (E2E-14)', () => {
  const PRESENTATION = {
    ...catalogSkill('presentation-creation', 'Make slides, a deck, pitch or presentation.'),
    metadata: { requires: { tools: [OFFICE_TOOL_NAME] } },
  };
  // Any tool that runs the loop carries the skill index; reading a page is one.
  const LOOP_TURN = { web_fetch: true } as const;

  beforeEach(() => {
    mocks.managedSkillCatalog.mockResolvedValue([...CATALOG, PRESENTATION]);
  });

  it.each([
    ['deck-plain', 'Make a deck about our Q3 results.'],
    ['deck-pitch', 'Build a pitch deck for my bakery.'],
    ['deck-board', 'board update deck for Q3'],
    ['deck-slides', 'Turn these notes into slides: revenue up 12%, churn down 3%.'],
  ])('puts create_office_file on the turn, deferred (%s: %j)', async (key, prompt) => {
    const result = await processRequest(chatRequestFor(key, prompt, LOOP_TURN), auth());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chatRequest.office_creation).toBeUndefined();
    expect(toolNames(result.llmRequest.tools)).toEqual(
      expect.arrayContaining([OFFICE_TOOL_NAME, SKILL_TOOL_NAME]),
    );
    expect(skillIndexOf(result.llmRequest.messages)).toContain('- presentation-creation: ');
    expect(result.officeFileToolDeferred).toBe(true);
  });

  it('offers the tool outright when the prompt names .pptx', async () => {
    const result = await processRequest(
      chatRequestFor('deck-pptx', 'Make a pptx of the launch plan.', LOOP_TURN),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chatRequest.office_creation).toBe(true);
    expect(toolNames(result.llmRequest.tools)).toContain(OFFICE_TOOL_NAME);
    expect(result.officeFileToolDeferred).toBeUndefined();
  });

  it('adds nothing to a turn whose tools do not run the loop', async () => {
    const result = await processRequest(
      chatRequestFor('deck-no-loop', 'Make a deck about our Q3 results.'),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(toolNames(result.llmRequest.tools)).not.toContain(OFFICE_TOOL_NAME);
    expect(result.officeFileToolDeferred).toBeUndefined();
  });

  it('respects a caller that turned office files off', async () => {
    const result = await processRequest(
      chatRequestFor('deck-off', 'Make a deck about our Q3 results.', {
        ...LOOP_TURN,
        office_creation: false,
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(toolNames(result.llmRequest.tools)).not.toContain(OFFICE_TOOL_NAME);
  });

  it('lets a selected deck skill load without the person naming a format', async () => {
    const result = await processRequest(
      chatRequestFor('deck-selected', 'board update deck for Q3', {
        skill_name: 'presentation-creation',
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(toolNames(result.llmRequest.tools)).toContain(OFFICE_TOOL_NAME);
    expect(result.officeFileToolDeferred).toBe(true);
  });
});

describe('a text file too long to send whole on a real turn (E2E-65)', () => {
  type HydrateOptions = {
    inlineTextBudget?: unknown;
    onTextLeftToSandbox?: (filename: string) => void;
  };
  const optionsOf = () => mocks.hydrate.mock.calls[0]?.[5] as HydrateOptions | undefined;

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('cuts no file on Free, where no sandbox can read the rest', async () => {
    const result = await processRequest(
      chatRequestFor('long-file-free', 'Which route had the most late runs?', {
        model: FREE_CHAT_MODEL,
      }),
      auth({ subscription: { ...proSubscription, plan_tier: 'free' } }),
    );

    expect(mocks.hydrate).toHaveBeenCalled();
    expect(optionsOf()?.inlineTextBudget).toBeUndefined();
    if (result.ok) expect(result.chatRequest.code_execution).toBeUndefined();
  });

  it('lets code read a cut file on a paid turn, or says the file was partly read', async () => {
    vi.stubEnv('AGI_E2B_EXECUTION', '1');
    vi.stubEnv('E2B_API_KEY', 'e2b-test-key');
    mocks.hydrate.mockImplementation(
      async (
        _messages: unknown,
        _userId: unknown,
        _onTruncated: unknown,
        _max: unknown,
        _org: unknown,
        options: HydrateOptions,
      ) => {
        options.onTextLeftToSandbox?.('Pasted text.txt');
        return [];
      },
    );

    const result = await processRequest(
      chatRequestFor('long-file-paid', 'Which route had the most late runs?'),
      auth(),
    );

    expect(optionsOf()?.inlineTextBudget).toBeDefined();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chatRequest.code_execution).toBe(true);
    const executeOffered = toolNames(result.llmRequest.tools).includes('execute_code');
    expect(result.truncatedAttachments?.includes('Pasted text.txt')).toBe(!executeOffered);
  });
});
