import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatStore } from '@shared/stores/web-chat-store';
import { __resetComposerDraftStorageForTests } from './composer-draft-storage';
import { ChatComposerNew, resetSendPendingFlagForTests } from './ChatComposerNew';

const dictation = vi.hoisted(() => ({ start: vi.fn() }));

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

type DictationModule = typeof import('@features/chat/hooks/use-dictation');
vi.mock('@features/chat/hooks/use-dictation', async (importOriginal) => {
  const original = await importOriginal<DictationModule>();
  return {
    ...original,
    useDictation: (...args: Parameters<DictationModule['useDictation']>) => ({
      ...original.useDictation(...args),
      start: dictation.start,
    }),
  };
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

const SECOND_PRESS_MS = 140;
const LONG_AFTER_MS = 5_000;
const CHAT = 'conv-1';

const box = () => screen.getByRole('textbox', { name: /message input/i });
const press = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

function finePointer(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matches && query.includes('pointer: fine'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  useChatStore.getState().reset();
  __resetComposerDraftStorageForTests();
  resetSendPendingFlagForTests();
  dictation.start.mockReset();
});

afterEach(() => {
  vi.advanceTimersByTime(LONG_AFTER_MS);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('quick presses on the send button', () => {
  it('sends once, and neither stops the answer nor starts live voice', () => {
    const onSend = vi.fn();
    const onStop = vi.fn();
    const onEnterVoiceMode = vi.fn();
    const props = { onSend, onStop, onEnterVoiceMode, conversationId: CHAT };
    const { rerender } = render(<ChatComposerNew {...props} />);

    fireEvent.change(box(), { target: { value: 'QA echo once' } });
    press(/^send message$/i);
    rerender(<ChatComposerNew {...props} isLoading isGenerating />);
    wait(SECOND_PRESS_MS);
    press(/stop the current response/i);
    rerender(<ChatComposerNew {...props} />);
    for (let count = 0; count < 4; count += 1) {
      wait(SECOND_PRESS_MS);
      press(/start voice mode/i);
    }

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onStop).not.toHaveBeenCalled();
    expect(onEnterVoiceMode).not.toHaveBeenCalled();

    wait(LONG_AFTER_MS);
    press(/start voice mode/i);
    expect(onEnterVoiceMode).toHaveBeenCalledTimes(1);
  });

  it('keeps the presses together when the first send puts another composer on screen', () => {
    const onEnterVoiceMode = vi.fn();
    const first = render(<ChatComposerNew onSend={vi.fn()} onEnterVoiceMode={onEnterVoiceMode} />);
    fireEvent.change(box(), { target: { value: 'QA echo once' } });
    press(/^send message$/i);
    first.unmount();

    render(
      <ChatComposerNew
        onSend={vi.fn()}
        onEnterVoiceMode={onEnterVoiceMode}
        conversationId={CHAT}
      />,
    );
    wait(SECOND_PRESS_MS);
    press(/start voice mode/i);

    expect(onEnterVoiceMode).not.toHaveBeenCalled();
  });

  it('does not start dictation when the microphone moves under Send update', () => {
    vi.stubGlobal('navigator', {
      ...window.navigator,
      userAgent: window.navigator.userAgent,
      language: 'en',
      onLine: true,
      mediaDevices: { getUserMedia: vi.fn() },
    });
    render(<ChatComposerNew onSend={vi.fn()} conversationId={CHAT} isLoading isGenerating />);
    fireEvent.change(box(), { target: { value: 'QA short' } });
    press(/send update/i);
    wait(SECOND_PRESS_MS);
    press(/start voice input/i);

    expect(dictation.start).not.toHaveBeenCalled();
    expect(screen.getAllByTestId('queued-followup')).toHaveLength(1);
  });

  it('does not send the draft when Send takes the place of a pressed Stop', () => {
    const onSend = vi.fn();
    const onStop = vi.fn();
    const props = { onSend, onStop, conversationId: CHAT };
    const { rerender } = render(<ChatComposerNew {...props} isLoading isGenerating />);
    fireEvent.change(box(), { target: { value: 'still writing' } });
    press(/stop the current response/i);
    rerender(<ChatComposerNew {...props} />);
    wait(SECOND_PRESS_MS);
    press(/^send message$/i);

    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
    expect(box()).toHaveValue('still writing');
  });
});

describe('the cursor after a press on the send button', () => {
  const sendWithTheButton = () => {
    const props = { onSend: vi.fn(), conversationId: CHAT, suppressAutoFocus: true };
    const { rerender } = render(<ChatComposerNew {...props} />);
    fireEvent.change(box(), { target: { value: 'QA long' } });
    const button = screen.getByRole('button', { name: /^send message$/i });
    button.focus();
    fireEvent.click(button);
    rerender(<ChatComposerNew {...props} isLoading isGenerating />);
    wait(1);
  };

  it('is in the message box again when there is a mouse', () => {
    finePointer(true);
    sendWithTheButton();
    expect(box()).toHaveFocus();
  });

  it('stays out of it on a touch screen, where it would open the keyboard', () => {
    finePointer(false);
    sendWithTheButton();
    expect(box()).not.toHaveFocus();
  });
});
