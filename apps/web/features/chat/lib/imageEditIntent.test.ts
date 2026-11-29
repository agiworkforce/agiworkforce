import { describe, expect, it } from 'vitest';
import type { Message } from '@shared/stores/web-chat-store';
import { changesImageInConversation } from './imageEditIntent';

const UPLOAD: Message = {
  id: 'u1',
  role: 'user',
  content: 'Describe this image.',
  createdAt: '2026-11-29T00:00:00.000Z',
  attachments: [{ id: 'a1', type: 'image', name: 'shapes.png', mimeType: 'image/png' }],
};
const GENERATED: Message = {
  id: 'a1',
  role: 'assistant',
  content: '',
  createdAt: '2026-11-29T00:00:01.000Z',
  metadata: { toolType: 'image-generation', imageUrl: '/api/files/x' },
};

// The I05 request from the 2026-11-29 comparison, which was redrawn from text.
const I05 =
  'Now edit that uploaded image: replace the off-white background with a starry night sky, and keep the four shapes exactly as they are.';

describe('changesImageInConversation', () => {
  it('sends an edit of an uploaded picture to the chat turn', () => {
    expect(changesImageInConversation(I05, [UPLOAD])).toBe(true);
  });

  it('sends a follow-up change to a generated picture to the chat turn', () => {
    expect(changesImageInConversation('Make the background blue instead', [GENERATED])).toBe(true);
  });

  it('keeps a new picture on the image path', () => {
    expect(
      changesImageInConversation('Generate an image of a lighthouse at sunset', [GENERATED]),
    ).toBe(false);
  });

  it('does not treat an edit as one when the chat holds no picture', () => {
    expect(changesImageInConversation(I05, [])).toBe(false);
  });
});
