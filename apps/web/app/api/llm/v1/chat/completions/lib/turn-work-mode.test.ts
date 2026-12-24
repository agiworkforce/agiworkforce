import { describe, expect, it } from 'vitest';
import {
  WORK_MODE_HEADER,
  WORK_WITHHELD_HEADER,
  MAX_AGIWORK_GOAL_CHARS,
} from '@agiworkforce/cloud-contracts';

import {
  addWorkModeHeaders,
  autoWorkGoal,
  demoteAutoPromotedWork,
  resolveTurnWorkMode,
  type TurnWorkModeInput,
} from './turn-work-mode';

const TASK =
  'Research the five biggest CRM vendors, compare their pricing and features, then build a spreadsheet and write a one-page summary report.';
const QUESTION = 'What are autonomous agents?';

function input(overrides: Partial<TurnWorkModeInput>): TurnWorkModeInput {
  return {
    requested: 'auto',
    lastUserText: TASK,
    planTier: 'premium',
    workspaceAllowsWork: true,
    research: false,
    ...overrides,
  };
}

describe('resolveTurnWorkMode', () => {
  it.each([
    ['explicit chat stays chat', input({ requested: 'chat' }), 'chat', false, null],
    [
      'explicit Work stays Work',
      input({ requested: 'agiwork', planTier: 'basic' }),
      'agiwork',
      false,
      null,
    ],
    ['an omitted mode stays omitted', input({ requested: undefined }), undefined, false, null],
    ['a task on Premium becomes Work', input({}), 'agiwork', true, null],
    ['a task on Max becomes Work', input({ planTier: 'max' }), 'agiwork', true, null],
    ['a question on Premium stays chat', input({ lastUserText: QUESTION }), 'chat', false, null],
    [
      'a task on Basic is chat with the plan notice',
      input({ planTier: 'basic' }),
      'chat',
      false,
      'plan_required',
    ],
    [
      'a task on Free is chat with the plan notice',
      input({ planTier: 'free' }),
      'chat',
      false,
      'plan_required',
    ],
    [
      'a question on Free has no notice',
      input({ planTier: 'free', lastUserText: QUESTION }),
      'chat',
      false,
      null,
    ],
    ['Deep Research is never promoted', input({ research: true }), 'chat', false, null],
    [
      'a workspace without Work stays chat',
      input({ workspaceAllowsWork: false }),
      'chat',
      false,
      null,
    ],
    [
      'an image request is never promoted',
      input({ lastUserText: 'Make 3 separate images: a cat, a dog and a fox.' }),
      'chat',
      false,
      null,
    ],
  ] as const)('%s', (_label, given, resolved, autoPromoted, withheld) => {
    const result = resolveTurnWorkMode(given);
    expect(result.resolved).toBe(resolved);
    expect(result.autoPromoted).toBe(autoPromoted);
    expect(result.withheld).toBe(withheld);
    expect(result.requested).toBe(given.requested);
  });
});

describe('a task asked for in words, in a language other than English', () => {
  const REQUEST = '请把这个作为任务运行';
  const REFUSAL = '不要把这个作为任务运行';

  it('runs as a task on a plan that includes tasks', () => {
    expect(resolveTurnWorkMode(input({ lastUserText: REQUEST }))).toMatchObject({
      resolved: 'agiwork',
      autoPromoted: true,
      withheld: null,
    });
  });

  it('answers in chat with the plan notice on Free', () => {
    expect(resolveTurnWorkMode(input({ lastUserText: REQUEST, planTier: 'free' }))).toMatchObject({
      resolved: 'chat',
      autoPromoted: false,
      withheld: 'plan_required',
    });
  });

  it('stays in chat, with no notice, when the person asks not to', () => {
    expect(resolveTurnWorkMode(input({ lastUserText: REFUSAL, planTier: 'free' }))).toMatchObject({
      resolved: 'chat',
      autoPromoted: false,
      withheld: null,
    });
  });
});

describe('demoteAutoPromotedWork', () => {
  it('turns a promoted turn back into chat', () => {
    const demoted = demoteAutoPromotedWork(resolveTurnWorkMode(input({})));
    expect(demoted).toMatchObject({ resolved: 'chat', autoPromoted: false, withheld: null });
  });

  it('never demotes a turn the person asked to run as Work', () => {
    const explicit = resolveTurnWorkMode(input({ requested: 'agiwork' }));
    expect(demoteAutoPromotedWork(explicit)).toBe(explicit);
  });
});

describe('addWorkModeHeaders', () => {
  it('names the decided mode and the withheld reason for a decided turn', () => {
    const headers: Record<string, string> = {};
    addWorkModeHeaders(headers, {
      workModeResolution: resolveTurnWorkMode(input({ planTier: 'basic' })),
    });
    expect(headers).toEqual({
      [WORK_MODE_HEADER]: 'chat',
      [WORK_WITHHELD_HEADER]: 'plan_required',
    });
  });

  it('names Work for a promoted turn', () => {
    const headers: Record<string, string> = {};
    addWorkModeHeaders(headers, { workModeResolution: resolveTurnWorkMode(input({})) });
    expect(headers).toEqual({ [WORK_MODE_HEADER]: 'agiwork' });
  });

  it('adds nothing when the client chose the mode itself', () => {
    const headers: Record<string, string> = {};
    addWorkModeHeaders(headers, {
      workModeResolution: resolveTurnWorkMode(input({ requested: 'agiwork' })),
    });
    addWorkModeHeaders(headers, {});
    expect(headers).toEqual({});
  });
});

describe('autoWorkGoal', () => {
  it('uses the message as the goal within the goal limit', () => {
    expect(autoWorkGoal(`  ${TASK}  `)).toEqual({ goal: TASK });
    expect(autoWorkGoal('x'.repeat(MAX_AGIWORK_GOAL_CHARS + 50))?.goal).toHaveLength(
      MAX_AGIWORK_GOAL_CHARS,
    );
    expect(autoWorkGoal('   ')).toBeUndefined();
  });
});
