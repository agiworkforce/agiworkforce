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
  it('gives its place to the question and comes back with what was being written', () => {
    const { rerender } = render(composer());
    fireEvent.change(field(), { target: { value: 'and also check the totals' } });
    act(() => vi.advanceTimersByTime(WRITING_PAUSE_MS));

    rerender(composer(QUESTION));
    expect(screen.getByRole('button', { name: 'Allow' })).toBeVisible();
    expect(box()).not.toBeVisible();
    expect(onSend).not.toHaveBeenCalled();

    rerender(composer());
    expect(box()).toBeVisible();
    expect(field()).toHaveValue('and also check the totals');
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
  });

  it('stays below the question under the hands of a person who is writing', () => {
    const { rerender } = render(composer());
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: 'and al' } });
    rerender(composer(QUESTION));
    expect(screen.getByRole('button', { name: 'Allow' })).toBeVisible();
    expect(box()).toBeVisible();

    act(() => vi.advanceTimersByTime(WRITING_PAUSE_MS - 100));
    fireEvent.change(field(), { target: { value: 'and also' } });
    act(() => vi.advanceTimersByTime(WRITING_PAUSE_MS - 100));
    expect(box()).toBeVisible();
    expect(field()).toHaveFocus();

    act(() => vi.advanceTimersByTime(100));
    expect(box()).not.toBeVisible();
    expect(screen.getByRole('group', { name: 'Send Email in Gmail?' })).toHaveFocus();
  });

  it('comes back when the person writes on, and loses no letter', () => {
    const { rerender } = render(composer());
    fireEvent.change(field(), { target: { value: 'and' } });
    act(() => vi.advanceTimersByTime(WRITING_PAUSE_MS));
    act(() => field().focus());
    rerender(composer(QUESTION));
    const question = screen.getByRole('group', { name: 'Send Email in Gmail?' });
    expect(question).toHaveFocus();

    fireEvent.keyDown(question, { key: ' ' });
    expect(box()).toBeVisible();
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue('and ');
    act(() => vi.advanceTimersByTime(WRITING_PAUSE_MS));
    expect(box()).not.toBeVisible();

    fireEvent.keyDown(question, { key: 'a', ctrlKey: true });
    fireEvent.keyDown(question, { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Allow' }), { key: 'b' });
    expect(box()).not.toBeVisible();
    expect(field()).toHaveValue('and ');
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
