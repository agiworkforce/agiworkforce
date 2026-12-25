import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPOSER_SEND_ACCEPTED, ChatInput, type ChatInputProps } from '../ChatInput';
import { useChatStore } from '../../stores/chatStore';
import { useModelStore } from '../../stores/modelStore';

function renderComposer(overrides: Partial<ChatInputProps> = {}) {
  const onSend = vi.fn((..._args: Parameters<ChatInputProps['onSend']>) => COMPOSER_SEND_ACCEPTED);
  const view = render(
    <ChatInput
      onSend={onSend}
      onStop={vi.fn()}
      onModelSelectorClick={vi.fn()}
      hasMessages={false}
      conversationId="conv-1"
      {...overrides}
    />,
  );
  return { onSend, view, textarea: screen.getByRole('textbox') as HTMLTextAreaElement };
}

function makePicker(overrides: Partial<NonNullable<ChatInputProps['projectPicker']>> = {}) {
  return {
    projects: [
      { id: 'p1', name: 'Apollo' },
      { id: 'p2', name: 'Zephyr' },
    ],
    activeProjectId: null,
    onSelectProject: vi.fn(),
    ...overrides,
  };
}

describe('ChatInput scope (project or folder picker)', () => {
  beforeEach(() => {
    useChatStore.setState({
      activeConversationId: 'conv-1',
      draftContent: '',
      draftsByConversation: {},
      isStreaming: false,
    });
    useModelStore.setState({ selectedModelId: 'auto-economy' });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders host-owned enforcement controls without interpreting them', () => {
    renderComposer({
      hostControls: <span data-testid="host-policy">Terminal: Read-only</span>,
    });

    expect(screen.getByTestId('host-policy').textContent).toBe('Terminal: Read-only');
  });

  it('sends explicit Local Web search as a one-turn scope and clears it afterward', () => {
    const { onSend, textarea } = renderComposer({ supportsExplicitLocalWebSearch: true });

    fireEvent.click(screen.getByRole('button', { name: 'Add attachment' }));
    fireEvent.click(screen.getByRole('button', { name: 'Search the web' }));
    fireEvent.change(textarea, { target: { value: 'Find current release notes' } });
    fireEvent.click(screen.getByRole('button', { name: /Send message/ }));

    expect(onSend.mock.calls[0]?.[8]).toBe('web_search');

    fireEvent.change(textarea, { target: { value: 'Now answer locally' } });
    fireEvent.click(screen.getByRole('button', { name: /Send message/ }));
    expect(onSend.mock.calls[1]?.[8]).toBeUndefined();
  });

  it('uses the host-selected Command/Ctrl+Enter submission gesture', () => {
    const { onSend, textarea } = renderComposer({ sendShortcut: 'mod-enter' });
    fireEvent.change(textarea, { target: { value: 'Keep Enter for a newline' } });

    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true });
    expect(onSend).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Send message (Cmd/Ctrl+Enter)' })).not.toBeNull();
  });

  it('selects a host-admitted skill and forwards its exact catalog name with the turn', () => {
    const { onSend, textarea } = renderComposer({
      skills: [
        {
          id: 'fixture-reviewed-skill',
          name: 'fixture-reviewed-skill',
          category: 'bundled',
        },
      ],
    });

    fireEvent.change(textarea, { target: { value: 'Review this @fixture' } });
    fireEvent.click(screen.getByRole('option', { name: /fixture-reviewed-skill/i }));

    expect(textarea.value).toBe('Review this');
    expect(screen.getByText('Skill: fixture-reviewed-skill')).not.toBeNull();

    fireEvent.keyDown(textarea, { key: 'Enter' });

    expect(onSend).toHaveBeenCalledWith(
      'Review this',
      'ask',
      undefined,
      undefined,
      false,
      undefined,
      undefined,
      'fixture-reviewed-skill',
    );
    expect(screen.queryByText('Skill: fixture-reviewed-skill')).toBeNull();
  });

  it('renders no picker and keeps the unchanged send signature when the host feeds no picker', () => {
    const { onSend, textarea } = renderComposer();

    expect(screen.queryByRole('button', { name: /^Project/ })).toBeNull();

    fireEvent.change(textarea, { target: { value: 'Plain send' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message (Enter)' }));

    expect(onSend).toHaveBeenCalledWith('Plain send', 'ask', undefined, undefined, false);
  });

  it('shows the scope chip when the host feeds the picker, and no choice of a mode', () => {
    renderComposer({ projectPicker: makePicker() });

    expect(screen.queryByRole('button', { name: 'Project or folder' })).not.toBeNull();
    expect(screen.queryByRole('group', { name: 'Composer mode' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^(Chat|(AGI )?Work)$/ })).toBeNull();
  });

  it('keeps ordinary project chat but withholds the folder when the host denies the entitlement', () => {
    const picker = makePicker({ activeProjectId: 'p1' });
    const { onSend, textarea } = renderComposer({
      projectPicker: picker,
      canUseAgiWork: false,
      agiWorkUnavailableReason:
        'Tasks are not available for this local model. Project chat still works.',
      onSelectFolder: vi.fn(),
    });

    expect(screen.queryByRole('button', { name: 'Project' })).not.toBeNull();
    expect(screen.queryByRole('status')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Project' }));
    expect(screen.getByRole('status').textContent).toContain(
      'Tasks are not available for this local model. Project chat still works.',
    );
    expect(screen.queryByText(/Choose a local folder/)).toBeNull();

    fireEvent.change(textarea, { target: { value: 'Project chat' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message (Enter)' }));

    expect(onSend).toHaveBeenCalledWith(
      'Project chat',
      'ask',
      undefined,
      undefined,
      false,
      undefined,
      {
        workMode: 'auto',
        projectId: 'p1',
      },
    );
  });

  it('picking a project selects it and displaces any folder (mutual exclusion)', () => {
    const picker = makePicker();
    const onClearFolder = vi.fn();
    renderComposer({
      projectPicker: picker,
      onSelectFolder: vi.fn(),
      onClearFolder,
      currentFolderLabel: 'my-folder',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Project or folder' }));
    fireEvent.click(screen.getByRole('option', { name: 'Apollo' }));

    expect(picker.onSelectProject).toHaveBeenCalledWith('p1');
    expect(onClearFolder).toHaveBeenCalled();
  });

  it('closes the scope picker on Escape and returns focus to its trigger', () => {
    renderComposer({ projectPicker: makePicker() });

    const trigger = screen.getByRole('button', { name: 'Project or folder' });
    fireEvent.click(trigger);

    expect(screen.getByRole('listbox', { name: 'Project or folder' })).not.toBeNull();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('arrow-navigates between project options in the scope picker', () => {
    renderComposer({ projectPicker: makePicker() });

    fireEvent.click(screen.getByRole('button', { name: 'Project or folder' }));

    fireEvent.keyDown(document, { key: 'ArrowDown' });
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('option', { name: 'Apollo' }));

    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('option', { name: 'Zephyr' }));

    fireEvent.keyDown(document, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(screen.getByRole('option', { name: 'Apollo' }));
  });

  it('a newly chosen folder displaces the active project (mutual exclusion, folder side)', () => {
    const picker = makePicker({ activeProjectId: 'p1' });
    const props: Partial<ChatInputProps> = {
      projectPicker: picker,
      onSelectFolder: vi.fn(),
      onClearFolder: vi.fn(),
      currentFolderLabel: null,
    };
    const { view } = renderComposer(props);
    expect(picker.onSelectProject).not.toHaveBeenCalled();

    view.rerender(
      <ChatInput
        onSend={vi.fn(() => COMPOSER_SEND_ACCEPTED)}
        onStop={vi.fn()}
        onModelSelectorClick={vi.fn()}
        hasMessages={false}
        conversationId="conv-1"
        {...props}
        currentFolderLabel="chosen-folder"
      />,
    );

    expect(picker.onSelectProject).toHaveBeenCalledWith(null);
  });

  it('lets the server decide a scoped send, with the project stamped in', () => {
    const { onSend, textarea } = renderComposer({
      projectPicker: makePicker({ activeProjectId: 'p1' }),
    });

    fireEvent.change(textarea, { target: { value: 'Scoped send' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message (Enter)' }));

    expect(onSend).toHaveBeenCalledWith(
      'Scoped send',
      'ask',
      undefined,
      undefined,
      false,
      undefined,
      {
        workMode: 'auto',
        projectId: 'p1',
      },
    );
  });

  it('runs a past task again on the next send only', () => {
    useChatStore.setState({ pendingTaskRerun: true });
    const { onSend, textarea } = renderComposer({ projectPicker: makePicker() });

    expect(screen.queryByTestId('composer-task-rerun')).not.toBeNull();
    expect(useChatStore.getState().pendingTaskRerun).toBe(false);

    fireEvent.change(textarea, { target: { value: 'Watch prices' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message (Enter)' }));
    expect(onSend.mock.calls[0]?.[6]).toEqual({ workMode: 'agiwork', projectId: null });
    expect(screen.queryByTestId('composer-task-rerun')).toBeNull();

    fireEvent.change(textarea, { target: { value: 'Thanks' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message (Enter)' }));
    expect(onSend.mock.calls[1]?.[6]).toEqual({ workMode: 'auto', projectId: null });
  });

  it('sends an ordinary message once running the past task again is cancelled', () => {
    useChatStore.setState({ pendingTaskRerun: true });
    const { onSend, textarea } = renderComposer({ projectPicker: makePicker() });

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('composer-task-rerun')).toBeNull();

    fireEvent.change(textarea, { target: { value: 'Watch prices' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message (Enter)' }));
    expect(onSend.mock.calls[0]?.[6]).toEqual({ workMode: 'auto', projectId: null });
  });

  it('offers the local-folder action only when the host feeds the folder seam', () => {
    const { view } = renderComposer({ projectPicker: makePicker() });

    fireEvent.click(screen.getByRole('button', { name: 'Project or folder' }));
    expect(screen.queryByText(/Choose a local folder/)).toBeNull();
    view.unmount();

    renderComposer({ projectPicker: makePicker(), onSelectFolder: vi.fn() });
    fireEvent.click(screen.getByRole('button', { name: 'Project or folder' }));
    expect(screen.queryByText(/Choose a local folder/)).not.toBeNull();
  });

  it('delegates project creation to the host-owned creation flow', () => {
    const onCreateProject = vi.fn();
    renderComposer({ projectPicker: makePicker({ onCreateProject }) });

    fireEvent.click(screen.getByRole('button', { name: 'Project or folder' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));

    expect(onCreateProject).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Create project' })).toBeNull();
  });
});
