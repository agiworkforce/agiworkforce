import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import { ChatMessageList } from '../ChatMessageList';
type TtsModule = typeof import('@/lib/hooks/useTTS');

vi.mock('@/lib/hooks/useTTS', async (importOriginal) => ({
  ...(await importOriginal<TtsModule>()),
  useTTS: () => ({ isSpeaking: false, isSupported: true, speak: vi.fn(), stop: vi.fn() }),
}));

const PDF_ID = '11111111-1111-4111-8111-111111111111';
const PNG_ID = '22222222-2222-4222-8222-222222222222';

function sentTurn(): ChatMessage[] {
  return [
    {
      id: 'user-1',
      role: 'user',
      content: 'Which station, and how many shapes are in the image?',
      createdAt: new Date().toISOString(),
      attachments: [
        {
          id: PDF_ID,
          assetId: PDF_ID,
          type: 'file',
          name: 'timetable.pdf',
          size: 2048,
          mimeType: 'application/pdf',
          url: `/api/files/${PDF_ID}`,
        },
        {
          id: PNG_ID,
          assetId: PNG_ID,
          type: 'image',
          name: 'shapes.png',
          size: 1024,
          mimeType: 'image/png',
          url: `/api/files/${PNG_ID}`,
        },
      ],
    },
  ] as unknown as ChatMessage[];
}

describe('a sent turn that carries a PDF and a PNG', () => {
  it('shows both attachments in the user bubble', () => {
    render(<ChatMessageList messages={sentTurn()} conversationId="conversation-1" />);

    expect(screen.getByTitle('Preview timetable.pdf')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View shapes.png full size' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'shapes.png' })).toBeInTheDocument();
  });

  it('keeps both attachments when the turn is read back from a reload with no mime type', () => {
    const [turn] = sentTurn();
    const reloaded = [
      {
        ...turn,
        attachments: (turn!.attachments ?? []).map((attachment) => {
          const { mimeType: _mimeType, ...rest } = attachment as typeof attachment & {
            mimeType?: string;
          };
          return rest;
        }),
      },
    ] as unknown as ChatMessage[];
    render(<ChatMessageList messages={reloaded} conversationId="conversation-1" />);

    expect(screen.getByTitle(/timetable\.pdf/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View shapes.png full size' })).toBeInTheDocument();
  });
});
