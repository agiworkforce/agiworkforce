import { describe, expect, it } from 'vitest';
import { isTextAttachmentMeta, validateAttachmentMeta, TEXT_ATTACHMENT_EXTENSIONS } from '../chat';

describe('attachment text classification', () => {
  it('reuses the accepted text-extension roster for generic browser MIME types', () => {
    expect(TEXT_ATTACHMENT_EXTENSIONS).toContain('md');
    expect(validateAttachmentMeta('notes.md', 'application/octet-stream', 10)).toEqual({
      ok: true,
    });
    expect(isTextAttachmentMeta('notes.md', 'application/octet-stream')).toBe(true);
  });

  it('does not decode known binary attachments based on a misleading extension', () => {
    expect(isTextAttachmentMeta('photo.txt', 'image/jpeg')).toBe(false);
    expect(isTextAttachmentMeta('document.txt', 'application/pdf')).toBe(false);
  });
});

describe('attachment media type parsing', () => {
  it('refuses a declared type that is a comma list, whatever its first member', () => {
    for (const mimeType of ['text/plain,text/html', 'image/png;a=b,text/html', 'text/plain, ']) {
      expect(validateAttachmentMeta('notes.txt', mimeType, 10)).toMatchObject({
        ok: false,
        reason: 'unsupported-type',
      });
      expect(isTextAttachmentMeta('notes.txt', mimeType)).toBe(false);
    }
  });

  it('still accepts a well-formed type with parameters and an empty type with a known extension', () => {
    expect(validateAttachmentMeta('notes.txt', 'text/plain; charset=utf-8', 10)).toEqual({
      ok: true,
    });
    expect(validateAttachmentMeta('notes.md', '', 10)).toEqual({ ok: true });
  });
});
