import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { InteractiveCard } from '@agiworkforce/types';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import { useChatStore } from '@shared/stores/web-chat-store';

vi.mock('server-only', () => ({}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { executeCurrencyTool } from '@/lib/services/currency-tool-service';
import { InteractiveCardBlock } from './InteractiveCardBlock';

const SOURCE =
  'Central-bank reference rates via Frankfurter, published once a working day. Banks and card networks add their own margin.';
const RATES: Record<string, number> = { EUR: 0.9112, JPY: 159.54 };

function decode(raw: unknown): InteractiveCard {
  const card = parseInteractiveCardDelta({ card: raw });
  if (!card?.recognized) throw new Error('fixture did not parse');
  return card;
}

async function convert(to: string, toolCallId: string): Promise<InteractiveCard> {
  const fetchImpl = vi.fn(async (input: URL | RequestInfo) => {
    const url = String(input);
    const body = url.includes('latest')
      ? { date: '2026-11-27', rates: { [to]: RATES[to] } }
      : {
          rates: Object.fromEntries(
            Array.from({ length: 5 }, (_, i) => [`2026-11-2${i}`, { [to]: RATES[to] }]),
          ),
        };
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  const outcome = await executeCurrencyTool(
    { from: 'USD', to, amount: 250 },
    { toolCallId, now: () => new Date('2026-11-27T15:00:00Z'), fetchImpl },
  );
  if (!outcome.ok) throw new Error(outcome.content);
  return outcome.card;
}

function storedConverterCard(id: string, to: string, rate: string, back: string) {
  return {
    schemaVersion: 1,
    cardId: id,
    kind: 'answer-ui.v1',
    createdAt: '2026-11-27T15:00:00.000Z',
    fallback: { headline: `USD to ${to}`, text: `250 USD = ${back} ${to}` },
    producedBy: { toolCallId: id, toolName: 'convert_currency' },
    body: {
      title: `USD to ${to}`,
      blocks: [
        {
          type: 'columns',
          id: 'converter',
          blocks: [
            {
              type: 'input',
              id: 'amount',
              label: 'Amount in USD',
              inputType: 'number',
              value: '250',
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
            { label: 'Rate date', value: '2026-11-27' },
          ],
        },
        { type: 'text', id: 'source', markdown: SOURCE },
      ],
    },
  };
}

const STORED_FIRST_LAYOUT = {
  schemaVersion: 1,
  cardId: 'first',
  kind: 'answer-ui.v1',
  createdAt: '2026-10-30T15:00:00.000Z',
  fallback: { headline: 'GBP to INR', text: '1 GBP = 112.41 INR (rate 112.41, 2026-10-30)' },
  producedBy: { toolCallId: 'first', toolName: 'convert_currency' },
  body: {
    title: 'GBP to INR',
    blocks: [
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
          { label: 'Rate date', value: '2026-10-30' },
        ],
      },
      { type: 'text', id: 'source', markdown: SOURCE },
    ],
  },
};

describe('currency cards', () => {
  beforeEach(() => useChatStore.getState().reset());
  afterEach(() => {
    cleanup();
    useChatStore.getState().reset();
  });

  it('shows one amount in several currencies as one table with one converter', async () => {
    const cards = [await convert('EUR', 'fx_eur'), await convert('JPY', 'fx_jpy')];
    render(<InteractiveCardBlock cards={cards} />);

    expect(screen.getAllByTestId('currency-card')).toHaveLength(1);
    expect(screen.queryByTestId('interactive-card-answer-ui')).toBeNull();
    expect(screen.getByText('As of Nov 27, 2026, $250 USD is approximately:')).toBeTruthy();
    const rows = screen.getAllByTestId('currency-row').map((row) => row.textContent);
    expect(rows).toEqual(['🇪🇺 Euro€227.800.9112', '🇯🇵 Japanese Yen¥39,885159.54']);
    expect(screen.getByRole('columnheader', { name: 'Rate per USD' })).toBeTruthy();
    expect(screen.getAllByTestId('currency-converter')).toHaveLength(1);
    expect(screen.getByText(SOURCE)).toBeTruthy();
  });

  it('converts both ways in the table converter, with separators outside editing', async () => {
    const cards = [await convert('JPY', 'fx_jpy'), await convert('EUR', 'fx_eur')];
    render(<InteractiveCardBlock cards={cards} />);
    const converter = screen.getByTestId('currency-converter');
    const from = within(converter).getByLabelText('Amount in USD');
    const to = within(converter).getByLabelText('Amount in JPY');
    expect(from).toHaveValue('250');
    expect(to).toHaveValue('39,885');

    fireEvent.focus(from);
    fireEvent.change(from, { target: { value: '1,000' } });
    expect(from).toHaveValue('1000');
    expect(to).toHaveValue('159,540');
    fireEvent.blur(from);
    expect(from).toHaveValue('1,000');

    fireEvent.focus(to);
    expect(to).toHaveValue('159540');
    fireEvent.change(to, { target: { value: '15954' } });
    fireEvent.blur(to);
    expect(from).toHaveValue('100');
    expect(to).toHaveValue('15,954');
  });

  it('keeps a single conversion as its converter card, with the date in words and separators', async () => {
    render(<InteractiveCardBlock cards={[await convert('JPY', 'fx_jpy')]} />);

    expect(screen.queryByTestId('currency-card')).toBeNull();
    const card = screen.getByTestId('interactive-card-answer-ui');
    expect(within(card).getByRole('heading', { name: 'USD to JPY' })).toBeTruthy();
    expect(within(card).getByText('Nov 27, 2026')).toBeTruthy();
    expect(within(card).queryByText('2026-11-27')).toBeNull();
    expect(within(card).getByText('Last 30 days')).toBeTruthy();

    const back = within(card).getByLabelText('Amount in JPY');
    expect(within(card).getByLabelText('Amount in USD')).toHaveValue('250');
    expect(back).toHaveValue('39,885');
    fireEvent.focus(back);
    expect(back).toHaveValue('39885');
    fireEvent.change(back, { target: { value: '4e0,000' } });
    expect(back).toHaveValue('40000');
    fireEvent.blur(back);
    expect(back).toHaveValue('40,000');
    const readouts = within(card)
      .getAllByTestId('answer-ui-readout')
      .map((node) => node.textContent);
    expect(readouts).toEqual(['250 USD = 39,885 JPY', '40000 JPY = 250.72 USD']);
  });

  it('renders stored cards from both earlier layouts', () => {
    const { unmount } = render(<InteractiveCardBlock cards={[decode(STORED_FIRST_LAYOUT)]} />);
    const single = screen.getByTestId('interactive-card-answer-ui');
    expect(within(single).getByRole('heading', { name: 'GBP to INR' })).toBeTruthy();
    expect(within(single).getByText('Oct 30, 2026')).toBeTruthy();
    expect(within(single).getByLabelText('Amount in GBP')).toHaveValue('1');
    unmount();

    render(
      <InteractiveCardBlock
        cards={[
          decode(storedConverterCard('a', 'EUR', '0.9112', '227.8')),
          decode(storedConverterCard('b', 'JPY', '159.54', '39885')),
        ]}
      />,
    );
    expect(screen.getByText('As of Nov 27, 2026, $250 USD is approximately:')).toBeTruthy();
    expect(screen.getAllByTestId('currency-row')).toHaveLength(2);
  });
});
