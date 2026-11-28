import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => {
  const capture = () => ({
    userId: 'voice-user',
    sessionId: 'voice-login',
    isCurrent: () => true,
    getToken: async () => 'voice-token',
  });
  return {
    ...(await importOriginal<LibIdentityUseSessionSnapshotModule>()),
    useSessionSnapshot: () => capture,
  };
});

const live = vi.hoisted(() => ({ start: vi.fn() }));

vi.mock('@features/chat/lib/live-voice-session', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, LiveVoiceSession: { start: live.start } };
});
vi.mock('@features/support/hooks/usePrefersReducedMotion', () => ({
  usePrefersReducedMotion: () => false,
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<LibClientCsrfModule>()),
  getCsrfToken: vi.fn(async () => 'csrf-token'),
}));

import { endLiveVoiceSession, useVoiceSession } from './use-voice-session';
import { useVoiceSessionStore } from '@features/chat/stores/voice-session-store';
import { LIVE_SESSION_MESSAGE, LiveVoiceSessionError } from '@features/chat/lib/live-voice-session';
import { INITIAL_VOICE_SESSION_STATE, VOICE_SESSION_STATUS } from '@agiworkforce/unified-chat';
import { useChatStore } from '@shared/stores/web-chat-store';
type LibIdentityUseSessionSnapshotModule = typeof import('@/lib/identity/useSessionSnapshot');
type LibClientCsrfModule = typeof import('@/lib/client/csrf');

function mountFromWelcomeScreen(routeBackOnDiscard: boolean) {
  const onDiscardConversation = vi.fn(() => {
    if (routeBackOnDiscard) view.rerender({ conversationId: null });
  });
  const view = renderHook(
    ({ conversationId }: { conversationId: string | null }) =>
      useVoiceSession({
        managed: true,
        turnActive: false,
        conversationId,
        onSend: () => true,
        onTranscript: vi.fn(),
        onDiscardConversation,
        onEnsureConversation: async (_authority, bindConversation) => {
          bindConversation('conv-new');
          view.rerender({ conversationId: 'conv-new' });
          return 'conv-new';
        },
      }),
    { initialProps: { conversationId: null as string | null } },
  );
  return { view, onDiscardConversation };
}

describe('voice start without a conversation when the microphone is refused', () => {
  beforeEach(() => {
    useChatStore.setState({ conversations: [], messagesByConversation: {} });
    useVoiceSessionStore.setState({
      session: INITIAL_VOICE_SESSION_STATE,
      backendBusy: false,
      toolActivity: [],
      playbackBlocked: false,
      providerNotice: null,
    });
    live.start.mockReset();
    live.start.mockRejectedValue(
      new LiveVoiceSessionError(LIVE_SESSION_MESSAGE.microphoneDenied, 'microphone_denied'),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
  });

  afterEach(async () => {
    cleanup();
    endLiveVoiceSession('test');
    await new Promise((resolve) => setTimeout(resolve, 1));
    vi.unstubAllGlobals();
  });

  it('keeps the error on screen while the route still points at the discarded conversation', async () => {
    const { view, onDiscardConversation } = mountFromWelcomeScreen(false);
    await act(async () => {
      view.result.current.enter();
    });
    await waitFor(() => expect(view.result.current.state.status).toBe(VOICE_SESSION_STATUS.error));
    expect(view.result.current.state.error).toBe(LIVE_SESSION_MESSAGE.microphoneDenied);
    expect(onDiscardConversation).toHaveBeenCalledWith('conv-new');
    expect(view.result.current.state.status).not.toBe(VOICE_SESSION_STATUS.exited);
  });

  it('keeps the error on screen after the route returns to the root', async () => {
    const { view, onDiscardConversation } = mountFromWelcomeScreen(true);
    await act(async () => {
      view.result.current.enter();
    });
    await waitFor(() => expect(view.result.current.state.status).toBe(VOICE_SESSION_STATUS.error));
    expect(view.result.current.state.error).toBe(LIVE_SESSION_MESSAGE.microphoneDenied);
    expect(onDiscardConversation).toHaveBeenCalledTimes(1);
    await act(async () => {
      view.rerender({ conversationId: null });
    });
    expect(view.result.current.state.status).toBe(VOICE_SESSION_STATUS.error);
  });
});
