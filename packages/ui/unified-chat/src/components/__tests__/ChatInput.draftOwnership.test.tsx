import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPOSER_SEND_ACCEPTED, ChatInput, type ComposerSendOutcome } from '../ChatInput';
import { useChatStore } from '../../stores/chatStore';
import { useModelStore } from '../../stores/modelStore';

function renderComposer(onSend = vi.fn(() => COMPOSER_SEND_ACCEPTED), supportsResearch = false) {
  render(
    <ChatInput
      onSend={onSend}
      onStop={vi.fn()}
      onModelSelectorClick={vi.fn()}
      hasMessages={false}
      conversationId="conv-1"
      supportsResearch={supportsResearch}
    />,
  );
  return { onSend, textarea: screen.getByRole('textbox') as HTMLTextAreaElement };
}

describe('ChatInput draft ownership', () => {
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

  it('keeps typed text in the canonical store and appends external context without sending', () => {
    const { onSend, textarea } = renderComposer();

    fireEvent.change(textarea, { target: { value: 'Keep my typed request' } });
    expect(useChatStore.getState().draftContent).toBe('Keep my typed request');

    act(() => {
      useChatStore.getState().appendDraftContent('Reviewed browser context');
    });

    expect(textarea.value).toBe('Keep my typed request\n\nReviewed browser context');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('uses the active-conversation streaming override instead of showing Stop for another chat', () => {
    useChatStore.setState({ isStreaming: true });

    render(
      <ChatInput
        onSend={vi.fn(() => COMPOSER_SEND_ACCEPTED)}
        onStop={vi.fn()}
        onModelSelectorClick={vi.fn()}
        hasMessages={false}
        conversationId="conv-2"
        isStreamingOverride={false}
      />,
    );

    expect(screen.getByRole('button', { name: 'Send message (Enter)' })).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Stop generation' })).toBeNull();
  });

  it('prevents model changes while the active turn is streaming', () => {
    useChatStore.setState({ isStreaming: true });

    renderComposer();

    expect(
      (screen.getByRole('button', { name: 'Select model' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('uses a host-provided Cloud voice controller instead of the browser speech mic', () => {
    const onToggle = vi.fn();

    render(
      <ChatInput
        onSend={vi.fn(() => COMPOSER_SEND_ACCEPTED)}
        onStop={vi.fn()}
        onModelSelectorClick={vi.fn()}
        hasMessages={false}
        conversationId="conv-1"
        voiceInputController={{
          state: 'idle',
          idleLabel: 'Cloud voice',
          onToggle,
        }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cloud voice' }));

    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Voice input' })).toBeNull();
  });

  it('opens the package slash menu and executes /plan without sending literal text', () => {
    const onSend = vi.fn(() => COMPOSER_SEND_ACCEPTED);
    const togglePlanMode = vi.fn();
    render(
      <ChatInput
        onSend={onSend}
        onStop={vi.fn()}
        onModelSelectorClick={vi.fn()}
        hasMessages={false}
        conversationId="conv-1"
        slashCommandHost={{ togglePlanMode, openRewindTimeline: vi.fn() }}
      />,
    );

    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: '/' } });

    expect(screen.getByRole('listbox', { name: 'Slash command suggestions' })).toBeTruthy();
    expect(screen.getByText('/plan')).toBeTruthy();
    expect(screen.getByText('/rewind')).toBeTruthy();

    fireEvent.keyDown(textarea, { key: 'Enter' });

    expect(togglePlanMode).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
    expect(useChatStore.getState().draftContent).toBe('');
  });

  it('offers /clear only when the host can clear and runs it without sending text', () => {
    const onSend = vi.fn(() => COMPOSER_SEND_ACCEPTED);
    const clearConversation = vi.fn();
    const props = {
      onSend,
      onStop: vi.fn(),
      onModelSelectorClick: vi.fn(),
      hasMessages: true,
      conversationId: 'conv-1',
    };
    const { rerender } = render(
      <ChatInput {...props} slashCommandHost={{ togglePlanMode: vi.fn() }} />,
    );
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '/cl' } });
    expect(screen.queryByText('/clear')).toBeNull();

    rerender(
      <ChatInput {...props} slashCommandHost={{ togglePlanMode: vi.fn(), clearConversation }} />,
    );
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: '/cl' } });
    expect(screen.getByText('/clear')).toBeTruthy();

    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(clearConversation).toHaveBeenCalledWith('conv-1');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('shows the failure inline when /clear throws', () => {
    const clearConversation = vi.fn(() => {
      throw new Error('Could not start a new chat.');
    });
    render(
      <ChatInput
        onSend={vi.fn(() => COMPOSER_SEND_ACCEPTED)}
        onStop={vi.fn()}
        onModelSelectorClick={vi.fn()}
        hasMessages
        conversationId="conv-1"
        slashCommandHost={{ togglePlanMode: vi.fn(), clearConversation }}
      />,
    );
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: '/clear' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(screen.getByText('Could not start a new chat.')).toBeTruthy();
  });

  it('exposes the shared plan toolbar control against the host-owned agent mode', () => {
    const togglePlanMode = vi.fn();
    render(
      <ChatInput
        onSend={vi.fn(() => COMPOSER_SEND_ACCEPTED)}
        onStop={vi.fn()}
        onModelSelectorClick={vi.fn()}
        hasMessages={false}
        conversationId="conv-1"
        slashCommandHost={{ togglePlanMode }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Enable plan mode' }));
    expect(togglePlanMode).toHaveBeenCalledTimes(1);
  });

  it('presents Cloud voice processing as busy and cannot start a second recording', () => {
    const onToggle = vi.fn();

    render(
      <ChatInput
        onSend={vi.fn(() => COMPOSER_SEND_ACCEPTED)}
        onStop={vi.fn()}
        onModelSelectorClick={vi.fn()}
        hasMessages={false}
        conversationId="conv-1"
        voiceInputController={{
          state: 'processing',
          idleLabel: 'Cloud voice',
          onToggle,
        }}
      />,
    );

    const button = screen.getByRole('button', { name: 'Processing voice request' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('does not carry an unsent draft into a newly selected conversation', () => {
    const { textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: 'Keep this draft in the old chat' } });

    act(() => {
      useChatStore.getState().setActiveConversation('conv-new');
    });

    expect(textarea.value).toBe('');
    expect(useChatStore.getState().draftsByConversation['conv-1']).toBe(
      'Keep this draft in the old chat',
    );
  });

  it('sends the store-owned draft and clears the originating composer', () => {
    const onSend = vi.fn(() => COMPOSER_SEND_ACCEPTED);
    const { textarea } = renderComposer(onSend);
    fireEvent.change(textarea, { target: { value: 'Send this exact draft' } });

    fireEvent.click(screen.getByRole('button', { name: 'Send message (Enter)' }));

    expect(onSend).toHaveBeenCalledWith(
      'Send this exact draft',
      'ask',
      undefined,
      undefined,
      false,
    );
    expect(useChatStore.getState().draftContent).toBe('');
    expect(textarea.value).toBe('');
  });

  it('sends an attachment-only turn instead of enabling a silent no-op', () => {
    const onSend = vi.fn(() => COMPOSER_SEND_ACCEPTED);
    renderComposer(onSend);
    const attachment = new File(['quarterly chart'], 'quarterly-chart.png', {
      type: 'image/png',
    });
    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();

    fireEvent.change(fileInput!, { target: { files: [attachment] } });
    const thumbnail = screen.getByRole('img', { name: 'quarterly-chart.png' });
    expect(thumbnail.getAttribute('width')).toBe('20');
    expect(thumbnail.getAttribute('height')).toBe('20');
    fireEvent.click(screen.getByRole('button', { name: 'Send message (Enter)' }));

    expect(onSend).toHaveBeenCalledWith(
      'Please analyze the attached file.',
      'ask',
      undefined,
      [attachment],
      false,
    );
  });

  it('keeps the text and the attachment, and says why, when the host turns the send away', () => {
    const reason = 'Select a model available for this conversation before sending.';
    const onSend = vi
      .fn<() => ComposerSendOutcome>()
      .mockReturnValueOnce({ accepted: false, reason })
      .mockReturnValue(COMPOSER_SEND_ACCEPTED);
    const { textarea } = renderComposer(onSend);
    const attachment = new File(['quarterly chart'], 'quarterly-chart.png', {
      type: 'image/png',
    });
    fireEvent.change(document.querySelector<HTMLInputElement>('input[type="file"]')!, {
      target: { files: [attachment] },
    });
    fireEvent.change(textarea, { target: { value: 'What does this show?' } });

    fireEvent.click(screen.getByRole('button', { name: 'Send message (Enter)' }));

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(textarea.value).toBe('What does this show?');
    expect(useChatStore.getState().draftContent).toBe('What does this show?');
    expect(screen.getByRole('img', { name: 'quarterly-chart.png' })).toBeTruthy();
    expect(screen.getByText(reason)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Send message (Enter)' }));

    expect(onSend).toHaveBeenCalledTimes(2);
    expect(onSend.mock.calls[1]).toEqual([
      'What does this show?',
      'ask',
      undefined,
      [attachment],
      false,
    ]);
    expect(textarea.value).toBe('');
    expect(screen.queryByRole('img', { name: 'quarterly-chart.png' })).toBeNull();
    expect(screen.queryByText(reason)).toBeNull();
  });

  it('clears the box once the host has taken the send', () => {
    const { onSend, textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: 'Summarise this thread' } });

    fireEvent.keyDown(textarea, { key: 'Enter' });

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(textarea.value).toBe('');
    expect(useChatStore.getState().draftContent).toBe('');
  });

  it('does not send on the Enter that confirms an IME word, and sends once on the next', () => {
    const { onSend, textarea } = renderComposer();
    fireEvent.change(textarea, { target: { value: 'nihongo' } });

    fireEvent.keyDown(textarea, { key: 'Enter', isComposing: true });
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea.value).toBe('nihongo');

    fireEvent.keyDown(textarea, { key: 'Enter' });
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('purges unsent file bytes when their conversation or trust destination changes', () => {
    const onSend = vi.fn(() => COMPOSER_SEND_ACCEPTED);
    const baseProps = {
      onSend,
      onStop: vi.fn(),
      onModelSelectorClick: vi.fn(),
      hasMessages: false,
    };
    const attachment = new File(['private account A bytes'], 'account-a.txt', {
      type: 'text/plain',
    });
    const { rerender } = render(
      <ChatInput
        {...baseProps}
        conversationId="conv-a"
        attachmentContextKey="managed:account-a:conv-a"
      />,
    );
    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
    fireEvent.change(fileInput!, { target: { files: [attachment] } });
    expect(screen.getByText('account-a.txt')).toBeTruthy();

    rerender(
      <ChatInput
        {...baseProps}
        conversationId="conv-b"
        attachmentContextKey="managed:account-b:conv-b"
      />,
    );

    expect(screen.queryByText('account-a.txt')).toBeNull();
    expect(
      (screen.getByRole('button', { name: 'Send message (Enter)' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(onSend).not.toHaveBeenCalled();
  });

  it('asks the same way in a thread as on a new chat, as ChatGPT does', () => {
    render(
      <ChatInput
        onSend={vi.fn(() => COMPOSER_SEND_ACCEPTED)}
        onStop={vi.fn()}
        onModelSelectorClick={vi.fn()}
        hasMessages
        conversationId="conv-1"
      />,
    );

    expect(screen.getByRole('textbox').getAttribute('placeholder')).toBe('Ask AGI');
  });

  it('forwards an enabled Research request only when the active runtime supports it', () => {
    const onSend = vi.fn(() => COMPOSER_SEND_ACCEPTED);
    const { textarea } = renderComposer(onSend, true);

    fireEvent.click(screen.getByRole('button', { name: 'Add attachment' }));
    fireEvent.click(screen.getByText('Research'));
    fireEvent.change(textarea, { target: { value: 'Investigate this thoroughly' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message (Enter)' }));

    expect(onSend).toHaveBeenCalledWith(
      'Investigate this thoroughly',
      'ask',
      undefined,
      undefined,
      true,
    );
  });

  it('clears a Research selection when the runtime loses that capability', () => {
    const onSend = vi.fn(() => COMPOSER_SEND_ACCEPTED);
    const props = {
      onSend,
      onStop: vi.fn(),
      onModelSelectorClick: vi.fn(),
      hasMessages: false,
      conversationId: 'conv-1',
    };
    const { rerender } = render(<ChatInput {...props} supportsResearch />);

    fireEvent.click(screen.getByRole('button', { name: 'Add attachment' }));
    fireEvent.click(screen.getByText('Research'));
    rerender(<ChatInput {...props} supportsResearch={false} />);
    rerender(<ChatInput {...props} supportsResearch />);

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Investigate safely' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message (Enter)' }));

    expect(onSend).toHaveBeenCalledWith('Investigate safely', 'ask', undefined, undefined, false);
  });

  it('forwards the selected writing style instead of rendering a dead control', () => {
    const onSend = vi.fn(() => COMPOSER_SEND_ACCEPTED);
    const { textarea } = renderComposer(onSend);

    fireEvent.click(screen.getByRole('button', { name: 'Add attachment' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use style' }));
    fireEvent.click(screen.getByRole('button', { name: 'Formal' }));
    fireEvent.change(textarea, { target: { value: 'Draft the announcement' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message (Enter)' }));

    expect(onSend).toHaveBeenCalledWith(
      'Draft the announcement',
      'ask',
      undefined,
      undefined,
      false,
      'formal',
    );
  });
});
