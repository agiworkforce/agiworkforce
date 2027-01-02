import type { InteractiveCard } from '@agiworkforce/types';
import type { ChatMessage } from '@/types/chat';
import { storableMessage, storableMessageMap } from '../storableMessage';

const PLACES_CARD: InteractiveCard = {
  schemaVersion: 1,
  cardId: 'places-1',
  createdAt: '2026-11-28T10:00:00.000Z',
  fallback: { headline: 'Places for coffee', text: '1. Cafe One (rated 4.6, 100 Congress Ave)' },
  producedBy: { toolCallId: 'places-1', toolName: 'search_places' },
  recognized: true,
  kind: 'places.v1',
  body: {
    query: 'coffee',
    openNowRequested: false,
    attribution: 'Powered by Google',
    places: [
      {
        placeId: 'place-one',
        name: 'Cafe One',
        address: '100 Congress Ave, Austin',
        rating: 4.6,
        photos: [{ reference: 'places/one/photos/a' }],
      },
    ],
  },
};

function message(overrides: Partial<ChatMessage>): ChatMessage {
  return {
    id: 'm1',
    role: 'assistant',
    content: 'Here you go.',
    timestamp: new Date('2026-11-28T10:00:00.000Z'),
    ...overrides,
  } as ChatMessage;
}

describe('storableMessage', () => {
  it('never stores the email a question was asked with', () => {
    const call = { id: 't1', name: 'mcp__gmail__send_draft', status: 'awaiting-approval' as const };
    const mail = {
      service: 'Gmail',
      kind: 'draft' as const,
      to: ['ada@example.com'],
      cc: [],
      bcc: [],
      subject: 'Lease',
      text: 'Hello',
      cut: false,
      files: [],
    };
    const shown = message({ toolCalls: [{ ...call, approvalRead: { mail } }] });
    expect(storableMessage(shown).toolCalls).toEqual([call]);
    expect(shown.toolCalls?.[0]?.approvalRead?.mail).toEqual(mail);
  });

  it('keeps only the place id of a places card the phone is about to write to storage', () => {
    const stored = storableMessage(message({ interactiveCards: [PLACES_CARD] }));

    const serialized = JSON.stringify(stored);
    expect(serialized).not.toContain('Cafe One');
    expect(serialized).not.toContain('100 Congress');
    expect(serialized).not.toContain('photos/a');
    expect(serialized).toContain('place-one');
  });

  it('reduces the cards held in message metadata as well', () => {
    const stored = storableMessage(
      message({ metadata: { interactiveCards: [PLACES_CARD], other: 'kept' } }),
    );

    expect(JSON.stringify(stored.metadata)).not.toContain('Cafe One');
    expect(stored.metadata?.['other']).toBe('kept');
  });

  it('hands back a message with no cards untouched', () => {
    const plain = message({});

    expect(storableMessage(plain)).toBe(plain);
  });

  it('reduces what an earlier version of the app wrote when it is read back from storage', () => {
    const restored = storableMessageMap({
      'conv-1': [message({ interactiveCards: [PLACES_CARD] }), message({ id: 'm2' })],
    });

    expect(JSON.stringify(restored)).not.toContain('Cafe One');
    expect(restored?.['conv-1']).toHaveLength(2);
    expect(storableMessageMap(undefined)).toBeUndefined();
  });
});
