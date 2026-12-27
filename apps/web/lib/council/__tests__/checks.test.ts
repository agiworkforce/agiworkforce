import { describe, expect, it } from 'vitest';

import { addressesIn, linksIn, runDeterministicChecks } from '../checks';
import { readDecision } from '../parse';
import type {
  CouncilFoundSource,
  CouncilMessageState,
  CouncilState,
  CouncilTaskState,
} from '../state';

const LONG_DASH = String.fromCodePoint(0x2014);
const PRICES = 'https://prices.site/list';

function sourceChecks(
  answer: string,
  over: {
    sources?: CouncilFoundSource[];
    objective?: string;
    instructionsText?: string;
    messages?: Array<Pick<CouncilMessageState, 'author' | 'body'>>;
  } = {},
): Array<[string, string, string]> {
  const state = {
    answer,
    objective: over.objective ?? 'Which plan?',
    instructionsText: over.instructionsText ?? '',
    contextText: '',
    tasks: [{ sources: over.sources ?? [{ url: PRICES, title: 'Prices' }] } as CouncilTaskState],
    messages: (over.messages ?? []) as CouncilMessageState[],
  } satisfies Partial<CouncilState>;
  return runDeterministicChecks(state, null).map((check) => [
    check.claim,
    check.result,
    check.detail,
  ]);
}

const OPENED = 'The council opened this source.';

describe('the addresses in an answer', () => {
  it.each([
    `见[价目表](${PRICES})。所以选方案一。`,
    `[価格表](${PRICES})、または`,
    `[मूल्य](${PRICES})। इसलिए`,
    `[prices](${PRICES})${LONG_DASH}and so on`,
    `[WHO](${PRICES})’s list`,
    `“[prices](${PRICES})”`,
    `[prices](${PRICES} "The list")`,
    `[prices](<${PRICES}>)`,
    `见 ${PRICES}。所以选方案一。`,
    `（${PRICES}）`,
    `「${PRICES}」と`,
    `See ${PRICES}${LONG_DASH}and so on`,
    `See “${PRICES}” or «${PRICES}»`,
    `यहाँ ${PRICES}। इसलिए`,
    `(see ${PRICES})/(${PRICES})`,
    `| ${PRICES}|${PRICES} |`,
    `**${PRICES}**`,
  ])('end where the text around them begins: %s', (answer) => {
    expect(linksIn(answer)).toEqual([PRICES]);
  });

  it('are read one by one when links touch', () => {
    expect(addressesIn('[a](https://a.site/x)/[b](https://b.site/y),https://c.site/z')).toEqual([
      'https://a.site/x',
      'https://b.site/y',
      'https://c.site/z',
    ]);
  });

  it('keep the parentheses and letters that are theirs', () => {
    for (const address of [
      'https://en.wiki.site/wiki/Mercury_(planet)',
      'https://en.wiki.site/wiki/A_(b_(c))_d',
      'https://ja.wiki.site/wiki/東京',
    ]) {
      expect(addressesIn(`[x](${address}), ${address}。`)).toEqual([address]);
    }
    expect(addressesIn('[x](https://en.wiki.site/wiki/Acme_Inc.)')).toEqual([
      'https://en.wiki.site/wiki/Acme_Inc.',
    ]);
  });
});

describe('the source check', () => {
  it('knows an address that runs into text written without spaces', () => {
    expect(sourceChecks(`参见${PRICES}所以选方案一`)[0]?.slice(1)).toEqual(['passed', OPENED]);
    expect(sourceChecks('参见https://prices.site/other所以')[0]?.[1]).toBe('failed');
    expect(
      sourceChecks('See https://shop.acme.io/pricing.', {
        objective: '看https://shop.acme.io/pricing的价格',
      }),
    ).toEqual([]);
  });

  it('counts an address the person sent later as given, and not one an agent sent', () => {
    const answer = 'See https://shop.acme.io/pricing.';
    const body = 'Link to https://shop.acme.io/pricing in the answer';
    expect(sourceChecks(answer, { messages: [{ author: 'person', body }] })).toEqual([]);
    expect(sourceChecks(answer, { messages: [{ author: 'agent', body }] })[0]?.[1]).toBe('failed');
  });

  it('counts an address in the person’s standing instructions as given', () => {
    const instructionsText = 'Always link to our handbook at https://handbook.acme.io/start.';
    const answer = 'See https://handbook.acme.io/start/ and https://made-up.io/x.';
    expect(sourceChecks(answer, { instructionsText })).toEqual([
      ['https://made-up.io/x', 'failed', 'Nobody in the council opened this address.'],
    ]);
  });

  it('passes only a page that was opened', () => {
    const found = { url: PRICES, title: 'Prices', opened: false };
    const answer = `See ${PRICES}.`;
    expect(sourceChecks(answer, { sources: [found] })).toEqual([
      [PRICES, 'not_checked', 'Found by a search, not opened.'],
    ]);
    // Found first and opened later, by whoever.
    expect(
      sourceChecks(answer, {
        sources: [found, { ...found, url: `${PRICES}/?utm_source=x`, opened: true }],
      }),
    ).toEqual([[PRICES, 'passed', OPENED]]);
    expect(sourceChecks(answer)).toEqual([[PRICES, 'passed', OPENED]]);
    expect(sourceChecks(answer, { sources: [] })).toEqual([
      [PRICES, 'failed', 'Nobody in the council opened this address.'],
    ]);
  });
});

const NOTHING = {
  answer: '',
  objective: '',
  instructionsText: '',
  contextText: '',
  tasks: [],
  messages: [],
};

it('does not say a sum could not be worked out when its figure is what was not understood', () => {
  const [check] = runDeterministicChecks(
    NOTHING,
    readDecision({ calculations: [{ claim: 'Time', expression: '90', result: '1.5 hours' }] }),
  );
  expect(check).toMatchObject({
    result: 'not_checked',
    detail: '"90" could not be compared with "1.5 hours".',
  });
});

it('reads a figure with the sentence it stands in', () => {
  const calculations = [
    {
      claim: 'The new contract cuts the bill by 20%.',
      expression: '(12000 - 15000) / 15000',
      result: '20%',
    },
    {
      claim: 'The new contract increases the bill, which rises by 20%.',
      expression: '(12000 - 15000) / 15000',
      result: '20%',
    },
  ];
  const checks = runDeterministicChecks(NOTHING, readDecision({ calculations }));
  expect(checks.map((check) => [check.result, check.detail])).toEqual([
    ['passed', '(12000 - 15000) / 15000 = -0.2'],
    ['failed', '(12000 - 15000) / 15000 = -0.2, not 20%'],
  ]);
});
