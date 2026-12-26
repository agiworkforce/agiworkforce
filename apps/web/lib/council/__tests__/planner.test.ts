import { describe, expect, it } from 'vitest';

import { planCouncil } from '../planner';
import type { CouncilState } from '../state';
import {
  COST,
  decision,
  newCouncil,
  play,
  quietScript,
  report,
  review,
  testConfig,
  testEnv,
  testModel,
  type Script,
} from './council-world';

const major = { severity: 'major', claim: 'It is cheaper', objection: 'No figure supports this' };

function personMessage(state: CouncilState, agentId: string | null, body: string, id = 'm1') {
  if (state.messages.some((message) => message.id === id)) return;
  state.messages.push({
    id,
    kind: 'instruction',
    author: 'person',
    fromAgentId: null,
    toAgentId: agentId,
    team: null,
    taskId: null,
    body,
    handled: false,
    createdAt: Math.max(1, ...state.tasks.map((task) => task.createdAt)) + 1,
  });
}

describe('an ordinary council', () => {
  it('plans, answers at the same time, reviews, decides and ends complete', () => {
    const { state, step, waves } = play(newCouncil(testConfig()), quietScript);
    expect(step).toEqual({ kind: 'end', outcome: 'completed' });
    expect(waves).toEqual([['plan'], ['respond', 'respond'], ['review'], ['decide']]);
    expect(state.answer).toBe('Take option one.');
    expect(state.limitations).toEqual([]);
  });

  it('gives the same step again when a step is repeated', () => {
    const env = testEnv();
    const first = planCouncil(newCouncil(testConfig()), env);
    const again = planCouncil(first.state, env);
    expect(again.step).toEqual(first.step);
    expect(again.state.tasks).toEqual(first.state.tasks);
  });

  it('never starts more at once than it may', () => {
    const config = testConfig((entry) => {
      entry.limits.maxParallel = 2;
    }, 'deep-reasoning');
    const { waves } = play(newCouncil(config), quietScript);
    expect(Math.max(...waves.map((wave) => wave.length))).toBe(2);
    expect(waves.flat().filter((kind) => kind === 'respond')).toHaveLength(4);
  });

  it('goes straight to the answers when the plan cannot be read', () => {
    const { state, step } = play(newCouncil(testConfig()), (call, state) =>
      call.task.kind === 'plan' ? 'I think we should begin.' : quietScript(call, state),
    );
    expect(step).toEqual({ kind: 'end', outcome: 'completed' });
    expect(state.plan?.standard).toBe(true);
    expect(state.limitations).toEqual([
      {
        text: 'The architect’s plan could not be used, so the standard one was.',
        material: false,
        about: 'plan',
      },
    ]);
  });
});

describe('independence', () => {
  const secret: Script = (call, state) => {
    if (call.task.kind === 'plan') {
      return JSON.stringify({
        objective: 'Choose',
        approach: 'APPROACH-SECRET',
        workstreams: [
          { id: 'a', title: 'Look up', instructions: 'Do', role: 'researcher' },
          { id: 'b', title: 'Design', instructions: 'Do', role: 'software-architect' },
        ],
      });
    }
    if (call.task.kind === 'work') {
      return call.agent.role === 'researcher'
        ? report('FINDING', { messages: [{ to: 'everyone', body: 'MESSAGE-SECRET' }] })
        : 'DESIGN-SECRET';
    }
    if (call.task.kind === 'respond') return `ANSWER-OF-${call.agent.key}`;
    return quietScript(call, state);
  };

  it('keeps every other answer, message, design and the plan out of a first answer', () => {
    const config = testConfig(undefined, 'software-engineering');
    const { calls } = play(newCouncil(config), secret);
    const answers = calls.filter((call) => call.task.kind === 'respond');
    expect(answers).toHaveLength(3);
    for (const call of answers) {
      expect(call.text).toContain('FINDING');
      expect(call.text).not.toMatch(/ANSWER-OF|MESSAGE-SECRET|DESIGN-SECRET|APPROACH-SECRET/u);
    }
  });

  it('shows the critics letters, not names, and never a model its own answer', () => {
    const config = testConfig((entry) => {
      entry.seats = entry.seats.map((seat) =>
        seat.function === 'reviewer' || seat.id === 'responder-1'
          ? { ...seat, model: testModel(0) }
          : seat,
      );
    }, 'research');
    const { calls, state } = play(newCouncil(config), secret);
    const reviewed = calls.find((call) => call.task.kind === 'review');
    const own = state.agents.find((agent) => agent.key === 'responder-1');
    expect(reviewed?.text).not.toContain('ANSWER-OF-responder-1');
    expect(reviewed?.text).toContain('ANSWER-OF-responder-2');
    expect(reviewed?.text).not.toContain(`<answer_${own?.answerLabel}>`);
    for (const agent of state.agents) expect(reviewed?.text).not.toContain(agent.model);
  });

  it('keeps the request word for word in every call', () => {
    const { calls } = play(newCouncil(testConfig(undefined, 'deep-reasoning')), quietScript);
    for (const call of calls) {
      expect(call.text).toContain(
        '<request>\nWhich of the two options should we take?\n</request>',
      );
    }
  });
});

describe('review and revision', () => {
  const objecting: Script = (call, state) => {
    if (call.task.kind === 'review' && call.task.round === 0) {
      return review([
        { label: 'A', score: 8 },
        { label: 'B', score: 3, objections: [major, { severity: 'minor', objection: 'Wordy' }] },
      ]);
    }
    if (call.task.kind === 'revise') return 'CORRECTED';
    return quietScript(call, state);
  };

  it('sends only the author objected to the objections to that answer', () => {
    const { calls, state } = play(newCouncil(testConfig()), objecting);
    const revisions = calls.filter((call) => call.task.kind === 'revise');
    expect(revisions).toHaveLength(1);
    expect(revisions[0]?.agent.key).toBe(
      state.agents.find((agent) => agent.answerLabel === 'B')?.key,
    );
    expect(revisions[0]?.text).toContain('No figure supports this');
    expect(revisions[0]?.text).not.toContain('Wordy');
    const decided = calls.find((call) => call.task.kind === 'decide');
    expect(decided?.text).toContain('CORRECTED');
  });

  it('does not look again when no round is left, and looks only at what changed when one is', () => {
    const once = play(newCouncil(testConfig()), objecting);
    expect(once.waves.flat().filter((kind) => kind === 'review')).toHaveLength(1);
    const twice = play(
      newCouncil(testConfig((config) => (config.limits.reviewRounds = 2))),
      objecting,
    );
    const reviews = twice.calls.filter((call) => call.task.kind === 'review');
    expect(reviews).toHaveLength(2);
    expect(reviews[1]?.text).toContain('<answer_B>');
    expect(reviews[1]?.text).not.toContain('<answer_A>');
  });

  it('stops after the rounds it was given, however much the critics object', () => {
    const relentless: Script = (call, state) =>
      call.task.kind === 'review'
        ? review([
            { label: 'A', objections: [major] },
            { label: 'B', objections: [major] },
          ])
        : quietScript(call, state);
    const { waves, step } = play(
      newCouncil(testConfig((config) => (config.limits.reviewRounds = 3))),
      relentless,
    );
    expect(step.kind).toBe('end');
    expect(waves.flat().filter((kind) => kind === 'revise')).toHaveLength(6);
    expect(waves.flat().filter((kind) => kind === 'review')).toHaveLength(3);
  });

  it('skips revision when nothing important was found', () => {
    const { waves } = play(newCouncil(testConfig()), quietScript);
    expect(waves.flat()).not.toContain('revise');
  });

  it('records where the decision went against the majority', () => {
    const config = testConfig(undefined, 'research');
    const { state } = play(newCouncil(config), (call, current) => {
      if (call.task.kind === 'review') {
        return review([{ label: 'A' }, { label: 'B' }, { label: 'C' }], {
          disagreements: [
            {
              topic: 'Cost',
              positions: [
                { label: 'A', position: 'cheaper' },
                { label: 'B', position: 'cheaper' },
                { label: 'C', position: 'dearer' },
              ],
            },
          ],
        });
      }
      if (call.task.kind === 'decide') {
        return decision('It is dearer.', {
          strongest: 'C',
          disagreements: [
            {
              topic: 'Cost',
              resolution: 'C showed the figures',
              basis: 'evidence',
              sided_with: ['C'],
            },
          ],
        });
      }
      return quietScript(call, current);
    });
    expect(state.disagreements).toEqual([
      expect.objectContaining({ topic: 'Cost', minority: true, basis: 'evidence' }),
    ]);
  });

  it('challenges the plan only when somebody sits for it, and revises it only for cause', () => {
    const config = testConfig(undefined, 'product-strategy');
    const quiet = play(newCouncil(config), quietScript);
    expect(quiet.waves.flat()).toContain('challenge');
    expect(quiet.waves.flat()).not.toContain('finalize_plan');
    const loud = play(newCouncil(config), (call, state) =>
      call.task.kind === 'challenge'
        ? '{"objections": [{"severity": "major", "objection": "Wrong question"}]}'
        : quietScript(call, state),
    );
    expect(loud.waves.flat()).toContain('finalize_plan');
    expect(play(newCouncil(testConfig()), quietScript).waves.flat()).not.toContain('challenge');
  });
});

describe('checks', () => {
  it('works sums out again, has the answer corrected once and says what stayed open', () => {
    const wrong = decision('It costs $15,500 a year.', {
      calculations: [{ claim: 'Yearly cost', expression: '1250 * 12', result: '$15,500' }],
    });
    const fixed = play(newCouncil(testConfig()), (call, state) => {
      if (call.task.kind === 'decide') return wrong;
      if (call.task.kind === 'correct') {
        expect(call.text).toContain('1250 * 12 = 15,000, not $15,500');
        return decision('It costs $15,000 a year.', {
          calculations: [{ claim: 'Yearly cost', expression: '1250 * 12', result: '$15,000' }],
        });
      }
      return quietScript(call, state);
    });
    expect(fixed.step).toEqual({ kind: 'end', outcome: 'completed' });
    expect(fixed.state.answer).toBe('It costs $15,000 a year.');
    expect(fixed.state.checks).toEqual([
      expect.objectContaining({ claim: 'Yearly cost', method: 'calculation', result: 'passed' }),
    ]);

    const stubborn = play(newCouncil(testConfig()), (call, state) =>
      call.task.kind === 'decide' || call.task.kind === 'correct'
        ? wrong
        : quietScript(call, state),
    );
    expect(stubborn.step).toEqual({ kind: 'end', outcome: 'partial' });
    expect(stubborn.waves.flat().filter((kind) => kind === 'correct')).toHaveLength(1);
    expect(stubborn.state.checks[0]?.result).toBe('failed');
  });

  it('refuses an address nobody opened and accepts one the council read or was given', () => {
    const config = testConfig(undefined, 'research');
    const { state } = play(
      newCouncil(config, { objective: 'Compare with https://given.example/page' }),
      (call, current) => {
        if (call.task.kind === 'work') {
          return {
            text: 'Found',
            toolsUsed: ['web_search'],
            sources: [{ url: 'https://www.read.example/a/?utm_source=x', title: 'Read' }],
          };
        }
        if (call.task.kind === 'decide') {
          return decision(
            'See https://read.example/a and https://given.example/page and https://made-up.example/x.',
          );
        }
        if (call.task.kind === 'correct') return decision('See https://read.example/a.');
        return quietScript(call, current);
      },
    );
    expect(state.answer).toBe('See https://read.example/a.');
    expect(state.checks.filter((check) => check.method === 'source')).toEqual([
      expect.objectContaining({ claim: 'https://read.example/a', result: 'passed' }),
    ]);
  });

  it('does not count one model agreeing with another as a confirmation', () => {
    const config = testConfig(undefined, 'research');
    const agreeing = play(newCouncil(config), quietScript);
    expect(agreeing.state.checks).toEqual([
      expect.objectContaining({ method: 'model', result: 'not_checked' }),
    ]);
    const tested = play(newCouncil(config), (call, state) => {
      const reply = quietScript(call, state);
      return call.task.kind === 'verify' && typeof reply === 'string'
        ? { text: reply, toolsUsed: ['web_search'] }
        : reply;
    });
    expect(tested.state.checks).toEqual([
      expect.objectContaining({ method: 'tool', result: 'passed' }),
    ]);
  });
});

describe('teams', () => {
  const team = (over: Record<string, unknown> = {}) =>
    JSON.stringify({
      objective: 'Build it',
      approach: 'Split it',
      workstreams: [
        {
          id: 'w1',
          title: 'Backend',
          instructions: 'Do',
          role: 'software-developer',
          team: 'Build',
        },
        { id: 'w2', title: 'Tests', instructions: 'Do', role: 'quality-analyst', team: 'Build' },
        {
          id: 'w3',
          title: 'Combine',
          instructions: 'Join',
          role: 'software-architect',
          team: 'Build',
          lead: true,
        },
      ],
      ...over,
    });
  const wide = () => testConfig((config) => (config.limits.maxAgents = 16), 'product-strategy');

  it('gives each member its own agent and lets the lead work last', () => {
    const { state, waves } = play(
      newCouncil(testConfig(undefined, 'software-engineering')),
      (call, s) => (call.task.kind === 'plan' ? team() : quietScript(call, s)),
    );
    const work = state.tasks.filter((task) => task.stage === 'work');
    expect(new Set(work.map((task) => task.agentId)).size).toBe(work.length);
    const lead = work.find((task) => task.kind === 'lead');
    expect(lead?.dependsOn).toHaveLength(2);
    const order = waves.flat();
    expect(order.indexOf('lead')).toBeGreaterThan(order.lastIndexOf('work'));
    // The seat the person filled themselves is given work even though the plan forgot it.
    expect(work.some((task) => task.agentId === 'agent-security-reviewer-2')).toBe(true);
  });

  it('holds a member’s work for review and sends it back once', () => {
    const seen: string[] = [];
    const { state, waves } = play(newCouncil(wide()), (call, s) => {
      seen.push(
        ...s.tasks.filter((task) => task.status === 'under_review').map((task) => task.title),
      );
      if (call.task.kind === 'plan') return team();
      if (call.task.kind === 'lead') {
        return report('Joined', {
          send_back: [{ task: 'Tests', instructions: 'Cover the empty case' }],
        });
      }
      return quietScript(call, s);
    });
    expect(seen).toContain('Backend');
    expect(waves.flat().filter((kind) => kind === 'lead')).toHaveLength(2);
    const again = state.tasks.filter((task) => task.title === 'Tests');
    expect(again).toHaveLength(2);
    expect(again[1]?.assignment).toContain('Cover the empty case');
    expect(state.tasks.every((task) => task.status !== 'under_review')).toBe(true);
  });

  it('adds agents for a lead within the limits and refuses past them', () => {
    const greedy: Script = (call, s) => {
      if (call.task.kind === 'plan') return team();
      if (call.task.kind === 'lead') {
        return report('Joined', {
          delegate: Array.from({ length: 4 }, (_, index) => ({
            role: 'researcher',
            title: `Extra ${index}`,
            instructions: 'Look',
          })),
        });
      }
      return quietScript(call, s);
    };
    const { state, step } = play(newCouncil(wide()), greedy);
    expect(step.kind).toBe('end');
    expect(state.agents.length).toBe(16);
    const lead = state.agents.find((agent) => agent.isLead);
    const added = state.agents.filter((agent) => agent.parentId === lead?.id);
    expect(added.length).toBeGreaterThan(0);
    expect(added.every((agent) => agent.depth === 2)).toBe(true);
    expect(
      state.messages.some(
        (message) => message.author === 'council' && message.body.includes('was not started'),
      ),
    ).toBe(true);
  });

  it('adds nobody when the person turned that off', () => {
    const config = testConfig((entry) => (entry.delegation = false), 'software-engineering');
    const { state } = play(newCouncil(config), (call, s) =>
      call.task.kind === 'plan' ? team() : quietScript(call, s),
    );
    expect(state.agents).toHaveLength(config.seats.length);
    expect(state.limitations.map((entry) => entry.text).join()).toContain('was left out');
  });

  it('puts a blocked task to the architect once and says when it stays undone', () => {
    const blocked: Script = (call, s) => {
      if (call.task.kind === 'plan') return team();
      if (call.task.kind === 'work' && call.task.title === 'Backend') {
        return report('', { blocked: 'No access to the schema' });
      }
      return quietScript(call, s);
    };
    const { state, step, waves } = play(newCouncil(wide()), blocked);
    expect(waves.flat().filter((kind) => kind === 'replan')).toHaveLength(1);
    expect(step).toEqual({ kind: 'end', outcome: 'partial' });
    expect(state.limitations.some((entry) => entry.text.includes('No access to the schema'))).toBe(
      true,
    );
  });

  it('starts a blocked task again when the architect says how', () => {
    let tries = 0;
    const { state, step } = play(newCouncil(wide()), (call, s) => {
      if (call.task.kind === 'plan') return team();
      if (call.task.kind === 'work' && call.task.title === 'Backend') {
        tries += 1;
        return tries === 1 ? report('', { blocked: 'Unclear' }) : 'BACKEND-DONE';
      }
      if (call.task.kind === 'replan') {
        return JSON.stringify({
          tasks: [{ task: 'Backend', action: 'retry', instructions: 'Use the first option' }],
        });
      }
      if (call.task.kind === 'lead') expect(call.text).toContain('BACKEND-DONE');
      return quietScript(call, s);
    });
    expect(step).toEqual({ kind: 'end', outcome: 'completed' });
    expect(tries).toBe(2);
    expect(state.tasks.some((task) => task.assignment.includes('Use the first option'))).toBe(true);
  });

  it('delivers a message to its reader and to nobody who answers or decides', () => {
    const { calls } = play(newCouncil(testConfig(undefined, 'software-engineering')), (call, s) => {
      if (call.task.kind === 'plan') return team();
      if (call.task.title === 'Backend') {
        return report('Built', {
          messages: [
            { to: 'Software architect', body: 'PORT-IS-8080' },
            { to: 'Adjudicator', body: 'PICK-MINE' },
          ],
        });
      }
      return quietScript(call, s);
    });
    expect(calls.find((call) => call.task.kind === 'lead')?.text).toContain('PORT-IS-8080');
    expect(calls.map((call) => call.text).join()).not.toContain('PICK-MINE');
  });

  it('drops a circular dependency instead of waiting for it', () => {
    const { step } = play(newCouncil(wide()), (call, s) =>
      call.task.kind === 'plan'
        ? JSON.stringify({
            approach: 'x',
            workstreams: [
              { id: 'a', title: 'One', instructions: 'x', role: 'researcher', depends_on: ['b'] },
              { id: 'b', title: 'Two', instructions: 'x', role: 'strategist', depends_on: ['a'] },
            ],
          })
        : quietScript(call, s),
    );
    expect(step.kind).toBe('end');
  });
});

describe('when things fail', () => {
  it('goes on without a responder that cannot answer and says so', () => {
    const { step, state } = play(newCouncil(testConfig(undefined, 'research')), (call, s) =>
      call.agent.key === 'responder-1' ? { fail: 'Unavailable' } : quietScript(call, s),
    );
    expect(step).toEqual({ kind: 'end', outcome: 'partial' });
    expect(state.limitations.map((entry) => entry.text)).toContain(
      '1 of 3 responders did not answer.',
    );
  });

  it('ends as failed, with no answer, when nobody answers', () => {
    const { step, state } = play(newCouncil(testConfig()), (call, s) =>
      call.task.kind === 'respond' ? { fail: 'Unavailable' } : quietScript(call, s),
    );
    expect(step).toEqual({ kind: 'end', outcome: 'failed' });
    expect(state.answer).toBeNull();
  });

  it('is not complete when no critic could read the answers', () => {
    const { step } = play(newCouncil(testConfig()), (call, s) =>
      call.task.kind === 'review' ? { fail: 'Unavailable' } : quietScript(call, s),
    );
    expect(step).toEqual({ kind: 'end', outcome: 'partial' });
  });

  it('replaces the adjudicator once and names the replacement', () => {
    let tries = 0;
    const { step, state } = play(newCouncil(testConfig()), (call, s) => {
      if (call.task.kind !== 'decide') return quietScript(call, s);
      tries += 1;
      return tries === 1 ? { fail: 'Unavailable' } : decision('Take option two.');
    });
    expect(step).toEqual({ kind: 'end', outcome: 'completed' });
    const chair = state.agents.find((agent) => agent.function === 'adjudicator');
    expect(chair).toMatchObject({ model: testModel(5) });
    expect(chair?.replacedModel).not.toBeNull();
  });

  it('gives the best rated answer when nobody can decide', () => {
    const { step, state } = play(newCouncil(testConfig()), (call, s) => {
      if (call.task.kind === 'decide') return { fail: 'Unavailable' };
      if (call.task.kind === 'review') {
        return review([
          { label: 'A', score: 4 },
          { label: 'B', score: 9 },
        ]);
      }
      if (call.task.kind === 'respond') return `FROM-${call.agent.answerLabel}`;
      return quietScript(call, s);
    });
    expect(step).toEqual({ kind: 'end', outcome: 'partial' });
    expect(state.answer).toBe('FROM-B');
  });

  it('picks up a task whose process went away, and waits for one still running', () => {
    const env = testEnv();
    const move = planCouncil(newCouncil(testConfig()), env);
    const [task] = move.state.tasks;
    if (!task) throw new Error('No task');
    task.status = 'in_progress';
    task.leaseExpiresAt = env.now + 5_000;
    expect(planCouncil(move.state, env).step).toEqual({ kind: 'wait', ms: 5_000 });
    expect(planCouncil(move.state, { ...env, now: env.now + 5_001 }).step).toEqual({
      kind: 'run',
      taskIds: [task.id],
    });
  });

  it('waits for a retry that is not due yet', () => {
    const env = testEnv();
    const move = planCouncil(newCouncil(testConfig()), env);
    const [task] = move.state.tasks;
    if (!task) throw new Error('No task');
    task.status = 'pending';
    task.notBefore = env.now + 8_000;
    expect(planCouncil(move.state, env).step).toEqual({ kind: 'wait', ms: 8_000 });
  });
});

describe('the limit', () => {
  it('never lets what is started exceed it', () => {
    for (const limit of [40_000, 55_000, 70_000, 95_000, 130_000]) {
      const start = newCouncil(testConfig(undefined, 'research'), { spendLimitMicrousd: limit });
      const { state } = play(start, quietScript, {
        before: (current) => {
          const spent = current.tasks.reduce((total, task) => total + task.chargeMicrousd, 0);
          expect(spent).toBeLessThanOrEqual(limit);
        },
      });
      for (const task of state.tasks) {
        if (task.allowanceMicrousd !== null)
          expect(task.allowanceMicrousd).toBeLessThanOrEqual(limit);
      }
    }
  });

  it('keeps enough for the final decision and leaves out what does not fit', () => {
    // Room for the plan, two answers, one review and the decision, and nothing else.
    const start = newCouncil(testConfig(), { spendLimitMicrousd: 5 * COST });
    const { state, step, waves } = play(start, (call, s) =>
      call.task.kind === 'review'
        ? review([
            { label: 'A', objections: [major] },
            { label: 'B', objections: [major] },
          ])
        : quietScript(call, s),
    );
    expect(waves.flat()).toContain('decide');
    expect(waves.flat()).not.toContain('revise');
    expect(step).toEqual({ kind: 'end', outcome: 'partial' });
    expect(state.limitations.map((entry) => entry.text).join()).toContain('stay inside the limit');
  });

  it('stops and asks when even the necessary work does not fit', () => {
    const start = newCouncil(testConfig(), { spendLimitMicrousd: 3 * COST });
    const held = play(start, quietScript);
    expect(held.step).toMatchObject({ kind: 'hold', reason: 'spend_limit' });
    const raised = { ...held.state, spendLimitMicrousd: 10 * COST };
    const done = play(raised, quietScript);
    expect(done.step).toEqual({ kind: 'end', outcome: 'completed' });
    const kept = done.state.tasks.filter((task) =>
      held.state.tasks.some((entry) => entry.id === task.id && entry.status === 'completed'),
    );
    expect(kept.length).toBeGreaterThan(0);
    expect(done.calls.some((call) => kept.some((task) => task.id === call.task.id))).toBe(false);
  });

  it('holds one agent to its share', () => {
    const config = testConfig((entry) => (entry.limits.agentSharePercent = 10));
    const { step } = play(newCouncil(config, { spendLimitMicrousd: 50_000 }), quietScript);
    expect(step).toMatchObject({
      kind: 'hold',
      reason: 'spend_limit',
      message: expect.stringContaining('An agent used its share'),
    });
  });

  it('decides with what it has when time or tokens run out', () => {
    const { state, waves, step } = play(
      newCouncil(testConfig(undefined, 'research')),
      quietScript,
      {
        before: (current, calls) => {
          if (calls.length > 0) current.activeMs = 10_000 * 60_000;
        },
      },
    );
    expect(waves.flat()).toContain('decide');
    expect(waves.flat()).not.toContain('work');
    expect(state.wrapUp).toBe('time_limit');
    expect(step).toEqual({ kind: 'end', outcome: 'partial' });
  });
});

describe('the person stays in control', () => {
  it('pauses at the next step and goes on without repeating anything', () => {
    const paused = play(newCouncil(testConfig()), quietScript, {
      before: (state, calls) => {
        if (calls.length >= 3) state.pauseRequested = true;
      },
    });
    expect(paused.step).toMatchObject({ kind: 'hold', reason: 'person' });
    const resumed = play({ ...paused.state, pauseRequested: false }, quietScript);
    expect(resumed.step).toEqual({ kind: 'end', outcome: 'completed' });
    const before = new Set(paused.calls.map((call) => call.task.key));
    expect(resumed.calls.some((call) => before.has(call.task.key))).toBe(false);
  });

  it('ends at once when stopped', () => {
    const { step, calls } = play(newCouncil(testConfig()), quietScript, {
      before: (state, made) => {
        state.cancelRequested = made.length >= 1;
      },
    });
    expect(step).toEqual({ kind: 'end', outcome: 'cancelled' });
    expect(calls).toHaveLength(1);
  });

  it('waits for the plan to be approved', () => {
    const start = newCouncil(testConfig((config) => (config.approvePlan = true)));
    const held = play(start, quietScript);
    expect(held.step).toMatchObject({ kind: 'hold', reason: 'plan_approval' });
    expect(held.calls).toHaveLength(1);
    expect(play({ ...held.state, planApproved: true }, quietScript).step.kind).toBe('end');
  });

  it('waits for a paused agent and goes on without a stopped one', () => {
    const start = newCouncil(testConfig(undefined, 'research'));
    const pause = (state: CouncilState, control: 'paused' | 'cancelled' | 'active') => {
      const agent = state.agents.find((entry) => entry.key === 'responder-2');
      if (agent) agent.control = control;
    };
    const held = play(start, quietScript, { before: (state) => pause(state, 'paused') });
    expect(held.step).toMatchObject({ kind: 'hold', reason: 'agent_paused' });
    const stopped = play(held.state, quietScript, { before: (state) => pause(state, 'cancelled') });
    expect(stopped.step).toEqual({ kind: 'end', outcome: 'partial' });
    const resumed = play(held.state, quietScript, { before: (state) => pause(state, 'active') });
    expect(resumed.step).toEqual({ kind: 'end', outcome: 'completed' });
  });

  it('finishes early with the answers there are', () => {
    const { step, waves } = play(newCouncil(testConfig(undefined, 'deep-reasoning')), quietScript, {
      before: (state, calls) => {
        if (calls.filter((call) => call.task.kind === 'respond').length > 0)
          state.wrapUp = 'person';
      },
    });
    expect(waves.flat()).not.toContain('review');
    expect(waves.flat()).toContain('decide');
    expect(step).toEqual({ kind: 'end', outcome: 'partial' });
  });

  it('puts a message to everyone into every later call, word for word', () => {
    const { calls } = play(newCouncil(testConfig()), quietScript, {
      before: (state, made) => {
        if (made.length === 1) personMessage(state, null, 'Assume we have ten users.');
      },
    });
    for (const call of calls.slice(1)) expect(call.text).toContain('Assume we have ten users.');
  });

  it('gives an agent that is done another turn for a message to it alone', () => {
    const { calls, state } = play(
      newCouncil(testConfig()),
      (call, current) =>
        call.task.kind === 'follow_up' ? 'WITH-YOUR-POINT' : quietScript(call, current),
      {
        before: (current, made) => {
          if (made.filter((call) => call.task.kind === 'respond').length === 2) {
            personMessage(current, 'agent-responder-1', 'What about cost?');
          }
        },
      },
    );
    const follow = calls.filter((call) => call.task.kind === 'follow_up');
    expect(follow).toHaveLength(1);
    expect(follow[0]?.text).toContain('What about cost?');
    expect(calls.find((call) => call.task.kind === 'decide')?.text).toContain('WITH-YOUR-POINT');
    const other = calls.filter((call) => call.agent.key === 'responder-2');
    expect(other.every((call) => !call.text.includes('What about cost?'))).toBe(true);
    expect(state.messages.every((message) => message.handled)).toBe(true);
  });

  it('lets a message to the architect change the work', () => {
    const config = testConfig(undefined, 'product-strategy');
    const { waves, calls, step } = play(newCouncil(config), quietScript, {
      before: (state, made) => {
        if (made.some((call) => call.task.kind === 'work')) {
          personMessage(state, 'agent-architect', 'Leave out pricing.');
        }
      },
    });
    expect(waves.flat().filter((kind) => kind === 'replan')).toHaveLength(1);
    expect(calls.find((call) => call.task.kind === 'replan')?.text).toContain('Leave out pricing.');
    expect(calls.find((call) => call.task.kind === 'respond')?.text).toContain(
      'Leave out pricing.',
    );
    expect(step.kind).toBe('end');
  });
});
