import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jpegWithLocation } from '@features/chat/lib/__tests__/picture-fixtures';
import { useAttachments, type RecoverableAdmission } from '../use-attachments';

function pastedText(name = 'Pasted text.txt'): File {
  return new File(['a long pasted body'], name, { type: 'text/plain' });
}

describe('a file the caller can take back as text (WEB-LONG-PASTE-LOST-IN-MEDIA-MODE-01)', () => {
  it('is reported as taken when the draft has room', async () => {
    const { result } = renderHook(() => useAttachments());
    const file = pastedText();
    let outcome: RecoverableAdmission | null = null;

    await act(async () => {
      outcome = await result.current.admitRecoverableFile(file);
    });

    expect(outcome).toBe('taken');
    expect(result.current.attachments).toEqual([file]);
  });

  it('leaves no refusal record and no notice when the draft is full', async () => {
    const notices: string[] = [];
    const { result } = renderHook(() =>
      useAttachments({ maxFiles: 1, onError: (message) => notices.push(message) }),
    );
    act(() => result.current.addFiles([new File(['first'], 'first.txt', { type: 'text/plain' })]));
    let outcome: RecoverableAdmission | null = null;

    await act(async () => {
      outcome = await result.current.admitRecoverableFile(pastedText());
    });

    expect(outcome).toBe('refused');
    expect(result.current.refused).toEqual([]);
    expect(notices).toEqual([]);
    expect(result.current.attachments.map((file) => file.name)).toEqual(['first.txt']);
  });

  it('is reported as withdrawn, not refused, when the draft is cleared while it waits', async () => {
    const { result } = renderHook(() => useAttachments());
    let pending: Promise<RecoverableAdmission> = Promise.resolve('taken');

    act(() => result.current.addFiles([jpegWithLocation('beach.jpg')]));
    act(() => {
      pending = result.current.admitRecoverableFile(pastedText());
    });
    act(() => result.current.clearAll());

    await expect(pending).resolves.toBe('withdrawn');
    expect(result.current.attachments).toEqual([]);
  });
});
