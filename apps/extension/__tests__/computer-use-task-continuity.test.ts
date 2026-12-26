// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createScriptedAgentRun } from './fixtures/scripted-agent-run';

const run = await vi.hoisted(async () =>
  (await import('./fixtures/scripted-agent-run')).createScriptedAgentRun(),
);

import { BROWSER_TASK_STEPS_BEFORE_PAUSE } from '@agiworkforce/cloud-contracts';
import { DEFAULT_MAX_AGENT_STEPS, runAgentLoop } from '../src/features/computer-use/agentLoop';

type Scripted = ReturnType<typeof createScriptedAgentRun>;
const TAB = 42;
const click = { calls: [['click', { index: 1, commits: 'none' }]] } as const;

beforeEach(() => (run as Scripted).reset());

describe('a task that uses its steps', () => {
  it('has room for real work before it pauses', () => {
    expect(DEFAULT_MAX_AGENT_STEPS).toBe(BROWSER_TASK_STEPS_BEFORE_PAUSE);
    expect(DEFAULT_MAX_AGENT_STEPS).toBeGreaterThanOrEqual(100);
  });

  it('waits for the person, then goes on with everything it did still in its history', async () => {
    run.model([click, click, click, click, { text: 'All four are done.' }]);
    const paused: number[] = [];
    const usage: Array<[number, number]> = [];
    let goOn: () => void = () => undefined;
    const result = runAgentLoop('Press submit four times', TAB, {
      maxSteps: 2,
      onUsageUpdate: ({ stepsUsed, maxSteps }) => usage.push([stepsUsed, maxSteps]),
      onStepLimit: (stepsUsed) => {
        paused.push(stepsUsed);
        return new Promise((resolve) => (goOn = resolve));
      },
    });
    await vi.waitFor(() => expect(paused).toEqual([2]));
    expect(run.requests).toHaveLength(2);
    goOn();
    await vi.waitFor(() => expect(paused).toEqual([2, 4]));
    goOn();
    await expect(result).resolves.toMatchObject({
      finalMessage: 'All four are done.',
      cappedAtMaxSteps: false,
      stepsUsed: 5,
    });
    const last = run.requests.at(-1)!;
    expect(run.toolResults(last)).toHaveLength(4);
    expect(JSON.stringify(last.messages)).toContain('Do not repeat what is already done');
    expect(usage).toEqual([
      [1, 2],
      [2, 2],
      [3, 4],
      [4, 4],
      [5, 6],
    ]);
  });

  it('ends there when nobody can be asked, and says it is unfinished', async () => {
    run.model([click]);
    const result = await runAgentLoop('Press submit forever', TAB, { maxSteps: 2 });
    expect(result).toMatchObject({ cappedAtMaxSteps: true, stepsUsed: 2 });
  });

  it('ends with the reason when the pause ends without the person', async () => {
    run.model([click]);
    await expect(
      runAgentLoop('Press submit forever', TAB, {
        maxSteps: 1,
        onStepLimit: async () => {
          throw new Error('Nobody handed the page back.');
        },
      }),
    ).rejects.toThrow('Nobody handed the page back.');
  });
});

describe('a task that reads through a long page', () => {
  const readFrom = (element: number) => ({ calls: [['read_dom', { element }]] }) as const;

  it('goes on reading a page that holds still, part after part', async () => {
    run.model([
      ...Array.from({ length: 12 }, (_, part) => readFrom(1 + part * 20)),
      { text: 'I read all of it.' },
    ]);
    const result = await runAgentLoop('Read the whole directory', TAB);
    expect(result).toMatchObject({ finalMessage: 'I read all of it.', stepsUsed: 13 });
    const starts = run
      .sent('Runtime.evaluate')
      .map((params) => /\)\((\{"element":\d+\})/u.exec(String(params['expression']))?.[1])
      .filter(Boolean);
    expect(starts).toContain('{"element":221}');
  }, 20_000);

  it('still stops a task that reads the same part again and again', async () => {
    run.model([readFrom(20)]);
    const result = await runAgentLoop('Read the whole directory', TAB);
    expect(result.finalMessage).toContain('did not change over');
    expect(result.stepsUsed).toBeLessThanOrEqual(9);
  });

  it('refuses a part the page never offered instead of reading the first one', async () => {
    run.model([
      { calls: [['read_dom', { start: 5, element: 5 }]] },
      { calls: [['read_dom', { element: 0 }]] },
      { text: 'Done.' },
    ]);
    const result = await runAgentLoop('Read on', TAB);
    const [both, zero] = run.toolResults(run.requests.at(-1)!);
    expect(both).toContain('not both');
    expect(zero).toContain('whole numbers');
    expect(result.finalMessage).toBe('Done.');
  });
});
