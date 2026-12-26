import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatComposerNew, resetSendPendingFlagForTests } from './ChatComposerNew';
import { DockedApproval, takeDockedApprovalFocus } from '../approvals/DockedApproval';
import { WRITING_PAUSE_MS } from '../../hooks/use-box-yields-to-question';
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

const onSend = vi.fn();
const QUESTION = (
  <DockedApproval
    toolCallId="call_1"
    label="Send Email in Gmail"
    parameters={{ to: 'lena@example.com' }}
    review={{ riskTier: 'medium', destructive: false, scopes: ['once'] }}
    decided={false}
    onDecide={vi.fn()}
  />
);

const composer = (question?: React.ReactNode) => (
  <ChatComposerNew onSend={onSend} conversationId="chat-1" question={question} />
);
const box = () => document.getElementById('chat-composer')!;
const field = () => screen.getByRole('textbox', { name: /message input/i, hidden: true });

beforeEach(() => {
  vi.useFakeTimers();
  onSend.mockReset();
  window.localStorage.clear();
  window.sessionStorage.clear();
  resetSendPendingFlagForTests();
  useChatStore.getState().reset();
  takeDockedApprovalFocus();
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: true,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the message box while AGI waits for an answer', () => {
  it('gives its place to the question only while it is empty, and comes back after it', () => {
    const { rerender } = render(composer());
    rerender(composer(QUESTION));
    expect(screen.getByRole('button', { name: 'Allow' })).toBeVisible();
    expect(box()).not.toBeVisible();

    rerender(composer());
    expect(box()).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
  });

  it('stays below the question for as long as it holds words', () => {
    const { rerender } = render(composer());
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: 'and also check the totals' } });
    rerender(composer(QUESTION));
    act(() => vi.advanceTimersByTime(WRITING_PAUSE_MS * 10));
    expect(screen.getByRole('button', { name: 'Allow' })).toBeVisible();
    expect(box()).toBeVisible();
    expect(field()).toHaveFocus();

    fireEvent.change(field(), { target: { value: '' } });
    act(() => vi.advanceTimersByTime(WRITING_PAUSE_MS - 100));
    expect(box()).toBeVisible();
    act(() => vi.advanceTimersByTime(100));
    expect(box()).not.toBeVisible();
    expect(screen.getByRole('group', { name: 'Send Email in Gmail?' })).toHaveFocus();
  });

  it('stays while a word is being composed, and counts the pause from its end', () => {
    const { rerender } = render(composer());
    act(() => field().focus());
    fireEvent.compositionStart(field());
    rerender(composer(QUESTION));
    act(() => vi.advanceTimersByTime(WRITING_PAUSE_MS * 10));
    expect(box()).toBeVisible();
    expect(field()).toHaveFocus();

    fireEvent.compositionEnd(field());
    act(() => vi.advanceTimersByTime(WRITING_PAUSE_MS - 100));
    expect(box()).toBeVisible();
    act(() => vi.advanceTimersByTime(100));
    expect(box()).not.toBeVisible();
  });

  it('comes back when the person writes or pastes on the question, and loses no letter', () => {
    const { rerender } = render(composer());
    rerender(composer(QUESTION));
    const question = screen.getByRole('group', { name: 'Send Email in Gmail?' });
    expect(question).toHaveFocus();

    fireEvent.keyDown(question, { key: 'a', ctrlKey: true });
    fireEvent.keyDown(question, { key: ' ' });
    fireEvent.keyDown(question, { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Allow' }), { key: 'b' });
    expect(box()).not.toBeVisible();
    expect(field()).toHaveValue('');

    fireEvent.keyDown(question, { key: 'n' });
    expect(box()).toBeVisible();
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue('n');

    act(() => question.focus());
    fireEvent.paste(question, {
      clipboardData: { getData: () => 'ot Lena', items: [], files: [], types: ['text/plain'] },
    });
    expect(field()).toHaveValue('not Lena');
    expect(field()).toHaveFocus();
  });

  it('puts the caret at the end when the question was set aside to write', () => {
    const waiting = (question?: React.ReactNode) => (
      <ChatComposerNew
        onSend={onSend}
        conversationId="chat-1"
        question={question}
        awaitingApproval
      />
    );
    const { rerender } = render(waiting(QUESTION));
    act(() => screen.getByRole('button', { name: 'Allow' }).focus());
    rerender(waiting());
    act(() => (document.activeElement as HTMLElement).blur());
    act(() => vi.advanceTimersByTime(1));
    expect(field()).toHaveFocus();
  });

  it('keeps a message sent beside the question in line until the run after it ends', () => {
    const turn = (active: boolean, question?: React.ReactNode) => (
      <ChatComposerNew
        onSend={onSend}
        conversationId="chat-1"
        isLoading={active}
        question={question}
        awaitingApproval={Boolean(question)}
      />
    );
    const { rerender } = render(turn(true));
    fireEvent.change(field(), { target: { value: 'Also look at March' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    fireEvent.change(field(), { target: { value: 'and April' } });
    rerender(turn(true, QUESTION));
    rerender(turn(false, QUESTION));
    fireEvent.keyDown(field(), { key: 'Enter' });

    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Allow' })).toBeVisible();
    const line = () => screen.queryAllByTestId('queued-followup').map((item) => item.textContent);
    expect(line()).toEqual([
      expect.stringContaining('Also look at March'),
      expect.stringContaining('and April'),
    ]);

    rerender(turn(false));
    expect(onSend).not.toHaveBeenCalled();
    rerender(turn(true));
    rerender(turn(false));
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]?.[0]).toBe('Also look at March');
  });

  it('takes the keyboard back only when the question had it', () => {
    const { rerender } = render(composer());
    rerender(composer(QUESTION));
    act(() => screen.getByRole('button', { name: 'Allow' }).focus());
    rerender(composer());
    expect(field()).toHaveFocus();

    act(() => field().blur());
    rerender(composer(QUESTION));
    act(() => (document.activeElement as HTMLElement).blur());
    rerender(composer());
    expect(field()).not.toHaveFocus();
  });
});
