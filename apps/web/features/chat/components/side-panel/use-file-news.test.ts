import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useFileNews } from './use-file-news';

type Input = Parameters<typeof useFileNews>[0];
const QUIET: Input = { conversationId: 'chat', files: 0, answering: false, looking: false };

const watch = (initial: Input) =>
  renderHook((input: Input) => useFileNews(input), { initialProps: initial });

describe('the mark on Overview', () => {
  it('comes with a file an answer made, and goes when the person looks', () => {
    const { result, rerender } = watch(QUIET);
    rerender({ ...QUIET, answering: true });
    expect(result.current).toBe(false);
    rerender({ ...QUIET, files: 1 });
    expect(result.current).toBe(true);
    rerender({ ...QUIET, files: 1, looking: true });
    expect(result.current).toBe(false);
    rerender({ ...QUIET, files: 1 });
    expect(result.current).toBe(false);
  });

  it('stays away while an old chat loads its files, and for the files of another chat', () => {
    const { result, rerender } = watch(QUIET);
    rerender({ ...QUIET, files: 4 });
    expect(result.current).toBe(false);
    rerender({ ...QUIET, files: 4, answering: true });
    rerender({ ...QUIET, conversationId: 'other', files: 9 });
    expect(result.current).toBe(false);
  });
});
