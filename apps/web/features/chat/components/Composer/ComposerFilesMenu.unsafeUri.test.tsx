import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LibraryItem } from '@agiworkforce/cloud-contracts';

import { COMPOSER_FILES_ATTACH_FAILED_COPY, libraryItemToFile } from './ComposerFilesMenu';

function item(uri: string): LibraryItem {
  return {
    id: 'qa-wave3-item',
    file_name: 'deck.pdf',
    mime_type: 'application/pdf',
    kind: 'file',
    byte_count: 10,
    uri,
    surface: 'file',
    previewable: false,
    origin: 'uploaded',
    source_surface: null,
    provider: null,
    model: null,
    prompt: null,
    created_at: '2026-09-05T00:00:00.000Z',
  };
}

function stubFetch() {
  const fetchMock = vi.fn((_input: string, _init?: RequestInit) =>
    Promise.resolve({
      ok: true,
      blob: () => Promise.resolve(new Blob(['pdf-bytes'], { type: 'application/pdf' })),
    }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('libraryItemToFile reads only a path of this app', () => {
  it.each([
    ['cross-origin', 'https://evil.example/api/files/x'],
    ['protocol-relative', '//evil.example/api/files/x'],
    ['backslash', '/\\evil.example/api/files/x'],
    ['tab after the slash', '/\t/evil.example/api/files/x'],
    ['dot segment before //host', '/.//evil.example/api/files/x'],
    ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:application/pdf;base64,AAAA'],
  ])('refuses a %s address without sending the session cookie to it', async (_, uri) => {
    const fetchMock = stubFetch();
    const failure = await libraryItemToFile(item(uri)).catch((caught: unknown) => caught);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toBe(COMPOSER_FILES_ATTACH_FAILED_COPY);
  });

  it('fetches the address the library route writes, with credentials', async () => {
    const fetchMock = stubFetch();
    const file = await libraryItemToFile(item('/api/files/qa-wave3-item'));
    expect(fetchMock).toHaveBeenCalledWith('/api/files/qa-wave3-item', { credentials: 'include' });
    expect(file.name).toBe('deck.pdf');
  });
});
