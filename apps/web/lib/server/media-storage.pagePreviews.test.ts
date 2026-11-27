import { beforeEach, describe, expect, it, vi } from 'vitest';

const putPrivateObject = vi.fn();
const getPrivateObjectStream = vi.fn();
const deletePrivateObject = vi.fn();
const deleteObject = vi.fn();
const isPrivateObjectStorageConfigured = vi.fn();

vi.mock('./object-storage', async (importOriginal) => ({
  ...(await importOriginal<ObjectStorageModule>()),
  putPrivateObject: (...args: unknown[]) => putPrivateObject(...args),
  getPrivateObjectStream: (...args: unknown[]) => getPrivateObjectStream(...args),
  deletePrivateObject: (...args: unknown[]) => deletePrivateObject(...args),
  deleteObject: (...args: unknown[]) => deleteObject(...args),
  isPrivateObjectStorageConfigured: () => isPrivateObjectStorageConfigured(),
}));

import {
  deleteStoredMedia,
  extForMime,
  pagePreviewPathname,
  storePagePreviewObject,
  streamPagePreviewRange,
} from './media-storage';
type ObjectStorageModule = typeof import('./object-storage');

const OWNER = '0123456789abcdef0123456789abcdef';
const OBJECT = '11111111-1111-4111-8111-111111111111';
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function filePathname(extension: string, kind = 'file'): string {
  return `private-media/${kind}/${OWNER}/${OBJECT}.${extension}`;
}

describe('page preview objects', () => {
  beforeEach(() => {
    putPrivateObject.mockReset().mockResolvedValue({ key: 'k' });
    getPrivateObjectStream.mockReset();
    deletePrivateObject.mockReset().mockResolvedValue(undefined);
    deleteObject.mockReset().mockResolvedValue(undefined);
    isPrivateObjectStorageConfigured.mockReset().mockReturnValue(true);
  });

  it('keys the pages by the file they belong to, for the three previewed types only', () => {
    expect(pagePreviewPathname(filePathname('pdf'))).toBe(filePathname('pages'));
    expect(pagePreviewPathname(filePathname(extForMime(PPTX_MIME)))).toBe(filePathname('pages'));
    expect(pagePreviewPathname(filePathname(extForMime(DOCX_MIME)))).toBe(filePathname('pages'));
    expect(pagePreviewPathname(filePathname('csv'))).toBeNull();
    expect(pagePreviewPathname(filePathname('png', 'image'))).toBeNull();
    expect(pagePreviewPathname(filePathname('pages'))).toBeNull();
    expect(
      pagePreviewPathname('chat-attachments/user-abc/1700000000000_abcdefghijklm.pdf'),
    ).toBeNull();
  });

  it('writes the pages into the private bucket under that key', async () => {
    const data = Buffer.from('pages');

    await expect(storePagePreviewObject({ pathname: filePathname('pdf'), data })).resolves.toEqual({
      pathname: filePathname('pages'),
      byteSize: 5,
    });
    expect(putPrivateObject).toHaveBeenCalledWith(
      expect.objectContaining({ key: filePathname('pages'), data }),
    );
    await expect(
      storePagePreviewObject({ pathname: filePathname('csv'), data }),
    ).resolves.toBeNull();
    expect(putPrivateObject).toHaveBeenCalledTimes(1);
  });

  it('reads one page by byte range and refuses a file that has no pages', async () => {
    getPrivateObjectStream.mockResolvedValue({
      body: new ReadableStream<Uint8Array>(),
      contentType: undefined,
      contentLength: 11,
      contentRange: 'bytes 5-15/100',
    });

    await streamPagePreviewRange(filePathname('pdf'), { start: 5, end: 15 });
    expect(getPrivateObjectStream).toHaveBeenCalledWith(filePathname('pages'), 'bytes=5-15');
    await expect(
      streamPagePreviewRange(filePathname('csv'), { start: 0, end: 1 }),
    ).resolves.toBeNull();
  });

  it('deletes the pages before the file, so a file is never left without its delete key', async () => {
    await deleteStoredMedia(filePathname('pdf'));

    expect(deletePrivateObject.mock.calls.map((call) => call[0])).toEqual([
      filePathname('pages'),
      filePathname('pdf'),
    ]);
  });

  it('keeps the file object when its pages could not be deleted, so the delete can be retried', async () => {
    deletePrivateObject.mockRejectedValueOnce(new Error('bucket down'));

    await expect(deleteStoredMedia(filePathname('pdf'))).rejects.toThrow('bucket down');
    expect(deletePrivateObject).toHaveBeenCalledTimes(1);
  });

  it('deletes only the object for a file type that has no pages', async () => {
    await deleteStoredMedia(filePathname('png', 'image'));

    expect(deletePrivateObject.mock.calls.map((call) => call[0])).toEqual([
      filePathname('png', 'image'),
    ]);
  });
});
