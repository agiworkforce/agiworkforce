import {
  placeWebImageRows,
  type InteractiveCard,
  type WebImage,
  type WebImagesCardBody,
} from '@agiworkforce/types';

const INLINE_IMAGE_SOURCE = /!\[[^\]\n]*\]\(\s*<?([^)\s>]+)/g;

export interface ShownWebImage extends WebImage {
  site: string;
}

export function httpsHref(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function siteName(sourceUrl: string): string {
  try {
    return new URL(sourceUrl).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function shownWebImages(images: readonly WebImage[]): ShownWebImage[] {
  return images.flatMap((image) => {
    const imageUrl = httpsHref(image.imageUrl);
    const sourceUrl = httpsHref(image.sourceUrl);
    return imageUrl && sourceUrl
      ? [{ ...image, imageUrl, sourceUrl, site: siteName(sourceUrl) }]
      : [];
  });
}

export function webImageRowMatches(body: WebImagesCardBody, src: string): boolean {
  const wanted = httpsHref(src.trim());
  return wanted !== null && body.images.some((image) => httpsHref(image.imageUrl) === wanted);
}

export function findWebImageRow(
  rows: readonly WebImagesCardBody[] | undefined,
  src: string,
): WebImagesCardBody | undefined {
  return rows?.find((row) => webImageRowMatches(row, src));
}

export function webImageRowBodies(cards: readonly InteractiveCard[]): WebImagesCardBody[] {
  return cards.flatMap((card) =>
    card.recognized && card.kind === 'web-images.v1' ? [card.body] : [],
  );
}

export function placedWebImageCardIds(
  cards: readonly InteractiveCard[],
  markdown: string | undefined,
): ReadonlySet<string> {
  const placed = new Set<string>();
  if (!markdown) return placed;
  const sources = [...placeWebImageRows(markdown, cards).matchAll(INLINE_IMAGE_SOURCE)].map(
    (match) => match[1] ?? '',
  );
  for (const card of cards) {
    if (!card.recognized || card.kind !== 'web-images.v1') continue;
    if (sources.some((src) => webImageRowMatches(card.body, src))) placed.add(card.cardId);
  }
  return placed;
}
