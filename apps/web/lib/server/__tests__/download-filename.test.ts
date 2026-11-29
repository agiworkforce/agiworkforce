import { describe, expect, it } from 'vitest';
import { downloadFilename } from '../download-filename';

const GENERATED = {
  id: '09010619-0463-4b45-8550-4df38bc625ef',
  kind: 'image',
  mimeType: 'image/jpeg',
  createdAt: '2026-11-29T10:03:12.000Z',
  metadata: {},
};

describe('downloadFilename', () => {
  it('names a generated image for what it is, when, and with its extension', () => {
    expect(downloadFilename(GENERATED)).toBe('image-2026-11-29-09010619.jpg');
  });

  it('adds the extension the MIME type implies to a name that has none', () => {
    expect(
      downloadFilename({ ...GENERATED, mimeType: 'image/png', metadata: { filename: 'sticker' } }),
    ).toBe('sticker.png');
  });

  it('keeps an uploaded name that already has an extension', () => {
    expect(downloadFilename({ ...GENERATED, metadata: { filename: 'shapes.png' } })).toBe(
      'shapes.png',
    );
  });

  it('never answers with the bare word "file"', () => {
    expect(
      downloadFilename({ ...GENERATED, kind: 'file', mimeType: 'application/pdf', metadata: {} }),
    ).toBe('file-2026-11-29-09010619.pdf');
  });
});
