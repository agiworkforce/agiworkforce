import { describe, expect, it } from 'vitest';

import { carriedTasks, firstGap } from '../carry';
import type { CouncilState } from '../state';
import {
  newCouncil,
  play,
  PLAN,
  quietScript,
  testConfig,
  testEnv,
  type Call,
  type Script,
} from './council-world';

/** What a council that goes on from an ended one does again, and what it keeps. */

function goOn(ended: CouncilState, script: Script = quietScript) {
  const fresh = newCouncil(ended.config);
  return play(
    {
      ...fresh,
      continuedFromRunId: ended.runId,
      agents: structuredClone(ended.agents).map((agent) => ({
        ...agent,
        control: agent.control === 'cancelled' ? ('cancelled' as const) : ('active' as const),
      })),
      tasks: structuredClone(carriedTasks(ended)),
      planApproved: true,
    },
    script,
    { env: testEnv({ now: 1_000_000 }) },
  );
}

/** Ends a council the way a stop does: what has no result yet is cancelled. */
function stopped(state: CouncilState): CouncilState {
  const now = structuredClone(state);
  now.outcome = 'cancelled';
  for (const task of now.tasks) {
    if (['pending', 'assigned', 'in_progress', 'blocked'].includes(task.status)) {
      Object.assign(task, { status: 'cancelled', completedAt: 2_000 });
    }
  }
  return now;
}

const planWith = (workstreams: unknown[]) => JSON.stringify({ ...JSON.parse(PLAN), workstreams });
const kinds = (calls: readonly Call[]) => calls.map((call) => call.task.kind);
const readersOf = (calls: readonly Call[], text: string) =>
  calls.filter((call) => call.text.includes(text)).map((call) => call.task.kind);

const deep = () => testConfig(undefined, 'deep-reasoning');
const open = (starter?: string) =>
  testConfig((config) => {
    config.delegation = true;
    config.limits.maxAgents = 12;
  }, starter);

describe('a plan that was not examined to the end', () => {
  const objecting: Script = (call, state) =>
    call.task.kind === 'challenge'
      ? '{"verdict": "No", "objections": [{"severity": "critical", "objection": "IT ANSWERS ANOTHER QUESTION", "instead": "Ask again"}]}'
      : quietScript(call, state);

  it.each(['challenge', 'finalize_plan'])('is, when the %s was cut off', (cut) => {
    let caught: CouncilState | null = null;
    play(newCouncil(deep()), objecting, {
      before: (state) => {
        if (!caught && state.tasks.some((task) => task.kind === cut)) caught = state;
      },
    });
    const ended = structuredClone(caught!);
    const task = ended.tasks.find((entry) => entry.kind === cut)!;
    Object.assign(task, { status: 'cancelled', output: '', structured: null });
    const { calls, step } = goOn(stopped(ended), objecting);
    expect(kinds(calls)).toContain('finalize_plan');
    expect(readersOf(calls, 'IT ANSWERS ANOTHER QUESTION')).toContain('finalize_plan');
    expect(step).toEqual({ kind: 'end', outcome: 'completed' });
  });

  it('is examined first when the council was told to finish before that', () => {
    const first = play(newCouncil(deep()), quietScript, {
      before: (state) => {
        if (state.tasks.some((task) => task.kind === 'plan')) state.wrapUp = 'person';
      },
    });
    expect(first.state.plan?.standard).toBe(false);
    expect(kinds(first.calls)).not.toContain('challenge');
    expect(first.step).toEqual({ kind: 'end', outcome: 'partial' });
    const next = kinds(goOn(first.state).calls);
    expect(next[0]).toBe('challenge');
    // The answers were written before anybody had examined the plan they follow.
    expect(next).toContain('respond');
  });

  it('is left as it is when its examiner failed, which the report says', () => {
    const { state } = play(newCouncil(deep()), (call, now) =>
      call.task.kind === 'challenge' ? { fail: 'It is busy.' } : quietScript(call, now),
    );
    expect(firstGap(state)).toBeNull();
  });
});

describe('work that is done again', () => {
  const chain = planWith([
    { id: 'w1', title: 'Rules', instructions: 'Find the rules.', role: 'researcher' },
    {
      id: 'w2',
      title: 'Meaning',
      instructions: 'Say what they mean.',
      role: 'data-analyst',
      depends_on: ['w1'],
    },
  ]);
  const script =
    (lost: boolean): Script =>
    (call, state) => {
      if (call.task.kind === 'plan') return chain;
      if (call.task.kind === 'follow_up') return 'WITHOUT THE RULES';
      if (call.task.kind !== 'work') return quietScript(call, state);
      if (call.task.title === 'Rules') return lost ? { fail: 'It is busy.' } : 'THE RULES';
      return call.text.includes('THE RULES') ? 'MEANING FROM THE RULES' : 'A GUESS';
    };

  it('takes the place of what its agent said without it, a later answer to a message included', () => {
    let told = false;
    const first = play(newCouncil(open()), script(true), {
      before: (state) => {
        const done = state.tasks.find((task) => task.title === 'Meaning' && task.output);
        if (told || !done) return;
        told = true;
        state.messages.push({
          id: 'later',
          kind: 'instruction',
          author: 'person',
          fromAgentId: null,
          toAgentId: done.agentId,
          team: null,
          taskId: null,
          body: 'Shorter, please.',
          handled: false,
          createdAt: 2_000,
        });
      },
    });
    expect(kinds(first.calls)).toContain('follow_up');
    const { calls } = goOn(first.state, script(false));
    expect(readersOf(calls, 'WITHOUT THE RULES')).toEqual([]);
    expect(readersOf(calls, 'MEANING FROM THE RULES')).toEqual(
      expect.arrayContaining(['respond', 'review', 'decide']),
    );
  });

  it('is not asked of somebody the person stopped, whose result stays', () => {
    const first = play(newCouncil(open()), script(true));
    const state = structuredClone(first.state);
    const author = state.tasks.find((task) => task.title === 'Meaning')!.agentId;
    state.agents.find((agent) => agent.id === author)!.control = 'cancelled';
    const { calls } = goOn(state, script(false));
    expect(readersOf(calls, 'A GUESS')).toEqual(expect.arrayContaining(['respond', 'decide']));
  });

  it('has a lead report once more, and not each of its reports', () => {
    const team = planWith([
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
    ]);
    const leading =
      (lost: boolean): Script =>
      (call, state) => {
        if (call.task.kind === 'plan') return team;
        if (call.task.kind === 'work') {
          return lost && call.task.title === 'Rules' && call.task.round === 0
            ? { fail: 'It is busy.' }
            : 'WORK';
        }
        if (call.task.kind !== 'lead') return quietScript(call, state);
        const first = call.task.round === state.tasks.find((task) => task.kind === 'lead')!.round;
        return lost && first
          ? `SUM\n\n\`\`\`council\n${JSON.stringify({
              delegate: [{ role: 'data-analyst', title: 'Fines', instructions: 'Look.' }],
            })}\n\`\`\``
          : 'SUM';
      };
    const first = play(newCouncil(open()), leading(true));
    expect(first.calls.filter((call) => call.task.kind === 'lead')).toHaveLength(2);
    const { calls } = goOn(first.state, leading(false));
    expect(calls.filter((call) => call.task.kind === 'lead')).toHaveLength(1);
  });
});
