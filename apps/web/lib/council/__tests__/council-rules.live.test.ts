// @vitest-environment node
import { randomUUID } from 'node:crypto';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { describe, expect, it, vi } from 'vitest';

import {
  act,
  begin,
  calls,
  connectionString,
  councilWith,
  person,
  quiet,
  read,
  RESEARCH_PLAN,
  roleOf,
  service,
  spendElsewhere,
  stage as world,
  useLiveCouncil,
  work,
  type ProviderCall,
} from './live-council';

/**
 * A council asked in a chat follows what every other reply of that chat follows:
 * what the person set, what the chat is about, and what may read or pay for it.
 */

type PolicyGateModule = typeof import('@/lib/services/organization-policy-gate');
const workspace = vi.hoisted(() => ({ most: null as string | null }));
vi.mock('@/lib/services/organization-policy-gate', async (importOriginal) => {
  const actual = await importOriginal<PolicyGateModule>();
  return {
    ...actual,
    resolveEffectiveWorkspaceControls: async (
      ...args: Parameters<PolicyGateModule['resolveEffectiveWorkspaceControls']>
    ) =>
      workspace.most
        ? { controls: { maxReasoningEffort: workspace.most } }
        : actual.resolveEffectiveWorkspaceControls(...args),
  };
});

const failing = { message: 'bad request', code: '400', retryable: false };

type Who = { userId: string; db: DatabaseAdapter };

async function chat(
  who: Who,
  fields: Record<string, string | null> = {},
): Promise<{ conversationId: string }> {
  const conversationId = randomUUID();
  const names = Object.keys(fields);
  await service.execute(
    `insert into public.web_conversations (id, user_id, title${names.map((name) => `, ${name}`).join('')})
     values ($1, $2, 'Test'${names.map((_, index) => `, $${index + 3}`).join('')})`,
    [conversationId, who.userId, ...names.map((name) => fields[name])],
  );
  return { conversationId };
}

async function project(who: Who, fields: Record<string, unknown> = {}): Promise<string> {
  const names = Object.keys(fields);
  const [row] = await service.query<{ id: string }>(
    `insert into public.user_projects (user_id, name${names.map((name) => `, ${name}`).join('')})
     values ($1, 'Move'${names.map((_, index) => `, $${index + 2}`).join('')}) returning id`,
    [who.userId, ...names.map((name) => fields[name])],
  );
  return row!.id;
}

const setting = (who: Who, settings: unknown) =>
  service.execute(
    `insert into public.user_settings (user_id, settings) values ($1, $2::jsonb)
     on conflict (user_id) do update set settings = excluded.settings`,
    [who.userId, JSON.stringify(settings)],
  );

async function prepared(who: Who, over: Record<string, unknown> = {}) {
  const { prepareCouncil } = await import('../prepare');
  return prepareCouncil({
    db: who.db,
    userId: who.userId,
    organizationId: null,
    planTier: 'premium',
    config: null,
    conversationId: null,
    sharedTokens: 2_000,
    ...over,
  });
}

const cap = async (
  name: 'getPlanFlagshipWeeklyUsageCapMicrousd' | 'getPlanWeeklyUsageCapMicrousd',
) => {
  const policy = await import('@/lib/server/managed-usage-policy');
  return Number(policy[name]('premium' as never));
};

/** Bought credits, switched on. */
async function giveCredits(who: Who, microusd: number): Promise<void> {
  await service.execute(
    `update public.subscriptions set overage_enabled = true where user_id = $1`,
    [who.userId],
  );
  await service.execute(
    `update public.token_credits
        set top_up_allocated_microusd = $2::bigint, top_up_allocated_cents = $2::bigint / 10000,
            credits_allocated_microusd = credits_allocated_microusd + $2::bigint,
            credits_allocated_cents = credits_allocated_cents + $2::bigint / 10000
      where user_id = $1`,
    [who.userId, microusd],
  );
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain.
describe.skipIf(!connectionString)('a council in a chat with rules of its own', () => {
  useLiveCouncil();

  it('follows what the person set for their account, the project and the chat, in that order', async () => {
    const who = await person();
    await setting(who, { general: { instructions: 'ACCOUNT RULE: answer in British English.' } });
    const projectId = await project(who, { instructions: 'PROJECT RULE: no VAT.' });
    const { conversationId } = await chat(who, {
      project_id: projectId,
      instructions: 'CHAT RULE: be brief.',
    });
    const { state } = await begin(who, undefined, { conversationId });
    const at = ['PROJECT RULE', 'ACCOUNT RULE', 'CHAT RULE'].map((rule) =>
      state.instructionsText.indexOf(rule),
    );
    expect(at.every((index) => index >= 0)).toBe(true);
    expect([...at].sort((left, right) => left - right)).toEqual(at);
    await work();
    for (const call of calls()) expect(call.text).toContain('ACCOUNT RULE');
  }, 60_000);

  it('knows what a chat goes on from', async () => {
    const who = await person();
    const { conversationId } = await chat(who, {
      continuation_summary: 'The two offers are 40 and 55 thousand.',
    });
    await begin(who, undefined, { conversationId });
    await work();
    expect(calls().length).toBeGreaterThan(0);
    for (const call of calls()) expect(call.text).toContain('The two offers are 40 and 55');
  }, 60_000);

  it('is refused before it costs anything when its project cannot be read', async () => {
    const who = await person();
    const projectId = await project(who, { is_archived: true });
    const { conversationId } = await chat(who, { project_id: projectId });
    await expect(begin(who, undefined, { conversationId })).rejects.toThrow('archived, deleted');
    expect(world.started).toHaveLength(0);
  }, 60_000);

  it('is staffed only with models that a chat with connected account data may use', async () => {
    const who = await person();
    const { conversationId } = await chat(who, {
      google_user_data_at: new Date().toISOString(),
    });
    world.answer = (call: ProviderCall) =>
      roleOf(call) === 'plan' ? { text: RESEARCH_PLAN } : quiet(call);
    const { key } = await begin(who, undefined, { conversationId });
    await work();
    const after = await read(who, key);
    // The one the architect added included.
    expect(after.agents.some((agent) => agent.function === 'specialist')).toBe(true);
    expect(after.tasks.filter((task) => task.status === 'failed')).toEqual([]);
    expect(after.outcome).toBe('completed');

    const { readCouncilModels } = await import('../resources');
    const at = (id: string | null) =>
      readCouncilModels({
        db: who.db,
        userId: who.userId,
        organizationId: null,
        conversationId: id,
        planTier: 'max',
      });
    const [here, anywhere] = await Promise.all([at(conversationId), at(null)]);
    const lost = anywhere.models.find((model) => !here.models.some(({ id }) => id === model.id));
    expect(here.refusal(lost!.id).message).toContain('do not train on it');
  }, 60_000);

  it('searches nothing in Lockdown mode, and says so before and after', async () => {
    const who = await person();
    await setting(who, { lockdown: { enabled: true } });
    const config = await councilWith(who, {
      id: 'researcher',
      function: 'specialist',
      role: 'researcher',
    });
    expect((await prepared(who, { config, planTier: 'max' })).estimate.shortfall).toContain(
      'Lockdown mode is on',
    );
    world.answer = (call: ProviderCall) =>
      roleOf(call) === 'plan' ? { text: RESEARCH_PLAN } : quiet(call);
    const { key } = await begin(who, config);
    await work();
    for (const call of calls()) expect(call.request.tools ?? []).toEqual([]);
    expect(world.opened).toEqual([]);
    const after = await read(who, key);
    expect(after.config).toMatchObject({ webResearch: false, codeExecution: false });
    expect(after.limitations.map((entry) => entry.text).join()).toContain('Lockdown mode');
  }, 60_000);

  it('takes tools away from a run nobody watches when Lockdown mode is on', async () => {
    const who = await person();
    const { buildScheduledToolPlan, unattendedKillSwitchSubject } =
      await import('@/lib/services/scheduled-agent-executor');
    const { readCouncilModels } = await import('../resources');
    const { models } = await readCouncilModels({
      db: who.db,
      userId: who.userId,
      organizationId: null,
      conversationId: null,
      planTier: 'max',
    });
    const model = models.find((entry) => entry.maker === 'deepseek' && entry.tools)!;
    const plan = () =>
      buildScheduledToolPlan({
        db: who.db,
        userId: who.userId,
        organizationId: null,
        planTier: 'max',
        provider: 'deepseek',
        model: model.id,
        webAllowed: true,
        connectors: [],
        killSwitchSubject: unattendedKillSwitchSubject({
          userId: who.userId,
          organizationId: null,
          plan: 'max',
        }),
      });
    expect((await plan()).tools.length).toBeGreaterThan(0);
    await setting(who, { lockdown: { enabled: true } });
    expect((await plan()).tools).toEqual([]);
  }, 60_000);

  it('thinks no harder than the workspace allows by now, also when it goes on', async () => {
    const who = await person();
    const effort = () => calls().findLast((call) => roleOf(call) === 'decide')?.request.effort;
    await begin(who);
    await work();
    expect(effort()).toBe('high');
    const { key } = await begin(who);
    world.answer = (call: ProviderCall) => {
      if (roleOf(call) === 'respond') workspace.most = 'low';
      return roleOf(call) === 'review' ? { error: failing } : quiet(call);
    };
    await work(1);
    expect(effort()).toBe('low');
    const nextId = await act(who.db, key, { action: 'continue' });
    expect((await read(who, { ...key, runId: nextId })).maxEffort).toBe('low');
    workspace.most = null;
  }, 60_000);

  describe('once the share for proprietary models is spent', () => {
    const proprietary = async (ids: ReadonlyArray<string | null>) => {
      const { isFlagshipModel } = await import('@agiworkforce/types');
      return ids.filter((id) => id !== null && isFlagshipModel(id));
    };

    it.each([
      ['with usage credits off', null],
      ['with usage credits on and none left', 0],
      ['with a few credits left', 20_000],
    ] as const)(
      'names nobody who would need it, %s',
      async (_name, credits) => {
        const who = await person('premium');
        await spendElsewhere(who.userId, await cap('getPlanFlagshipWeeklyUsageCapMicrousd'), 48);
        if (credits !== null) await giveCredits(who, credits);
        const { seats, payer, estimate } = await prepared(who);
        expect(await proprietary(seats.map((seat) => seat.model))).toEqual([]);
        // Open models are paid for by the plan, whatever credits there are.
        expect(payer.funding).toBe('plan');
        expect(estimate.typical?.credits ?? null).toBeNull();
        expect(estimate.shortfall).toBeNull();
      },
      60_000,
    );

    it('adds nobody who would need it either', async () => {
      const who = await person('premium');
      // Two days ago, so the five hours are free.
      await spendElsewhere(who.userId, await cap('getPlanFlagshipWeeklyUsageCapMicrousd'), 48);
      world.answer = (call: ProviderCall) =>
        roleOf(call) === 'plan' ? { text: RESEARCH_PLAN } : quiet(call);
      const { key } = await begin(who, undefined, { planTier: 'premium' });
      await work();
      const after = await read(who, key);
      expect(after.agents.some((agent) => agent.function === 'specialist')).toBe(true);
      expect(await proprietary(after.agents.map((agent) => agent.model))).toEqual([]);
      expect(after.outcome).toBe('completed');
    }, 60_000);
  });

  describe('what it says about paying', () => {
    it('promises no credits there are too few of', async () => {
      const who = await person('premium');
      await spendElsewhere(
        who.userId,
        Math.round((await cap('getPlanWeeklyUsageCapMicrousd')) * 0.49),
      );
      await giveCredits(who, 20_000);
      const { estimate, payer } = await prepared(who);
      expect(payer.funding).toBe('plan');
      expect(estimate.shortfall ?? '').not.toContain('paid with your usage credits');
      expect(estimate.shortfall).toContain('may have to wait');
    }, 60_000);

    it('says when the month is nearly used up although the week is not', async () => {
      const who = await person('premium');
      const { getPlanUsageBudgetMicrousd } = await import('@/lib/server/managed-usage-policy');
      const month = getPlanUsageBudgetMicrousd('premium' as never);
      await service.execute(
        `update public.token_credits
            set credits_used_microusd = $2::bigint, credits_used_cents = $2::bigint / 10000 where user_id = $1`,
        [who.userId, Math.round(month * 0.998)],
      );
      expect((await prepared(who)).estimate.shortfall).toContain('your plan until it renews');
    }, 60_000);

    it('asks for a new look when what is sent outgrew the limit that was shown', async () => {
      const who = await person('premium');
      const { limitMicrousd: _limit, estimate } = await prepared(who);
      const { problem } = await prepared(who, {
        limit: estimate.minimumLimit,
        sharedTokens: 90_000,
      });
      expect(problem?.code).toBe('council_limit_outdated');
    }, 60_000);
  });
});
