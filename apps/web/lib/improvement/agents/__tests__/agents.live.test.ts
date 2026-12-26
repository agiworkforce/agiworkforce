// @vitest-environment node
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { claimTask, heartbeatTask, queueTask, recordTaskStep } from '../../tasks';
import { ENGINEER, engineForEachTest, seedIssue } from '../../tasks/__tests__/engine-fixtures';
import { engineDatabaseUrl } from '../../tasks/__tests__/private-database';
import { IMPROVEMENT_AGENT_KEYS, listAgents, readAgentPolicy, updateAgent } from '../index';

vi.mock('server-only', () => ({}));

const sourceUrl = engineDatabaseUrl();
let db: DatabaseAdapter;

type Change = Parameters<typeof updateAgent>[1]['change'];
const change = (key: string, body: Change) =>
  db.transaction((tx) => updateAgent(tx, { key, change: body, actorUserId: 'user_ceo' }));
const view = async (key: string) => (await listAgents(db)).find((agent) => agent.key === key)!;

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets; the version race and the spend sums are PostgreSQL's to get right.
describe.skipIf(!sourceUrl)('the AI employees on PostgreSQL', { timeout: 60_000 }, () => {
  const engine = engineForEachTest(sourceUrl);
  beforeEach(() => {
    db = engine.db;
    vi.stubEnv('SUPPORT_AGENT_ENABLED', '');
  });

  it('lists every employee from its definition before anything is stored', async () => {
    const agents = await listAgents(db);
    expect(agents.map((agent) => agent.key)).toEqual([...IMPROVEMENT_AGENT_KEYS]);
    for (const agent of agents) {
      expect(agent.version).toBe(0);
      expect(agent.modelTiers).toContain(agent.modelTier);
      expect(agent.limits.length).toBeGreaterThan(0);
    }
  });

  it('lets one of two people make the first change', async () => {
    const answers = await Promise.allSettled([
      change('software_engineer', { expectedVersion: 0, instructions: 'Keep it small.' }),
      change('software_engineer', { expectedVersion: 0, enabled: false }),
    ]);
    expect(answers.filter((answer) => answer.status === 'fulfilled')).toHaveLength(1);
    const refused = answers.find((answer) => answer.status === 'rejected');
    expect(refused).toMatchObject({ reason: { name: 'StaleAgentVersionError' } });
    await expect(
      change('software_engineer', { expectedVersion: 0, enabled: true }),
    ).rejects.toMatchObject({ currentVersion: 1 });
  });

  it('changes only what was asked', async () => {
    await change('issue_investigator', { expectedVersion: 0, modelTier: 'frontier' });
    const updated = await change('issue_investigator', {
      expectedVersion: 1,
      dailyBudgetMicrousd: 7_000_000,
    });
    expect(updated).toMatchObject({ version: 2, modelTier: 'frontier', enabled: true });
    expect(await readAgentPolicy(db, 'issue_investigator')).toEqual({
      enabled: true,
      modelTier: 'frontier',
      instructions: '',
      dailyBudgetMicrousd: 7_000_000,
    });
  });

  it.each<[string, Change]>([
    ['support_assistant', { expectedVersion: 0, enabled: false }],
    ['release_watcher', { expectedVersion: 0, dailyBudgetMicrousd: 1 }],
    ['release_watcher', { expectedVersion: 0, instructions: 'Merge faster.' }],
    ['code_reviewer', { expectedVersion: 0, modelTier: 'balanced' }],
    ['software_engineer', { expectedVersion: 0, modelTier: 'fast' }],
  ])('refuses a change %s does not offer', async (key, body) => {
    await expect(change(key, body)).rejects.toMatchObject({ name: 'InvalidAgentChangeError' });
    expect(await db.query('select 1 from public.improvement_agents')).toHaveLength(0);
  });

  it('refuses an employee that does not exist', async () => {
    await expect(change('ceo', { expectedVersion: 0, enabled: true })).rejects.toMatchObject({
      name: 'UnknownAgentError',
    });
  });

  it('shows the support assistant as its lever has it, and what its answers cost', async () => {
    expect((await view('support_assistant')).enabled).toBe(true);
    vi.stubEnv('SUPPORT_AGENT_ENABLED', '0');
    expect((await view('support_assistant')).enabled).toBe(false);
    await db.execute(
      `insert into public.provider_cost_events
         (capability, provider, unit_basis, units, provider_cost_cents, provider_estimated_cost_microusd, source_ref)
       values ('chat', 'p', 'token', 1, 1, 4200, 'support:one'), ('chat', 'p', 'token', 1, 1, 900, 'support-cache:two'),
              ('chat', 'p', 'token', 1, 1, 900, 'chat:three')`,
    );
    expect(await view('support_assistant')).toMatchObject({
      spentTodayMicrousd: 4_200,
      completed30d: 1,
      costPerTaskMicrousd: 4_200,
    });
  });

  it('puts the reviewer on the engineer’s tier and passes on what it checks', async () => {
    await change('software_engineer', { expectedVersion: 0, modelTier: 'balanced' });
    await change('code_reviewer', { expectedVersion: 0, instructions: 'Look for races.' });
    expect(await view('code_reviewer')).toMatchObject({
      modelTier: 'balanced',
      modelTiers: ['balanced'],
    });
    const issueId = await seedIssue(db, { status: 'ready_for_engineering' });
    await db.transaction((tx) => queueTask(tx, { issueId, kind: 'fix', actor: ENGINEER }));
    const task = (await claimTask(db, { runnerId: 'one', engine: 'claude', kinds: ['fix'] }))!;
    expect(task.modelTier).toBe('balanced');
    expect(task.instructions).toContain('Look for races.');
  });

  it('counts a review once, as the reviewer’s and not also the engineer’s', async () => {
    const issueId = await seedIssue(db, { status: 'ready_for_engineering' });
    await db.transaction((tx) => queueTask(tx, { issueId, kind: 'fix', actor: ENGINEER }));
    const task = (await claimTask(db, { runnerId: 'one', engine: 'claude', kinds: ['fix'] }))!;
    await recordTaskStep(db, task.id, {
      leaseToken: task.leaseToken,
      step: 'review',
      state: 'passed',
      summary: 'No fault found.',
      durationMs: 10,
      costMicrousd: 300_000,
    });
    await heartbeatTask(db, task.id, { leaseToken: task.leaseToken, spentMicrousd: 1_000_000 });
    expect(await view('software_engineer')).toMatchObject({
      spentTodayMicrousd: 700_000,
      running: 1,
    });
    expect(await view('code_reviewer')).toMatchObject({
      spentTodayMicrousd: 300_000,
      completed30d: 1,
    });
  });
});
