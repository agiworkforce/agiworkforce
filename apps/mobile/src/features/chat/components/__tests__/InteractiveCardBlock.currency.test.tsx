import { fireEvent, render, within } from '@testing-library/react-native';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import type { InteractiveCard } from '@agiworkforce/types';

jest.mock('expo-image', () => ({ Image: () => null }));

jest.mock('@/services/authSession', () => ({
  getAuthHeaders: jest.fn(() => Promise.resolve({})),
}));

jest.mock('@/lib/safeOpenURL', () => ({
  openUntrustedUrlInAppBrowser: jest.fn(),
}));

import { InteractiveCardBlock } from '../InteractiveCardBlock';

const SOURCE =
  'Central-bank reference rates via Frankfurter, published once a working day. Banks and card networks add their own margin.';

function decode(raw: unknown): InteractiveCard {
  const card = parseInteractiveCardDelta({ card: raw });
  if (!card?.recognized) throw new Error('fixture did not parse');
  return card;
}

function converterCard(id: string, to: string, rate: string, back: string, date: string) {
  return decode({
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
            { label: 'Rate date', value: date },
          ],
        },
        { type: 'text', id: 'source', markdown: SOURCE },
      ],
    },
  });
}

const FIRST_LAYOUT = decode({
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
});

function renderBlock(cards: InteractiveCard[]) {
  return render(
    <InteractiveCardBlock
      cards={cards}
      tileBaseUrl="https://app.agi.example/"
      canLoadManagedCloudTiles={false}
      messageId="msg"
      conversationId="conv"
    />,
  );
}

describe('InteractiveCardBlock currency cards', () => {
  it('shows one amount in several currencies as one table with one converter', () => {
    const screen = renderBlock([
      converterCard('eur', 'EUR', '0.9112', '227.8', 'Nov 27, 2026'),
      converterCard('jpy', 'JPY', '159.54', '39885', 'Nov 27, 2026'),
    ]);

    expect(screen.getAllByTestId('currency-card')).toHaveLength(1);
    expect(screen.queryByTestId('interactive-card-answer-ui')).toBeNull();
    expect(screen.getByText('As of Nov 27, 2026, $250 USD is approximately:')).toBeTruthy();
    const rows = screen.getAllByTestId('currency-row');
    expect(rows.map((row) => row.props.accessibilityLabel)).toEqual([
      'Euro, €227.80, Rate per USD 0.9112',
      'Japanese Yen, ¥39,885, Rate per USD 159.54',
    ]);
    expect(within(rows[0]!).getByText('🇪🇺 Euro')).toBeTruthy();
    expect(screen.getByText(SOURCE)).toBeTruthy();

    const converter = screen.getByTestId('currency-converter');
    const from = within(converter).getByLabelText('Amount in USD');
    const to = within(converter).getByLabelText('Amount in EUR');
    expect(from.props.value).toBe('250');
    expect(to.props.value).toBe('227.80');

    fireEvent(from, 'focus');
    fireEvent.changeText(from, '1,000');
    expect(from.props.value).toBe('1000');
    expect(to.props.value).toBe('911.20');
    fireEvent(from, 'blur');
    expect(from.props.value).toBe('1,000');
  });

  it('keeps a single conversion as its converter card, with the date in words and separators', () => {
    const screen = renderBlock([converterCard('jpy', 'JPY', '159.54', '39885', 'Nov 27, 2026')]);

    expect(screen.queryByTestId('currency-card')).toBeNull();
    expect(screen.getByTestId('interactive-card-answer-ui')).toBeTruthy();
    expect(screen.getByText('USD to JPY')).toBeTruthy();
    expect(screen.getByText('Nov 27, 2026')).toBeTruthy();
    const back = screen.getByLabelText('Amount in JPY');
    expect(back.props.value).toBe('39,885');
    fireEvent(back, 'focus');
    expect(back.props.value).toBe('39885');
    fireEvent.changeText(back, '4e0,000');
    expect(back.props.value).toBe('40000');
    fireEvent(back, 'blur');
    expect(back.props.value).toBe('40,000');
    expect(screen.getAllByTestId('answer-ui-readout')[1]?.props.children).toBe(
      '40000 JPY = 250.72 USD',
    );
  });

  it('renders stored cards from both earlier layouts', () => {
    const single = renderBlock([FIRST_LAYOUT]);
    expect(single.getByText('GBP to INR')).toBeTruthy();
    expect(single.getByText('Oct 30, 2026')).toBeTruthy();
    expect(single.queryByText('2026-10-30')).toBeNull();
    expect(single.getByLabelText('Amount in GBP').props.value).toBe('1');
    single.unmount();

    const merged = renderBlock([
      converterCard('a', 'EUR', '0.9112', '227.8', '2026-11-27'),
      converterCard('b', 'JPY', '159.54', '39885', '2026-11-27'),
    ]);
    expect(merged.getByText('As of Nov 27, 2026, $250 USD is approximately:')).toBeTruthy();
    expect(merged.getAllByTestId('currency-row')).toHaveLength(2);
  });
});
