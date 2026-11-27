import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { weatherAnswerUiBody, type InteractiveCard } from '@agiworkforce/types';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { ChatStreamRuntimeProvider } from '../ChatStreamRuntimeProvider';
import { AnswerUiFollowUpProvider } from './cards/answer-ui/answer-ui-follow-up';
import {
  ANSWER_UI_SEND_NEEDS_SAVED_CHAT,
  ANSWER_UI_SEND_WAITS_FOR_REPLY,
  InteractiveCardBlock,
} from './InteractiveCardBlock';

const authMocks = vi.hoisted(() => ({ getToken: vi.fn() }));

vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } =
    await import('@/lib/identity/__tests__/clerk-session-fixture');
  return createClerkSessionFixture(() => ({
    getToken: authMocks.getToken,
    userId: 'user-1',
    isSignedIn: true,
    isLoaded: true,
    sessionId: 'session-1',
  }));
});

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({
    ...headers,
    'x-csrf-token': 'csrf-token',
  }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';
const MESSAGE_ID = '22222222-2222-4222-8222-222222222222';
const CARD_ID = 'answer-ui-toolu_5';

const envelope = {
  schemaVersion: 1,
  cardId: CARD_ID,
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

function decode(raw: unknown): InteractiveCard {
  const card = parseInteractiveCardDelta({ card: raw });
  if (!card?.recognized) throw new Error('fixture did not parse');
  return card;
}

function seed(card: InteractiveCard, options: { isTemporary?: boolean } = {}): void {
  const message: Message = {
    id: MESSAGE_ID,
    role: 'assistant',
    content: 'Move the slider.',
    createdAt: '2026-10-25T10:00:00.000Z',
    metadata: { interactiveCards: [card] },
  };
  const store = useChatStore.getState();
  store.setConversations([
    {
      id: CONVERSATION_ID,
      title: 'Budget',
      createdAt: '2026-10-25T00:00:00.000Z',
      updatedAt: '2026-10-25T00:00:00.000Z',
      ...(options.isTemporary ? { isTemporary: true } : {}),
    },
  ]);
  store.setActiveConversationWithMessages(CONVERSATION_ID, [message]);
}

describe('InteractiveCardBlock with an answer UI card', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
    authMocks.getToken.mockResolvedValue('session-token');
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks the server to compose the message, then sends it as a normal user turn', async () => {
    const card = decode(envelope);
    seed(card);
    const sendFollowUp = vi.fn();
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, message: 'Use rent $2,000' }), { status: 200 }),
    );

    render(
      <ChatStreamRuntimeProvider>
        <AnswerUiFollowUpProvider value={sendFollowUp}>
          <InteractiveCardBlock cards={[card]} />
        </AnswerUiFollowUpProvider>
      </ChatStreamRuntimeProvider>,
    );
    fireEvent.change(screen.getByRole('slider', { name: 'Rent' }), { target: { value: '2000' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    });

    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/interactive-cards/respond');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer session-token');
    expect(JSON.parse(String(init.body))).toEqual({
      conversation_id: CONVERSATION_ID,
      message_id: MESSAGE_ID,
      card_id: CARD_ID,
      response: { kind: 'message', action_id: 'apply', values: { rent: 2000 } },
    });
    expect(sendFollowUp).toHaveBeenCalledWith('Use rent $2,000');
  });

  it('sends nothing when the server refuses the values', async () => {
    const card = decode(envelope);
    seed(card);
    const sendFollowUp = vi.fn();
    vi.mocked(fetch).mockResolvedValueOnce(new Response('{}', { status: 400 }));

    render(
      <ChatStreamRuntimeProvider>
        <AnswerUiFollowUpProvider value={sendFollowUp}>
          <InteractiveCardBlock cards={[card]} />
        </AnswerUiFollowUpProvider>
      </ChatStreamRuntimeProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    });
    expect(sendFollowUp).not.toHaveBeenCalled();
  });

  it('keeps sending disabled while the conversation streams, controls stay live', () => {
    const card = decode(envelope);
    seed(card);
    act(() => {
      useChatStore.getState().startStreaming(MESSAGE_ID, CONVERSATION_ID);
    });

    render(
      <ChatStreamRuntimeProvider>
        <AnswerUiFollowUpProvider value={vi.fn()}>
          <InteractiveCardBlock cards={[card]} />
        </AnswerUiFollowUpProvider>
      </ChatStreamRuntimeProvider>,
    );
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
    expect(screen.getByText(ANSWER_UI_SEND_WAITS_FOR_REPLY)).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Rent' })).toBeEnabled();
  });

  it('explains that a temporary chat cannot send from the card', () => {
    const card = decode(envelope);
    seed(card, { isTemporary: true });
    render(
      <ChatStreamRuntimeProvider>
        <AnswerUiFollowUpProvider value={vi.fn()}>
          <InteractiveCardBlock cards={[card]} />
        </AnswerUiFollowUpProvider>
      </ChatStreamRuntimeProvider>,
    );
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
    expect(screen.getByText(ANSWER_UI_SEND_NEEDS_SAVED_CHAT)).toBeInTheDocument();
  });

  it('replays a persisted card with its controls back at their starting values', () => {
    const card = decode(envelope);
    seed(card);
    const first = render(<InteractiveCardBlock cards={[card]} />);
    fireEvent.change(screen.getByRole('slider', { name: 'Rent' }), { target: { value: '3000' } });
    first.unmount();

    render(<InteractiveCardBlock cards={[decode(JSON.parse(JSON.stringify(envelope)))]} />);
    expect(screen.getByRole('slider', { name: 'Rent' })).toHaveValue('1500');
  });
});

const weatherEnvelope = (body: unknown) => ({
  ...envelope,
  cardId: 'weather-toolu_9',
  fallback: { headline: 'Chicago weather', text: 'Sat, Nov 28: Overcast, 48°F / 33°F' },
  producedBy: { toolCallId: 'toolu_9', toolName: 'get_weather' },
  body,
});

describe('InteractiveCardBlock with a weather card', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
  });

  it('draws the weather card for the current layout', () => {
    const card = decode(
      weatherEnvelope(
        weatherAnswerUiBody({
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
      ),
    );
    seed(card);
    render(<InteractiveCardBlock cards={[card]} />);
    expect(screen.getByTestId('weather-card')).toBeTruthy();
    expect(screen.queryByTestId('interactive-card-answer-ui')).toBeNull();
  });

  it('keeps a weather card stored in the old layout on the answer UI card', () => {
    const card = decode(
      weatherEnvelope({
        title: 'Weather in Chicago, Illinois, United States',
        blocks: [
          {
            type: 'card',
            id: 'day_20261128',
            title: 'Sat, Nov 28',
            subtitle: 'Overcast',
            blocks: [
              {
                type: 'text',
                id: 'day_20261128_text',
                markdown: '**48°F** / 33°F  \n9% chance of rain',
              },
            ],
          },
          { type: 'text', id: 'now', markdown: '**Now** 41°F, overcast' },
          {
            type: 'disclosure',
            id: 'forecast',
            summary: 'Hourly and 2-day forecast',
            open: false,
            blocks: [
              {
                type: 'table',
                id: 'days',
                columns: ['Day', 'Conditions', 'High', 'Low', 'Rain chance'],
                rows: [['Sat, Nov 28', 'Overcast', '48°F', '33°F', '9%']],
              },
            ],
          },
          {
            type: 'text',
            id: 'source',
            markdown: 'Forecast from Open-Meteo, as of 2026-11-27 11:30 local time.',
          },
        ],
      }),
    );
    seed(card);
    render(<InteractiveCardBlock cards={[card]} />);
    expect(screen.queryByTestId('weather-card')).toBeNull();
    const answer = screen.getByTestId('interactive-card-answer-ui');
    expect(answer.textContent).toContain('Weather in Chicago, Illinois, United States');
    expect(answer.textContent).toContain('Sat, Nov 28');
    expect(screen.getByText('Hourly and 2-day forecast')).toBeTruthy();
  });
});
