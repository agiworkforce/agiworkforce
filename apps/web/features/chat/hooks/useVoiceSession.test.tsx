import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';

const identity = vi.hoisted(() => ({ current: true }));
vi.mock('@/lib/identity/useSessionSnapshot', () => {
  const capture = () => ({
    userId: 'voice-user',
    sessionId: 'voice-login',
    isCurrent: () => identity.current,
    getToken: async () => (identity.current ? 'voice-token' : null),
  });
  return { useSessionSnapshot: () => capture };
});

const live = vi.hoisted(() => ({
  start: vi.fn(),
  setMuted: vi.fn(),
  close: vi.fn(),
  updateSettings: vi.fn(async () => undefined),
  cancelBackendWork: vi.fn(),
  resumePlayback: vi.fn(async () => true),
  speakTypedReply: vi.fn(() => true),
  switchBackend: vi.fn(async (modelId: string) => modelId),
  backendUsage: null as null | Record<string, number>,
}));

vi.mock('@features/chat/lib/live-voice-session', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, LiveVoiceSession: { start: live.start } };
});
vi.mock('@features/support/hooks/usePrefersReducedMotion', () => ({
  usePrefersReducedMotion: () => false,
}));
vi.mock('@/lib/client/csrf', () => ({ getCsrfToken: vi.fn(async () => 'csrf-token') }));

import {
  endLiveVoiceSession,
  exitVoiceSession,
  keepVoiceSessionAcrossNavigation,
  releaseVoiceSessionOnPageExit,
  useVoiceSession,
  RECONNECT_BASE_MS,
  RECONNECT_MAX_ATTEMPTS,
  VOICE_SESSION_MESSAGE,
} from './use-voice-session';
import { enterVoiceSession, useVoiceSessionStore } from '@features/chat/stores/voice-session-store';
import {
  LIVE_SESSION_MESSAGE,
  LiveVoiceSessionError,
  type LiveVoiceSessionCallbacks,
  type LiveVoiceSessionOptions,
} from '@features/chat/lib/live-voice-session';
import { INITIAL_VOICE_SESSION_STATE, VOICE_SESSION_STATUS } from '@agiworkforce/unified-chat';
import { useChatStore } from '@shared/stores/web-chat-store';
import { SPOKEN_TURN_EVENT } from '@shared/stores/session-note';
import { ACCOUNT_COVERED_ATTRIBUTE } from '@shared/lib/account-cover';

const SETTLEMENT = { ceilingSeconds: 600 };

function fakeSession() {
  return {
    sessionId: 'live_1',
    settlement: SETTLEMENT,
    microphoneLabel: 'Built-in Microphone',
    lastUsageSeconds: 12,
    lastTurnId: null,
    setMuted: live.setMuted,
    close: live.close,
    settle: (closed: { reason: string; seconds: number }) =>
      fetch('/api/voice/live/sessions/live_1/close', {
        method: 'POST',
        body: JSON.stringify({
          ...closed,
          ...(live.backendUsage ? { backend: live.backendUsage } : {}),
        }),
      }).then(() => undefined),
    extend: (block: number) =>
      fetch('/api/voice/live/sessions/live_1/extend', {
        method: 'POST',
        body: JSON.stringify({ block }),
      }),
    updateSettings: live.updateSettings,
    cancelBackendWork: live.cancelBackendWork,
    resumePlayback: live.resumePlayback,
    speakTypedReply: live.speakTypedReply,
    backendModel: 'start-model',
    switchBackend: live.switchBackend,
    get backendUsage() {
      return live.backendUsage;
    },
    dispose: vi.fn(),
  };
}

function lastCallbacks(): LiveVoiceSessionCallbacks {
  const options = live.start.mock.calls.at(-1)?.[0] as LiveVoiceSessionOptions | undefined;
  if (!options) throw new Error('start was not called');
  return options.callbacks;
}

function mount(conversationId: string | null = null) {
  const onSend = vi.fn().mockReturnValue(true);
  const onEnsureConversation = vi.fn(async () => 'conv-1');
  const onTranscript = vi.fn();
  const view = renderHook(() =>
    useVoiceSession({
      managed: true,
      turnActive: false,
      conversationId,
      onSend,
      onEnsureConversation,
      onTranscript,
    }),
  );
  return { ...view, onSend, onEnsureConversation, onTranscript };
}

async function enterAndStart(result: { current: { enter: () => void } }) {
  await act(async () => {
    result.current.enter();
  });
  await waitFor(() => expect(live.start).toHaveBeenCalledTimes(1));
  await act(async () => {
    lastCallbacks().onStarted();
  });
}

describe('useVoiceSession', () => {
  const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));

  beforeEach(() => {
    identity.current = true;
    useChatStore.setState({
      conversations: [{ id: 'conv-1', title: 'Voice', createdAt: '', updatedAt: '' }],
      messagesByConversation: {},
    });
    useVoiceSessionStore.setState({
      session: INITIAL_VOICE_SESSION_STATE,
      backendBusy: false,
      toolActivity: [],
      voice: 'marin',
      language: '',
      pace: 1,
      playbackBlocked: false,
      providerNotice: null,
    });
    live.resumePlayback.mockClear();
    live.start.mockReset();
    live.updateSettings.mockClear();
    live.setMuted.mockReset();
    live.close.mockReset();
    live.start.mockResolvedValue(fakeSession());
    live.close.mockResolvedValue({ reason: 'close_requested', seconds: 30 });
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockClear();
  });

  afterEach(async () => {
    cleanup();
    endLiveVoiceSession('test');
    await new Promise((resolve) => setTimeout(resolve, 1));
    vi.unstubAllGlobals();
  });

  it('binds a freshly created conversation before its navigation render', async () => {
    const view = renderHook(
      ({ conversationId }: { conversationId: string | null }) =>
        useVoiceSession({
          managed: true,
          turnActive: false,
          conversationId,
          onSend: () => true,
          onTranscript: vi.fn(),
          onEnsureConversation: async (_authority, bindConversation) => {
            bindConversation('conv-1');
            showCreated();
            return 'conv-1';
          },
        }),
      { initialProps: { conversationId: null as string | null } },
    );
    const showCreated = () => view.rerender({ conversationId: 'conv-1' });
    await act(async () => {
      view.result.current.enter();
    });
    await waitFor(() => expect(live.start).toHaveBeenCalledTimes(1));
    expect(live.start.mock.calls[0]?.[0]).toMatchObject({ conversationId: 'conv-1' });
  });

  it('ends the call when the account is covered, so nobody else can talk to it', async () => {
    const { result } = mount('conv-1');
    await enterAndStart(result);
    expect(result.current.active).toBe(true);

    document.documentElement.setAttribute(ACCOUNT_COVERED_ATTRIBUTE, '');
    try {
      await waitFor(() => expect(result.current.active).toBe(false));
      expect(live.close).toHaveBeenCalledOnce();
    } finally {
      document.documentElement.removeAttribute(ACCOUNT_COVERED_ATTRIBUTE);
    }
  });

  it('counts what the person says as use of the page, and not what the assistant says', async () => {
    const { result } = mount('conv-1');
    await enterAndStart(result);
    const spoke = vi.fn();
    window.addEventListener(SPOKEN_TURN_EVENT, spoke);
    try {
      const turn = { turnId: 't1', text: 'Hello', final: false };
      act(() => lastCallbacks().onTranscript({ ...turn, role: 'assistant' }));
      expect(spoke).not.toHaveBeenCalled();
      act(() => lastCallbacks().onTranscript({ ...turn, role: 'user' }));
      expect(spoke).toHaveBeenCalledOnce();
    } finally {
      window.removeEventListener(SPOKEN_TURN_EVENT, spoke);
    }
  });

  it('discards a conversation it created when the voice session fails to start', async () => {
    live.start.mockRejectedValueOnce(new Error('mic blocked'));
    const onDiscardConversation = vi.fn();
    const view = renderHook(() =>
      useVoiceSession({
        managed: true,
        turnActive: false,
        conversationId: null,
        onSend: () => true,
        onTranscript: vi.fn(),
        onEnsureConversation: async (_authority, bindConversation) => {
          bindConversation('conv-1');
          return 'conv-1';
        },
        onDiscardConversation,
      }),
    );
    await act(async () => {
      view.result.current.enter();
    });
    await waitFor(() => expect(onDiscardConversation).toHaveBeenCalledWith('conv-1'));
    expect(onDiscardConversation).toHaveBeenCalledTimes(1);
  });

  it('keeps an existing conversation when the voice session fails to start', async () => {
    live.start.mockRejectedValueOnce(new Error('mic blocked'));
    const onDiscardConversation = vi.fn();
    const view = renderHook(() =>
      useVoiceSession({
        managed: true,
        turnActive: false,
        conversationId: 'conv-1',
        onSend: () => true,
        onTranscript: vi.fn(),
        onEnsureConversation: async () => 'conv-1',
        onDiscardConversation,
      }),
    );
    await act(async () => {
      view.result.current.enter();
    });
    await waitFor(() => expect(view.result.current.state.status).toBe(VOICE_SESSION_STATUS.error));
    expect(onDiscardConversation).not.toHaveBeenCalled();
  });

  it('does not start managed transport for a Local destination', async () => {
    const view = renderHook(() =>
      useVoiceSession({
        managed: false,
        turnActive: false,
        conversationId: 'conv-1',
        onSend: () => true,
        onTranscript: vi.fn(),
        onEnsureConversation: async () => 'conv-1',
      }),
    );
    await act(async () => {
      view.result.current.enter();
    });
    expect(live.start).not.toHaveBeenCalled();
    expect(view.result.current.state.status).toBe(VOICE_SESSION_STATUS.error);
    expect(view.result.current.state.error).toBe(VOICE_SESSION_MESSAGE.unavailableInChat);
  });

  it('keeps a chat that is not managed in the same refusal however often it is retried', async () => {
    const view = renderHook(() =>
      useVoiceSession({
        managed: false,
        turnActive: false,
        conversationId: 'conv-1',
        onSend: () => true,
        onTranscript: vi.fn(),
        onEnsureConversation: async () => 'conv-1',
      }),
    );
    await act(async () => {
      view.result.current.enter();
    });
    await act(async () => {
      view.result.current.retry();
    });

    expect(live.start).not.toHaveBeenCalled();
    expect(view.result.current.state.status).toBe(VOICE_SESSION_STATUS.error);
    expect(view.result.current.state.error).toBe(VOICE_SESSION_MESSAGE.unavailableInChat);
  });

  it('does not publish an old setup after exit and a replacement attempt', async () => {
    let resolveOld!: (session: ReturnType<typeof fakeSession>) => void;
    live.start.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
    );
    const { result } = mount();
    await act(async () => {
      result.current.enter();
    });
    await waitFor(() => expect(live.start).toHaveBeenCalledTimes(1));
    const oldCallbacks = lastCallbacks();
    await act(async () => {
      result.current.exit();
    });
    await act(async () => {
      result.current.enter();
    });
    await waitFor(() => expect(live.start).toHaveBeenCalledTimes(2));
    await act(async () => {
      lastCallbacks().onStarted();
    });
    await act(async () => {
      resolveOld(fakeSession());
      oldCallbacks.onError('retired failure');
      oldCallbacks.onClosed({ reason: 'expired', seconds: 1 });
    });
    expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.listening);
    expect(result.current.state.error).toBeNull();
  });

  it('suppresses transcript publication after the original login retires', async () => {
    const { result, onTranscript } = mount();
    await enterAndStart(result);
    const original = lastCallbacks();
    identity.current = false;
    await act(async () => {
      original.onTranscript({ turnId: 'stale', role: 'user', text: 'private', final: true });
    });
    expect(onTranscript).not.toHaveBeenCalled();
  });

  it('keeps the original final transcript sink on an explicit same-owner stop', async () => {
    const { result, onTranscript } = mount();
    await enterAndStart(result);
    const original = lastCallbacks();
    live.close.mockImplementationOnce(async () => {
      original.onTranscript({
        turnId: 'final-stop',
        role: 'user',
        text: 'last words',
        final: true,
      });
      return { reason: 'close_requested', seconds: 2 };
    });
    await act(async () => {
      result.current.exit();
    });
    expect(onTranscript).toHaveBeenCalledWith(
      'conv-1',
      expect.objectContaining({
        turnId: 'final-stop',
        final: true,
      }),
      expect.objectContaining({ isCurrent: expect.any(Function) }),
    );
  });

  it('returns persisted voice preferences and transient panels to account-safe defaults', () => {
    const store = useVoiceSessionStore.getState();
    store.setLanguage('fr-FR');
    store.setPace(1.5);
    store.setDockOpen(true);
    store.setBackendBusy(true);

    useVoiceSessionStore.getState().resetOnLogout();

    expect(useVoiceSessionStore.getState()).toMatchObject({
      language: '',
      pace: 1,
      dockOpen: false,
      backendBusy: false,
      toolActivity: [],
    });
  });

  it('opens a live session on enter and listens only once the session has started', async () => {
    const { result } = mount();
    await act(async () => {
      result.current.enter();
    });
    await waitFor(() => expect(live.start).toHaveBeenCalledTimes(1));
    expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.entering);
    expect(live.start.mock.calls[0]?.[0]).toMatchObject({
      voice: 'marin',
      conversationId: 'conv-1',
      language: null,
      pace: 1,
    });

    await act(async () => {
      lastCallbacks().onStarted();
    });
    expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.listening);
    await waitFor(() => expect(result.current.deviceName).toBe('Built-in Microphone'));
  });

  it('starts the session with the memory switch of the chat it continues', async () => {
    useChatStore.setState({ memoryDisabledByConversation: { 'conv-1': true } });
    try {
      const { result } = mount();
      await act(async () => {
        result.current.enter();
      });
      await waitFor(() => expect(live.start).toHaveBeenCalledTimes(1));

      expect(live.start.mock.calls[0]?.[0]).toMatchObject({
        conversationId: 'conv-1',
        memoryEnabled: false,
      });
    } finally {
      useChatStore.setState({ memoryDisabledByConversation: {} });
    }
  });

  it('renegotiates the open session when the language or pace changes mid-conversation', async () => {
    const { result } = mount();
    await enterAndStart(result);
    live.updateSettings.mockClear();

    await act(async () => {
      useVoiceSessionStore.getState().setLanguage('es');
    });
    await waitFor(() =>
      expect(live.updateSettings).toHaveBeenCalledWith({ voice: 'marin', language: 'es', pace: 1 }),
    );

    await act(async () => {
      useVoiceSessionStore.getState().setPace(1.25);
    });
    await waitFor(() =>
      expect(live.updateSettings).toHaveBeenCalledWith({
        voice: 'marin',
        language: 'es',
        pace: 1.25,
      }),
    );
    expect(live.start).toHaveBeenCalledTimes(1);
  });

  it('mirrors incoming assistant audio and backend work without leaving the session', async () => {
    const { result } = mount();
    await enterAndStart(result);

    await act(async () => {
      lastCallbacks().onSpeaking(true);
    });
    expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.speaking);
    await act(async () => {
      lastCallbacks().onBackendBusy(true);
      lastCallbacks().onSpeaking(false);
    });
    expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.listening);
    expect(result.current.backendBusy).toBe(true);
    await act(async () => {
      lastCallbacks().onBackendBusy(false);
    });
    expect(result.current.backendBusy).toBe(false);
  });

  it('mutes through the session and keeps the session alive', async () => {
    const { result } = mount();
    await enterAndStart(result);
    await act(async () => {
      result.current.toggleMute();
    });
    expect(live.setMuted).toHaveBeenLastCalledWith(true);
    expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.muted);
    await act(async () => {
      result.current.toggleMute();
    });
    expect(live.setMuted).toHaveBeenLastCalledWith(false);
    expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.listening);
    expect(live.close).not.toHaveBeenCalled();
  });

  it('delivers transcripts into the conversation it ensured once', async () => {
    const { result, onEnsureConversation, onTranscript } = mount();
    await enterAndStart(result);
    await act(async () => {
      lastCallbacks().onTranscript({ turnId: 't1', role: 'user', text: 'hi', final: false });
      lastCallbacks().onTranscript({ turnId: 't1', role: 'user', text: 'hi there', final: true });
    });
    await waitFor(() => expect(onTranscript).toHaveBeenCalledTimes(2));
    expect(onEnsureConversation).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenLastCalledWith(
      'conv-1',
      {
        turnId: 't1',
        role: 'user',
        text: 'hi there',
        final: true,
      },
      expect.objectContaining({ isCurrent: expect.any(Function) }),
    );
  });

  it('closes the session gracefully on exit and settles its usage', async () => {
    const { result } = mount();
    await enterAndStart(result);
    await act(async () => {
      result.current.exit();
    });
    expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.exited);
    await waitFor(() => expect(live.close).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/voice/live/sessions/live_1/close');
    expect(JSON.parse(String(init.body))).toEqual({
      seconds: 30,
      reason: 'close_requested',
    });
  });

  it('times the call while it runs, holds the time while paused and clears it on exit', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    try {
      const { result } = mount();
      await enterAndStart(result);
      expect(result.current.callElapsedMs).toBe(0);

      now.mockReturnValue(31_000);
      await act(async () => {
        result.current.pause();
      });
      expect(result.current.paused).toBe(true);
      expect(result.current.callElapsedMs).toBe(30_000);

      now.mockReturnValue(90_000);
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(result.current.callElapsedMs).toBe(30_000);

      await act(async () => {
        result.current.exit();
      });
      expect(result.current.callElapsedMs).toBe(0);
    } finally {
      now.mockRestore();
    }
  });

  it('settles the delegated backend usage the session collected with the close', async () => {
    live.backendUsage = {
      inputTokens: 1_300,
      outputTokens: 250,
      cachedTokens: 700,
      webSearchCalls: 1,
    };
    try {
      const { result } = mount();
      await enterAndStart(result);
      await act(async () => {
        result.current.exit();
      });
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(JSON.parse(String(init.body))).toMatchObject({
        backend: { inputTokens: 1_300, outputTokens: 250, cachedTokens: 700, webSearchCalls: 1 },
      });
    } finally {
      live.backendUsage = null;
    }
  });

  it('shows a provider error without ending the call, and offers a tap when audio is blocked', async () => {
    const { result } = mount();
    await enterAndStart(result);

    await act(async () => {
      lastCallbacks().onProviderError?.({ code: 'moderation_blocked', message: 'Blocked.' });
      lastCallbacks().onPlaybackBlocked?.();
    });
    expect(useVoiceSessionStore.getState().providerNotice).toBe(LIVE_SESSION_MESSAGE.providerError);
    expect(useVoiceSessionStore.getState().playbackBlocked).toBe(true);
    expect(result.current.state.status).not.toBe(VOICE_SESSION_STATUS.error);

    await act(async () => {
      result.current.resumePlayback();
    });
    await waitFor(() => expect(useVoiceSessionStore.getState().playbackBlocked).toBe(false));
    expect(live.resumePlayback).toHaveBeenCalledTimes(1);
  });

  it('sends a typed turn as a chat turn and speaks its written answer once it is complete', async () => {
    const onSend = vi.fn().mockReturnValue(true);
    type Props = { reply: { id: string; text: string; streaming: boolean } | null; busy: boolean };
    const view = renderHook(
      ({ reply, busy }: Props) =>
        useVoiceSession({
          managed: true,
          turnActive: busy,
          latestReply: reply,
          conversationId: 'conv-1',
          onSend,
          onEnsureConversation: vi.fn(async () => 'conv-1'),
          onTranscript: vi.fn(),
        }),
      {
        initialProps: {
          reply: { id: 'a0', text: 'Earlier answer.', streaming: false },
          busy: false,
        },
      },
    );
    await enterAndStart(view.result);
    live.speakTypedReply.mockClear();

    act(() => view.result.current.submitTyped('  Paris weather?  '));
    expect(onSend).toHaveBeenCalledWith('Paris weather?');
    expect(live.speakTypedReply).not.toHaveBeenCalled();

    view.rerender({ reply: { id: 'a1', text: 'Cloudy', streaming: true }, busy: true });
    expect(live.speakTypedReply).not.toHaveBeenCalled();
    view.rerender({ reply: { id: 'a1', text: 'Cloudy, 14°C.', streaming: false }, busy: false });
    expect(live.speakTypedReply).toHaveBeenCalledTimes(1);
    expect(live.speakTypedReply).toHaveBeenCalledWith('Paris weather?', 'Cloudy, 14°C.');

    view.rerender({ reply: { id: 'a1', text: 'Cloudy, 14°C.', streaming: false }, busy: false });
    expect(live.speakTypedReply).toHaveBeenCalledTimes(1);
  });

  it('moves a running call to the model picked in the composer, once per change', async () => {
    const { resolveSelectableModelId, useModelStore } = await import('@shared/stores/model-store');
    const { result } = mount('conv-1');
    await enterAndStart(result);
    await waitFor(() => expect(useVoiceSessionStore.getState().backendModel).toBe('start-model'));
    live.switchBackend.mockClear();
    const before = useModelStore.getState().selectedModelId;
    const other = useModelStore
      .getState()
      .availableModels.map((model) => model.id)
      .find((id) => resolveSelectableModelId(id) === id && id !== before)!;
    expect(other).toBeDefined();

    await act(async () => {
      useModelStore.setState({ selectedModelId: other });
    });
    await waitFor(() => expect(live.switchBackend).toHaveBeenCalledTimes(1));
    expect(live.switchBackend).toHaveBeenCalledWith(other, 'instant');
    await waitFor(() => expect(useVoiceSessionStore.getState().backendModel).toBe(other));

    await act(async () => {
      lastCallbacks().onSpeaking(true);
    });
    expect(live.switchBackend).toHaveBeenCalledTimes(1);
    useModelStore.setState({ selectedModelId: before });
  });

  it('records that a refused microphone leaves the call without one', async () => {
    live.start.mockRejectedValueOnce(
      new LiveVoiceSessionError(LIVE_SESSION_MESSAGE.microphoneDenied, 'microphone_denied'),
    );
    const { result } = mount();
    await act(async () => {
      result.current.enter();
    });
    await waitFor(() => expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.error));
    expect(result.current.state.microphone).toBe('unavailable');
  });

  it('stays in voice mode when a typed turn gives a call that never started its new chat', async () => {
    live.start.mockRejectedValueOnce(
      new LiveVoiceSessionError(LIVE_SESSION_MESSAGE.microphoneDenied, 'microphone_denied'),
    );
    const onEnsureConversation = vi.fn(async () => null);
    const view = renderHook(
      ({ conversationId }: { conversationId: string | null }) =>
        useVoiceSession({
          managed: true,
          turnActive: false,
          conversationId,
          onSend: vi.fn().mockReturnValue(true),
          onEnsureConversation,
          onTranscript: vi.fn(),
        }),
      { initialProps: { conversationId: null as string | null } },
    );
    await act(async () => {
      view.result.current.enter();
    });
    await waitFor(() => expect(view.result.current.state.status).toBe(VOICE_SESSION_STATUS.error));
    const failure = view.result.current.state.error;
    live.start.mockClear();

    view.rerender({ conversationId: 'conv-typed' });
    await act(async () => {});

    expect(view.result.current.state.status).toBe(VOICE_SESSION_STATUS.error);
    expect(view.result.current.state.error).toBe(failure);
    await act(async () => {
      view.result.current.retry();
    });
    await waitFor(() => expect(live.start).toHaveBeenCalledTimes(1));
    expect(live.start.mock.calls[0]![0]).toMatchObject({ conversationId: 'conv-typed' });
  });

  it('shows the permission failure and reconnects on retry', async () => {
    live.start.mockRejectedValueOnce(
      new LiveVoiceSessionError(LIVE_SESSION_MESSAGE.microphoneDenied, 'microphone_denied'),
    );
    const { result } = mount();
    await act(async () => {
      result.current.enter();
    });
    await waitFor(() => expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.error));
    expect(result.current.state.error).toBe(LIVE_SESSION_MESSAGE.microphoneDenied);

    await act(async () => {
      result.current.retry();
    });
    await waitFor(() => expect(live.start).toHaveBeenCalledTimes(2));
  });

  it('refuses a blocked microphone before creating a conversation', async () => {
    const denied = {
      state: 'denied',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn(async () => denied) },
    });
    try {
      const { result, onEnsureConversation } = mount();
      await act(async () => {
        result.current.enter();
      });
      await waitFor(() => expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.error));
      expect(result.current.state.error).toBe(LIVE_SESSION_MESSAGE.microphoneDenied);
      expect(onEnsureConversation).not.toHaveBeenCalled();
      expect(live.start).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(navigator, 'permissions');
    }
  });

  it('starts a new call at zero after the last one ended with its surface unmounted', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    try {
      const first = mount();
      await enterAndStart(first.result);
      now.mockReturnValue(61_000);
      await act(async () => {
        first.unmount();
        exitVoiceSession();
      });

      now.mockReturnValue(120_000);
      live.start.mockClear();
      await act(async () => {
        enterVoiceSession();
      });
      const second = mount();
      await waitFor(() => expect(live.start).toHaveBeenCalledTimes(1));
      await act(async () => {
        lastCallbacks().onStarted();
      });
      expect(second.result.current.callElapsedMs).toBe(0);
    } finally {
      now.mockRestore();
    }
  });

  it('settles the session as soon as the page is hidden, without waiting for the close handshake', async () => {
    live.close.mockReturnValue(new Promise(() => undefined));
    const { result } = mount();
    await enterAndStart(result);

    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
    });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/voice/live/sessions/live_1/close');
    expect(JSON.parse(String(init.body))).toMatchObject({ reason: 'page_hidden' });
  });

  it('marks a refused start as a usage limit, and a permission failure as not one', async () => {
    live.start.mockRejectedValueOnce(
      new LiveVoiceSessionError(
        'Your rolling 5-hour usage limit is reached.',
        'rolling_five_hour_limit_reached',
      ),
    );
    const { result } = mount();
    await act(async () => {
      result.current.enter();
    });
    await waitFor(() => expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.error));
    expect(useVoiceSessionStore.getState().usageLimited).toBe(true);

    live.start.mockRejectedValueOnce(
      new LiveVoiceSessionError(LIVE_SESSION_MESSAGE.microphoneDenied, 'microphone_denied'),
    );
    await act(async () => {
      result.current.retry();
    });
    await waitFor(() => expect(live.start).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(useVoiceSessionStore.getState().usageLimited).toBe(false));
  });

  describe('leaving the page', () => {
    it('ends the call when the surface unmounts without announcing a navigation', async () => {
      const { result, unmount } = mount();
      await enterAndStart(result);

      await act(async () => {
        releaseVoiceSessionOnPageExit();
        unmount();
      });

      await waitFor(() => expect(live.close).toHaveBeenCalledTimes(1));
    });

    it('carries the call across an in-app navigation and resumes it on the next surface', async () => {
      const { result, unmount } = mount('conv-1');
      await enterAndStart(result);

      await act(async () => {
        keepVoiceSessionAcrossNavigation();
        releaseVoiceSessionOnPageExit();
        unmount();
      });
      expect(live.close).not.toHaveBeenCalled();

      const next = mount('conv-1');
      await act(async () => {});

      expect(live.close).not.toHaveBeenCalled();
      expect(next.result.current.state.status).toBe(VOICE_SESSION_STATUS.listening);
    });
  });

  it('reports a session the provider ended as an error the user can retry', async () => {
    const { result } = mount();
    await enterAndStart(result);
    await act(async () => {
      lastCallbacks().onClosed({ reason: 'expired', seconds: 600 });
    });
    expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.error);
    expect(result.current.state.error).toBe(LIVE_SESSION_MESSAGE.sessionEnded);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  describe('automatic reconnect', () => {
    // waitFor polls on timers the fake clock owns, so this block drives the
    // clock itself rather than waiting on it.
    async function reconnectAfter(ms: number) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    }

    async function enterStarted(result: { current: { enter: () => void } }) {
      await act(async () => {
        result.current.enter();
      });
      await reconnectAfter(0);
      await act(async () => {
        lastCallbacks().onStarted();
      });
    }

    async function drop() {
      await act(async () => {
        lastCallbacks().onConnectionLost?.(LIVE_SESSION_MESSAGE.connectionDropped);
      });
      await reconnectAfter(0);
    }

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('settles the dropped session and opens a new one after the backoff', async () => {
      const { result } = mount();
      await enterStarted(result);
      await drop();

      expect(result.current.reconnecting).toBe(true);
      expect(result.current.reconnectAttempt).toBe(1);
      expect(live.start).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toBe('/api/voice/live/sessions/live_1/close');
      expect(JSON.parse(String(init.body))).toMatchObject({ reason: 'connection_lost' });
      expect(live.close).not.toHaveBeenCalled();

      await reconnectAfter(RECONNECT_BASE_MS);
      expect(live.start).toHaveBeenCalledTimes(2);

      await act(async () => {
        lastCallbacks().onStarted();
      });
      expect(result.current.reconnecting).toBe(false);
      expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.listening);
    });

    it('backs off further on each attempt and gives up at the bounded limit', async () => {
      const { result } = mount();
      await enterStarted(result);

      for (let attempt = 1; attempt <= RECONNECT_MAX_ATTEMPTS; attempt += 1) {
        await drop();
        expect(result.current.reconnectAttempt).toBe(attempt);
        await reconnectAfter(RECONNECT_BASE_MS * 2 ** (attempt - 1) - 1);
        expect(live.start).toHaveBeenCalledTimes(attempt);
        await reconnectAfter(1);
        expect(live.start).toHaveBeenCalledTimes(attempt + 1);
        await act(async () => {
          lastCallbacks().onStarted();
        });
      }

      await drop();
      expect(result.current.reconnecting).toBe(false);
      expect(result.current.state.error).toBe(LIVE_SESSION_MESSAGE.reconnectFailed);
      await reconnectAfter(RECONNECT_BASE_MS * 8);
      expect(live.start).toHaveBeenCalledTimes(RECONNECT_MAX_ATTEMPTS + 1);
    });

    it('keeps retrying when the reconnect itself cannot reach the provider', async () => {
      const { result } = mount();
      await enterStarted(result);
      live.start.mockRejectedValueOnce(
        new LiveVoiceSessionError(LIVE_SESSION_MESSAGE.sessionRejected, 'http_503'),
      );

      await drop();
      await reconnectAfter(RECONNECT_BASE_MS);
      expect(live.start).toHaveBeenCalledTimes(2);
      expect(result.current.reconnecting).toBe(true);
      expect(result.current.reconnectAttempt).toBe(2);

      await reconnectAfter(RECONNECT_BASE_MS * 2);
      expect(live.start).toHaveBeenCalledTimes(3);
    });

    it('stops reconnecting when the microphone is what failed', async () => {
      const { result } = mount();
      await enterStarted(result);
      live.start.mockRejectedValueOnce(
        new LiveVoiceSessionError(LIVE_SESSION_MESSAGE.microphoneDenied, 'microphone_denied'),
      );

      await drop();
      await reconnectAfter(RECONNECT_BASE_MS);
      expect(live.start).toHaveBeenCalledTimes(2);
      expect(result.current.reconnecting).toBe(false);
      expect(result.current.state.error).toBe(LIVE_SESSION_MESSAGE.microphoneDenied);

      await reconnectAfter(RECONNECT_BASE_MS * 8);
      expect(live.start).toHaveBeenCalledTimes(2);
    });

    it('reconnects as soon as the network is back, without waiting out the backoff', async () => {
      const { result } = mount();
      await enterStarted(result);
      await drop();
      await reconnectAfter(RECONNECT_BASE_MS * 4);
      await drop();
      expect(live.start).toHaveBeenCalledTimes(2);

      await act(async () => {
        window.dispatchEvent(new Event('online'));
      });
      await reconnectAfter(0);

      expect(live.start).toHaveBeenCalledTimes(3);
    });

    it('cancels a pending reconnect when the user leaves voice mode', async () => {
      const { result } = mount();
      await enterStarted(result);
      await drop();

      await act(async () => {
        result.current.exit();
      });
      await reconnectAfter(RECONNECT_BASE_MS * 8);

      expect(live.start).toHaveBeenCalledTimes(1);
      expect(result.current.reconnecting).toBe(false);
      expect(result.current.state.status).toBe(VOICE_SESSION_STATUS.exited);
    });
  });
});
