import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatComposerNew, resetSendPendingFlagForTests } from './ChatComposerNew';
import { useChatStore } from '@shared/stores/web-chat-store';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

vi.mock('@features/settings/components/SettingsModalProvider', () => ({
  useSettingsModal: () => ({ isOpen: false, openSettings: vi.fn(), closeSettings: vi.fn() }),
}));

vi.mock('@features/chat/hooks/use-skills-list', () => ({
  useSkillsList: () => ({ skills: [], loading: false, error: null }),
}));

vi.mock('@features/chat/hooks/use-media-model-availability', () => ({
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: vi.fn(),
    retry: vi.fn(),
  }),
}));

vi.mock('@features/connectors/hooks/use-connectors', () => ({
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
  }),
}));

function sendButton() {
  return screen.getByRole('button', { name: /send message|sending message/i });
}

function submit(text: string) {
  const textarea = screen.getByRole('textbox', { name: /message input/i });
  fireEvent.change(textarea, { target: { value: text } });
  fireEvent.keyDown(textarea, { key: 'Enter' });
}

beforeEach(() => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  window.localStorage.clear();
  window.sessionStorage.clear();
  resetSendPendingFlagForTests();
  useChatStore.getState().reset();
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: vi.fn(() => 'blob:failed-upload'),
  });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
});

describe('composer unresolved approval presentation', () => {
  const notice =
    'This response has an unresolved approval request. Review it in the conversation or Approvals menu.';

  it('observes approval-only prop changes without marking the transport active', () => {
    const onSend = vi.fn();
    const props = { onSend, conversationId: 'approval-conversation', isLoading: false };
    const { rerender } = render(<ChatComposerNew {...props} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    fireEvent.change(textarea, { target: { value: 'a separate follow-up' } });

    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    rerender(<ChatComposerNew {...props} awaitingApproval />);
    // R3-9: the request lives beside the action in the thread, not in a banner here.
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    expect(sendButton()).toBeEnabled();
    expect(sendButton()).toHaveAttribute('aria-label', 'Send message');
    expect(screen.queryByRole('button', { name: /stop generating/i })).not.toBeInTheDocument();
    expect(textarea).toHaveValue('a separate follow-up');

    rerender(<ChatComposerNew {...props} awaitingApproval={false} />);
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    expect(sendButton()).toBeEnabled();

    rerender(<ChatComposerNew {...props} awaitingApproval />);
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]?.[0]).toBe('a separate follow-up');
  });

  it('shows only the displayed conversation approval state across navigation', () => {
    const onSend = vi.fn();
    const { rerender } = render(
      <ChatComposerNew onSend={onSend} conversationId="approval-conversation" awaitingApproval />,
    );
    expect(screen.queryByText(notice)).not.toBeInTheDocument();

    rerender(
      <ChatComposerNew
        onSend={onSend}
        conversationId="other-conversation"
        awaitingApproval={false}
      />,
    );
    expect(screen.queryByText(notice)).not.toBeInTheDocument();

    rerender(
      <ChatComposerNew onSend={onSend} conversationId="approval-conversation" awaitingApproval />,
    );
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
  });
});

describe('composer offline recovery', () => {
  it('keeps the draft, explains why Send is unavailable, and re-enables it on reconnect', () => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} emptyState conversationId={null} />);
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    fireEvent.change(textarea, { target: { value: 'send this after reconnecting' } });

    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      window.dispatchEvent(new Event('offline'));
    });

    expect(sendButton()).toBeDisabled();
    expect(screen.getByTestId('composer-send-disabled-reason')).toHaveTextContent(
      'You are offline. Your draft is saved here and can be sent after you reconnect.',
    );
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea).toHaveValue('send this after reconnecting');

    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
      window.dispatchEvent(new Event('online'));
    });

    expect(sendButton()).toBeEnabled();
    expect(textarea).toHaveValue('send this after reconnecting');
    expect(
      screen.queryByText(
        'You are offline. Your draft is saved here and can be sent after you reconnect.',
      ),
    ).not.toBeInTheDocument();
  });

  it('says why in the place the start page gives it, so the message box does not move', () => {
    const slot = document.body.appendChild(document.createElement('div'));
    const view = render(
      <ChatComposerNew onSend={vi.fn()} emptyState conversationId={null} noticeSlot={slot} />,
    );
    const textarea = screen.getByRole('textbox', { name: /message input/i });
    fireEvent.change(textarea, { target: { value: 'send this after reconnecting' } });
    const connection = (online: boolean) =>
      act(() => {
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
        window.dispatchEvent(new Event(online ? 'online' : 'offline'));
      });
    connection(false);
    fireEvent.keyDown(textarea, { key: 'Enter' });

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('You are offline.');
    expect(slot).toContainElement(alert);
    connection(true);
    expect(slot).toBeEmptyDOMElement();
    view.unmount();
    slot.remove();
  });
});

describe('composer shows a sending indicator across the upload gap (files-2)', () => {
  it('flips the Send button into its sending state the instant a send is handed off', () => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} emptyState conversationId={null} />);

    submit('summarize the attached file');

    expect(sendButton()).toHaveAttribute('aria-label', 'Sending message…');
  });

  it('keeps a failed attachment retryable after the original selection was cleared', async () => {
    const onRetryAttachmentUpload = vi.fn();
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId="conv-1"
        prefillText="summarize these notes"
        attachmentUploadAttempt={{
          id: 'attempt-1',
          content: 'summarize these notes',
          files: [file],
          statuses: [{ phase: 'failed', error: 'Storage unavailable' }],
        }}
        onRetryAttachmentUpload={onRetryAttachmentUpload}
      />,
    );

    const retry = await screen.findByRole('button', { name: 'Retry upload for notes.txt' });
    fireEvent.click(retry);

    expect(onRetryAttachmentUpload).toHaveBeenCalledWith(0);
    await waitFor(() => expect(sendButton()).toHaveAttribute('aria-label', 'Sending message…'));
  });

  it("does not clear a still-in-flight send's indicator when a blocked second send parks text the composer already shows (files-1)", () => {
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} conversationId="client-conv-1" />);

    // A first send that is genuinely still in flight (its attachment upload
    // has not settled) is what keeps the module-scope flag true here.
    submit('first message, attachment still uploading');
    expect(sendButton()).toHaveAttribute('aria-label', 'Sending message…');

    // A second send the guard refuses no longer clears the composer (see
    // `SEND_GUARD_BLOCKED` in WebChatPage's `handleSend`), so its text is
    // already sitting in the box by the time WebChatPage parks it under its
    // own fingerprint -- exactly what this asserts against overwriting.
    fireEvent.change(screen.getByRole('textbox', { name: /message input/i }), {
      target: { value: 'second message, blocked by the guard' },
    });
    act(() => {
      useChatStore
        .getState()
        .parkBlockedSend(
          'second message, blocked by the guard|',
          'second message, blocked by the guard',
        );
    });

    expect(sendButton()).toHaveAttribute('aria-label', 'Sending message…');
  });

  it('survives the empty-state-to-conversation remount WebChatPage performs on first send', () => {
    const onSend = vi.fn();
    const view = render(<ChatComposerNew onSend={onSend} emptyState conversationId={null} />);

    submit('summarize the attached file');
    view.unmount();

    // WebChatPage claims a client-only conversation id and mounts a fresh
    // instance in the other branch of its ternary before the attachment
    // upload this send is waiting on ever resolves -- the sending flag must
    // read back true on THIS instance's very first render, not just the one
    // that set it.
    render(<ChatComposerNew onSend={onSend} conversationId="client-conv-1" isLoading={false} />);

    expect(sendButton()).toHaveAttribute('aria-label', 'Sending message…');
  });

  it('clears once the parent reports the turn actually started', () => {
    const onSend = vi.fn();
    const view = render(<ChatComposerNew onSend={onSend} emptyState conversationId={null} />);
    submit('summarize the attached file');
    view.unmount();

    const { rerender } = render(
      <ChatComposerNew onSend={onSend} conversationId="client-conv-1" isLoading={false} />,
    );
    expect(sendButton()).toHaveAttribute('aria-label', 'Sending message…');

    rerender(<ChatComposerNew onSend={onSend} conversationId="client-conv-1" isLoading />);
    rerender(<ChatComposerNew onSend={onSend} conversationId="client-conv-1" isLoading={false} />);

    expect(sendButton()).toHaveAttribute('aria-label', 'Send message');
  });

  it('never leaves a later, unrelated empty-state mount stuck showing sending', () => {
    const onSend = vi.fn();
    const first = render(<ChatComposerNew onSend={onSend} emptyState conversationId={null} />);
    submit('this send is about to fail');
    first.unmount();

    // The failed send never reaches isTurnActive and, in the case this covers,
    // never hands its content back through prefillText/droppedFiles either
    // (the row already reached the transcript) -- the page falls back to a
    // brand-new bare landing composer, which must not inherit the flag.
    render(<ChatComposerNew onSend={vi.fn()} emptyState conversationId={null} />);

    expect(sendButton()).toHaveAttribute('aria-label', 'Send message');
    expect(sendButton()).toBeDisabled();
  });
});

describe('a notice about a failed upload after Send follows that upload', () => {
  const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
  const failedAttempt = {
    id: 'attempt-notice',
    content: 'summarize these notes',
    files: [file],
    statuses: [{ phase: 'failed' as const, error: 'Storage unavailable' }],
  };
  const alertTexts = () => screen.queryAllByRole('alert').map((node) => node.textContent ?? '');

  it('goes once the retried upload is no longer failed', async () => {
    const user = userEvent.setup();
    const props = {
      onSend: vi.fn(),
      conversationId: 'conv-notice-attempt',
      prefillText: 'summarize these notes',
      onRetryAttachmentUpload: vi.fn(),
    };
    const { rerender } = render(
      <ChatComposerNew {...props} attachmentUploadAttempt={failedAttempt} />,
    );
    await user.click(screen.getByRole('textbox', { name: /message input/i }));
    await user.keyboard('{Enter}');
    expect(alertTexts()).toContain('A file did not upload. Retry it or remove it, then send.');

    rerender(
      <ChatComposerNew
        {...props}
        attachmentUploadAttempt={{ ...failedAttempt, statuses: [{ phase: 'uploading' }] }}
      />,
    );
    expect(alertTexts()).not.toContain('A file did not upload. Retry it or remove it, then send.');

    rerender(<ChatComposerNew {...props} attachmentUploadAttempt={null} />);
    expect(alertTexts()).toEqual([]);
  });

  it('drops "this draft changed" once the failed file is removed', async () => {
    const user = userEvent.setup();
    const props = {
      onSend: vi.fn(),
      conversationId: 'conv-notice-changed',
      prefillText: 'summarize these notes',
      onRetryAttachmentUpload: vi.fn(),
      onRemoveAttachmentUpload: vi.fn(),
    };
    const { rerender } = render(
      <ChatComposerNew {...props} attachmentUploadAttempt={failedAttempt} />,
    );
    await user.type(screen.getByRole('textbox', { name: /message input/i }), ' and more');
    await user.click(screen.getByRole('button', { name: 'Retry upload for notes.txt' }));
    expect(props.onRetryAttachmentUpload).not.toHaveBeenCalled();
    const changed =
      'This draft changed. Remove the file that did not upload to send the new text and files.';
    expect(alertTexts()).toContain(changed);

    await user.click(screen.getByRole('button', { name: 'Remove notes.txt' }));
    expect(props.onRemoveAttachmentUpload).toHaveBeenCalledWith(0);
    rerender(<ChatComposerNew {...props} attachmentUploadAttempt={null} />);
    expect(alertTexts()).not.toContain(changed);
  });
});

describe('a blocked send restores its text across the same remount (files-1)', () => {
  it('applies a prefillText that already arrived before this instance mounted', () => {
    const onPrefillConsumed = vi.fn();
    render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId="client-conv-1"
        prefillText="second message blocked by the send guard"
        onPrefillConsumed={onPrefillConsumed}
      />,
    );

    expect(screen.getByRole('textbox', { name: /message input/i })).toHaveValue(
      'second message blocked by the send guard',
    );
    expect(onPrefillConsumed).toHaveBeenCalledTimes(1);
  });

  it('does not reapply the same prefillText on a later rerender', () => {
    const onPrefillConsumed = vi.fn();
    const { rerender } = render(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId="client-conv-1"
        prefillText="second message blocked by the send guard"
        onPrefillConsumed={onPrefillConsumed}
      />,
    );
    fireEvent.change(screen.getByRole('textbox', { name: /message input/i }), {
      target: { value: 'edited after the restore' },
    });

    rerender(
      <ChatComposerNew
        onSend={vi.fn()}
        conversationId="client-conv-1"
        prefillText="second message blocked by the send guard"
        onPrefillConsumed={onPrefillConsumed}
      />,
    );

    expect(screen.getByRole('textbox', { name: /message input/i })).toHaveValue(
      'edited after the restore',
    );
  });
});

type ReadonlyIdentityModule = typeof import('@/lib/identity/useSessionSnapshot');

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => {
  const lifetime = { isCurrent: () => true };
  const capture = () => lifetime;
  return {
    ...(await importOriginal<ReadonlyIdentityModule>()),
    useReadonlyIdentityLifetime: () => capture,
    useSessionSnapshot: () => () => null,
  };
});

type WorkspacePolicyModule = typeof import('@shared/hooks/use-workspace-policy');
vi.mock('@shared/hooks/use-workspace-policy', async (importOriginal) => ({
  ...(await importOriginal<WorkspacePolicyModule>()),
  useWorkspacePolicy: () => ({ policy: null, source: 'none', stale: false, checkedAt: null }),
  useDisabledWorkspaceFeatures: () => [],
}));
