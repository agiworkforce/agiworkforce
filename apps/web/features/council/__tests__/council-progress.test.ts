import { describe, expect, it } from 'vitest';

import { agentsAtWork, stageProgress, taskBoard, waitsFor } from '../lib/council-progress';
import { runFixture, settledRun, taskId } from './council-fixtures';

describe('council progress', () => {
  it('says which stage is on, which were passed over and which come later', () => {
    const states = Object.fromEntries(
      stageProgress(runFixture()).map(({ stage, state }) => [stage, state]),
    );
    expect(states).toEqual({
      plan: 'done',
      challenge: 'skipped',
      work: 'done',
      respond: 'current',
      review: 'upcoming',
      revise: 'upcoming',
      decide: 'upcoming',
      verify: 'upcoming',
    });
  });

  it('promises no later stage once the council has ended', () => {
    const run = runFixture({ outcome: 'cancelled', state: 'cancelled', stage: 'done' });
    const states = new Map(stageProgress(run).map(({ stage, state }) => [stage, state]));
    expect(states.get('work')).toBe('done');
    expect(states.get('decide')).toBe('skipped');
    expect([...states.values()]).not.toContain('upcoming');
    expect(stageProgress(settledRun()).some(({ state }) => state === 'current')).toBe(false);
  });

  it('groups tasks by status with what moves first', () => {
    const board = taskBoard(runFixture());
    expect(board.map(({ status, tasks }) => [status, tasks.length])).toEqual([
      ['in_progress', 3],
      ['blocked', 1],
      ['pending', 1],
      ['completed', 2],
    ]);
  });

  it('names only the unfinished tasks another one waits for', () => {
    const run = runFixture();
    run.tasks = run.tasks.map((task) =>
      task.id === taskId(2) ? { ...task, status: 'completed' } : task,
    );
    const review = run.tasks.find((task) => task.id === taskId(5))!;
    expect(waitsFor(run, review)).toEqual(['Answer the request']);
    expect(agentsAtWork(run)).toHaveLength(3);
  });
});
