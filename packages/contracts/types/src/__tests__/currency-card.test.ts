import { describe, expect, it } from 'vitest';
import {
  convertCurrencyField,
  currencyFlag,
  currencyPairCardBody,
  currencyPairOf,
  currencyRateDateText,
  groupCurrencyCards,
  groupedNumberText,
  plainNumberInput,
} from '../currency-card';
import type { AnswerUiBlock } from '../answer-ui';
import type { InteractiveCard } from '../interactive-cards';

const SOURCE =
  'Central-bank reference rates via Frankfurter, published once a working day. Banks and card networks add their own margin.';

function envelope(
  id: string,
  title: string,
  blocks: AnswerUiBlock[],
  toolName = 'convert_currency',
) {
  return {
    schemaVersion: 1,
    cardId: id,
    kind: 'answer-ui.v1',
    createdAt: '2026-11-27T15:00:00.000Z',
    recognized: true,
    fallback: { headline: title, text: title },
    producedBy: { toolCallId: id, toolName },
    body: { title, blocks },
  } as InteractiveCard;
}

function answerUi(card: InteractiveCard) {
  if (!card.recognized || card.kind !== 'answer-ui.v1') throw new Error('not an answer card');
  return card;
}

function storedConverterCard(
  id: string,
  to: string,
  rate: string,
  back: string,
  date = '2026-11-27',
  amount = '250',
): InteractiveCard {
  return envelope(id, `USD to ${to}`, [
    {
      type: 'columns',
      id: 'converter',
      blocks: [
        {
          type: 'input',
          id: 'amount',
          label: 'Amount in USD',
          inputType: 'number',
          value: amount,
          readout: `{amount} USD = {= amount * ${rate}} ${to}`,
        },
        {
          type: 'input',
          id: 'amount_back',
          label: `Amount in ${to}`,
          inputType: 'number',
          value: back,
          readout: `{amount_back} ${to} = {= amount_back / ${rate}} USD`,
        },
      ],
    },
    {
      type: 'keyvalue',
      id: 'rate',
      items: [
        { label: '1 USD', value: `${rate} ${to}` },
        { label: `1 ${to}`, value: '0.006268 USD' },
        { label: '30-day change', value: '+0.40%' },
        { label: 'Rate date', value: date },
      ],
    },
    {
      type: 'disclosure',
      id: 'trend_view',
      summary: 'Last 30 days',
      open: false,
      blocks: [
        {
          type: 'chart',
          id: 'trend',
          title: `USD to ${to}, last 30 days`,
          chart: 'line',
          series: [
            {
              name: `USD/${to}`,
              points: [
                { x: '11-25', y: 1 },
                { x: '11-26', y: 1 },
                { x: '11-27', y: 1 },
              ],
            },
          ],
        },
      ],
    },
    { type: 'text', id: 'source', markdown: SOURCE },
  ]);
}

function storedFirstLayoutCard(): InteractiveCard {
  return envelope('first', 'GBP to INR', [
    {
      type: 'input',
      id: 'amount',
      label: 'Amount in GBP',
      inputType: 'number',
      value: '1',
      readout: '{amount} GBP = {= amount * 112.41} INR',
    },
    {
      type: 'keyvalue',
      id: 'rate',
      items: [
        { label: '1 GBP', value: '112.41 INR' },
        { label: '1 INR', value: '0.008896 GBP' },
        { label: 'Rate date', value: '2026-10-30' },
      ],
    },
    { type: 'text', id: 'source', markdown: SOURCE },
  ]);
}

describe('currency card reader', () => {
  it('writes the rate date in words, on the day the ISO date names', () => {
    expect(currencyRateDateText('2026-11-27')).toBe('Nov 27, 2026');
    expect(currencyRateDateText('2026-01-01')).toBe('Jan 1, 2026');
    expect(currencyRateDateText('Nov 27, 2026')).toBe('Nov 27, 2026');
  });

  it('reads both stored layouts back into a pair', () => {
    expect(currencyPairOf(answerUi(storedConverterCard('a', 'JPY', '159.54', '39885')))).toEqual({
      from: 'USD',
      to: 'JPY',
      amount: 250,
      rate: 159.54,
      date: '2026-11-27',
      source: SOURCE,
    });
    expect(currencyPairOf(answerUi(storedFirstLayoutCard()))).toMatchObject({
      from: 'GBP',
      to: 'INR',
      amount: 1,
      rate: 112.41,
      date: '2026-10-30',
    });
  });

  it('leaves cards from other tools, or in another layout, to the answer UI renderer', () => {
    const stored = answerUi(storedConverterCard('a', 'EUR', '0.9112', '227.8'));
    const generic = envelope('g', 'USD to EUR', stored.body.blocks, 'render_answer_ui');
    expect(currencyPairOf(answerUi(generic))).toBeNull();
    const noSource = envelope(
      'n',
      'USD to EUR',
      stored.body.blocks.filter((block) => block.id !== 'source'),
    );
    expect(currencyPairOf(answerUi(noSource))).toBeNull();
  });

  it('keeps a single pair as stored apart from the rate date', () => {
    const card = answerUi(storedConverterCard('a', 'JPY', '159.54', '39885'));
    const body = currencyPairCardBody(card);
    expect(body?.title).toBe('USD to JPY');
    expect(body?.blocks.map((block) => block.id)).toEqual([
      'converter',
      'rate',
      'trend_view',
      'source',
    ]);
    const rate = body?.blocks[1];
    expect(rate?.type === 'keyvalue' && rate.items.map((item) => item.value)).toEqual([
      '159.54 JPY',
      '0.006268 USD',
      '+0.40%',
      'Nov 27, 2026',
    ]);
    expect(body?.blocks[0]).toBe(card.body.blocks[0]);
    expect(currencyPairCardBody(card)).toBe(body);
  });
});

describe('groupCurrencyCards', () => {
  it('folds one amount converted into several currencies into one table', () => {
    const cards = [
      storedConverterCard('eur', 'EUR', '0.9112', '227.8'),
      storedConverterCard('jpy', 'JPY', '159.54', '39885'),
    ];
    const runs = groupCurrencyCards(cards);
    expect(runs).toHaveLength(1);
    const [run] = runs;
    if (run?.type !== 'currency-table') throw new Error('expected a table');
    expect(run.cards).toEqual(cards);
    expect(run.view.lead).toBe('As of Nov 27, 2026, $250 USD is approximately:');
    expect(run.view.rateColumn).toBe('Rate per USD');
    expect(run.view.rows).toEqual([
      { code: 'EUR', flag: '🇪🇺', name: 'Euro', amount: '€227.80', rate: '0.9112' },
      { code: 'JPY', flag: '🇯🇵', name: 'Japanese Yen', amount: '¥39,885', rate: '159.54' },
    ]);
    expect(run.view.converter).toMatchObject({
      from: 'USD',
      to: 'EUR',
      rate: 0.9112,
      fromValue: '250',
      toValue: '227.8',
      toDigits: 2,
    });
    expect(run.view.source).toBe(SOURCE);
  });

  it('leaves a lone conversion, and cards that do not line up, as separate cards', () => {
    const lone = storedConverterCard('eur', 'EUR', '0.9112', '227.8');
    expect(groupCurrencyCards([lone])).toEqual([{ type: 'card', card: lone }]);

    const otherAmount = storedConverterCard('jpy', 'JPY', '159.54', '15954', '2026-11-27', '100');
    expect(groupCurrencyCards([lone, otherAmount]).map((run) => run.type)).toEqual([
      'card',
      'card',
    ]);

    const between = envelope('x', 'Budget', [{ type: 'text', id: 't', markdown: 'x' }], 'other');
    const jpy = storedConverterCard('jpy', 'JPY', '159.54', '39885');
    expect(groupCurrencyCards([lone, between, jpy]).map((run) => run.type)).toEqual([
      'card',
      'card',
      'card',
    ]);
  });

  it('starts a new table when a currency repeats', () => {
    const runs = groupCurrencyCards([
      storedConverterCard('a', 'EUR', '0.9112', '227.8'),
      storedConverterCard('b', 'JPY', '159.54', '39885'),
      storedConverterCard('c', 'EUR', '0.9112', '227.8'),
    ]);
    expect(runs.map((run) => run.type)).toEqual(['currency-table', 'card']);
  });
});

describe('amount fields', () => {
  it('shows separators when not editing and takes plain digits back', () => {
    expect(groupedNumberText('39885')).toBe('39,885');
    expect(groupedNumberText('1234567.891')).toBe('1,234,567.89');
    expect(groupedNumberText('39885.3', 0)).toBe('39,885');
    expect(groupedNumberText('227.8')).toBe('227.80');
    expect(groupedNumberText('250')).toBe('250');
    expect(groupedNumberText('')).toBe('');
    expect(groupedNumberText('12a')).toBe('12a');
    expect(plainNumberInput('39,885')).toBe('39885');
    expect(plainNumberInput('1,0a0.5.2')).toBe('100.52');
    expect(convertCurrencyField('300', 159.54, 0)).toBe('47862');
    expect(convertCurrencyField('', 159.54, 0)).toBe('');
  });

  it('draws a flag only for national currencies and the euro', () => {
    expect(currencyFlag('USD')).toBe('🇺🇸');
    expect(currencyFlag('EUR')).toBe('🇪🇺');
    expect(currencyFlag('XAU')).toBeNull();
  });
});
