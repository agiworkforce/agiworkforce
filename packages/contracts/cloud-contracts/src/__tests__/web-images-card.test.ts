import { describe, expect, it } from 'vitest';
import { INTERACTIVE_CARDS_METADATA_KEY, WEB_IMAGES_MAX_IMAGES } from '@agiworkforce/types';

import {
  WebImagesCardBodySchema,
  parseInteractiveCardDelta,
  readPersistedInteractiveCards,
} from '../interactive-cards';

const image = {
  imageUrl: 'https://www.japan-guide.com/g18/3001_11.jpg',
  sourceUrl: 'https://www.japan-guide.com/e/e3001.html',
  title: 'Sensoji (Asakusa Kannon Temple)',
  width: 832,
  height: 468,
};

const card = {
  schemaVersion: 1,
  cardId: 'call_1',
  kind: 'web-images.v1',
  createdAt: '2026-11-27T00:00:00.000Z',
  fallback: { headline: 'Day 1: Asakusa', text: `${image.title}: ${image.sourceUrl}` },
  producedBy: { toolCallId: 'call_1', toolName: 'search_images' },
  body: { query: 'Senso-ji Asakusa', title: 'Day 1: Asakusa', images: [image] },
};

describe('web images card contract', () => {
  it('recognizes a row of https photos with their source pages', () => {
    expect(parseInteractiveCardDelta({ card })).toMatchObject({
      recognized: true,
      kind: 'web-images.v1',
      body: card.body,
    });
  });

  it('refuses an image or a source page that is not https', () => {
    for (const bad of [
      { ...image, imageUrl: 'http://www.japan-guide.com/g18/3001_11.jpg' },
      { ...image, sourceUrl: 'javascript:alert(1)' },
      { ...image, imageUrl: 'data:image/png;base64,AAAA' },
    ]) {
      expect(WebImagesCardBodySchema.safeParse({ ...card.body, images: [bad] }).success).toBe(
        false,
      );
    }
  });

  it('refuses an empty row and one longer than the limit', () => {
    expect(WebImagesCardBodySchema.safeParse({ ...card.body, images: [] }).success).toBe(false);
    expect(
      WebImagesCardBodySchema.safeParse({
        ...card.body,
        images: Array.from({ length: WEB_IMAGES_MAX_IMAGES + 1 }, (_, index) => ({
          ...image,
          imageUrl: `https://img.example/${index}.jpg`,
        })),
      }).success,
    ).toBe(false);
  });

  it('reads a saved row back from message metadata as the same card', () => {
    expect(readPersistedInteractiveCards({ [INTERACTIVE_CARDS_METADATA_KEY]: [card] })).toEqual([
      { ...card, recognized: true },
    ]);
  });

  it('downgrades an edited stored row to unrecognized instead of rendering it', () => {
    const [stored] = readPersistedInteractiveCards({
      [INTERACTIVE_CARDS_METADATA_KEY]: [
        {
          ...card,
          body: { ...card.body, images: [{ ...image, imageUrl: 'http://evil.example/x' }] },
        },
      ],
    });
    expect(stored).toMatchObject({ recognized: false, kind: 'web-images.v1' });
  });
});
