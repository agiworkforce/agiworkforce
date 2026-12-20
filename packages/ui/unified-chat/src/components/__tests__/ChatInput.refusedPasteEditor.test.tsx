import '../../composer-editor/__tests__/dom-stubs';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMPOSER_SEND_ACCEPTED,
  ChatInput,
  CHAT_COMPOSER_EDITOR_MODES,
  type ChatInputProps,
} from '../ChatInput';
import { COMPOSER_EDITOR_ATTRIBUTE } from '../../composer-editor';
import { LARGE_PASTE_THRESHOLD } from '../../lib/largePaste';
import { useChatStore } from '../../stores/chatStore';
import { useModelStore } from '../../stores/modelStore';
import type { ChatAttachmentPolicy } from '../../lib/runtime';

const CONVERSATION_ID = 'conv-editor';
const LONG_PASTE = 'e'.repeat(LARGE_PASTE_THRESHOLD);

async function renderEditorArm(overrides: Partial<ChatInputProps> = {}) {
  const view = render(
    <ChatInput
      onSend={vi.fn(() => COMPOSER_SEND_ACCEPTED)}
      onStop={vi.fn()}
      hasMessages={false}
      conversationId={CONVERSATION_ID}
      composerEditorMode={CHAT_COMPOSER_EDITOR_MODES.editor}
      {...overrides}
    />,
  );
  await waitFor(() =>
    expect(view.container.querySelector(`[${COMPOSER_EDITOR_ATTRIBUTE}]`)).not.toBeNull(),
  );
  return view.container.querySelector(`[${COMPOSER_EDITOR_ATTRIBUTE}]`) as HTMLElement;
}

function pasteText(target: HTMLElement, text: string) {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { items: [], getData: (type: string) => (type === 'text/plain' ? text : '') },
  });
  fireEvent(target, event);
}

const refusingPolicy: ChatAttachmentPolicy = {
  accept: 'text/plain',
  maxFiles: 10,
  maxTotalBytes: 10 * 1024 * 1024,
  validate: () => 'This runtime does not take text files.',
};

beforeEach(() => {
  useChatStore.setState({
    activeConversationId: CONVERSATION_ID,
    draftContent: '',
    draftsByConversation: {},
    isStreaming: false,
    conversations: [],
  });
  useModelStore.setState({ selectedModelId: 'auto-economy', models: [] });
});

afterEach(cleanup);

describe('ChatInput editor arm refused long paste (SHARED-CHATINPUT-REFUSED-PASTE-LOST-01)', () => {
  it('puts a refused long paste into the message once and says why', async () => {
    const content = await renderEditorArm({ attachmentPolicy: refusingPolicy });

    pasteText(content, LONG_PASTE);

    await waitFor(() => expect(useChatStore.getState().draftContent).toBe(LONG_PASTE));
    expect(screen.queryByText('Pasted text.txt')).toBeNull();
    expect(
      screen.getByText(
        '\u2068This runtime does not take text files.\u2069 The paste stayed in your message as text.',
      ),
    ).not.toBeNull();
  });

  it('puts a long paste made while a reply streams into the message instead of dropping it', async () => {
    const content = await renderEditorArm({ isStreamingOverride: true });

    pasteText(content, LONG_PASTE);

    await waitFor(() => expect(useChatStore.getState().draftContent).toBe(LONG_PASTE));
    expect(screen.queryByText('Pasted text.txt')).toBeNull();
  });

  it('keeps text copied with a refused clipboard image', async () => {
    const content = await renderEditorArm({ attachmentPolicy: refusingPolicy });
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: {
        items: [
          { kind: 'file', getAsFile: () => new File(['png'], 'cells.png', { type: 'image/png' }) },
        ],
        getData: (type: string) => (type === 'text/plain' ? 'A1 B1' : ''),
      },
    });

    fireEvent(content, event);

    await waitFor(() => expect(useChatStore.getState().draftContent).toBe('A1 B1'));
    expect(screen.queryByText('cells.png')).toBeNull();
  });
});
