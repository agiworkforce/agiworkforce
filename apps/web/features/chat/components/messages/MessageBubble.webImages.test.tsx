import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import { WEB_IMAGES_CARD_KIND, type InteractiveCard } from '@agiworkforce/types';

import { MessageBubble } from './MessageBubble';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { useChatStore } from '@shared/stores/web-chat-store';

vi.mock('mermaid', () => ({
  default: {
    initialize: vi.fn(),
    mermaidAPI: { getDiagramFromText: async () => ({ db: {} }) },
    render: async (id: string) => ({ svg: `<svg id="${id}"></svg>` }),
  },
}));

const timestamp = new Date('2026-11-27T10:00:00Z');
const PHOTO = 'https://www.japan-guide.com/g18/3001_11.jpg';

function webImagesCard(): InteractiveCard {
  const card = parseInteractiveCardDelta({
    card: {
      schemaVersion: 1,
      cardId: 'call_day1',
      kind: WEB_IMAGES_CARD_KIND,
      createdAt: '2026-11-27T10:00:00.000Z',
      fallback: {
        headline: 'Day 1: Asakusa',
        text: 'Sensoji: https://www.japan-guide.com/e/e3001.html',
      },
      producedBy: { toolCallId: 'call_day1', toolName: 'search_images' },
      body: {
        query: 'Senso-ji Asakusa',
        title: 'Day 1: Asakusa',
        images: [
          {
            imageUrl: PHOTO,
            sourceUrl: 'https://www.japan-guide.com/e/e3001.html',
            title: 'Sensoji (Asakusa Kannon Temple)',
          },
          {
            imageUrl: 'https://media.timeout.com/images/105639400/image.jpg',
            sourceUrl: 'https://www.timeout.com/tokyo/news/sensoji',
            title: 'Kaminarimon gate',
          },
        ],
      },
    },
  });
  if (!card?.recognized) throw new Error('fixture card failed validation');
  return card;
}

function renderAnswer(content: string) {
  return render(
    <MessageBubble
      message={{
        id: 'web-images-answer',
        role: 'assistant',
        content,
        timestamp,
        metadata: { interactiveCards: [webImagesCard()] },
      }}
    />,
  );
}

beforeEach(() => {
  useArtifactsStore.getState().clearArtifacts();
  useChatStore.getState().setActiveConversation('web-images-fixture');
});

describe('web image rows in an answer', () => {
  it('renders the row once, under the day whose line names it', async () => {
    const { container } = renderAnswer(
      `## Day 1\n\nMorning at Senso-ji.\n\n![Day 1: Asakusa](${PHOTO})\n\n## Day 2\n\nShibuya and Harajuku.`,
    );
    await waitFor(() => expect(container.querySelectorAll('[data-web-images]')).toHaveLength(1));
    const row = container.querySelector('[data-web-images]')!;
    expect(row.closest('[data-web-images-card="call_day1"]')).not.toBeNull();
    expect(container.textContent).not.toContain('Day 1: Asakusa');
    expect(row.querySelector('[aria-label="Photos: Day 1: Asakusa"]')).not.toBeNull();
    const [day1, day2] = [...container.querySelectorAll('h2')];
    expect(day1!.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(row.compareDocumentPosition(day2!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('leads the answer with the row when no line or section places it', async () => {
    const { container } = renderAnswer('## Getting around\n\nTake the Ginza line.');
    await waitFor(() => expect(container.querySelectorAll('[data-web-images]')).toHaveLength(1));
    const row = container.querySelector('[data-web-images]')!;
    expect(row.closest('[data-web-images-card]')).toBeNull();
    const heading = container.querySelector('h2')!;
    expect(row.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('places a row the model left unplaced under its day, never after the answer', async () => {
    const { container } = render(
      <MessageBubble
        message={{
          id: 'web-images-unplaced',
          role: 'assistant',
          content:
            'I\u2019ll find photos for the first day.\n\n**Day 1: Asakusa and Senso-ji**\n\nMorning at the temple.\n\n**Day 2: Shibuya**\n\nEvening at the crossing.',
          timestamp,
          metadata: {
            interactiveCards: [webImagesCard()],
            interactiveCardTextOffsets: { call_day1: 40 },
          },
        }}
      />,
    );
    await waitFor(() => expect(container.querySelectorAll('[data-web-images]')).toHaveLength(1));
    const row = container.querySelector('[data-web-images]')!;
    expect(row.closest('[data-web-images-card="call_day1"]')).not.toBeNull();
    const day1 = [...container.querySelectorAll('strong')].find((node) =>
      node.textContent?.startsWith('Day 1'),
    )!;
    const day2 = [...container.querySelectorAll('strong')].find((node) =>
      node.textContent?.startsWith('Day 2'),
    )!;
    expect(day1.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(row.compareDocumentPosition(day2) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
