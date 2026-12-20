import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPOSER_SEND_ACCEPTED, ChatInput, type ChatInputProps } from '../ChatInput';
import { useChatStore } from '../../stores/chatStore';
import { useModelStore } from '../../stores/modelStore';
import { LARGE_PASTE_THRESHOLD } from '../../lib/largePaste';
import type { ChatAttachmentPolicy } from '../../lib/runtime';

const LONG_PASTE = 'p'.repeat(LARGE_PASTE_THRESHOLD);
const KEPT_AS_TEXT = 'The paste stayed in your message as text.';

function keptAsTextNotice(reason: string) {
  return `\u2068${reason}\u2069 ${KEPT_AS_TEXT}`;
}

function pasteText(target: HTMLElement, text: string) {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { items: [], getData: (type: string) => (type === 'text/plain' ? text : '') },
  });
  fireEvent(target, event);
  return event;
}

// jsdom runs no default paste action, so this inserts the text the way the
// browser would, and only when the component left the paste to the textarea.
function pasteTextAsBrowser(textarea: HTMLTextAreaElement, text: string) {
  const event = pasteText(textarea, text);
  if (!event.defaultPrevented) {
    fireEvent.change(textarea, { target: { value: textarea.value + text } });
  }
  return event;
}

function policy(overrides: Partial<ChatAttachmentPolicy> = {}): ChatAttachmentPolicy {
  return {
    accept: 'text/plain',
    maxFiles: 10,
    maxTotalBytes: 10 * 1024 * 1024,
    validate: () => null,
    ...overrides,
  };
}

function renderComposer(overrides: Partial<ChatInputProps> = {}) {
  render(
    <ChatInput
      onSend={vi.fn(() => COMPOSER_SEND_ACCEPTED)}
      onStop={vi.fn()}
      onModelSelectorClick={vi.fn()}
      hasMessages={false}
      conversationId="conv-1"
      {...overrides}
    />,
  );
  return screen.getByRole('textbox') as HTMLTextAreaElement;
}

describe('ChatInput refused long paste (SHARED-CHATINPUT-REFUSED-PASTE-LOST-01)', () => {
  beforeEach(() => {
    useChatStore.setState({
      activeConversationId: 'conv-1',
      draftContent: '',
      draftsByConversation: {},
      isStreaming: false,
      conversations: [],
    });
    useModelStore.setState({ selectedModelId: 'auto-economy', models: [] });
  });

  afterEach(() => {
    cleanup();
  });

  it('lets a long paste land as text when the message already holds the most files', () => {
    const textarea = renderComposer({ attachmentPolicy: policy({ maxFiles: 1 }) });

    const first = pasteTextAsBrowser(textarea, LONG_PASTE);
    expect(first.defaultPrevented).toBe(true);
    expect(screen.getByText('Pasted text.txt')).not.toBeNull();
    expect(useChatStore.getState().draftContent).toBe('');

    const refusedPaste = 'q'.repeat(LARGE_PASTE_THRESHOLD);
    const second = pasteTextAsBrowser(textarea, refusedPaste);

    expect(second.defaultPrevented).toBe(false);
    expect(screen.queryByText('Pasted text 2.txt')).toBeNull();
    expect(screen.getByText('Pasted text.txt')).not.toBeNull();
    expect(
      screen.getByText(keptAsTextNotice('Attach at most 1 files per message.')),
    ).not.toBeNull();
    expect(useChatStore.getState().draftContent).toBe(refusedPaste);
  });

  it('lets a long paste land as text when the host takes no attachments at all', () => {
    const textarea = renderComposer({ attachmentPolicy: policy({ maxFiles: 0 }) });

    const event = pasteText(textarea, LONG_PASTE);

    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByText('Pasted text.txt')).toBeNull();
    expect(
      screen.getByText(keptAsTextNotice('Attach at most 0 files per message.')),
    ).not.toBeNull();
  });

  it('lets a long paste land as text when the file would pass the total size limit', () => {
    const maxTotalBytes = 1024 * 1024;
    const textarea = renderComposer({ attachmentPolicy: policy({ maxTotalBytes }) });

    const event = pasteText(textarea, 'z'.repeat(maxTotalBytes + 1));

    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByText('Pasted text.txt')).toBeNull();
    expect(
      screen.getByText(keptAsTextNotice('Attached files exceed the 1 MiB total limit.')),
    ).not.toBeNull();
  });

  it('lets a long paste land as text when the host refuses the file, with its reason', () => {
    const validate = vi.fn(() => 'This runtime does not take text files.');
    const textarea = renderComposer({ attachmentPolicy: policy({ validate }) });

    const event = pasteText(textarea, LONG_PASTE);

    expect(validate).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByText('Pasted text.txt')).toBeNull();
    expect(
      screen.getByText(keptAsTextNotice('This runtime does not take text files.')),
    ).not.toBeNull();
  });

  it('still takes an admitted long paste as a file with no notice', () => {
    const textarea = renderComposer({ attachmentPolicy: policy() });

    const event = pasteText(textarea, LONG_PASTE);

    expect(event.defaultPrevented).toBe(true);
    expect(screen.getByText('Pasted text.txt')).not.toBeNull();
    expect(screen.queryByText(new RegExp(KEPT_AS_TEXT))).toBeNull();
    expect(useChatStore.getState().draftContent).toBe('');
  });
});

describe('ChatInput mixed clipboard whose files are refused', () => {
  beforeEach(() => {
    useChatStore.setState({
      activeConversationId: 'conv-1',
      draftContent: '',
      draftsByConversation: {},
      isStreaming: false,
      conversations: [],
    });
    useModelStore.setState({ selectedModelId: 'auto-economy', models: [] });
  });

  afterEach(() => {
    cleanup();
  });

  function pasteFileWithText(target: HTMLElement, file: File, text: string) {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: {
        items: [{ kind: 'file', getAsFile: () => file }],
        getData: (type: string) => (type === 'text/plain' ? text : ''),
      },
    });
    fireEvent(target, event);
    return event;
  }

  it('leaves the copied text for the textarea when the copied image is refused', () => {
    const textarea = renderComposer({
      attachmentPolicy: policy({ validate: () => 'Images are not supported here.' }),
    });

    const event = pasteFileWithText(
      textarea,
      new File(['png'], 'cells.png', { type: 'image/png' }),
      'A1\tB1',
    );

    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByText('cells.png')).toBeNull();
    expect(screen.getByText('Images are not supported here.')).not.toBeNull();
  });

  it('still takes an admitted clipboard file', () => {
    const textarea = renderComposer({ attachmentPolicy: policy({ accept: 'image/png' }) });

    const event = pasteFileWithText(
      textarea,
      new File(['png'], 'cells.png', { type: 'image/png' }),
      'A1\tB1',
    );

    expect(event.defaultPrevented).toBe(true);
    expect(screen.getByText('cells.png')).not.toBeNull();
  });
});
