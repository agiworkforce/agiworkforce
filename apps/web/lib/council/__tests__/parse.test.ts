import { describe, expect, it } from 'vitest';

import {
  readChallenge,
  readDecision,
  readJsonObject,
  readPlan,
  readReview,
  readVerification,
  readWorkReport,
  splitReport,
  visibleDraft,
} from '../parse';

describe('reading what an agent wrote', () => {
  it('finds the object inside prose, a fence, or before stray braces', () => {
    expect(readJsonObject('Here you go:\n```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(readJsonObject('{"a": {"b": 2}} and then {nonsense}')).toEqual({ a: { b: 2 } });
    expect(readJsonObject('no object')).toBeNull();
    expect(readJsonObject('[1, 2]')).toBeNull();
    expect(readJsonObject('{"a": ')).toBeNull();
  });

  it('separates the answer from the facts about it', () => {
    const { body, report } = splitReport('The answer.\n\n```council\n{"strongest": "B"}\n```');
    expect(body).toBe('The answer.');
    expect(report).toEqual({ strongest: 'B' });
    expect(splitReport('Only prose with ```js\ncode\n```').report).toBeNull();
  });

  it('keeps the answer when the block after it is cut off', () => {
    const { body, report } = splitReport('The answer.\n```council\n{"strongest": "B", "disag');
    expect(body).toBe('The answer.');
    expect(report).toBeNull();
  });

  it('never shows the block while it is being written', () => {
    const whole = 'The answer.\n\n```council\n{"a":1}\n```';
    for (let length = 1; length <= whole.length; length += 1) {
      expect(visibleDraft(whole.slice(0, length))).not.toMatch(/`/u);
    }
    expect(visibleDraft('Use `x` here')).toBe('Use `x` here');
    expect(visibleDraft('Ends with code `c')).toBe('Ends with code `c');
  });

  it('reads a plan and drops the workstreams it cannot use', () => {
    const plan = readPlan(
      JSON.stringify({
        objective: 'Pick a database',
        approach: 'Compare the two under the stated load.',
        workstreams: [
          { id: 'w1', title: 'Find limits', instructions: 'Look them up.', role: 'researcher' },
          { id: 'w2', title: 'No instructions', role: 'researcher' },
          'nonsense',
        ],
        completion_criteria: ['Names one', 42],
      }),
    );
    expect(plan?.workstreams.map((entry) => entry.id)).toEqual(['w1']);
    expect(plan?.workstreams[0]).toMatchObject({ lead: false, web: false, depends_on: [] });
    expect(plan?.completion_criteria).toEqual(['Names one']);
    expect(readPlan('I would start by asking')).toBeNull();
    expect(readPlan('{"workstreams": []}')).toBeNull();
  });

  it('reads reviews written with other label and severity spellings', () => {
    const review = readReview(
      JSON.stringify({
        answers: [
          {
            label: 'Answer B',
            score: '7',
            objections: [
              { severity: 'Critical', claim: 'x', objection: 'The sum is wrong.' },
              { severity: 'enormous', objection: 'Unclear wording.' },
              { severity: 'major' },
            ],
          },
          { label: 'nobody' },
        ],
        ranking: ['b', 'Answer A'],
      }),
    );
    expect(review?.answers).toHaveLength(1);
    expect(review?.answers[0]).toMatchObject({ label: 'B', score: 7 });
    expect(review?.answers[0]?.objections.map((entry) => entry.severity)).toEqual([
      'critical',
      'minor',
    ]);
    expect(review?.ranking).toEqual(['B', 'A']);
    expect(readReview('{"answers": []}')).toBeNull();
  });

  it('reads the other replies and falls back to nothing asked', () => {
    expect(readChallenge('{"objections":[{"severity":"major","objection":"No source"}]}')).toEqual({
      verdict: '',
      objections: [{ severity: 'major', objection: 'No source' }],
    });
    expect(readWorkReport(null)).toMatchObject({ messages: [], delegate: [], blocked: null });
    expect(readDecision({ strongest: 'none of them', calculations: [{ claim: 'x' }] })).toEqual({
      strongest: null,
      disagreements: [],
      uncertain: [],
      calculations: [],
      claims: [],
    });
    expect(
      readVerification(
        '{"checks":[{"claim":"c","result":"Not checked"},{"claim":"d","result":"PASSED"}]}',
      )?.checks.map((check) => check.result),
    ).toEqual(['not_checked', 'passed']);
  });
});
