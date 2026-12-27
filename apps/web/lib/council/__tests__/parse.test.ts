import { describe, expect, it } from 'vitest';

import {
  MOST_CLAIMS,
  readChallenge,
  readDecision,
  readJsonObject,
  readPlan,
  readReview,
  readVerification,
  readWorkReport,
  storable,
  splitReport,
  visibleDraft,
} from '../parse';
import { isUsable, readReply } from '../reply';

describe('a final answer', () => {
  const decide = { kind: 'decide', structured: null } as const;
  const block =
    '```json\n{"calculations": [{"claim": "c", "expression": "2+2", "result": "5"}]}\n```';

  it('is stored without its facts, which are kept', () => {
    expect(readReply(decide, `It costs 5.\n\n${block}`)).toEqual({
      output: 'It costs 5.',
      structured: expect.objectContaining({
        calculations: [{ claim: 'c', expression: '2+2', result: '5' }],
      }),
    });
  });

  it('says when it came without facts', () => {
    expect(readReply(decide, 'It costs 5.')).toEqual({ output: 'It costs 5.', structured: null });
  });

  it('cannot be used when there is only the block', () => {
    for (const kind of ['decide', 'correct'] as const) {
      expect(isUsable({ kind, structured: null }, block)).toBe(false);
      expect(isUsable({ kind, structured: null }, `${block}\n\nIt costs 5.`)).toBe(true);
      expect(isUsable({ kind, structured: null }, 'It costs 5.')).toBe(true);
    }
  });
});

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

  it.each([
    ['```json', '```'],
    ['``` council', '```'],
    ['```Council', '```'],
    ['~~~council', '~~~'],
    ['~~~~json', '~~~~'],
    ['```', '```'],
  ])('reads the facts about a decision in a block that opens with %s', (opening, closing) => {
    const block = `${opening}\n{"strongest": "B", "claims": []}\n${closing}`;
    const read = { body: 'The answer.', report: { strongest: 'B', claims: [] } };
    expect(splitReport(`The answer.\n\n${block}`, true)).toEqual(read);
    expect(splitReport(`${block}\n\nThe answer.`, true)).toEqual(read);
  });

  it('keeps a figure that was written as a number', () => {
    const [entry] =
      readDecision({ calculations: [{ claim: 'c', expression: '2+2', result: 5 }] })
        ?.calculations ?? [];
    expect(entry?.result).toBe('5');
  });

  it.each([
    ['at the end', (facts: string) => `The answer.\n\n${facts}`],
    ['at the start', (facts: string) => `${facts}\n\nThe answer.`],
    ['under its name', (facts: string) => `The answer.\n\ncouncil\n${facts}`],
    [
      'with its name under the fence',
      (facts: string) => `The answer.\n\n\`\`\`\ncouncil\n${facts}\n\`\`\``,
    ],
    [
      'with its name in json',
      (facts: string) => `The answer.\n\n\`\`\`json\ncouncil\n${facts}\n\`\`\``,
    ],
  ])(
    'reads the facts about a decision written without the fence they need, %s',
    (_where, write) => {
      const facts =
        '{\n  "strongest": "B",\n  "uncertain": ["Whether {x} holds, \\"so far\\" }"]\n}';
      const written = write(facts);
      const report = JSON.parse(facts);
      expect(splitReport(written, true)).toEqual({ body: 'The answer.', report });
      expect(visibleDraft(written)).toBe('The answer.');
      if (written.includes('council')) return;
      for (let length = 1; length <= written.length; length += 1) {
        expect('The answer.').toContain(visibleDraft(written.slice(0, length)).trim());
      }
    },
  );

  it('leaves other objects without a fence in the answer, and those in its code', () => {
    for (const sample of [
      'Send this:\n{"claims": [{"id": 7}], "name": "x"}\nand wait.',
      'Send this:\n\n```js\nconst sent =\n{ "strongest": "B" }\n```',
      '```\ncouncil of ministers\n```\nis what it says.',
    ]) {
      expect(splitReport(sample, true)).toEqual({ body: sample, report: null });
    }
  });

  it('leaves a block of JSON that belongs to the answer where it is', () => {
    const sample = 'Send this:\n\n```json\n{"claims": [{"id": 7}], "name": "x"}\n```';
    expect(splitReport(sample, true)).toEqual({ body: sample, report: null });
    expect(visibleDraft(sample)).toBe(sample);
    const asked = 'As asked:\n\n```json\n{"claims": ["It rains."]}\n```';
    expect(splitReport(`${asked}\n\n\`\`\`council\n{"strongest": "A"}\n\`\`\``, true)).toEqual({
      body: asked,
      report: { strongest: 'A' },
    });
    // Only a decision has these facts; to anybody else the block is their answer.
    expect(splitReport(asked).body).toBe(asked);
  });

  it('takes a block it cannot read out of the answer and says it had no facts', () => {
    for (const block of [
      '```json\n{"strongest": "B", "claims": ["x",]}\n```',
      '```json\n{"strongest": "B", "calculations": [{"claim": "x", "expression": "1"}, {"cl',
      '```council\n{"strongest": "B", "calculations": [{"claim": "x", "expression": "1"}, {"cl',
      '```council\nB was best.\n```',
    ]) {
      expect(splitReport(`The answer.\n\n${block}`, true)).toEqual({
        body: 'The answer.',
        report: null,
      });
    }
  });

  it('never shows a block with another name while it is being written', () => {
    for (const opening of ['```json', '``` Council', '~~~council', '```']) {
      const block = `${opening}\n{\n  "disagreements": [],\n  "strongest": "B"\n}\n${opening.slice(0, 3)}`;
      const last = `The answer.\n\n${block}`;
      for (let length = 11; length <= last.length; length += 1) {
        expect(visibleDraft(last.slice(0, length))).toBe('The answer.');
      }
      const first = `${block}\n\nThe answer.`;
      for (let length = 1; length <= block.length; length += 1) {
        expect(visibleDraft(first.slice(0, length))).toBe('');
      }
      expect(visibleDraft(first)).toBe('The answer.');
    }
  });

  it('shows the code of an answer while it is being written', () => {
    expect(visibleDraft('Run:\n```sh\nls')).toBe('Run:\n```sh\nls');
    expect(visibleDraft('Run:\n```sh\nls\n```')).toBe('Run:\n```sh\nls\n```');
    expect(visibleDraft('Send:\n```json\n{"name": "x"')).toBe('Send:\n```json\n{"name": "x"');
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

  it('reads who a plan means by name, by role or by both', () => {
    const stream = { id: 'w', title: 'T', instructions: 'Do.' };
    const plan = readPlan(
      JSON.stringify({
        approach: 'x',
        workstreams: [
          { ...stream, member: 'Tax lawyer' },
          { ...stream, member: null, role: 'Data_analyst' },
          { ...stream, member: 'Historian', role: 'custom' },
          stream,
        ],
      }),
    );
    expect(plan?.workstreams.map((entry) => [entry.member ?? null, entry.role])).toEqual([
      ['Tax lawyer', 'Tax lawyer'],
      [null, 'data-analyst'],
      ['Historian', 'custom'],
    ]);
  });

  it.each([
    [
      [9, 4],
      [9, 4],
    ],
    [
      [0.9, 0.4],
      [9, 4],
    ],
    [
      [92, 61],
      [9.2, 6.1],
    ],
    [
      ['8/10', '6,5'],
      [8, 6.5],
    ],
    [
      ['85%', '40%'],
      [8.5, 4],
    ],
    [
      [92, 0],
      [9.2, 0],
    ],
    [
      [0, 0],
      [0, 0],
    ],
    [
      [10, 1],
      [10, 1],
    ],
    [
      [7, null],
      [7, null],
    ],
    // Of 20, mixed, of 1 or of 10, and on no scale there is.
    [
      [15, 12],
      [null, null],
    ],
    [
      [92, 6],
      [null, null],
    ],
    [
      [1, 0],
      [null, null],
    ],
    [
      [150, 90],
      [null, null],
    ],
    [
      [-3, 5],
      [null, null],
    ],
    [
      ['good', 'bad'],
      [null, null],
    ],
  ])('puts the scores %j of one critic on the scale of ten', (given, read) => {
    const review = readReview(
      JSON.stringify({
        answers: given.map((score, index) => ({
          label: 'AB'[index],
          score,
          objections: [{ severity: 'major', objection: 'No source.' }],
        })),
      }),
    );
    expect(review?.answers.map((answer) => answer.score ?? null)).toEqual(read);
    expect(review?.answers.every((answer) => answer.objections.length === 1)).toBe(true);
  });

  it('takes a note that says nothing stops an agent for no note', () => {
    for (const blocked of [
      'none',
      'None.',
      'No',
      'n/a',
      'N/A',
      'NA',
      'nothing',
      '-',
      'null',
      'Nothing blocks me.',
      'No blockers at this time',
      'Done',
      'keine',
      'なし',
      '无',
      'нет',
      false,
    ]) {
      expect([blocked, readWorkReport({ blocked }).blocked]).toEqual([blocked, null]);
      expect(readWorkReport({ missing: blocked }).missing).toBeNull();
    }
    for (const blocked of [
      'No access to the schema',
      'None of the pages opened',
      'Nothing found on Z',
      'Not enough data',
      '価格が見つからない',
      'Нет доступа',
    ]) {
      expect(readWorkReport({ blocked }).blocked).toBe(blocked);
    }
  });

  it('reads all that a fact checker was asked, and what failed first when that is too much', () => {
    const checks = Array.from({ length: 40 }, (_, index) => ({
      claim: `Claim ${index}`,
      result: index === 39 ? 'failed' : 'passed',
    }));
    const asked = readVerification(JSON.stringify({ checks: checks.slice(0, MOST_CLAIMS) }));
    expect(asked?.checks).toHaveLength(MOST_CLAIMS);
    const more = readVerification(JSON.stringify({ checks }))?.checks ?? [];
    expect(more.length).toBeGreaterThan(MOST_CLAIMS);
    expect(more.length).toBeLessThan(40);
    expect(more[0]?.claim).toBe('Claim 39');
  });

  it('reads the numbers of the disagreements a resolution settles', () => {
    const numbersOf = (entry: Record<string, unknown>) =>
      readDecision({ disagreements: [{ resolution: 'So.', ...entry }] })?.disagreements.map(
        ({ numbers }) => numbers,
      );
    for (const numbers of [[1, 3], ['1', '3'], '1, 3', '#1 and #3']) {
      expect(numbersOf({ numbers })).toEqual([[1, 3]]);
    }
    expect(numbersOf({ numbers: 2 })).toEqual([[2]]);
    expect(numbersOf({ topic: 'Cost' })).toEqual([[]]);
    expect(numbersOf({})).toEqual([]);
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
    // An objection whose weight cannot be read is heard, not dropped.
    expect(review?.answers[0]?.objections.map((entry) => entry.severity)).toEqual([
      'critical',
      'major',
    ]);
    expect(review?.ranking).toEqual(['B', 'A']);
    expect(readReview('{"answers": []}')).toBeNull();
  });

  it.each([
    'answer_A',
    '<answer_A>',
    'Answer A',
    'ANSWER A',
    'answerA',
    'A',
    'a',
    '(A)',
    '**A**',
    'A.',
    'Answer A (the first)',
    'Réponse A',
    'Válasz A',
    'Ответ A',
    '回答A',
    'Aの回答',
    '답변 A',
    'Ａ',
  ])('reads the label %s', (label) => {
    const review = readReview(
      JSON.stringify({
        answers: [{ label, objections: [{ objection: 'Ten times too high.' }] }],
        disagreements: [{ topic: 'Dose', positions: [{ label, position: '5 mg' }] }],
        ranking: [label],
      }),
    );
    expect(review?.answers[0]?.label).toBe('A');
    expect(review?.disagreements[0]?.positions[0]?.label).toBe('A');
    expect(review?.ranking).toEqual(['A']);
    expect(readDecision({ strongest: label })?.strongest).toBe('A');
  });

  it.each(['the first one', 'A and B', 'Neither A nor B', 'Not a clear winner', '1', ''])(
    'takes no letter from the label "%s"',
    (label) => {
      expect(readDecision({ strongest: label })?.strongest).toBeNull();
    },
  );

  it('does not accept a review with an objection to an answer it cannot name', () => {
    const objections = [{ severity: 'critical', objection: 'Ten times too high.' }];
    for (const entry of [{ label: 'the first one', objections }, { objections }]) {
      expect(readReview(JSON.stringify({ answers: [entry, { label: 'B', score: 6 }] }))).toBeNull();
    }
  });

  it('finds the reply behind text that has braces of its own', () => {
    const reply = '{"answers": [{"label": "A", "score": 5}]}';
    expect(readReview(`I considered {A and B}. ${reply}`)?.answers).toHaveLength(1);
    expect(readReview(`${reply} That is all {really}.`)?.answers).toHaveLength(1);
  });

  it('never takes a piece of a reply that was cut for the whole of it', () => {
    expect(
      readChallenge('{"verdict": "Bad", "objections": [{"severity": "major", "obj'),
    ).toBeNull();
    expect(readReview('{"answers": [{"label": "A", "score": 5}, {"lab')).toBeNull();
    expect(readVerification('The central claim is false.')).toBeNull();
    expect(readVerification('{"checks": []}')).toBeNull();
  });

  it('keeps only text a database can store', () => {
    const [objection] =
      readReview(
        JSON.stringify({
          answers: [
            { label: 'A', objections: [{ objection: `${'x'.repeat(1_199)}😀 and\u0000 more` }] },
          ],
        }),
      )?.answers[0]?.objections ?? [];
    expect(objection?.objection.isWellFormed()).toBe(true);
    expect(storable('a\u0000b\ud83d')).toBe('ab\ufffd');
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
    expect(readDecision(null)).toBeNull();
    expect(
      readVerification(
        '{"checks":[{"claim":"c","result":"Not checked"},{"claim":"d","result":"PASSED"}]}',
      )?.checks.map((check) => check.result),
    ).toEqual(['not_checked', 'passed']);
  });
});

describe('the reply of a specialist', () => {
  const work = { kind: 'work', structured: null } as const;
  const lead = { kind: 'lead', structured: null } as const;
  const block = (facts: Record<string, unknown>) =>
    `\`\`\`council\n${JSON.stringify(facts)}\n\`\`\``;

  it('has to hold a result, or say why there is none', () => {
    expect(isUsable(work, `Found it.\n${block({})}`)).toBe(true);
    expect(isUsable(work, block({ blocked: 'No access.' }))).toBe(true);
    expect(isUsable(work, block({ missing: 'The price of Z.' }))).toBe(true);
    expect(isUsable(work, block({ blocked: 'none' }))).toBe(false);
    expect(isUsable(work, `Let me look.${block({})}`, block({}))).toBe(false);
    expect(isUsable(work, block({}))).toBe(false);
    const back = block({ send_back: [{ task: 'Prices', instructions: 'Again.' }] });
    expect(isUsable(lead, back)).toBe(true);
    expect(isUsable(work, back)).toBe(false);
  });
});
