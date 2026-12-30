class FakeChannel {
  readyState = 'open';
  readonly sent: Record<string, unknown>[] = [];
  private listeners: Array<(event: { data: string }) => void> = [];

  addEventListener(type: string, listener: (event: { data: string }) => void) {
    if (type === 'message') this.listeners.push(listener);
  }

  removeEventListener() {}

  send(payload: string) {
    this.sent.push(JSON.parse(payload) as Record<string, unknown>);
  }

  close() {
    this.readyState = 'closed';
  }

  receive(event: Record<string, unknown>) {
    for (const listener of this.listeners) listener({ data: JSON.stringify(event) });
  }
}

class FakePeer {
  connectionState = 'new';
  iceGatheringState = 'complete';
  localDescription: { sdp: string } | null = { sdp: 'offer-sdp' };
  remote: { type: string; sdp: string } | null = null;
  closed = false;
  readonly channel = new FakeChannel();
  readonly added: unknown[] = [];
  private listeners = new Map<string, Array<() => void>>();

  createDataChannel() {
    return this.channel;
  }

  addTrack(track: unknown) {
    this.added.push(track);
    return {};
  }

  addEventListener(type: string, listener: () => void) {
    const existing = this.listeners.get(type) ?? [];
    this.listeners.set(type, [...existing, listener]);
  }

  removeEventListener() {}

  emit(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }

  async createOffer() {
    return { type: 'offer', sdp: 'offer-sdp' };
  }

  async setLocalDescription() {}

  async setRemoteDescription(description: { type: string; sdp: string }) {
    this.remote = description;
  }

  close() {
    this.closed = true;
  }
}

const mockState = {
  peer: new FakePeer(),
  tracks: [] as Array<{ stop: jest.Mock; enabled: boolean; kind: string }>,
  getUserMedia: jest.fn(),
};

jest.mock('react-native-webrtc', () => ({
  RTCPeerConnection: jest.fn().mockImplementation(() => mockState.peer),
  RTCSessionDescription: jest
    .fn()
    .mockImplementation((description: unknown) => description as object),
  MediaStream: jest.fn(),
  mediaDevices: { getUserMedia: (...args: unknown[]) => mockState.getUserMedia(...args) },
}));

jest.mock('@/src/features/voice/services/liveVoiceAuthority', () => ({
  LIVE_VOICE_SESSION_PATH: '/api/voice/live/sessions',
  captureLiveVoiceAuthority: jest.fn(),
}));

const mockApiFetch = jest.fn();
function voiceAuthority() {
  const controller = new AbortController();
  return {
    signal: controller.signal,
    isCurrent: () => !controller.signal.aborted,
    isIdentityCurrent: () => true,
    assertCurrent: () => {
      if (controller.signal.aborted) throw new Error('retired');
    },
    retire: () => controller.abort(),
    fetch: (path: string, init?: RequestInit) => mockApiFetch(path, init),
    closeCreated: async (id: string, body: Record<string, unknown>) => {
      const response = await mockApiFetch(
        `/api/voice/live/sessions/${encodeURIComponent(id)}/close`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) throw new Error('close failed');
    },
  };
}

jest.mock('react-native', () => ({ NativeModules: { WebRTCModule: {} } }));
const mockRecognizer = { guaranteed: true };
jest.mock('@/src/features/voice/services/voiceInput', () => ({
  onDeviceRecognizerGuaranteed: () => mockRecognizer.guaranteed,
}));

const mockEnsureCloudSendConsent = jest.fn();
jest.mock('@/services/llmGate', () => {
  class CloudProviderConsentRequiredError extends Error {
    readonly code = 'cloud_provider_consent_required' as const;
  }
  return {
    CloudProviderConsentRequiredError,
    ensureCloudSendConsent: (...args: unknown[]) => mockEnsureCloudSendConsent(...args),
  };
});

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.2.0' } },
}));

import {
  LIVE_VOICE_SESSION_PATH,
  LiveVoiceSession,
  LiveVoiceSessionError,
  extendLiveVoiceSession,
  settleLiveVoiceSession,
  type LiveTranscriptTurn,
  type LiveVoiceSessionCallbacks,
} from '@/src/features/voice/services/liveVoiceSession';
import {
  LIVE_VOICE_LOCAL_MODE_REASON,
  LIVE_VOICE_MESSAGE,
  LIVE_VOICE_SIGNIN_REASON,
  VOICE_NEEDS_CLOUD_MESSAGE,
  liveVoiceModeUnavailableReason,
  liveVoiceUnavailableReason,
} from '@/src/features/voice/services/liveVoiceAvailability';

const SETTLEMENT = { ceilingSeconds: 600 };

function callbacks(): LiveVoiceSessionCallbacks & { turns: LiveTranscriptTurn[] } {
  const turns: LiveTranscriptTurn[] = [];
  return {
    turns,
    onStarted: jest.fn(),
    onAssistantSpeaking: jest.fn(),
    onBackendBusy: jest.fn(),
    onTranscript: jest.fn((turn: LiveTranscriptTurn) => turns.push(turn)),
    onInterrupted: jest.fn(),
    onUsage: jest.fn(),
    onClosed: jest.fn(),
    onError: jest.fn(),
  };
}

function createdResponse() {
  return {
    ok: true,
    json: async () => ({ sessionId: 'live_1', sdp: 'answer-sdp', settlement: SETTLEMENT }),
  };
}

async function startSession(cb = callbacks()) {
  const session = await LiveVoiceSession.start({
    authority: voiceAuthority(),
    voice: null,
    conversationId: 'conv_1',
    language: null,
    callbacks: cb,
  });
  return { session, cb };
}

describe('LiveVoiceSession', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockState.peer = new FakePeer();
    mockState.tracks = [{ stop: jest.fn(), enabled: true, kind: 'audio' }];
    mockState.getUserMedia = jest.fn(async () => ({
      getTracks: () => mockState.tracks,
      getAudioTracks: () => mockState.tracks,
    }));
    mockApiFetch.mockReset();
    mockApiFetch.mockResolvedValue(createdResponse());
    mockEnsureCloudSendConsent.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('stops a microphone granted after cancellation without creating a session', async () => {
    const authority = voiceAuthority();
    let grant!: (stream: unknown) => void;
    mockState.getUserMedia.mockReturnValueOnce(
      new Promise((resolve) => {
        grant = resolve;
      }),
    );
    const starting = LiveVoiceSession.start({
      authority,
      voice: null,
      conversationId: 'conv_1',
      language: null,
      callbacks: callbacks(),
    });
    await Promise.resolve();
    authority.retire();
    grant({ getTracks: () => mockState.tracks, getAudioTracks: () => mockState.tracks });
    await expect(starting).rejects.toThrow('retired');
    expect(mockState.tracks[0]!.stop).toHaveBeenCalled();
    expect(mockApiFetch).not.toHaveBeenCalled();
  });

  it('keeps the close acknowledgement window after retiring normal control', async () => {
    const authority = voiceAuthority();
    const cb = callbacks();
    const session = await LiveVoiceSession.start({
      authority,
      voice: null,
      conversationId: 'conv_1',
      language: null,
      callbacks: cb,
    });
    mockState.peer.channel.receive({ type: 'session.started' });
    mockState.peer.channel.receive({ type: 'session.input_transcript.delta', delta: 'final ' });
    const closing = session.close();
    authority.retire();
    expect(mockState.peer.closed).toBe(false);
    mockState.peer.channel.receive({ type: 'session.input_transcript.delta', delta: 'words' });
    mockState.peer.channel.receive({ type: 'session.closed', usage: { seconds: 21 } });
    await expect(closing).resolves.toEqual({ reason: 'close_requested', seconds: 21 });
    expect(cb.turns[cb.turns.length - 1]).toMatchObject({ text: 'final words', final: true });
  });

  it('closes the exact known session if applying its answer fails', async () => {
    jest
      .spyOn(mockState.peer, 'setRemoteDescription')
      .mockRejectedValueOnce(new Error('answer failed'));
    await expect(startSession()).rejects.toMatchObject({ code: 'connection_failed' });
    expect(mockApiFetch.mock.calls[1]?.[0]).toBe('/api/voice/live/sessions/live_1/close');
    expect(mockState.tracks[0]!.stop).toHaveBeenCalled();
  });

  it('opens no microphone and sends nothing when Cloud provider consent is declined', async () => {
    const { CloudProviderConsentRequiredError } = jest.requireMock('@/services/llmGate') as {
      CloudProviderConsentRequiredError: new (message: string) => Error;
    };
    mockEnsureCloudSendConsent.mockRejectedValueOnce(
      new CloudProviderConsentRequiredError('Allow first.'),
    );

    const error = await startSession().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(LiveVoiceSessionError);
    expect(error).toMatchObject({ code: 'cloud_provider_consent_required' });
    expect(mockState.getUserMedia).not.toHaveBeenCalled();
    expect(mockApiFetch).not.toHaveBeenCalled();
  });

  it('posts the offer to the app server and applies the answer', async () => {
    const { cb } = await startSession();

    const [path, init] = mockApiFetch.mock.calls[0] as [string, { method: string; body: string }];
    expect(path).toBe(LIVE_VOICE_SESSION_PATH);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toMatchObject({ sdp: 'offer-sdp', conversationId: 'conv_1' });
    expect(mockState.peer.remote).toEqual({ type: 'answer', sdp: 'answer-sdp' });
    expect(mockState.peer.added).toHaveLength(1);

    mockState.peer.channel.receive({ type: 'session.started', session: { id: 'live_1' } });
    expect(cb.onStarted).toHaveBeenCalled();
  });

  it('builds a user turn and an assistant turn from transcript deltas', async () => {
    const { cb } = await startSession();

    mockState.peer.channel.receive({ type: 'session.input_transcript.delta', delta: 'book a ' });
    mockState.peer.channel.receive({ type: 'session.input_transcript.delta', delta: 'table' });
    expect(cb.turns.at(-1)).toMatchObject({ role: 'user', text: 'book a table', final: false });

    mockState.peer.channel.receive({ type: 'session.output_transcript.delta', delta: 'On it' });
    expect(cb.onAssistantSpeaking).toHaveBeenCalledWith(true);

    jest.advanceTimersByTime(2_000);
    const finals = cb.turns.filter((turn) => turn.final);
    expect(finals.map((turn) => turn.role)).toEqual(['user', 'assistant']);
    expect(finals.at(-1)?.text).toBe('On it');
    expect(cb.onAssistantSpeaking).toHaveBeenLastCalledWith(false);
  });

  it('reports an interruption when the user speaks over the assistant', async () => {
    const { cb } = await startSession();

    mockState.peer.channel.receive({
      type: 'session.output_transcript.delta',
      delta: 'Here is a long',
    });
    expect(cb.onAssistantSpeaking).toHaveBeenLastCalledWith(true);

    mockState.peer.channel.receive({ type: 'session.input_transcript.delta', delta: 'stop' });

    expect(cb.onInterrupted).toHaveBeenCalledTimes(1);
    expect(cb.onAssistantSpeaking).toHaveBeenLastCalledWith(false);
    expect(cb.turns).toContainEqual(
      expect.objectContaining({ role: 'assistant', text: 'Here is a long', final: true }),
    );
  });

  it('tracks the delegated backend as tool activity', async () => {
    const { cb } = await startSession();

    mockState.peer.channel.receive({
      type: 'session.delegation.created',
      delegation: { id: 'del_1' },
    });
    expect(cb.onBackendBusy).toHaveBeenLastCalledWith(true);

    mockState.peer.channel.receive({
      type: 'response.event',
      delegation_id: 'del_1',
      event: { type: 'response.completed' },
    });
    expect(cb.onBackendBusy).toHaveBeenLastCalledWith(false);
  });

  it('totals the delegated backend usage once per response for the close', async () => {
    const { session } = await startSession();
    mockState.peer.channel.receive({ type: 'session.started' });
    const completed = {
      type: 'response.event',
      delegation_id: 'del_1',
      event: {
        type: 'response.completed',
        response: {
          id: 'resp_1',
          usage: {
            input_tokens: 900,
            output_tokens: 120,
            input_tokens_details: { cached_tokens: 300 },
          },
        },
      },
    };
    mockState.peer.channel.receive(completed);
    mockState.peer.channel.receive(completed);
    mockState.peer.channel.receive({
      type: 'response.event',
      delegation_id: 'del_1',
      event: { type: 'response.output_item.done', item: { id: 'ws_1', type: 'web_search_call' } },
    });

    expect(session.backendUsage).toEqual({
      inputTokens: 900,
      outputTokens: 120,
      cachedTokens: 300,
      webSearchCalls: 1,
    });
  });

  it('reports a provider error during the call without ending it', async () => {
    const cb = { ...callbacks(), onProviderError: jest.fn() };
    await startSession(cb);
    mockState.peer.channel.receive({ type: 'session.started' });

    mockState.peer.channel.receive({
      type: 'error',
      error: { type: 'invalid_request_error', code: 'moderation_blocked', message: 'Blocked.' },
    });

    expect(cb.onProviderError).toHaveBeenCalledTimes(1);
    expect(cb.onError).not.toHaveBeenCalled();
  });

  it('reports standby and asks the host to end a call that stays quiet past its idle limit', async () => {
    mockApiFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        sessionId: 'live_1',
        sdp: 'answer-sdp',
        settlement: SETTLEMENT,
        settings: { idleEndSeconds: 60 },
      }),
    });
    const cb = { ...callbacks(), onStandby: jest.fn(), onIdleEnded: jest.fn() };
    await startSession(cb);
    mockState.peer.channel.receive({ type: 'session.started' });

    mockState.peer.channel.receive({ type: 'session.paused' });
    expect(cb.onStandby).toHaveBeenLastCalledWith(true);
    jest.advanceTimersByTime(30_000);
    mockState.peer.channel.receive({ type: 'session.resumed' });
    expect(cb.onStandby).toHaveBeenLastCalledWith(false);
    jest.advanceTimersByTime(60_000);
    expect(cb.onIdleEnded).not.toHaveBeenCalled();

    mockState.peer.channel.receive({ type: 'session.paused' });
    jest.advanceTimersByTime(59_000);
    expect(cb.onIdleEnded).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1_000);
    expect(cb.onIdleEnded).toHaveBeenCalledTimes(1);
  });

  it('stops a running task with an instruction, never the undefined delegation cancel', async () => {
    const { session } = await startSession();
    mockState.peer.channel.receive({ type: 'session.started' });
    mockState.peer.channel.receive({
      type: 'session.delegation.created',
      delegation: { id: 'del_1' },
    });

    session.cancelBackendWork();

    const types = mockState.peer.channel.sent.map((event) => event['type']);
    expect(types).not.toContain('session.delegation.cancel');
    expect(mockState.peer.channel.sent.at(-1)).toMatchObject({
      type: 'session.instructions.append',
      delegation_id: null,
    });
  });

  it('names the running tool, flags a slow one and reports what it returned', async () => {
    mockApiFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        sessionId: 'live_1',
        sdp: 'answer-sdp',
        settlement: SETTLEMENT,
        tools: [
          {
            id: 'calendar',
            label: 'Checking your calendar',
            timeoutMs: 5_000,
            requiresApproval: false,
          },
        ],
      }),
    });
    const cb = { ...callbacks(), onToolActivity: jest.fn(), onToolResult: jest.fn() };
    await startSession(cb);
    mockState.peer.channel.receive({ type: 'session.started' });

    mockState.peer.channel.receive({
      type: 'session.delegation.created',
      delegation: { id: 'del_1', tool: 'calendar' },
    });
    expect(cb.onToolActivity).toHaveBeenLastCalledWith([
      expect.objectContaining({
        delegationId: 'del_1',
        label: 'Checking your calendar',
        state: 'running',
      }),
    ]);

    jest.advanceTimersByTime(5_000);
    expect(cb.onToolActivity).toHaveBeenLastCalledWith([
      expect.objectContaining({ delegationId: 'del_1', state: 'timed_out' }),
    ]);

    mockApiFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        status: 'completed',
        output: 'Two meetings today',
        isError: false,
        files: [{ name: 'agenda.docx', uri: '/api/files/gf_agenda' }],
      }),
    });
    mockState.peer.channel.receive({
      type: 'response.event',
      delegation_id: 'del_1',
      event: {
        type: 'response.output_item.done',
        item: { type: 'function_call', call_id: 'call_1', name: 'calendar', arguments: '{}' },
      },
    });
    await jest.runOnlyPendingTimersAsync();

    expect(mockApiFetch).toHaveBeenLastCalledWith(
      '/api/voice/live/sessions/live_1/tools',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(cb.onToolResult).toHaveBeenCalledWith({
      callId: 'call_1',
      label: 'Checking your calendar',
      output: 'Two meetings today',
      isError: false,
      files: [{ name: 'agenda.docx', uri: '/api/files/gf_agenda' }],
    });

    mockState.peer.channel.receive({
      type: 'response.event',
      delegation_id: 'del_1',
      event: { type: 'response.completed' },
    });
    expect(cb.onToolActivity).toHaveBeenLastCalledWith([]);
  });

  it('mutes the microphone track and tells the session', async () => {
    const { session } = await startSession();
    session.setMuted(true);
    expect(mockState.tracks[0]?.enabled).toBe(false);
    expect(mockState.peer.channel.sent).toEqual([]);
    mockState.peer.channel.receive({ type: 'session.started' });

    session.setMuted(true);
    expect(mockState.tracks[0]?.enabled).toBe(false);
    expect(mockState.peer.channel.sent.at(-1)).toMatchObject({ type: 'session.input_audio.mute' });

    session.setMuted(false);
    expect(mockState.tracks[0]?.enabled).toBe(true);
    expect(mockState.peer.channel.sent.at(-1)).toMatchObject({
      type: 'session.input_audio.unmute',
    });
  });

  it('replays a mute chosen while the session was still connecting', async () => {
    const { session } = await startSession();
    session.setMuted(true);
    expect(mockState.peer.channel.sent).toEqual([]);

    mockState.peer.channel.receive({ type: 'session.started' });

    expect(mockState.peer.channel.sent.at(-1)).toMatchObject({ type: 'session.input_audio.mute' });
  });

  it('asks the server for the chosen speaking pace, and leaves it out when none is chosen', async () => {
    await LiveVoiceSession.start({
      authority: voiceAuthority(),
      voice: null,
      conversationId: 'conv_1',
      language: null,
      pace: 1.25,
      callbacks: callbacks(),
    });
    const [, paced] = mockApiFetch.mock.calls[0] as [string, { body: string }];
    expect(JSON.parse(paced.body)).toMatchObject({ pace: 1.25, surface: 'mobile' });

    mockApiFetch.mockClear();
    await LiveVoiceSession.start({
      authority: voiceAuthority(),
      voice: null,
      conversationId: 'conv_1',
      language: null,
      callbacks: callbacks(),
    });
    const [, unpaced] = mockApiFetch.mock.calls[0] as [string, { body: string }];
    expect(JSON.parse(unpaced.body)).not.toHaveProperty('pace');
  });

  it('mutes the microphone before it reaches the peer when muted while acquiring', async () => {
    let enabledWhenAdded: boolean | null = null;
    mockState.peer.addTrack = (track: unknown) => {
      enabledWhenAdded = (track as { enabled: boolean }).enabled;
      return {};
    };
    await LiveVoiceSession.start({
      authority: voiceAuthority(),
      voice: null,
      conversationId: 'conv_1',
      language: null,
      isMuted: () => true,
      callbacks: callbacks(),
    });

    expect(enabledWhenAdded).toBe(false);
    expect(mockState.tracks[0]?.enabled).toBe(false);
    mockState.peer.channel.receive({ type: 'session.started' });
    expect(mockState.peer.channel.sent.at(-1)).toMatchObject({ type: 'session.input_audio.mute' });
  });

  it('applies a mute chosen while the session was being built', async () => {
    let muted = false;
    mockApiFetch.mockImplementationOnce(async () => {
      muted = true;
      return createdResponse();
    });
    await LiveVoiceSession.start({
      authority: voiceAuthority(),
      voice: null,
      conversationId: 'conv_1',
      language: null,
      isMuted: () => muted,
      callbacks: callbacks(),
    });

    expect(mockState.tracks[0]?.enabled).toBe(false);
    mockState.peer.channel.receive({ type: 'session.started' });
    expect(mockState.peer.channel.sent.at(-1)).toMatchObject({ type: 'session.input_audio.mute' });
  });

  it('restores the microphone when the mute was lifted while the session was being built', async () => {
    let muted = true;
    mockApiFetch.mockImplementationOnce(async () => {
      muted = false;
      return createdResponse();
    });
    await LiveVoiceSession.start({
      authority: voiceAuthority(),
      voice: null,
      conversationId: 'conv_1',
      language: null,
      isMuted: () => muted,
      callbacks: callbacks(),
    });

    expect(mockState.tracks[0]?.enabled).toBe(true);
    mockState.peer.channel.receive({ type: 'session.started' });
    expect(mockState.peer.channel.sent.at(-1)).toMatchObject({
      type: 'session.input_audio.unmute',
    });
  });

  it('closes on the session.closed acknowledgement and stops the microphone', async () => {
    const { session, cb } = await startSession();

    mockState.peer.channel.receive({ type: 'session.usage.updated', usage: { seconds: 42 } });
    expect(cb.onUsage).toHaveBeenCalledWith(42);

    const closing = session.close();
    expect(mockState.peer.channel.sent.at(-1)).toMatchObject({ type: 'session.close' });
    mockState.peer.channel.receive({
      type: 'session.closed',
      reason: 'close_requested',
      usage: { seconds: 44 },
    });

    await expect(closing).resolves.toEqual({ reason: 'close_requested', seconds: 44 });
    expect(mockState.tracks[0]?.stop).toHaveBeenCalled();
    expect(mockState.peer.closed).toBe(true);
  });

  it('reports a remote close that the client did not ask for', async () => {
    const { cb } = await startSession();

    mockState.peer.channel.receive({ type: 'session.closed', reason: 'expired' });

    expect(cb.onClosed).toHaveBeenCalledWith({ reason: 'expired', seconds: null });
    expect(mockState.peer.closed).toBe(true);
  });

  it('fails the session when the connection drops after the grace period', async () => {
    const { cb } = await startSession();
    mockState.peer.channel.receive({ type: 'session.started' });

    mockState.peer.connectionState = 'disconnected';
    mockState.peer.emit('connectionstatechange');
    jest.advanceTimersByTime(6_000);

    expect(cb.onError).toHaveBeenCalledWith(LIVE_VOICE_MESSAGE.connectionDropped);
  });

  it('surfaces the server error message when the session is refused', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 402,
      json: async () => ({ error: { message: 'Out of credits.', code: 'insufficient_quota' } }),
    });

    await expect(startSession()).rejects.toMatchObject({
      message: 'Out of credits.',
      code: 'insufficient_quota',
    });
    expect(mockState.peer.closed).toBe(true);
    expect(mockState.tracks[0]?.stop).toHaveBeenCalled();
  });

  it('words a Free program refusal itself and never repeats the server sentence that sells an upgrade', async () => {
    const resetsAt = new Date(Date.now() + 3 * 3_600_000).toISOString();
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({
        error: {
          message:
            "Free cloud usage has reached today's shared limit and is paused until Dec 14, 2026, 00:00 UTC. Upgrade to keep going.",
          code: 'free_trial_token_budget_reached',
          free_reason: 'public_budget_exhausted',
          resets_at: resetsAt,
        },
      }),
    });

    const refused = await startSession().catch((error: unknown) => error);

    expect(refused).toMatchObject({ code: 'free_trial_token_budget_reached' });
    const message = (refused as Error).message;
    expect(message).toMatch(/^Free Cloud usage is used up for everyone for now/);
    expect(message).toMatch(/Try again in about 3 hours\./);
    expect(message).not.toMatch(/upgrade/i);
  });

  it('drops the purchase from a plan limit the server words with an upgrade', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({
        error: {
          message: "You've used this month's voice allowance. Wait for next month or upgrade.",
          code: 'voice_minutes_monthly_limit_reached',
        },
      }),
    });

    const refused = await startSession().catch((error: unknown) => error);

    expect(refused).toMatchObject({ code: 'voice_minutes_monthly_limit_reached' });
    expect((refused as Error).message).toMatch(
      /You['’]ve used this month['’]s voice allowance\. Wait for next month or upgrade\./,
    );
    expect((refused as Error).message).not.toMatch(/upgrade/i);
  });

  it('refuses to start when the native WebRTC module is missing', async () => {
    const nativeModules = jest.requireMock('react-native').NativeModules as Record<string, unknown>;
    const saved = nativeModules['WebRTCModule'];
    delete nativeModules['WebRTCModule'];
    try {
      expect(liveVoiceUnavailableReason()).toBe(LIVE_VOICE_MESSAGE.unsupported);
      await expect(startSession()).rejects.toBeInstanceOf(LiveVoiceSessionError);
    } finally {
      nativeModules['WebRTCModule'] = saved;
    }
  });

  it('names an insecure server instead of failing voice with a generic connection error', () => {
    expect(liveVoiceUnavailableReason('http://localhost:3000')).toBe(
      LIVE_VOICE_MESSAGE.insecureServer,
    );
    expect(liveVoiceUnavailableReason('not a url')).toBe(LIVE_VOICE_MESSAGE.insecureServer);
    expect(liveVoiceUnavailableReason('https://agiworkforce.com')).toBeNull();
  });

  it('keeps Local Mode and a signed-out session on the turn-based path', () => {
    expect(liveVoiceModeUnavailableReason({ executionMode: 'local', signedIn: true })).toBe(
      LIVE_VOICE_LOCAL_MODE_REASON,
    );
    expect(liveVoiceModeUnavailableReason({ executionMode: 'cloud', signedIn: false })).toBe(
      LIVE_VOICE_SIGNIN_REASON,
    );
    expect(liveVoiceModeUnavailableReason({ executionMode: 'cloud', signedIn: true })).toBeNull();
  });

  describe('on a device with no on-device recognizer to fall back to', () => {
    beforeEach(() => {
      mockRecognizer.guaranteed = false;
    });
    afterEach(() => {
      mockRecognizer.guaranteed = true;
    });

    it('says what would make voice work instead of promising turn-based voice', () => {
      expect(liveVoiceModeUnavailableReason({ executionMode: 'local', signedIn: true })).toBe(
        VOICE_NEEDS_CLOUD_MESSAGE.localMode,
      );
      expect(liveVoiceModeUnavailableReason({ executionMode: 'cloud', signedIn: false })).toBe(
        VOICE_NEEDS_CLOUD_MESSAGE.signIn,
      );
      expect(liveVoiceUnavailableReason('http://localhost:3000')).toBe(
        VOICE_NEEDS_CLOUD_MESSAGE.insecureServer,
      );
      for (const message of Object.values(VOICE_NEEDS_CLOUD_MESSAGE)) {
        expect(message).not.toMatch(/turn based/);
      }
    });
  });

  it('reports the billed seconds to the close route', async () => {
    mockApiFetch.mockReset();
    mockApiFetch.mockResolvedValue({ ok: true, json: async () => ({}) });

    await settleLiveVoiceSession(voiceAuthority(), 'live_1', {
      reason: 'close_requested',
      seconds: 31,
    });

    const [path, init] = mockApiFetch.mock.calls[0] as [string, { body: string }];
    expect(path).toBe(`${LIVE_VOICE_SESSION_PATH}/live_1/close`);
    expect(JSON.parse(init.body)).toEqual({
      seconds: 31,
      reason: 'close_requested',
    });
  });

  it('sends the delegated backend usage with the close when the session collected any', async () => {
    mockApiFetch.mockReset();
    mockApiFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
    const backend = { inputTokens: 900, outputTokens: 120, cachedTokens: 300, webSearchCalls: 1 };

    await settleLiveVoiceSession(
      voiceAuthority(),
      'live_1',
      { reason: 'close_requested', seconds: 31 },
      backend,
    );

    const [, init] = mockApiFetch.mock.calls[0] as [string, { body: string }];
    expect(JSON.parse(init.body)).toMatchObject({ backend });
  });

  it('reserves the next block of a running session and reads the ceiling it covers', async () => {
    mockApiFetch.mockReset();
    mockApiFetch.mockResolvedValue({ ok: true, json: async () => ({ ceilingSeconds: 120 }) });

    await expect(extendLiveVoiceSession(voiceAuthority(), 'live_1', 2)).resolves.toEqual({
      ok: true,
      ceilingSeconds: 120,
    });
    const [path, init] = mockApiFetch.mock.calls[0] as [string, { body: string }];
    expect(path).toBe(`${LIVE_VOICE_SESSION_PATH}/live_1/extend`);
    expect(JSON.parse(init.body)).toEqual({ block: 2 });
  });

  it('carries the server sentence when the shared budget refuses the next block', async () => {
    mockApiFetch.mockReset();
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({
        error: {
          code: 'rolling_five_hour_limit_reached',
          message: 'Your rolling 5-hour usage limit is reached.',
        },
      }),
    });

    await expect(extendLiveVoiceSession(voiceAuthority(), 'live_1', 3)).resolves.toEqual({
      ok: false,
      retry: false,
      message: 'Your rolling 5-hour usage limit is reached.',
    });
  });
});
