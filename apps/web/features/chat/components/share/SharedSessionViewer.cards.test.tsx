import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { weatherAnswerUiBody } from '@agiworkforce/types';

import { SHARED_PLACES_NOTICE } from '../../lib/shared-conversation-snapshot';
import { SharedSessionViewer, type SharedSession } from './SharedSessionViewer';

const ANSWER_UI_CARD = {
  schemaVersion: 1,
  cardId: 'answer-ui-toolu_5',
  kind: 'answer-ui.v1',
  createdAt: '2026-10-25T10:00:00.000Z',
  fallback: { headline: 'Budget', text: 'Rent: $1,500 (from 0 to 4000)' },
  producedBy: { toolCallId: 'toolu_5', toolName: 'render_answer_ui' },
  body: {
    blocks: [
      {
        type: 'slider',
        id: 'rent',
        label: 'Rent',
        min: 0,
        max: 4000,
        step: 100,
        value: 1500,
        unit: '$',
        unitPosition: 'prefix',
      },
      {
        type: 'actions',
        id: 'go',
        buttons: [
          {
            id: 'apply',
            label: 'Apply',
            action: 'send',
            template: 'Use rent {rent}',
            primary: true,
          },
        ],
      },
    ],
  },
};

function sessionWith(message: Record<string, unknown>): SharedSession {
  return {
    title: 'Shared chat',
    messages: [
      { role: 'user', content: 'Plan my budget.' },
      { role: 'assistant', content: 'Move the slider.', ...message },
    ] as SharedSession['messages'],
    total_messages: 2,
    expires_at: '2026-08-01T00:00:00.000Z',
    created_at: '2026-07-01T00:00:00.000Z',
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SharedSessionViewer cards', () => {
  it('draws a shared answer card with the chat component and leaves its send button disabled', () => {
    render(
      <SharedSessionViewer
        session={sessionWith({ interactive_cards: [ANSWER_UI_CARD] })}
        signedIn={false}
        token="tok123"
      />,
    );

    const main = screen.getByRole('main');
    expect(within(main).getByText('Move the slider.')).toBeVisible();
    expect(within(main).getByText('Rent')).toBeVisible();
    expect(within(main).getByRole('button', { name: 'Apply' })).toBeDisabled();
  });

  it('draws a shared weather card and asks the network for nothing', () => {
    const fetchSpy = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchSpy);
    render(
      <SharedSessionViewer
        session={sessionWith({
          interactive_cards: [
            {
              ...ANSWER_UI_CARD,
              cardId: 'weather-toolu_9',
              fallback: { headline: 'Chicago weather', text: 'Sat: Overcast, 48°F / 33°F' },
              producedBy: { toolCallId: 'toolu_9', toolName: 'get_weather' },
              body: weatherAnswerUiBody({
                title: 'Chicago weather for Saturday, November 28',
                placeLine: 'Chicago, Illinois · Tomorrow',
                conditions: 'Overcast',
                high: { primary: '48°F', secondary: '9°C' },
                low: { primary: '33°F', secondary: '1°C' },
                now: null,
                dayRain: '9%',
                nightRain: '20%',
                rain: null,
                wind: 'SW, up to 11 mph',
                sunrise: '6:55 AM',
                sunset: '4:21 PM',
                hours: [{ time: '9 AM', conditions: 'Overcast', temperature: '40°F' }],
                days: [],
                source: 'Forecast from Open-Meteo, updated 11:30 AM.',
              }),
            },
          ],
        })}
        signedIn={false}
        token="tok123"
      />,
    );

    expect(screen.getByTestId('weather-card')).toBeVisible();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shows the headline and text of a card the share page does not draw', () => {
    render(
      <SharedSessionViewer
        session={sessionWith({
          card_summaries: [
            {
              cardId: 'stock-1',
              kind: 'stock-quote.v1',
              headline: 'Acme Corp quote',
              text: 'ACME 142.10, up 1.2% today',
            },
          ],
        })}
        signedIn
        token="tok123"
      />,
    );

    const summary = screen.getByTestId('shared-card-summary');
    expect(summary).toHaveAttribute('data-card-kind', 'stock-quote.v1');
    expect(within(summary).getByText('Acme Corp quote')).toBeVisible();
    expect(within(summary).getByText('ACME 142.10, up 1.2% today')).toBeVisible();
    expect(screen.queryByRole('img')).toBeNull();
  });

  // 8b49d87f25: a place card keeps its headline, and its text is replaced by one notice, because
  // Google's names and addresses may not appear on a public page.
  it('keeps the headline of a places card and says its details are not shown', () => {
    render(
      <SharedSessionViewer
        session={sessionWith({
          card_summaries: [
            {
              cardId: 'places-1',
              kind: 'places.v1',
              headline: 'Coffee near you',
              text: 'Blue Door Cafe, 4.6 stars',
            },
          ],
        })}
        signedIn
        token="tok123"
      />,
    );

    const summary = screen.getByTestId('shared-card-summary');
    expect(within(summary).getByText('Coffee near you')).toBeVisible();
    expect(within(summary).getByText(SHARED_PLACES_NOTICE)).toBeVisible();
    expect(screen.queryByText('Blue Door Cafe, 4.6 stars')).toBeNull();
  });

  it('never draws a card kind outside the share list, even when a stored snapshot carries one', () => {
    render(
      <SharedSessionViewer
        session={sessionWith({
          interactive_cards: [
            {
              ...ANSWER_UI_CARD,
              cardId: 'mcp-1',
              kind: 'mcp-app.v1',
              fallback: { headline: 'Inbox app', text: 'Three unread' },
              body: { connectorId: 'gmail' },
            },
          ],
          card_summaries: [
            { cardId: 'mcp-2', kind: 'mcp-app.v1', headline: 'Inbox app', text: 'Three unread' },
          ],
        })}
        signedIn
        token="tok123"
      />,
    );

    expect(screen.queryByText('Inbox app')).toBeNull();
    expect(screen.queryByText('Three unread')).toBeNull();
    expect(screen.queryByTestId('shared-card-summary')).toBeNull();
  });
});
