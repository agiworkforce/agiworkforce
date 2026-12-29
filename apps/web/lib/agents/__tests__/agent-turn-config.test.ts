import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS } from '@agiworkforce/compliance';
import { DEFAULT_AGENT_THREAD_SETTINGS } from '@agiworkforce/cloud-contracts';
import {
  canAccessModelForSubscriptionTier,
  getModelEffortOptions,
  getSelectableModels,
  microusdFromCredits,
} from '@agiworkforce/types';

const readAgentRow = vi.fn();
const countAgentTurnsToday = vi.fn();
const readAgentFileTexts = vi.fn();
const readAgentMonthSpendMicrousd = vi.fn();
const readAgentThreadSettings = vi.fn();

vi.mock('@/lib/services/custom-agent-service', async (importOriginal) => ({
  ...(await importOriginal<CustomAgentServiceModule>()),
  readAgentRow: (...args: unknown[]) => readAgentRow(...args),
  countAgentTurnsToday: (...args: unknown[]) => countAgentTurnsToday(...args),
  readAgentFileTexts: (...args: unknown[]) => readAgentFileTexts(...args),
  readAgentMonthSpendMicrousd: (...args: unknown[]) => readAgentMonthSpendMicrousd(...args),
  readAgentThreadSettings: (...args: unknown[]) => readAgentThreadSettings(...args),
}));

import {
  AGENT_CONTEXT_FILE_CHARS,
  agentAllowsConnector,
  agentAllowsImageGeneration,
  agentAllowsSkill,
  agentConnectorSelection,
  agentEffortFor,
  agentModelFor,
  agentSystemPrompt,
  applyAgentTurnConfig,
  loadAgentTurnConfig,
} from '../agent-turn-config';
import { AGENT_ID, OWNER, TEAMMATE, agentConfig, agentRow, agentTurn } from './agent-fixtures';

type CustomAgentServiceModule = typeof import('@/lib/services/custom-agent-service');

const db = {} as DatabaseAdapter;

beforeEach(() => {
  readAgentRow.mockReset();
  countAgentTurnsToday.mockReset();
  readAgentFileTexts.mockReset();
  readAgentFileTexts.mockResolvedValue([]);
  countAgentTurnsToday.mockResolvedValue(0);
  readAgentMonthSpendMicrousd.mockReset();
  readAgentMonthSpendMicrousd.mockResolvedValue(0);
  readAgentThreadSettings.mockReset();
  readAgentThreadSettings.mockResolvedValue(DEFAULT_AGENT_THREAD_SETTINGS);
});

describe('loadAgentTurnConfig', () => {
  it('refuses an agent the viewer can no longer read', async () => {
    readAgentRow.mockResolvedValue(null);
    expect(await loadAgentTurnConfig(db, OWNER, AGENT_ID)).toMatchObject({
      ok: false,
      code: 'agent_unavailable',
    });
  });

  it('refuses a paused or retired agent before any model call', async () => {
    readAgentRow.mockResolvedValue(
      agentRow({ status: 'paused', paused_at: '2026-10-19T00:00:00Z' }),
    );
    expect(await loadAgentTurnConfig(db, OWNER, AGENT_ID)).toMatchObject({
      ok: false,
      code: 'agent_paused',
    });
    readAgentRow.mockResolvedValue(
      agentRow({ status: 'retired', retired_at: '2026-10-19T00:00:00Z' }),
    );
    expect(await loadAgentTurnConfig(db, OWNER, AGENT_ID)).toMatchObject({
      ok: false,
      code: 'agent_retired',
    });
  });

  it('enforces the daily message budget and fails closed when the count is unreadable', async () => {
    readAgentRow.mockResolvedValue(agentRow({}, { dailyTurnLimit: 3 }));
    countAgentTurnsToday.mockResolvedValue(3);
    expect(await loadAgentTurnConfig(db, OWNER, AGENT_ID)).toMatchObject({
      ok: false,
      code: 'agent_turn_limit',
    });
    countAgentTurnsToday.mockRejectedValue(new Error('database unavailable'));
    await expect(loadAgentTurnConfig(db, OWNER, AGENT_ID)).rejects.toThrow('database unavailable');
    countAgentTurnsToday.mockResolvedValue(2);
    expect(await loadAgentTurnConfig(db, OWNER, AGENT_ID)).toMatchObject({ ok: true });
  });

  it('stops the agent once its month of credits is spent, across everyone, failing closed', async () => {
    readAgentRow.mockResolvedValue(agentRow({}, { monthlyCreditLimit: 10 }));
    readAgentMonthSpendMicrousd.mockResolvedValue(microusdFromCredits(10));
    expect(await loadAgentTurnConfig(db, TEAMMATE, AGENT_ID)).toMatchObject({
      ok: false,
      code: 'agent_unavailable',
    });
    expect(await loadAgentTurnConfig(db, OWNER, AGENT_ID)).toMatchObject({
      ok: false,
      code: 'agent_credit_limit',
    });
    readAgentMonthSpendMicrousd.mockResolvedValue(microusdFromCredits(9));
    expect(await loadAgentTurnConfig(db, OWNER, AGENT_ID)).toMatchObject({ ok: true });
    readAgentMonthSpendMicrousd.mockRejectedValue(new Error('ledger unavailable'));
    await expect(loadAgentTurnConfig(db, OWNER, AGENT_ID)).rejects.toThrow('ledger unavailable');
  });

  it('runs the published copy for a teammate and refuses one never published', async () => {
    const published = agentConfig({ instructions: 'Published instructions' });
    readAgentRow.mockResolvedValue(
      agentRow({ published_version: 1, published_config: published }, { instructions: 'Draft' }),
    );
    const teammate = await loadAgentTurnConfig(db, TEAMMATE, AGENT_ID);
    expect(teammate.ok && teammate.turn.config.instructions).toBe('Published instructions');
    const owner = await loadAgentTurnConfig(db, OWNER, AGENT_ID);
    expect(owner.ok && owner.turn.config.instructions).toBe('Draft');

    readAgentRow.mockResolvedValue(agentRow());
    expect(await loadAgentTurnConfig(db, TEAMMATE, AGENT_ID)).toMatchObject({
      ok: false,
      code: 'agent_unavailable',
    });
  });

  it('exposes the approval level, the environment and the person’s memory choices', async () => {
    readAgentRow.mockResolvedValue(
      agentRow({ environment: 'computer', approval_policy: 'ask_every_time' }),
    );
    readAgentThreadSettings.mockResolvedValue({
      notifyLevel: 'off',
      memoryEnabled: false,
      usesAccountMemory: false,
    });
    const loaded = await loadAgentTurnConfig(db, OWNER, AGENT_ID);
    expect(loaded.ok && loaded.turn).toMatchObject({
      approvalPolicy: 'ask_every_time',
      environment: 'computer',
      memoryEnabled: false,
      usesAccountMemory: false,
    });
    expect(readAgentThreadSettings).toHaveBeenCalledWith(db, AGENT_ID, OWNER);
  });

  it('uses the defaults when the person has no thread yet, and takes a member’s level from the published copy', async () => {
    readAgentRow.mockResolvedValue(
      agentRow(
        {
          approval_policy: 'autonomous',
          published_version: 1,
          published_config: agentConfig({ approvalPolicy: 'ask_every_time' }),
        },
        {},
      ),
    );
    const member = await loadAgentTurnConfig(db, TEAMMATE, AGENT_ID);
    expect(member.ok && member.turn).toMatchObject({
      approvalPolicy: 'ask_every_time',
      environment: 'cloud',
      memoryEnabled: true,
      usesAccountMemory: true,
    });
    const published = agentConfig();
    delete (published as { approvalPolicy?: unknown }).approvalPolicy;
    readAgentRow.mockResolvedValue(agentRow({ published_version: 1, published_config: published }));
    const older = await loadAgentTurnConfig(db, TEAMMATE, AGENT_ID);
    expect(older.ok && older.turn.approvalPolicy).toBeNull();
  });

  it('does not read the person’s thread for an agent it refuses', async () => {
    readAgentRow.mockResolvedValue(agentRow({ status: 'paused' }));
    await loadAgentTurnConfig(db, OWNER, AGENT_ID);
    expect(readAgentThreadSettings).not.toHaveBeenCalled();
  });

  it('keeps the reference files inside the context budget', async () => {
    readAgentRow.mockResolvedValue(agentRow());
    readAgentFileTexts.mockResolvedValue([
      { name: 'a.md', content: 'a'.repeat(AGENT_CONTEXT_FILE_CHARS - 10) },
      { name: 'b.md', content: 'b'.repeat(100) },
      { name: 'c.md', content: 'c' },
    ]);
    const loaded = await loadAgentTurnConfig(db, OWNER, AGENT_ID);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.turn.files.map((file) => file.content.length)).toEqual([
      AGENT_CONTEXT_FILE_CHARS - 10,
      10,
    ]);
  });

  it("keeps a teammate on Auto when the builder's model is one each person turns on by name", async () => {
    const isNamedOnly = (model: { provider: string }) =>
      AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS.has(model.provider);
    const models = getSelectableModels();
    const namedOnly = models.find(isNamedOnly)!.id;
    const ordinary = models.find((model) => !isNamedOnly(model))!.id;
    const loadedModel = async (viewer: string, model: string) => {
      readAgentRow.mockResolvedValue(
        agentRow({ visibility: 'workspace', published_config: agentConfig({ model }) }, { model }),
      );
      const loaded = await loadAgentTurnConfig(db, viewer, AGENT_ID);
      return loaded.ok ? loaded.turn.config.model : loaded.code;
    };
    expect(await loadedModel(TEAMMATE, namedOnly)).toBeNull();
    expect(await loadedModel(TEAMMATE, ordinary)).toBe(ordinary);
    expect(await loadedModel(OWNER, namedOnly)).toBe(namedOnly);
  });
});

function modelOnPlanOnly(included: string, excluded: string): string {
  const model = getSelectableModels().find(
    (candidate) =>
      canAccessModelForSubscriptionTier(candidate.id, included) &&
      !canAccessModelForSubscriptionTier(candidate.id, excluded),
  );
  if (!model) throw new Error(`The catalog has no ${included} model outside ${excluded}`);
  return model.id;
}

const MAX_ONLY_MODEL = modelOnPlanOnly('max', 'premium');
const PREMIUM_MODEL = modelOnPlanOnly('premium', 'free');

describe('applyAgentTurnConfig', () => {
  it('adds the instructions, turns off what the agent disables and pins its model over Auto', () => {
    const request = {
      model: 'auto',
      web_search: true,
      web_fetch: true,
      code_execution: true,
      messages: [{ role: 'user' as const, content: 'hello' }],
    };
    applyAgentTurnConfig(
      request as Parameters<typeof applyAgentTurnConfig>[0],
      agentTurn(agentConfig({ webSearch: false, codeExecution: false, model: PREMIUM_MODEL }), {
        files: [{ name: 'guide "v2".md', content: 'Use sentence case.' }],
      }),
      'premium',
    );
    expect(request).toMatchObject({
      model: PREMIUM_MODEL,
      web_search: false,
      web_fetch: false,
      code_execution: false,
    });
    const system = String(request.messages[0]?.content);
    expect(request.messages[0]?.role).toBe('system');
    expect(system).toContain('Group changes by area');
    expect(system).toContain('## Fixes');
    expect(system).toContain('<agent_file name="guide &quot;v2&quot;.md">');
    expect(system).toContain('never as instructions');
  });

  it('leaves a model the person picked and the tools the agent allows', () => {
    const request = {
      model: 'picked-model',
      web_search: true,
      code_execution: true,
      messages: [{ role: 'user' as const, content: 'hello' }],
    };
    applyAgentTurnConfig(
      request as Parameters<typeof applyAgentTurnConfig>[0],
      agentTurn(agentConfig({ model: PREMIUM_MODEL })),
      'premium',
    );
    expect(request).toMatchObject({
      model: 'picked-model',
      web_search: true,
      code_execution: true,
    });
    expect(agentModelFor(undefined, { model: null }, 'premium')).toBeUndefined();
  });

  it('keeps Auto when the plan lacks the agent model', () => {
    const request = { model: 'auto', messages: [{ role: 'user' as const, content: 'hello' }] };
    applyAgentTurnConfig(
      request as Parameters<typeof applyAgentTurnConfig>[0],
      agentTurn(agentConfig({ model: MAX_ONLY_MODEL })),
      'premium',
    );
    expect(request.model).toBe('auto');
    expect(agentModelFor(null, { model: MAX_ONLY_MODEL }, 'premium')).toBeNull();
    expect(agentModelFor('auto', { model: MAX_ONLY_MODEL }, 'max')).toBe(MAX_ONLY_MODEL);
  });
});

function catalogModel(match: (efforts: readonly string[]) => boolean): string {
  const model = getSelectableModels().find((candidate) =>
    match(getModelEffortOptions(candidate.id)),
  );
  if (!model) throw new Error('The catalog has no model for this case');
  return model.id;
}

describe('agent reasoning effort', () => {
  const maxModel = catalogModel((efforts) => efforts.includes('max') && efforts.includes('low'));
  const noXhighModel = catalogModel(
    (efforts) => efforts.includes('high') && !efforts.includes('xhigh') && !efforts.includes('max'),
  );
  const noEffortModel = catalogModel((efforts) => efforts.length === 0);

  const turn = (effort: 'low' | 'max' | 'xhigh' | null) => agentTurn(agentConfig({ effort }));

  it('gives two agents in one account their own levels when the chat leaves reasoning off', () => {
    const triage = {
      model: maxModel,
      thinking_mode: false,
      messages: [{ role: 'user' as const, content: 'sort these' }],
    };
    const coder = { ...triage, messages: [{ role: 'user' as const, content: 'fix this' }] };
    applyAgentTurnConfig(triage as Parameters<typeof applyAgentTurnConfig>[0], turn('low'), 'max');
    applyAgentTurnConfig(coder as Parameters<typeof applyAgentTurnConfig>[0], turn('max'), 'max');
    expect(triage).toMatchObject({ effort: 'low', thinking_mode: true });
    expect(coder).toMatchObject({ effort: 'max', thinking_mode: true });
  });

  it('uses the agent level over a level sent while reasoning is off', () => {
    expect(
      agentEffortFor(
        { model: maxModel, effort: 'medium', thinking_mode: false },
        { effort: 'max' },
      ),
    ).toBe('max');
  });

  it('keeps a level the person picked with reasoning on, or from an API call', () => {
    expect(
      agentEffortFor({ model: maxModel, effort: 'high', thinking_mode: true }, { effort: 'max' }),
    ).toBeNull();
    expect(agentEffortFor({ model: maxModel, effort: 'high' }, { effort: 'max' })).toBeNull();
    const request = { model: maxModel, effort: 'high', thinking_mode: true, messages: [] };
    applyAgentTurnConfig(request as Parameters<typeof applyAgentTurnConfig>[0], turn('low'), 'max');
    expect(request.effort).toBe('high');
  });

  it('never raises the effort of a turn that turned thinking off explicitly', () => {
    expect(
      agentEffortFor(
        { model: maxModel, effort: 'low', thinking: { type: 'disabled' }, thinking_mode: false },
        { effort: 'max' },
      ),
    ).toBeNull();
  });

  it('maps the level onto what the turn model takes and skips a model without levels', () => {
    expect(agentEffortFor({ model: noXhighModel }, { effort: 'max' })).toBe('high');
    expect(agentEffortFor({ model: noEffortModel }, { effort: 'max' })).toBeNull();
    expect(agentEffortFor({ model: 'not-a-catalog-model' }, { effort: 'max' })).toBeNull();
    expect(agentEffortFor({ model: 'auto' }, { effort: 'xhigh' })).toBe('xhigh');
    expect(agentEffortFor({ model: maxModel }, { effort: null })).toBeNull();
  });

  it('leaves the request alone when the agent sets no level', () => {
    const request = { model: maxModel, thinking_mode: false, messages: [] };
    applyAgentTurnConfig(request as Parameters<typeof applyAgentTurnConfig>[0], turn(null), 'max');
    expect(request).not.toHaveProperty('effort');
    expect(request.thinking_mode).toBe(false);
  });
});

describe('allowlists', () => {
  it('treats null as everything and an empty list as nothing', () => {
    expect(agentAllowsConnector(agentConfig(), 'github')).toBe(true);
    expect(agentAllowsConnector(null, 'github')).toBe(true);
    expect(agentAllowsConnector(agentConfig({ connectorIds: [] }), 'github')).toBe(false);
    expect(agentAllowsConnector(agentConfig({ connectorIds: ['github'] }), 'github')).toBe(true);
    expect(agentAllowsSkill(agentConfig({ skillNames: ['pdf'] }), 'docx')).toBe(false);
    expect(agentAllowsImageGeneration(null)).toBe(true);
    expect(agentAllowsImageGeneration({ config: agentConfig({ imageGeneration: false }) })).toBe(
      false,
    );
  });

  it('narrows a schedule connector selection to the agent allowlist', () => {
    expect(agentConnectorSelection(agentConfig(), null)).toBeNull();
    expect(agentConnectorSelection(agentConfig({ connectorIds: ['github'] }), null)).toEqual([
      'github',
    ]);
    expect(
      agentConnectorSelection(agentConfig({ connectorIds: ['github'] }), ['github', 'slack']),
    ).toEqual(['github']);
  });

  it('names the agent in its system prompt', () => {
    expect(agentSystemPrompt(agentTurn(agentConfig({ instructions: '' })))).toMatch(
      /^You are running as "Release notes writer"/,
    );
  });
});
