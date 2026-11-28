import { describe, expect, it } from 'vitest';
import { INLINE_ARTIFACT_MAX_CHARS, fitsInline, rendersInline } from './artifact-inline';

describe('inline artifacts', () => {
  it('draws a small html or react artifact in the transcript', () => {
    expect(fitsInline('html', '<canvas></canvas>')).toBe(true);
    expect(fitsInline('react', 'export default () => null')).toBe(true);
    expect(rendersInline({ type: 'html', content: '<p>hi</p>' })).toBe(true);
  });

  it('leaves a large artifact to the panel', () => {
    expect(fitsInline('html', 'x'.repeat(INLINE_ARTIFACT_MAX_CHARS))).toBe(true);
    expect(fitsInline('html', 'x'.repeat(INLINE_ARTIFACT_MAX_CHARS + 1))).toBe(false);
  });

  it('leaves documents, files and stopped artifacts to their cards', () => {
    expect(fitsInline('document', 'short')).toBe(false);
    expect(fitsInline('svg', '<svg/>')).toBe(false);
    expect(rendersInline({ type: 'html', content: '<p>hi</p>', interrupted: true })).toBe(false);
    expect(
      rendersInline({
        type: 'html',
        content: '<p>hi</p>',
        generatedFile: { id: 'f', fileName: 'a.html', uri: 'u', kind: 'html' } as never,
      }),
    ).toBe(false);
  });
});
