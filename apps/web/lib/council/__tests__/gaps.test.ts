import type { CouncilConfig } from '@agiworkforce/cloud-contracts';
import { describe, expect, it } from 'vitest';

import { carriedTasks, firstGap } from '../carry';
import { linksIn } from '../checks';
import { planCouncil } from '../planner';
import { withoutSignature } from '../prompts';
import { readReply } from '../reply';
import type { CouncilState } from '../state';
import {
  COST,
  decision,
  newCouncil,
  play,
  PLAN,
  quietScript,
  report,
  review,
  testConfig,
  testEnv,
  type Script,
} from './council-world';

/** A council that lost something says so, and one that goes on from it does what was lost. */

const losing =
  (lost: (kind: string, key: string) => boolean, rest: Script = quietScript): Script =>
  (call, state) =>
    lost(call.task.kind, call.task.key) ? { fail: 'It is busy right now.' } : rest(call, state);

/** Lets the architect add agents, which the least expensive council does not. */
function openCouncil(config: CouncilConfig): void {
  config.delegation = true;
  config.limits.maxAgents = 12;
}

const objecting: Script = (call, state) =>
  call.task.kind === 'review' && call.task.round === 0
    ? review([
        { label: 'A', objections: [{ severity: 'critical', objection: 'The sum is wrong.' }] },
        { label: 'B' },
      ])
    : quietScript(call, state);

const materialOf = (state: CouncilState) =>
  state.limitations.filter((entry) => entry.material).map((entry) => entry.text);

describe('a loss is never taken for a finish', () => {
  it.each([
    [
      'a specialist',
      'research',
      (kind: string) => kind === 'work',
      quietScript,
      /could not be finished/u,
    ],
    [
      'the plan’s challenger',
      'deep-reasoning',
      (kind: string) => kind === 'challenge',
      quietScript,
      /could not examine the plan/u,
    ],
    [
      'one critic of two',
      'research',
      (_: string, key: string) => key === 'review:0:critic-1',
      quietScript,
      /One of the critics/u,
    ],
    [
      'the only correction',
      'low-cost',
      (kind: string) => kind === 'revise',
      objecting,
      /not corrected/u,
    ],
    [
      'the fact checker',
      'research',
      (kind: string) => kind === 'verify',
      quietScript,
      /fact check/u,
    ],
  ] as const)('%s', (_name, starter, lost, rest, said) => {
    const { step, state } = play(newCouncil(testConfig(undefined, starter)), losing(lost, rest));
    expect(step).toEqual({ kind: 'end', outcome: 'partial' });
    expect(materialOf(state).join(' ')).toMatch(said);
  });

  it.each([
    ['a review in prose', 'low-cost', 'review', 'Answer A is badly wrong: critical error {'],
    ['a fact check in prose', 'research', 'verify', 'The central claim is false.'],
    ['a fact check that checked nothing', 'research', 'verify', '{"checks": []}'],
  ])('%s is not an examination that was made', (_name, starter, kind, text) => {
    const { step } = play(newCouncil(testConfig(undefined, starter)), (call, state) =>
      call.task.kind === kind ? text : quietScript(call, state),
    );
    expect(step).toEqual({ kind: 'end', outcome: 'partial' });
  });

  it('a final answer that stopped at its length limit', () => {
    const { step, state } = play(newCouncil(testConfig()), (call, state) =>
      call.task.kind === 'decide'
        ? { text: 'The answer is that you sho', cut: true }
        : quietScript(call, state),
    );
    expect(step).toEqual({ kind: 'end', outcome: 'partial' });
    expect(materialOf(state)).toEqual([
      'The final answer stopped at its length limit, so its end is missing.',
    ]);
  });

  it('counts an agent that was stopped after it answered as one that answered', () => {
    const config = testConfig(undefined, 'research');
    config.limits.maxParallel = 1;
    const { state, calls } = play(newCouncil(config), quietScript, {
      before: (state) => {
        const done = state.tasks.find((task) => task.kind === 'respond' && task.output);
        if (done) state.agents.find((agent) => agent.id === done.agentId)!.control = 'cancelled';
      },
    });
    expect(state.limitations.map((entry) => entry.text).join()).not.toContain('did not answer');
    expect(calls.find((call) => call.task.kind === 'decide')?.text).toContain('<answer_C>');
  });
});

describe('going on from a council that ended early', () => {
  /** The new council as the store writes it: the tasks that are kept, and nothing worked out from them. */
  function goOn(ended: CouncilState): CouncilState {
    const fresh = newCouncil(ended.config);
    return {
      ...fresh,
      agents: structuredClone(ended.agents).map((agent) => ({
        ...agent,
        control: agent.control === 'cancelled' ? 'cancelled' : 'active',
      })),
      tasks: structuredClone(carriedTasks(ended)),
      limitations: ended.limitations.filter((entry) => entry.about === 'plan'),
      planApproved: ended.planApproved,
    };
  }
  const kindsAfter = (ended: CouncilState, script: Script = quietScript) => {
    // Later than anything the ended council did.
    const { calls, step, state } = play(goOn(ended), script, { env: testEnv({ now: 1_000_000 }) });
    return { kinds: calls.map((call) => call.task.kind), step, state, calls };
  };

  it('has the critics and the adjudicator read an answer that was missing', () => {
    const lost = play(
      newCouncil(testConfig(undefined, 'research')),
      losing((_, key) => key === 'respond:responder-1'),
    );
    const next = kindsAfter(lost.state);
    expect(next.kinds).toEqual(['respond', 'review', 'review', 'decide', 'verify']);
    expect(next.step).toEqual({ kind: 'end', outcome: 'completed' });
    expect(next.calls.find((call) => call.task.kind === 'decide')?.text).toContain('<answer_C>');
  });

  it('has the decision made again after a critic that was missing', () => {
    const lost = play(
      newCouncil(testConfig(undefined, 'research')),
      losing((_, key) => key === 'review:0:critic-2'),
    );
    expect(kindsAfter(lost.state).kinds).toEqual(['review', 'decide', 'verify']);
  });

  it('does lost preparatory work again, and has it read by everyone who needs it', () => {
    const lost = play(
      newCouncil(testConfig(undefined, 'research')),
      losing((kind) => kind === 'work'),
    );
    const next = kindsAfter(lost.state);
    expect(next.kinds).toEqual([
      'work',
      'respond',
      'respond',
      'respond',
      'review',
      'review',
      'decide',
      'verify',
    ]);
    expect(next.step).toEqual({ kind: 'end', outcome: 'completed' });
  });

  it('decides from the answers it has when only the decision is missing', () => {
    const lost = play(
      newCouncil(testConfig()),
      losing((kind) => kind === 'decide'),
      { env: testEnv({ replacementFor: () => null }) },
    );
    expect(kindsAfter(lost.state).kinds).toEqual(['decide']);
  });

  it('keeps naming what it does not do again', () => {
    const lost = play(
      newCouncil(testConfig(undefined, 'deep-reasoning')),
      losing((kind, key) => kind === 'challenge' || key === 'respond:responder-2'),
    );
    const next = kindsAfter(lost.state);
    expect(next.kinds).not.toContain('challenge');
    expect(materialOf(next.state)).toEqual(['A second architect could not examine the plan.']);
    // Nothing another try could add is left, so it is not offered again.
    expect(firstGap(next.state)).toBeNull();
  });

  const wrapUpAtApproval = () => {
    const config = testConfig((entry) => (entry.approvePlan = true), 'research');
    const held = play(newCouncil(config), quietScript);
    expect(held.step).toMatchObject({ kind: 'hold', reason: 'plan_approval' });
    return play({ ...held.state, wrapUp: 'person' }, quietScript);
  };

  it('does the planned work first when the council was told to finish before it began', () => {
    const next = kindsAfter({ ...wrapUpAtApproval().state, planApproved: true });
    expect(next.kinds.slice(0, 2)).toEqual(['work', 'respond']);
    expect(next.step).toEqual({ kind: 'end', outcome: 'completed' });
  });

  it('asks before it leaves out again what did not fit the limit the first time', () => {
    const lost = play(
      newCouncil(testConfig(undefined, 'research')),
      losing((kind) => kind === 'work'),
    );
    const start = { ...goOn(lost.state), continuedFromRunId: 'earlier', spendLimitMicrousd: COST };
    const held = play(start, quietScript);
    expect(held.step).toMatchObject({ kind: 'hold', reason: 'spend_limit' });
    expect(held.calls).toHaveLength(0);
  });

  it('has a lead combine its team’s work again when some of it was missing', () => {
    const team = JSON.stringify({
      ...JSON.parse(PLAN),
      workstreams: [
        { id: 'w1', title: 'Rules', instructions: 'Find.', role: 'researcher', team: 'law' },
        {
          id: 'w2',
          title: 'Sum up',
          instructions: 'Combine.',
          role: 'researcher',
          team: 'law',
          lead: true,
          depends_on: ['w1'],
        },
      ],
    });
    const script: Script = (call, state) =>
      call.task.kind === 'plan'
        ? team
        : call.task.kind === 'work'
          ? 'THE RULES'
          : quietScript(call, state);
    const lost = play(
      newCouncil(testConfig(openCouncil)),
      losing((_, key) => key.endsWith(':w1') || key === 'work:1', script),
    );
    expect(lost.state.tasks.find((task) => task.kind === 'work')?.status).toBe('failed');
    const next = kindsAfter(lost.state, script);
    expect(next.kinds.slice(0, 2)).toEqual(['work', 'lead']);
    expect(next.calls.find((call) => call.task.kind === 'lead')?.text).toContain('THE RULES');
  });

  it('keeps as failed what a fact check finds wrong in the corrected answer', () => {
    const script: Script = (call, state) => {
      if (call.task.kind === 'decide') {
        return decision('It costs 5.', {
          calculations: [{ claim: 'The cost', expression: '2+2', result: '5' }],
        });
      }
      return call.task.kind === 'correct' ? decision('It costs 4.') : quietScript(call, state);
    };
    const lost = play(
      newCouncil(testConfig(undefined, 'research')),
      losing((kind) => kind === 'verify', script),
    );
    expect(lost.step).toEqual({ kind: 'end', outcome: 'partial' });
    const wrong =
      '{"checks":[{"claim":"It was approved","result":"failed","detail":"It was not."}]}';
    const next = kindsAfter(lost.state, (call, state) =>
      call.task.kind === 'verify'
        ? { text: wrong, toolsUsed: ['web_search'] }
        : script(call, state),
    );
    expect(next.state.checks).toContainEqual(
      expect.objectContaining({ claim: 'It was approved', result: 'failed' }),
    );
    expect(next.step).toEqual({ kind: 'end', outcome: 'partial' });
  });

  it('is not offered when nothing is missing', () => {
    expect(firstGap(play(newCouncil(testConfig()), quietScript).state)).toBeNull();
  });

  it('leaves alone an agent the person stopped', () => {
    const lost = play(newCouncil(testConfig(undefined, 'research')), quietScript, {
      before: (state) => {
        state.agents.find((agent) => agent.key === 'responder-1')!.control = 'cancelled';
      },
    });
    expect(firstGap(lost.state)).toBeNull();
  });
});

describe('finishing now', () => {
  /** Plays until a paused agent holds the council, then asks it to finish, as the person would. */
  function finishFromPause(starter: string, pausedKey: string) {
    const config = testConfig(undefined, starter);
    const start = newCouncil(config);
    start.agents.find((agent) => agent.key === pausedKey)!.control = 'paused';
    const held = play(start, quietScript);
    expect(held.step).toMatchObject({ kind: 'hold', reason: 'agent_paused' });
    return play({ ...held.state, wrapUp: 'person' }, quietScript);
  }

  it('does not wait for a second architect that was paused', () => {
    expect(finishFromPause('deep-reasoning', 'second-architect-1').step.kind).toBe('end');
  });

  it('delivers an answer that is written although the fact checker was paused', () => {
    const { step, state } = finishFromPause('research', 'fact-checker-1');
    expect(step.kind).toBe('end');
    expect(state.answer).toBe('Take option one.');
    expect(state.limitations.map((entry) => entry.text).join()).toContain('the fact check');
  });

  it('wakes the one agent it cannot do without', () => {
    const { step, state } = finishFromPause('low-cost', 'adjudicator');
    expect(step.kind).toBe('end');
    expect(state.answer).toBe('Take option one.');
  });

  it('starts nothing that was waiting', () => {
    const config = testConfig((entry) => {
      entry.limits.maxParallel = 1;
      entry.seats.push({
        id: 'second-architect-2',
        function: 'challenger',
        role: 'second-architect',
        model: null,
      });
    }, 'deep-reasoning');
    const { calls } = play(newCouncil(config), quietScript, {
      before: (state) => {
        if (state.tasks.some((task) => task.kind === 'challenge' && task.output))
          state.wrapUp = 'person';
      },
    });
    expect(calls.filter((call) => call.task.kind === 'challenge')).toHaveLength(1);
  });
});

const threeWorkers = JSON.stringify({
  objective: 'Choose',
  approach: 'Compare.',
  workstreams: ['One', 'Two', 'Three'].map((title, index) => ({
    id: `w${index + 1}`,
    title,
    instructions: `Do ${title}`,
    role: 'researcher',
  })),
  completion_criteria: [],
});

describe('what comes up while work goes on', () => {
  it('is put to the architect once, however many finished with it', () => {
    const { calls, state } = play(newCouncil(testConfig(openCouncil)), (call, now) => {
      if (call.task.kind === 'plan') return threeWorkers;
      if (call.task.kind === 'replan')
        return JSON.stringify({
          note: 'Adding a schema',
          add: [{ role: 'researcher', title: 'Schema', instructions: 'Write it' }],
        });
      if (call.task.title === 'Three')
        return report('Done', {
          messages: [{ to: 'architect', kind: 'escalation', body: 'The schema is missing.' }],
        });
      return quietScript(call, now);
    });
    expect(calls.filter((call) => call.task.kind === 'replan')).toHaveLength(1);
    expect(state.tasks.filter((task) => task.title === 'Schema')).toHaveLength(1);
  });

  it('waits for the next adjustment when it came too late for this one', () => {
    const config = testConfig((entry) => {
      openCouncil(entry);
      entry.limits.maxParallel = 2;
    });
    let told = false;
    const { calls } = play(
      newCouncil(config),
      (call, now) => {
        if (call.task.kind === 'plan') return threeWorkers;
        if (call.task.kind === 'replan') return JSON.stringify({ note: 'Noted' });
        if (call.task.title === 'Three') return report('', { blocked: 'NO-SCHEMA' });
        return quietScript(call, now);
      },
      {
        before: (state) => {
          if (told || !state.tasks.some((task) => task.title === 'One' && task.output)) return;
          told = true;
          state.messages.push({
            id: 'direction',
            kind: 'instruction',
            author: 'person',
            fromAgentId: null,
            toAgentId: 'agent-architect',
            team: null,
            taskId: null,
            body: 'Only Germany.',
            handled: false,
            createdAt: 5,
          });
        },
      },
    );
    const replans = calls.filter((call) => call.task.kind === 'replan');
    expect(replans[0]?.text).toContain('Only Germany.');
    expect(replans.at(-1)?.text).toContain('NO-SCHEMA');
  });
});

describe('what the person writes', () => {
  const saying =
    (when: (state: CouncilState) => boolean, to: string | null, body = 'CHECK-VAT') =>
    (state: CouncilState) => {
      if (state.messages.some((message) => message.id === 'said') || !when(state)) return;
      state.messages.push({
        id: 'said',
        kind: 'instruction',
        author: 'person',
        fromAgentId: null,
        toAgentId: to,
        team: null,
        taskId: null,
        body,
        handled: false,
        createdAt: 3,
      });
    };

  it('reaches the fact checker', () => {
    const { calls } = play(newCouncil(testConfig(undefined, 'research')), quietScript, {
      before: saying((state) => state.stage === 'respond', 'agent-fact-checker-1'),
    });
    expect(calls.find((call) => call.task.kind === 'verify')?.text).toContain('CHECK-VAT');
  });

  it('is read by whoever decides when the agent it was for has no turn left', () => {
    const { calls } = play(newCouncil(testConfig()), quietScript, {
      before: saying(
        (state) => state.tasks.some((task) => task.kind === 'review' && Boolean(task.output)),
        'agent-critic-1',
      ),
    });
    expect(calls.find((call) => call.task.kind === 'decide')?.text).toContain(
      '(to Critic) CHECK-VAT',
    );
  });

  it('is said to have come too late when it did', () => {
    const { state } = play(newCouncil(testConfig()), quietScript, {
      before: saying((state) => state.answer !== null || state.stage === 'verify', null),
    });
    const late = state.messages.find((message) => message.id === 'said');
    if (late) {
      expect(state.limitations.map((entry) => entry.text).join()).toContain(
        'Your last message came too late to be used in this answer.',
      );
    }
  });
});

describe('a responder', () => {
  const team = (lead: string) =>
    JSON.stringify({
      objective: 'Choose',
      approach: 'Compare.',
      workstreams: [
        {
          id: 'a',
          title: 'Prices',
          instructions: 'Find',
          role: 'researcher',
          team: 'money',
          lead: lead === 'researcher',
        },
        {
          id: 'b',
          title: 'Verdict',
          instructions: 'Judge',
          role: 'strategist',
          team: 'money',
          lead: lead !== 'researcher',
        },
      ],
      completion_criteria: [],
    });
  const answered = (lead: string) => {
    const { calls } = play(newCouncil(testConfig(openCouncil)), (call, state) => {
      if (call.task.kind === 'plan') return team(lead);
      if (call.agent.role === 'researcher')
        return lead === 'researcher' ? 'FACTS and OPINION' : 'FACTS';
      if (call.agent.role === 'strategist') return 'OPINION';
      return quietScript(call, state);
    });
    return calls.filter((call) => call.task.kind === 'respond').map((call) => call.text);
  };

  it('gets the research of a team whose lead it may not hear', () => {
    for (const text of answered('strategist')) {
      expect(text).toContain('FACTS');
      expect(text).not.toContain('OPINION');
    }
  });

  it('is not given an opinion through a lead that combined it', () => {
    for (const text of answered('researcher')) expect(text).not.toContain('OPINION');
  });

  it('is not told that anybody else answers', () => {
    const { calls } = play(newCouncil(testConfig(undefined, 'research')), objecting);
    for (const call of calls.filter((entry) => ['respond', 'revise'].includes(entry.task.kind))) {
      expect(call.text).not.toMatch(/council|other members|several AI models|only one asked/iu);
      expect(call.text).not.toMatch(/responder \d/iu);
    }
  });
});

it('pays for no second look by a critic with nothing to read', () => {
  const config = testConfig((entry) => {
    entry.limits.reviewRounds = 2;
    entry.seats.push({ id: 'critic-2', function: 'reviewer', role: 'critic', model: null });
  });
  const state = newCouncil(config);
  const responder = state.agents.find((agent) => agent.key === 'responder-1')!;
  const critic = state.agents.find((agent) => agent.key === 'critic-1')!;
  critic.model = responder.model;
  const { calls } = play(state, (call, now) =>
    call.task.kind === 'review' && call.task.round === 0 && call.agent.id !== critic.id
      ? review(
          now.agents
            .filter((agent) => agent.function === 'responder')
            .map((agent) => ({
              label: agent.answerLabel ?? '',
              objections:
                agent.id === responder.id ? [{ severity: 'major', objection: 'No source.' }] : [],
            })),
        )
      : quietScript(call, now),
  );
  const second = calls.filter((call) => call.task.kind === 'review' && call.task.round === 1);
  expect(second.map((call) => call.agent.key)).toEqual(['critic-2']);
  for (const call of second) expect(call.text).toContain('<answer_');
});

it('does not promise twice what a call whose process went away may still use', () => {
  const state = newCouncil(
    testConfig((config) => (config.limits.maxParallel = 2)),
    { spendLimitMicrousd: COST * 10 },
  );
  const env = testEnv({ pricing: { ceiling: () => COST * 8, minimum: () => COST } });
  let now = planCouncil(state, env).state;
  Object.assign(now.tasks[0]!, { status: 'completed', ...readReply(now.tasks[0]!, PLAN) });
  now = planCouncil(now, env).state;
  const [first, second] = now.tasks.filter((task) => task.kind === 'respond');
  // One process went away before it held anything, and its lease still runs.
  Object.assign(first!, {
    status: 'in_progress',
    allowanceMicrousd: COST * 7,
    heldMicrousd: 0,
    leaseExpiresAt: env.now + 60_000,
  });
  Object.assign(second!, { status: 'pending', allowanceMicrousd: null });
  const next = planCouncil(now, env).state.tasks.find((task) => task.id === second!.id);
  expect(next?.allowanceMicrousd ?? 0).toBeLessThanOrEqual(COST * 3);
});

it('has the architect decide on what the person told it before any more work starts', () => {
  const plan = JSON.stringify({
    ...JSON.parse(PLAN),
    workstreams: [
      { id: 'w1', title: 'Prices', instructions: 'Find.', role: 'researcher' },
      { id: 'w2', title: 'Competitors', instructions: 'Find.', role: 'researcher' },
    ],
  });
  const script: Script = (call, state) => {
    if (call.task.kind === 'plan') return plan;
    if (call.task.kind === 'replan') {
      return '{"note": "Without competitors.", "tasks": [{"task": "Competitors", "action": "cancel"}]}';
    }
    return quietScript(call, state);
  };
  const held = play(
    newCouncil(
      testConfig((config) => {
        openCouncil(config);
        config.approvePlan = true;
      }),
    ),
    script,
  ).state;
  held.messages.push({
    id: 'direction',
    kind: 'instruction',
    author: 'person',
    fromAgentId: null,
    toAgentId: held.agents.find((agent) => agent.function === 'architect')!.id,
    team: null,
    taskId: null,
    body: 'Do not research competitors.',
    handled: false,
    createdAt: 2_000,
  });
  const { calls } = play({ ...held, planApproved: true }, script);
  const worked = calls.filter((call) => call.task.kind === 'work').map((call) => call.task.title);
  expect(worked).toEqual(['Prices']);
  expect(calls.filter((call) => call.task.kind === 'replan')).toHaveLength(1);
});

it('asks the architect once while it is still thinking about a message', () => {
  const plan = JSON.stringify({
    ...JSON.parse(PLAN),
    workstreams: [{ id: 'w1', title: 'Prices', instructions: 'Find.', role: 'researcher' }],
  });
  const env = testEnv();
  let state = play(
    newCouncil(
      testConfig((config) => {
        openCouncil(config);
        config.approvePlan = true;
      }),
    ),
    (call, now) => (call.task.kind === 'plan' ? plan : quietScript(call, now)),
    { env },
  ).state;
  state.messages.push({
    id: 'direction',
    kind: 'instruction',
    author: 'person',
    fromAgentId: null,
    toAgentId: state.agents.find((agent) => agent.function === 'architect')!.id,
    team: null,
    taskId: null,
    body: 'Only list prices.',
    handled: false,
    createdAt: 2_000,
  });
  state.planApproved = true;
  state = planCouncil(state, env).state;
  const open = state.tasks.find((task) => task.kind === 'replan')!;
  Object.assign(open, { status: 'in_progress', leaseExpiresAt: env.now + 60_000 });
  state = planCouncil(state, env).state;
  expect(state.tasks.filter((task) => task.kind === 'replan')).toHaveLength(1);
});

it('says that no critic read an answer, when the only one has the model that wrote it', () => {
  const start = newCouncil(testConfig());
  const [author] = start.agents.filter((agent) => agent.function === 'responder');
  for (const agent of start.agents.filter((entry) => entry.function === 'reviewer')) {
    agent.model = author!.model;
  }
  const { state, step } = play(start, quietScript);
  expect(state.limitations.map((entry) => entry.text).join()).toContain(
    'No critic examined one of the answers',
  );
  expect(step).toEqual({ kind: 'end', outcome: 'completed' });
});

it('gives planned work to the role a plan names in its own way', () => {
  const plan = JSON.stringify({
    ...JSON.parse(PLAN),
    workstreams: [{ id: 'w1', title: 'Prices', instructions: 'Find.', role: 'Data_analyst' }],
  });
  const { calls, state } = play(newCouncil(testConfig(openCouncil)), (call, now) =>
    call.task.kind === 'plan'
      ? plan
      : call.task.kind === 'work'
        ? 'THE FIGURES'
        : quietScript(call, now),
  );
  expect(state.agents.find((agent) => agent.function === 'specialist')?.role).toBe('data-analyst');
  expect(calls.find((call) => call.task.kind === 'respond')?.text).toContain('THE FIGURES');
});

it('waits for running calls to hear of a stop, and for one that went away only as long as its lease', () => {
  const start = newCouncil(testConfig());
  const env = testEnv();
  const first = planCouncil(start, env);
  const running = first.state;
  Object.assign(running.tasks[0]!, { status: 'in_progress', leaseExpiresAt: env.now + 5_000 });
  const stopping = planCouncil({ ...running, cancelRequested: true }, env);
  expect(stopping.step.kind).toBe('wait');
  env.now += 5_000;
  const over = planCouncil({ ...stopping.state, cancelRequested: true }, env);
  expect(over.step).toEqual({ kind: 'end', outcome: 'cancelled' });
});

it('never cuts a character of the request in half for the standard plan', () => {
  const start = newCouncil(testConfig(), { objective: `${'a'.repeat(1_999)}😀 which one?` });
  const { state } = play(
    start,
    losing((kind) => kind === 'plan'),
  );
  expect(state.plan?.standard).toBe(true);
  expect(state.plan?.objective.isWellFormed()).toBe(true);
});

describe('who wrote an answer', () => {
  const terms = ['Nova', 'Orbit Labs'];

  it.each([
    'Pick a vendor such as Orbit Labs, as Orbit Labs recommends.',
    'As Orbit Labs states on its pricing page, it costs $5.',
    'Nova is made by Orbit Labs. It is as good as Nova 2.',
    'This is Nova territory for most teams.',
  ])('leaves a sentence about the world alone: %s', (text) => {
    expect(withoutSignature(text, terms)).toBe(text);
  });

  it.each([
    'I am Nova, and I think so.',
    "I'm an AI assistant made by Orbit Labs.",
    'My name is Nova.',
    'This is Nova, an AI by Orbit Labs.',
    'As Nova, I cannot browse.',
    'I was trained by Orbit Labs.',
  ])('takes out a signature: %s', (text) => {
    expect(withoutSignature(text, terms)).not.toMatch(/Nova|Orbit/u);
  });
});

it('checks the links of an answer, and not its code, markup or placeholders', () => {
  expect(
    linksIn(
      [
        'Run this:\n```sh\ncurl https://api.vendor.site/v1\n```',
        'or `https://inline.site/x`, on http://localhost:3000/health or https://docs.example.com/a.',
        '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
        'See **https://a.site/x**, [Mercury](https://en.wiki.site/wiki/Mercury_(planet)) and (https://b.site/y).',
      ].join('\n'),
    ),
  ).toEqual(['https://a.site/x', 'https://en.wiki.site/wiki/Mercury_(planet)', 'https://b.site/y']);
});

const planOf = (workstreams: unknown[], over: Record<string, unknown> = {}) =>
  JSON.stringify({ ...JSON.parse(PLAN), workstreams, ...over });
const textOf = (calls: ReturnType<typeof play>['calls'], kind: string) =>
  calls.filter((call) => call.task.kind === kind).map((call) => call.text);

it('follows an address in the person’s instructions without calling it unread', () => {
  const { state, step, calls } = play(
    newCouncil(testConfig(), {
      instructionsText: 'Always link to our handbook at https://handbook.acme.io/start.',
    }),
    (call, now) =>
      call.task.kind === 'decide'
        ? decision('Take one, see https://handbook.acme.io/start.')
        : quietScript(call, now),
  );
  expect(state.checks).toEqual([]);
  expect(textOf(calls, 'correct')).toEqual([]);
  expect(textOf(calls, 'decide')[0]).toContain('in what they want in every reply');
  expect(step).toEqual({ kind: 'end', outcome: 'completed' });
});

describe('a team that builds on work from outside it', () => {
  const plan = planOf([
    { id: 'w1', title: 'Prices', instructions: 'Find.', role: 'researcher' },
    {
      id: 'w2',
      title: 'Threats',
      instructions: 'List.',
      role: 'security-reviewer',
      team: 'design',
    },
    {
      id: 'w3',
      title: 'Design',
      instructions: 'Combine.',
      role: 'software-architect',
      team: 'design',
      lead: true,
      depends_on: ['w1'],
    },
  ]);
  const { calls } = play(newCouncil(testConfig(openCouncil)), (call, state) => {
    if (call.task.kind === 'plan') return plan;
    if (call.task.title === 'Prices') return 'THE-PRICES';
    if (call.task.title === 'Threats') return 'THE-THREATS';
    if (call.task.kind === 'lead') return 'THE-DESIGN';
    return quietScript(call, state);
  });

  it('does not hide that work behind its lead from those who judge', () => {
    for (const text of [...textOf(calls, 'review'), ...textOf(calls, 'decide')]) {
      expect(text).toContain('THE-PRICES');
      expect(text).toContain('THE-DESIGN');
      expect(text).not.toContain('THE-THREATS');
    }
  });

  it('does not carry an opinion from outside it to those who answer', () => {
    const opinion = planOf([
      { id: 'w1', title: 'Verdict', instructions: 'Judge.', role: 'strategist' },
      { id: 'w2', title: 'Rules', instructions: 'Find.', role: 'researcher', team: 'law' },
      {
        id: 'w3',
        title: 'Sum up',
        instructions: 'Combine.',
        role: 'researcher',
        team: 'law',
        lead: true,
        depends_on: ['w1'],
      },
    ]);
    const played = play(newCouncil(testConfig(openCouncil)), (call, state) => {
      if (call.task.kind === 'plan') return opinion;
      if (call.task.title === 'Rules') return 'THE-RULES';
      if (call.task.kind === 'lead') return 'RULES-AND-VERDICT';
      return quietScript(call, state);
    });
    for (const text of textOf(played.calls, 'respond')) {
      expect(text).toContain('THE-RULES');
      expect(text).not.toContain('RULES-AND-VERDICT');
    }
  });
});

describe('a result with a note about what stopped its author', () => {
  const noted = (missing: string) =>
    play(newCouncil(testConfig(openCouncil)), (call, state) => {
      if (call.task.kind === 'plan') {
        return planOf([{ id: 'w1', title: 'Prices', instructions: 'Find.', role: 'researcher' }]);
      }
      return call.task.kind === 'work'
        ? report('X costs 12, Y costs 9.', { missing })
        : quietScript(call, state);
    });

  it('is read with its note by everyone who reads it, and the gap is in the report', () => {
    const { calls, state, step, waves } = noted('The page for Z needs a login.');
    expect(waves.flat()).not.toContain('replan');
    for (const kind of ['respond', 'review', 'decide']) {
      for (const text of textOf(calls, kind)) {
        expect(text).toContain('X costs 12, Y costs 9.');
        expect(text).toContain('could not do all of it: The page for Z needs a login.');
      }
    }
    expect(state.limitations).toEqual([
      { text: '"Prices" is not complete: The page for Z needs a login.', material: false },
    ]);
    expect(step).toEqual({ kind: 'end', outcome: 'completed' });
  });

  it('is whole when the note says that nothing did', () => {
    const { calls, state, step } = noted('none');
    expect(textOf(calls, 'respond')[0]).toContain('X costs 12, Y costs 9.');
    expect(calls.map((call) => call.text).join()).not.toContain('could not do all of it');
    expect(state.limitations).toEqual([]);
    expect(step).toEqual({ kind: 'end', outcome: 'completed' });
  });

  it('is named again by a council that goes on from this one', () => {
    const { state } = noted('The page for Z needs a login.');
    const kept = carriedTasks({ ...state, tasks: state.tasks.filter((t) => t.kind !== 'review') });
    const next = play(
      { ...newCouncil(state.config), agents: state.agents, tasks: kept },
      quietScript,
    );
    expect(next.state.limitations.map((entry) => entry.text)).toContain(
      '"Prices" is not complete: The page for Z needs a login.',
    );
  });
});

describe('work that delivered nothing', () => {
  const why = 'Both price pages answer 403, so no price was found.';
  const blocked = (text: string, afterTools?: string) =>
    play(newCouncil(testConfig(openCouncil)), (call, state) => {
      if (call.task.kind === 'plan') {
        return planOf([{ id: 'w1', title: 'Prices', instructions: 'Find.', role: 'researcher' }]);
      }
      return call.task.kind === 'work'
        ? { text, ...(afterTools === undefined ? {} : { afterTools }) }
        : quietScript(call, state);
    });

  it('is blocked, whatever was said before a tool was used', () => {
    const only = report('', { blocked: why }).trim();
    const { state, step, waves, calls } = blocked(`Let me look that up.${only}`, only);
    expect(waves.flat()).toContain('replan');
    expect(textOf(calls, 'replan')[0]).toContain(why);
    expect(calls.map((call) => call.text).join()).not.toContain('Let me look that up.');
    expect(materialOf(state)).toEqual([`"Prices" could not be finished: ${why}`]);
    expect(step).toEqual({ kind: 'end', outcome: 'partial' });
    expect(firstGap(state)).not.toBeNull();
  });

  it('is blocked when a sentence says so, and nobody takes that sentence for a finding', () => {
    const { state, step, waves, calls } = blocked(
      report('I could not open either page.', { blocked: why }),
    );
    expect(waves.flat()).toContain('replan');
    expect(textOf(calls, 'respond')[0]).toContain(
      `I could not open either page.\n[Its author could not do this: ${why}]`,
    );
    expect(state.tasks.find((task) => task.kind === 'work')?.status).toBe('failed');
    expect(step).toEqual({ kind: 'end', outcome: 'partial' });
  });

  it('keeps a result that was written before the last tool was used', () => {
    const { step, calls } = blocked(
      'X costs 12. That is still so today.',
      'That is still so today.',
    );
    expect(textOf(calls, 'respond')[0]).toContain('X costs 12. That is still so today.');
    expect(step).toEqual({ kind: 'end', outcome: 'completed' });
  });
});

it('says once which tools the work was meant to have and did not get', () => {
  const start = newCouncil(testConfig(openCouncil));
  let told = false;
  const { state, step, calls } = play(
    start,
    (call, now) =>
      call.task.kind === 'plan'
        ? planOf([{ id: 'w1', title: 'Prices', instructions: 'Find.', role: 'researcher' }])
        : quietScript(call, now),
    {
      before: (now) => {
        const work = now.tasks.find((task) => task.kind === 'work' && task.output);
        if (!work || told) return;
        told = true;
        work.structured = { ...(work.structured as object), withheld: ['search', 'code'] };
      },
    },
  );
  expect(textOf(calls, 'respond')[0]).toContain('was meant to search the web or run code');
  expect(state.limitations).toEqual([
    {
      text: expect.stringMatching(/^"Prices" could not search the web or run code\. Nobody/u),
      material: false,
    },
  ]);
  expect(step).toEqual({ kind: 'end', outcome: 'completed' });
});

describe('work a lead sends back', () => {
  const plan = planOf([
    {
      id: 'w1',
      title: 'Check the security',
      instructions: 'Look at auth.',
      role: 'security-reviewer',
      team: 'design',
    },
    {
      id: 'w2',
      title: 'Work out the costs',
      instructions: 'Per month.',
      role: 'financial-analyst',
      team: 'design',
    },
    {
      id: 'w3',
      title: 'Design the system',
      instructions: 'Combine.',
      role: 'software-architect',
      team: 'design',
      lead: true,
    },
  ]);
  const sending = (sent: string) =>
    play(newCouncil(testConfig(openCouncil)), (call, state) => {
      if (call.task.kind === 'plan') return plan;
      if (call.task.title === 'Work out the costs') return 'COSTS ARE 40';
      if (call.task.kind === 'work') return call.task.round ? 'WITH TOKENS' : 'WITHOUT TOKENS';
      if (call.task.kind === 'lead') {
        return call.task.round
          ? 'COMBINED'
          : report('The security part goes back before I combine anything.', {
              send_back: [{ task: sent, instructions: 'Tokens are missing.' }],
            });
      }
      return quietScript(call, state);
    });

  it.each([
    'Check the security',
    'Check the security (Security reviewer)',
    '## Check the security (Security reviewer)',
    '**check the security**',
    '"Check the security".',
    'Security reviewer',
  ])('is done again when the lead calls it %s', (sent) => {
    const { calls } = sending(sent);
    expect(textOf(calls, 'work')).toHaveLength(3);
    expect(textOf(calls, 'lead')[1]).toContain('WITH TOKENS');
    expect(textOf(calls, 'decide')[0]).toContain('COMBINED');
  });

  it('is not lost without a word when it is nobody’s', () => {
    const { calls } = sending('Check the tokens');
    expect(textOf(calls, 'work')).toHaveLength(2);
    const [, second] = textOf(calls, 'lead');
    expect(second).toContain('Nothing was sent back for "Check the tokens"');
    expect(second).toContain('COSTS ARE 40');
    const [decided] = textOf(calls, 'decide');
    expect(decided).toContain('COMBINED');
    expect(decided).not.toContain('goes back before I combine');
  });
});

it('has the answer corrected for the last of many claims a fact checker was given', () => {
  const claims = Array.from({ length: 8 }, (_, index) => `Decided ${index}`);
  const verify = Array.from({ length: 10 }, (_, index) => `Planned ${index}`);
  const { calls, state } = play(newCouncil(testConfig(undefined, 'research')), (call, now) => {
    if (call.task.kind === 'plan') return planOf([], { verify });
    if (call.task.kind === 'decide') return decision('Take 500 mg.', { claims });
    if (call.task.kind === 'verify') {
      const checks = [...claims, ...verify].map((claim) => ({
        claim,
        result: claim === 'Planned 9' ? 'failed' : 'passed',
        detail: 'The source says 50 mg.',
      }));
      return { text: JSON.stringify({ checks }), toolsUsed: ['web_search'] };
    }
    return quietScript(call, now);
  });
  expect(textOf(calls, 'verify')[0]).toContain('- Planned 9');
  expect(textOf(calls, 'correct')[0]).toContain('Planned 9: The source says 50 mg.');
  expect(state.checks).toHaveLength(18);
});

describe('disagreements between the answers', () => {
  const positions = [
    { label: 'A', position: 'the first' },
    { label: 'B', position: 'the second' },
  ];
  const settling = (disagreements: unknown[]) =>
    play(
      newCouncil(
        testConfig((config) => {
          config.seats.push({ id: 'critic-2', function: 'reviewer', role: 'critic', model: null });
        }),
      ),
      (call, state) => {
        if (call.task.kind === 'review') {
          const topic =
            call.agent.key === 'critic-2' ? 'Database cost' : 'Which database is cheaper';
          return review([{ label: 'A' }, { label: 'B' }], {
            disagreements: [{ topic, positions }],
          });
        }
        return call.task.kind === 'decide'
          ? decision('Take it.', { disagreements })
          : quietScript(call, state);
      },
    );
  const outcomes = (played: ReturnType<typeof play>) =>
    played.state.disagreements.map((entry) => [entry.topic, entry.resolution, entry.basis]);
  const resolution = 'The second, by the price list';

  it('are settled by their numbers, several at once, whatever the adjudicator calls them', () => {
    const played = settling([
      { numbers: [1, 2], topic: 'Cheaper store', resolution, basis: 'evidence' },
    ]);
    const [asked] = textOf(played.calls, 'decide');
    expect(asked).toContain('1. Which database is cheaper: A says the first; B says the second');
    expect(asked).toContain('2. Database cost: ');
    expect(outcomes(played)).toEqual([
      ['Which database is cheaper', resolution, 'evidence'],
      ['Database cost', resolution, 'evidence'],
    ]);
  });

  it('are settled by their words when no number fits, and stay open when nothing does', () => {
    const played = settling([
      { numbers: [7], topic: 'database cost', resolution, basis: 'reasoning' },
      { topic: 'Its licence', resolution: 'Open source', basis: 'evidence' },
    ]);
    expect(outcomes(played)).toEqual([
      ['Which database is cheaper', null, null],
      ['Database cost', resolution, 'reasoning'],
      ['Its licence', 'Open source', 'evidence'],
    ]);
    expect(Object.keys(played.state.disagreements[2]!).sort()).toEqual([
      'basis',
      'minority',
      'positions',
      'resolution',
      'topic',
    ]);
  });
});

it('picks the answer the critics rated best, whatever scale each of them used', () => {
  const scores: Record<string, [number, number]> = {
    'critic-1': [0.9, 0.4],
    'critic-2': [92, 61],
    'critic-3': [3, 5],
  };
  const { state, calls } = play(
    newCouncil(
      testConfig((config) => {
        for (const id of ['critic-2', 'critic-3']) {
          config.seats.push({ id, function: 'reviewer', role: 'critic', model: null });
        }
      }),
    ),
    (call, now) => {
      if (['respond', 'revise'].includes(call.task.kind)) return `FROM-${call.agent.answerLabel}`;
      if (call.task.kind === 'decide') return { fail: 'Unavailable' };
      if (call.task.kind !== 'review') return quietScript(call, now);
      const [first, second] = scores[call.agent.key]!;
      return review([
        {
          label: 'A',
          score: first,
          objections: [
            { severity: 'critical', objection: 'KILLS' },
            { severity: 'minor', objection: 'TYPO' },
          ],
        },
        { label: 'B', score: second },
      ]);
    },
  );
  expect(textOf(calls, 'review')[0]).toContain('"score": "0 to 10, 10 is best"');
  const [asked] = textOf(calls, 'decide');
  expect(asked).toContain('Answer A, 9 of 10');
  expect(asked).toContain('Answer A, 9.2 of 10');
  expect(asked).toContain('1. [critical] KILLS\n2. [minor] TYPO');
  expect(textOf(calls, 'revise')[0]).toContain('1. [critical] KILLS');
  expect(state.answer).toBe('FROM-A');
});

describe('a lead', () => {
  const plan = planOf([
    { id: 'w1', title: 'Prices', instructions: 'Find.', role: 'researcher' },
    {
      id: 'w2',
      title: 'Model',
      instructions: 'Work out.',
      role: 'data-analyst',
      team: 'money',
      depends_on: ['w1'],
    },
    {
      id: 'w3',
      title: 'Sum up',
      instructions: 'Combine.',
      role: 'strategist',
      team: 'money',
      lead: true,
    },
  ]);
  const { calls } = play(newCouncil(testConfig(openCouncil)), (call, state) => {
    if (call.task.kind === 'plan') return plan;
    if (call.task.title === 'Prices') return 'THE-PRICES';
    if (call.task.title === 'Model') return `MODEL-${call.task.round}`;
    if (call.task.kind === 'lead') {
      return report('Summed up', { send_back: [{ task: 'Model', instructions: 'Use euros.' }] });
    }
    return quietScript(call, state);
  });

  it('sends work back to somebody who still has what it was based on', () => {
    const again = calls.find((call) => call.task.title === 'Model' && call.task.round === 1);
    expect(again?.text).toContain('THE-PRICES');
    expect(again?.text).toContain('MODEL-0');
  });

  it('is not offered in its last round what it cannot have any more', () => {
    const [first, second, ...more] = textOf(calls, 'lead');
    expect(more).toEqual([]);
    expect(first).toContain('"send_back"');
    expect(second).toContain('MODEL-1');
    expect(second).not.toContain('MODEL-0');
    expect(second).not.toMatch(/send_back|delegate/u);
    expect(second).toContain('No more work can be given out');
  });

  it('has not finished when it only asked for work that nobody can take', () => {
    const { state } = play(newCouncil(testConfig(openCouncil)), (call, now) => {
      if (call.task.kind === 'plan') return plan;
      return call.task.kind === 'lead'
        ? report('', { send_back: [{ task: 'No such task', instructions: 'Again.' }] })
        : quietScript(call, now);
    });
    expect(materialOf(state)).toEqual(['"Sum up" could not be finished: It delivered no result.']);
  });
});

it('gives each of two members with one role the work that was planned for them', () => {
  const start = newCouncil(
    testConfig((config) => {
      for (const [id, name] of [
        ['lawyer', 'Tax lawyer'],
        ['historian', 'Historian'],
        ['chemist', 'Chemist'],
      ] as const) {
        config.seats.push({ id, name, function: 'specialist', role: 'custom', model: null });
      }
    }),
  );
  const stream = { instructions: 'Do.', role: 'custom' };
  const { calls } = play(start, (call, state) =>
    call.task.kind === 'plan'
      ? planOf([
          { ...stream, id: 'w1', title: 'Reactions' },
          { ...stream, id: 'w2', title: 'The past', member: 'historian' },
          { ...stream, id: 'w3', title: 'The law', member: 'Tax lawyer' },
        ])
      : quietScript(call, state),
  );
  expect(textOf(calls, 'plan')[0]).toContain('"member": "the name of the waiting member');
  expect(
    calls
      .filter((call) => call.task.kind === 'work')
      .map((call) => [call.task.title, call.agent.name])
      .sort(),
  ).toEqual([
    ['Reactions', 'Chemist'],
    ['The law', 'Tax lawyer'],
    ['The past', 'Historian'],
  ]);
});

it('asks for no work where nobody can do any', () => {
  const [asked] = textOf(play(newCouncil(testConfig()), quietScript).calls, 'plan');
  expect(asked).toContain('"workstreams": [],');
  expect(asked).not.toMatch(/a role id from above|same "team"|"web" is true/u);
  const [open] = textOf(play(newCouncil(testConfig(openCouncil)), quietScript).calls, 'plan');
  expect(open).toContain('a role id from above');
  expect(open).not.toContain('"member"');
});

it('tells the adjudicator that nothing will be checked when the person wants to finish', () => {
  const plan = planOf([], { verify: ['The price of option one'] });
  const script: Script = (call, state) =>
    call.task.kind === 'plan' ? plan : quietScript(call, state);
  const { calls } = play(newCouncil(testConfig(undefined, 'research')), script, {
    before: (state) => {
      if (state.stage === 'review') state.wrapUp = 'person';
    },
  });
  expect(textOf(calls, 'verify')).toEqual([]);
  expect(textOf(calls, 'decide')[0]).toContain(
    'Nobody has checked these:\n- The price of option one',
  );
});

it('has an answer corrected with every example that is in it', () => {
  const sample = 'Send this:\n\n```json\n{"claims": ["It rains."]}\n```\n\nIt costs 5.';
  const { calls } = play(newCouncil(testConfig()), (call, state) =>
    call.task.kind === 'decide'
      ? decision(sample, { calculations: [{ claim: 'Cost', expression: '2+2', result: '5' }] })
      : quietScript(call, state),
  );
  const [correct] = calls.filter((call) => call.task.kind === 'correct');
  expect(correct?.prompt.messages[1]?.content).toBe(sample);
});
