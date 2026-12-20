import './dom-stubs';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { LARGE_PASTE_THRESHOLD } from '../../lib/largePaste';
import { COMPOSER_EDITOR_ATTRIBUTE, ComposerEditor } from '../ComposerEditor';
import type { ComposerEditorHandle, ComposerEditorProps } from '../types';

afterEach(cleanup);

async function mountEditor(props: Partial<ComposerEditorProps> = {}) {
  const ref = createRef<ComposerEditorHandle>();
  const view = render(<ComposerEditor ref={ref} ariaLabel="Chat message input" {...props} />);
  await waitFor(() => expect(ref.current).not.toBeNull());
  const content = view.container.querySelector(`[${COMPOSER_EDITOR_ATTRIBUTE}]`);
  await waitFor(() => expect(content).not.toBeNull());
  return { ref, content: content as HTMLElement };
}

function paste(target: HTMLElement, text: string): Event {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      items: [],
      files: [],
      types: ['text/plain'],
      getData: (type: string) => (type === 'text/plain' ? text : ''),
    },
  });
  fireEvent(target, event);
  return event;
}

describe('ComposerEditor long paste (WEB-LONG-PASTE-LOST-IN-MEDIA-MODE-01)', () => {
  it('hands a long paste to the host as an attachment decision', async () => {
    const onPasteDecision = vi.fn(() => true);
    const { ref, content } = await mountEditor({ onPasteDecision });

    paste(content, 'a'.repeat(LARGE_PASTE_THRESHOLD + 1));

    expect(onPasteDecision).toHaveBeenCalledWith(expect.objectContaining({ kind: 'attachment' }));
    expect(ref.current?.getText()).toBe('');
  });

  it('lets the paste land as text when the host declines the attachment', async () => {
    const onPasteDecision = vi.fn(() => false as const);
    const long = 'b'.repeat(LARGE_PASTE_THRESHOLD + 1);
    const { ref, content } = await mountEditor({ onPasteDecision });

    paste(content, long);

    expect(onPasteDecision).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(ref.current?.getText()).toBe(long));
  });
});

describe('ComposerEditor paste past the length limit (WEB-LONG-PASTE-LOST-IN-MEDIA-MODE-01)', () => {
  it('keeps a paste that would not fit out of the message and hands it to the host', async () => {
    const onPasteOverflow = vi.fn();
    const { ref, content } = await mountEditor({ maxLength: 20, onPasteOverflow });
    act(() => ref.current?.setText('0123456789'));

    const event = paste(content, 'this will not fit here');

    expect(event.defaultPrevented).toBe(true);
    expect(onPasteOverflow).toHaveBeenCalledWith('this will not fit here');
    expect(ref.current?.getText()).toBe('0123456789');
  });

  it('hands over a long paste the host declined as a file when it would not fit as text', async () => {
    const onPasteOverflow = vi.fn();
    const long = 'c'.repeat(LARGE_PASTE_THRESHOLD + 1);
    const { ref, content } = await mountEditor({
      maxLength: LARGE_PASTE_THRESHOLD,
      onPasteDecision: () => false,
      onPasteOverflow,
    });

    paste(content, long);

    expect(onPasteOverflow).toHaveBeenCalledWith(long);
    expect(ref.current?.getText()).toBe('');
  });

  it('lets a paste that fits land as text', async () => {
    const onPasteOverflow = vi.fn();
    const { ref, content } = await mountEditor({ maxLength: 20, onPasteOverflow });

    paste(content, 'short');

    expect(onPasteOverflow).not.toHaveBeenCalled();
    await waitFor(() => expect(ref.current?.getText()).toBe('short'));
  });
});
