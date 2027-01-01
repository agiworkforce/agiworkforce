// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createRequestAuthority } from '@/lib/identity/request-authority';

function voiceAuthority(isCurrent = () => true) {
  return createRequestAuthority({
    userId: 'voice-user',
    sessionId: 'voice-login',
    isCurrent,
    getToken: async () => 'voice-token',
  });
}

import {
  KEEPALIVE_INTERVAL_MS,
  KEEPALIVE_TIMEOUT_MS,
  LIVE_SESSION_MESSAGE,
  SPOKEN_PROGRESS_DELAY_MS,
  SPOKEN_PROGRESS_MIN_INTERVAL_MS,
  LiveVoiceSession,
  LiveVoiceSessionError,
  isUsageLimitError,
  readLiveSessionError,
  type LiveTranscriptTurn,
  type LiveVoiceSessionCallbacks,
} from './live-voice-session';

class FakeChannel extends EventTarget {
  readyState: RTCDataChannelState = 'open';
  readonly sent: Record<string, unknown>[] = [];
  send(payload: string) {
    this.sent.push(JSON.parse(payload) as Record<string, unknown>);
  }
  close() {
    this.readyState = 'closed';
  }
  receive(event: Record<string, unknown>) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(event) }));
  }
}

class FakePeer extends EventTarget {
  connectionState: RTCPeerConnectionState = 'new';
  iceGatheringState: RTCIceGatheringState = 'complete';
  localDescription = { sdp: 'offer-sdp' };
  remote: RTCSessionDescriptionInit | null = null;
  closed = false;
  bytesReceived = 0;
  async getStats() {
    return new Map([
      ['pair', { type: 'candidate-pair', bytesReceived: this.bytesReceived }],
      ['outbound', { type: 'outbound-rtp', bytesSent: 999 }],
    ]);
  }
  readonly channel = new FakeChannel();
  createDataChannel(label: string) {
    expect(label).toBe('oai-events');
    return this.channel as unknown as RTCDataChannel;
  }
  addTrack(_track: MediaStreamTrack) {
    return {} as RTCRtpSender;
  }
  async createOffer() {
    return { type: 'offer', sdp: 'offer-sdp' } as RTCSessionDescriptionInit;
  }
  async setLocalDescription() {}
  async setRemoteDescription(description: RTCSessionDescriptionInit) {
    this.remote = description;
  }
  close() {
    this.closed = true;
  }
}

function fakeTrack(): MediaStreamTrack {
  return {
    stop: vi.fn(),
    enabled: true,
    label: 'Studio mic',
    kind: 'audio',
  } as unknown as MediaStreamTrack;
}

function callbacks(): LiveVoiceSessionCallbacks & { turns: LiveTranscriptTurn[] } {
  const turns: LiveTranscriptTurn[] = [];
  return {
    turns,
    onStarted: vi.fn(),
    onSpeaking: vi.fn(),
    onBackendBusy: vi.fn(),
    onToolActivity: vi.fn(),
    onUnverifiedClaim: vi.fn(),
    onTranscript: vi.fn((turn: LiveTranscriptTurn) => turns.push(turn)),
    onUsage: vi.fn(),
    onClosed: vi.fn(),
    onError: vi.fn(),
    onConnectionLost: vi.fn(),
  };
}

describe('LiveVoiceSession', () => {
  let peer: FakePeer;
  let tracks: MediaStreamTrack[];
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    peer = new FakePeer();
    tracks = [fakeTrack()];
    fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            sessionId: 'live_1',
            sdp: 'answer-sdp',
            settlement: { ceilingSeconds: 600 },
            tools: [
              {
                id: 'web_search',
                label: 'Searching the web',
                timeoutMs: 20_000,
                requiresApproval: false,
              },
            ],
          }),
          { status: 201 },
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal(
      'RTCPeerConnection',
      class {
        constructor() {
          return peer;
        }
      },
    );
    vi.stubGlobal(
      'MediaStream',
      class {
        addTrack() {}
        getAudioTracks() {
          return [];
        }
        getTracks() {
          return [];
        }
      },
    );
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => ({
          getTracks: () => tracks,
          getAudioTracks: () => tracks,
        })),
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function startSession(cb = callbacks(), reasoning?: 'instant' | 'thinking') {
    const session = await LiveVoiceSession.start({
      authority: voiceAuthority(),
      voice: 'marin',
      conversationId: null,
      ...(reasoning ? { reasoning } : {}),
      callbacks: cb,
    });
    return { session, cb };
  }

  it('finalizes the original buffered transcript before reporting terminal failure', async () => {
    const cb = callbacks();
    const order: string[] = [];
    cb.onTranscript = vi.fn((turn) => {
      if (turn.final) order.push('final');
    });
    cb.onError = vi.fn(() => order.push('error'));
    await startSession(cb);
    peer.channel.receive({ type: 'session.input_transcript.delta', delta: 'buffered' });
    peer.connectionState = 'failed';
    peer.dispatchEvent(new Event('connectionstatechange'));
    expect(order).toEqual(['final', 'error']);
  });

  it('keeps only the original close acknowledgement and final transcript window after control retirement', async () => {
    const authority = voiceAuthority();
    const cb = callbacks();
    const session = await LiveVoiceSession.start({
      authority,
      voice: 'marin',
      conversationId: 'original',
      callbacks: cb,
    });
    peer.channel.receive({ type: 'session.started' });
    peer.channel.receive({ type: 'session.input_transcript.delta', delta: 'before ' });
    const closing = session.close();
    authority.retire();
    expect(peer.closed).toBe(false);
    peer.channel.receive({ type: 'session.delegation.created', delegation: { id: 'forbidden' } });
    peer.channel.receive({ type: 'session.input_transcript.delta', delta: 'stop' });
    peer.channel.receive({ type: 'session.usage.updated', usage: { seconds: 19 } });
    peer.channel.receive({
      type: 'session.closed',
      reason: 'close_requested',
      usage: { seconds: 20 },
    });
    await expect(closing).resolves.toEqual({ reason: 'close_requested', seconds: 20 });
    expect(cb.turns.at(-1)).toMatchObject({ text: 'before stop', final: true });
    expect(peer.closed).toBe(true);
  });

  it('stops microphone tracks granted after the owning attempt retires', async () => {
    const authority = voiceAuthority();
    let grant!: (stream: MediaStream) => void;
    vi.mocked(navigator.mediaDevices.getUserMedia).mockReturnValueOnce(
      new Promise<MediaStream>((resolve) => {
        grant = resolve;
      }),
    );
    const starting = LiveVoiceSession.start({
      authority,
      voice: 'marin',
      conversationId: 'original',
      callbacks: callbacks(),
    });
    await Promise.resolve();
    await Promise.resolve();
    authority.retire();
    grant({ getTracks: () => tracks, getAudioTracks: () => tracks } as unknown as MediaStream);
    await expect(starting).rejects.toMatchObject({ name: 'AbortError' });
    expect(tracks[0]!.stop).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('releases acquired microphone tracks when peer construction fails', async () => {
    vi.stubGlobal(
      'RTCPeerConnection',
      class {
        constructor() {
          throw new Error('peer unavailable');
        }
      },
    );
    await expect(startSession()).rejects.toMatchObject({ code: 'connection_failed' });
    expect(tracks[0]!.stop).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('closes a known created session with a bearer when answer setup fails', async () => {
    vi.spyOn(peer, 'setRemoteDescription').mockRejectedValueOnce(new Error('answer failed'));
    await expect(startSession()).rejects.toMatchObject({ code: 'connection_failed' });
    const [path, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(path).toBe('/api/voice/live/sessions/live_1/close');
    expect(init.credentials).toBe('omit');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer voice-token');
    expect(tracks[0]!.stop).toHaveBeenCalled();
  });

  it('settles with a current token after the token used at start has expired', async () => {
    let issued = 0;
    const authority = createRequestAuthority({
      userId: 'voice-user',
      sessionId: 'voice-login',
      isCurrent: () => true,
      getToken: async () => `token-${++issued}`,
    });
    const session = await LiveVoiceSession.start({
      authority,
      voice: 'marin',
      conversationId: null,
      callbacks: callbacks(),
    });
    const startBearer = new Headers(
      (fetchMock.mock.calls[0] as [string, RequestInit])[1].headers,
    ).get('Authorization');
    authority.retire();

    await session.settle({ reason: 'close_requested', seconds: 30 });

    const [path, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(path).toBe('/api/voice/live/sessions/live_1/close');
    const closeBearer = new Headers(init.headers).get('Authorization');
    expect(closeBearer).not.toBe(startBearer);
    expect(closeBearer).toBe(`Bearer token-${issued}`);
  });

  it('asks the server for the reasoning level the user chose', async () => {
    await startSession(callbacks(), 'thinking');

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({ reasoning: 'thinking' });
  });

  it('posts the offer to the app server, applies the answer and reports session.started', async () => {
    const { session, cb } = await startSession();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/voice/live/sessions');
    expect(JSON.parse(String(init.body))).toEqual({
      sdp: 'offer-sdp',
      voice: 'marin',
      conversationId: null,
      language: null,
      surface: 'web',
    });
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer voice-token');
    expect(init.credentials).toBe('omit');
    expect(peer.remote).toEqual({ type: 'answer', sdp: 'answer-sdp' });
    expect(session.sessionId).toBe('live_1');
    expect(cb.onStarted).not.toHaveBeenCalled();
    expect(peer.channel.sent).toEqual([]);

    peer.channel.receive({ type: 'session.started', event_id: 'e1', session: { id: 'live_1' } });
    expect(cb.onStarted).toHaveBeenCalledTimes(1);
  });

  it('tells the server when memory is off for the chat', async () => {
    await LiveVoiceSession.start({
      authority: voiceAuthority(),
      voice: 'marin',
      conversationId: 'conv-1',
      memoryEnabled: false,
      callbacks: callbacks(),
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({
      conversationId: 'conv-1',
      memoryEnabled: false,
    });
  });

  it('keeps a turn open through brief overlap and finalizes it once the other side has taken over', async () => {
    vi.useFakeTimers();
    try {
      const { cb } = await startSession();
      const input = (delta: string) =>
        peer.channel.receive({
          type: 'session.input_transcript.delta',
          delta,
          start_ms: 0,
          end_ms: 0,
        });
      const output = (delta: string) =>
        peer.channel.receive({
          type: 'session.output_transcript.delta',
          delta,
          start_ms: 0,
          end_ms: 0,
        });

      input('What is the square root');
      output("That's ");
      input(' of one forty four');
      await vi.advanceTimersByTimeAsync(300);
      output('twelve.');
      await vi.advanceTimersByTimeAsync(2_000);

      let finals = cb.turns.filter((turn) => turn.final);
      expect(finals.map((turn) => [turn.role, turn.text])).toEqual([
        ['user', 'What is the square root of one forty four'],
      ]);

      input('Actually stop.');
      await vi.advanceTimersByTimeAsync(2_000);
      finals = cb.turns.filter((turn) => turn.final);
      expect(finals.map((turn) => [turn.role, turn.text])).toEqual([
        ['user', 'What is the square root of one forty four'],
        ['assistant', "That's twelve."],
      ]);
      const last = cb.turns[cb.turns.length - 1]!;
      expect(last).toMatchObject({ role: 'user', text: 'Actually stop.', final: false });
      expect(new Set(cb.turns.map((turn) => turn.turnId)).size).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tracks backend delegation independently of the transcript', async () => {
    const { cb } = await startSession();
    peer.channel.receive({
      type: 'session.delegation.created',
      offset_ms: 10,
      delegation: { id: 'item_1', type: 'delegation', target: 'responses', response_id: 'resp_1' },
    });
    expect(cb.onBackendBusy).toHaveBeenLastCalledWith(true);
    peer.channel.receive({
      type: 'response.event',
      delegation_id: 'item_1',
      event: { type: 'response.output_text.delta', delta: 'partial' },
    });
    expect(cb.onBackendBusy).toHaveBeenLastCalledWith(true);
    peer.channel.receive({
      type: 'response.event',
      delegation_id: 'item_1',
      event: { type: 'response.completed', response: { output: [] } },
    });
    expect(cb.onBackendBusy).toHaveBeenLastCalledWith(false);
    expect(cb.onTranscript).not.toHaveBeenCalled();
  });

  it('finalizes an assistant turn from transcript silence when remote audio is never detected', async () => {
    vi.useFakeTimers();
    try {
      const { cb } = await startSession();
      peer.channel.receive({ type: 'session.started', event_id: 'e1' });
      peer.channel.receive({ type: 'session.output_transcript.delta', delta: 'Four.' });
      peer.channel.receive({ type: 'session.output_transcript.delta', delta: ' Goodbye.' });
      await vi.advanceTimersByTimeAsync(2_000);
      expect(cb.turns.filter((turn) => turn.final)).toEqual([]);

      await vi.advanceTimersByTimeAsync(600);
      const finals = cb.turns.filter((turn) => turn.final);
      expect(finals.map((turn) => [turn.role, turn.text])).toEqual([
        ['assistant', 'Four. Goodbye.'],
      ]);
      expect(cb.onSpeaking).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('holds microphone commands until session.started and only mutes the track locally before it', async () => {
    const { session } = await startSession();
    session.setMuted(true);
    expect(tracks[0]!.enabled).toBe(false);
    expect(peer.channel.sent).toEqual([]);

    peer.channel.receive({ type: 'session.started', event_id: 'e1' });
    session.setMuted(false);
    expect(tracks[0]!.enabled).toBe(true);
    expect(peer.channel.sent.at(-1)).toMatchObject({ type: 'session.input_audio.unmute' });
  });

  it('replays a mute chosen while connecting once the session starts', async () => {
    const { session } = await startSession();
    session.setMuted(true);
    expect(peer.channel.sent).toEqual([]);

    peer.channel.receive({ type: 'session.started', event_id: 'e1' });

    expect(peer.channel.sent).toContainEqual(
      expect.objectContaining({ type: 'session.input_audio.mute' }),
    );
    expect(tracks[0]!.enabled).toBe(false);
  });

  it('disables the microphone before it is added to the peer when muted while acquiring', async () => {
    let enabledWhenAdded: boolean | null = null;
    peer.addTrack = (track: MediaStreamTrack) => {
      enabledWhenAdded = track.enabled;
      return {} as RTCRtpSender;
    };
    await LiveVoiceSession.start({
      authority: voiceAuthority(),
      voice: 'marin',
      conversationId: null,
      isMuted: () => true,
      callbacks: callbacks(),
    });

    expect(enabledWhenAdded).toBe(false);
    peer.channel.receive({ type: 'session.started', event_id: 'e1' });
    expect(peer.channel.sent).toContainEqual(
      expect.objectContaining({ type: 'session.input_audio.mute' }),
    );
  });

  it('applies a mute chosen while the session was being built', async () => {
    const answers = [false, true];
    await LiveVoiceSession.start({
      authority: voiceAuthority(),
      voice: 'marin',
      conversationId: null,
      isMuted: () => answers.shift() ?? true,
      callbacks: callbacks(),
    });

    expect(tracks[0]!.enabled).toBe(false);
    peer.channel.receive({ type: 'session.started', event_id: 'e1' });
    expect(peer.channel.sent).toContainEqual(
      expect.objectContaining({ type: 'session.input_audio.mute' }),
    );
  });

  it('restores the microphone when the mute was lifted while the session was being built', async () => {
    const answers = [true, false];
    await LiveVoiceSession.start({
      authority: voiceAuthority(),
      voice: 'marin',
      conversationId: null,
      isMuted: () => answers.shift() ?? false,
      callbacks: callbacks(),
    });

    expect(tracks[0]!.enabled).toBe(true);
    peer.channel.receive({ type: 'session.started', event_id: 'e1' });
    expect(peer.channel.sent.at(-1)).toMatchObject({ type: 'session.input_audio.unmute' });
  });

  it('reports usage snapshots and finishes the close handshake before tearing down', async () => {
    const { session, cb } = await startSession();
    peer.channel.receive({ type: 'session.started', event_id: 'e1' });
    peer.channel.receive({ type: 'session.usage.updated', usage: { seconds: 12 } });
    expect(cb.onUsage).toHaveBeenCalledWith(12);

    session.setMuted(true);
    expect(tracks[0]!.enabled).toBe(false);
    expect(peer.channel.sent.at(-1)).toMatchObject({ type: 'session.input_audio.mute' });

    const closing = session.close();
    expect(peer.channel.sent.at(-1)).toMatchObject({ type: 'session.close' });
    expect(tracks[0]!.stop).toHaveBeenCalled();
    peer.channel.receive({
      type: 'session.closed',
      reason: 'close_requested',
      usage: { seconds: 30 },
    });
    const closed = await closing;
    expect(closed).toEqual({ reason: 'close_requested', seconds: 30 });
    expect(peer.closed).toBe(true);
    expect(cb.onClosed).not.toHaveBeenCalled();
  });

  it('maps a denied microphone to the permission message and opens no connection', async () => {
    const denied = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(denied);
    await expect(startSession()).rejects.toMatchObject({
      message: LIVE_SESSION_MESSAGE.microphoneDenied,
      code: 'microphone_denied',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['NotReadableError', LIVE_SESSION_MESSAGE.microphoneInUse, 'microphone_in_use'],
    ['AbortError', LIVE_SESSION_MESSAGE.microphoneInUse, 'microphone_in_use'],
    ['NotFoundError', LIVE_SESSION_MESSAGE.microphoneUnavailable, 'microphone_unavailable'],
    ['NotSupportedError', LIVE_SESSION_MESSAGE.connectionFailed, 'microphone_failed'],
  ])('maps a %s microphone failure to its own message and code', async (name, message, code) => {
    const failure = Object.assign(new Error(name), { name });
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      failure,
    );
    await expect(startSession()).rejects.toMatchObject({ message, code });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps a quiet session alive while its transport still receives bytes, without a ping event', async () => {
    vi.useFakeTimers();
    try {
      const { cb } = await startSession();
      peer.channel.receive({ type: 'session.started', event_id: 'e1' });

      for (let elapsed = 0; elapsed < KEEPALIVE_TIMEOUT_MS * 2; elapsed += KEEPALIVE_INTERVAL_MS) {
        peer.bytesReceived += 1_000;
        await vi.advanceTimersByTimeAsync(KEEPALIVE_INTERVAL_MS);
      }
      expect(cb.onError).not.toHaveBeenCalled();
      expect(cb.onConnectionLost).not.toHaveBeenCalled();
      expect(peer.channel.sent.map((event) => event['type'])).not.toContain('session.ping');
    } finally {
      vi.useRealTimers();
    }
  });

  it('treats a link that has gone silent as a recoverable drop', async () => {
    vi.useFakeTimers();
    try {
      const { cb } = await startSession();
      peer.channel.receive({ type: 'session.started', event_id: 'e1' });

      await vi.advanceTimersByTimeAsync(KEEPALIVE_TIMEOUT_MS + KEEPALIVE_INTERVAL_MS);

      expect(cb.onConnectionLost).toHaveBeenCalledWith(LIVE_SESSION_MESSAGE.connectionDropped);
      expect(cb.onError).not.toHaveBeenCalled();
      expect(peer.closed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('hands a failed peer to the host as recoverable, with the turn in flight finalized', async () => {
    const { cb } = await startSession();
    peer.channel.receive({ type: 'session.started', event_id: 'e1' });
    peer.channel.receive({ type: 'session.output_transcript.delta', delta: 'Half a sentence' });

    peer.connectionState = 'failed';
    peer.dispatchEvent(new Event('connectionstatechange'));

    expect(cb.onConnectionLost).toHaveBeenCalledWith(LIVE_SESSION_MESSAGE.connectionDropped);
    expect(cb.onError).not.toHaveBeenCalled();
    expect(cb.turns.filter((turn) => turn.final).map((turn) => turn.text)).toEqual([
      'Half a sentence',
    ]);
  });

  it('reports a drop before the session started as a failure, never as a reconnect', async () => {
    const { cb } = await startSession();

    peer.connectionState = 'failed';
    peer.dispatchEvent(new Event('connectionstatechange'));

    expect(cb.onError).toHaveBeenCalledWith(LIVE_SESSION_MESSAGE.connectionFailed);
    expect(cb.onConnectionLost).not.toHaveBeenCalled();
  });

  it('leaves a host with no reconnect path on the error it already handled', async () => {
    const cb = callbacks();
    delete (cb as { onConnectionLost?: unknown }).onConnectionLost;
    await startSession(cb);
    peer.channel.receive({ type: 'session.started', event_id: 'e1' });

    peer.connectionState = 'failed';
    peer.dispatchEvent(new Event('connectionstatechange'));

    expect(cb.onError).toHaveBeenCalledWith(LIVE_SESSION_MESSAGE.connectionDropped);
  });

  it('surfaces the server error message when the session is refused and releases the microphone', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: { code: 'live_voice_access_denied', message: 'No access.' } }),
        { status: 403 },
      ),
    );
    await expect(startSession()).rejects.toBeInstanceOf(LiveVoiceSessionError);
    expect(tracks[0]!.stop).toHaveBeenCalled();
    expect(peer.closed).toBe(true);
  });

  it('labels a running tool and clears it when the delegated turn completes', async () => {
    const { cb } = await startSession();
    peer.channel.receive({ type: 'session.started', event_id: 'e1' });

    peer.channel.receive({
      type: 'session.delegation.created',
      delegation: { id: 'd1', tool: 'web_search' },
    });
    expect(cb.onBackendBusy).toHaveBeenLastCalledWith(true);
    expect(cb.onToolActivity).toHaveBeenLastCalledWith([
      expect.objectContaining({ delegationId: 'd1', toolId: 'web_search', state: 'running' }),
    ]);

    peer.channel.receive({
      type: 'response.event',
      delegation_id: 'd1',
      event: { type: 'response.completed' },
    });
    expect(cb.onBackendBusy).toHaveBeenLastCalledWith(false);
    expect(cb.onToolActivity).toHaveBeenLastCalledWith([]);
  });

  it('marks a tool that outran its budget so the caller can offer to cancel', async () => {
    vi.useFakeTimers();
    try {
      const { cb } = await startSession();
      peer.channel.receive({ type: 'session.started', event_id: 'e1' });
      peer.channel.receive({
        type: 'session.delegation.created',
        delegation: { id: 'd1', tool: 'web_search' },
      });
      vi.advanceTimersByTime(20_001);
      expect(cb.onToolActivity).toHaveBeenLastCalledWith([
        expect.objectContaining({ delegationId: 'd1', state: 'timed_out' }),
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels the in-flight delegation on close instead of leaving the provider running it', async () => {
    const { session } = await startSession();
    peer.channel.receive({ type: 'session.started', event_id: 'e1' });
    peer.channel.receive({
      type: 'session.delegation.created',
      delegation: { id: 'd1', tool: 'web_search' },
    });

    const closing = session.close();
    const sent = peer.channel.sent.map((event) => event['type']);
    expect(sent).toContain('session.close');
    expect(sent).not.toContain('session.delegation.cancel');
    peer.channel.receive({ type: 'session.closed', reason: 'close_requested' });
    await closing;
  });

  it('stops a running task with a documented instruction instead of an undefined cancel event', async () => {
    const { cb, session } = await startSession();
    peer.channel.receive({ type: 'session.started', event_id: 'e1' });
    peer.channel.receive({
      type: 'session.delegation.created',
      delegation: { id: 'd1', tool: 'web_search' },
    });

    session.cancelBackendWork();

    expect(peer.channel.sent.at(-1)).toMatchObject({
      type: 'session.instructions.append',
      delegation_id: null,
    });
    expect(peer.channel.sent.map((event) => event['type'])).not.toContain(
      'session.delegation.cancel',
    );
    expect(cb.onBackendBusy).toHaveBeenLastCalledWith(false);
  });

  it('never sends session.update for voice settings and appends instructions only for a real change', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          sessionId: 'live_1',
          sdp: 'answer-sdp',
          settings: { voice: 'marin', language: null, pace: 1 },
          settlement: { ceilingSeconds: 600 },
        }),
        { status: 201 },
      ),
    );
    const { session } = await startSession();
    peer.channel.receive({ type: 'session.started', event_id: 'e1' });
    fetchMock.mockClear();

    await session.updateSettings({ voice: 'quartz', language: null, pace: 1 });
    expect(peer.channel.sent.map((event) => event['type'])).not.toContain('session.update');
    expect(peer.channel.sent).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();

    await session.updateSettings({ voice: 'quartz', language: 'es', pace: 1.5 });
    expect(peer.channel.sent).toEqual([
      expect.objectContaining({
        type: 'session.instructions.append',
        delegation_id: null,
        content:
          "Speak and transcribe in es. Keep to it even when the user's audio is ambiguous. Speak at about 1.5 times your natural speaking pace.",
      }),
    ]);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ language: 'es', pace: 1.5 });

    await session.updateSettings({ voice: 'quartz', language: 'es', pace: 1.5 });
    expect(peer.channel.sent).toHaveLength(1);
  });

  it('totals the delegated backend usage once per response, with web search calls', async () => {
    const { session } = await startSession();
    peer.channel.receive({ type: 'session.started', event_id: 'e1' });
    expect(session.backendUsage).toBeNull();

    const completed = (id: string, input: number, output: number, cached: number) => ({
      type: 'response.event',
      delegation_id: 'd1',
      event: {
        type: 'response.completed',
        response: {
          id,
          output: [],
          usage: {
            input_tokens: input,
            output_tokens: output,
            input_tokens_details: { cached_tokens: cached },
          },
        },
      },
    });
    peer.channel.receive({
      type: 'response.event',
      delegation_id: 'd1',
      event: { type: 'response.output_item.done', item: { id: 'ws_1', type: 'web_search_call' } },
    });
    peer.channel.receive({
      type: 'response.event',
      delegation_id: 'd1',
      event: { type: 'response.output_item.done', item: { id: 'ws_1', type: 'web_search_call' } },
    });
    peer.channel.receive(completed('resp_1', 1_000, 200, 400));
    peer.channel.receive(completed('resp_1', 1_000, 200, 400));
    peer.channel.receive(completed('resp_2', 300, 50, 9_999));
    peer.channel.receive({
      type: 'response.event',
      event: { type: 'response.completed', response: { id: 'resp_3' } },
    });

    expect(session.backendUsage).toEqual({
      inputTokens: 1_300,
      outputTokens: 250,
      cachedTokens: 700,
      webSearchCalls: 1,
    });
  });

  it('reports a provider error during the call without ending it', async () => {
    const cb = callbacks();
    const onProviderError = vi.fn();
    const { session } = await startSession({ ...cb, onProviderError });
    peer.channel.receive({ type: 'session.started', event_id: 'e1' });

    peer.channel.receive({
      type: 'error',
      event_id: 'evt_err',
      error: { type: 'invalid_request_error', code: 'moderation_blocked', message: 'Blocked.' },
    });

    expect(onProviderError).toHaveBeenCalledWith({
      code: 'moderation_blocked',
      message: 'Blocked.',
    });
    expect(cb.onError).not.toHaveBeenCalled();
    expect(peer.closed).toBe(false);
    session.dispose();
  });

  it('tells the host when the browser blocks the assistant audio, and plays on a later tap', async () => {
    const blocked = Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
    const play = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockRejectedValueOnce(blocked)
      .mockResolvedValue(undefined);
    vi.stubGlobal(
      'MediaStream',
      class {
        addTrack() {}
        getAudioTracks() {
          return [fakeTrack()];
        }
        getTracks() {
          return [];
        }
      },
    );
    const cb = callbacks();
    const onPlaybackBlocked = vi.fn();
    const { session } = await startSession({ ...cb, onPlaybackBlocked });

    await vi.waitFor(() => expect(onPlaybackBlocked).toHaveBeenCalledTimes(1));
    await expect(session.resumePlayback()).resolves.toBe(true);
    expect(play).toHaveBeenCalledTimes(2);
    play.mockRestore();
  });

  it('says a short status aloud when delegated work runs past a moment, and only once per interval', async () => {
    vi.useFakeTimers();
    try {
      await startSession();
      peer.channel.receive({ type: 'session.started', event_id: 'e1' });
      peer.channel.receive({
        type: 'session.delegation.created',
        delegation: { id: 'd1', tool: 'web_search' },
      });
      const commentary = () =>
        peer.channel.sent.filter((event) => event['type'] === 'session.commentary.append');

      await vi.advanceTimersByTimeAsync(SPOKEN_PROGRESS_DELAY_MS - 1);
      expect(commentary()).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(commentary()).toEqual([
        expect.objectContaining({
          delegation_id: null,
          content: 'Still working on it: searching the web.',
        }),
      ]);

      peer.channel.receive({
        type: 'session.delegation.created',
        delegation: { id: 'd2', tool: 'web_search' },
      });
      await vi.advanceTimersByTimeAsync(SPOKEN_PROGRESS_DELAY_MS);
      expect(commentary()).toHaveLength(1);

      await vi.advanceTimersByTimeAsync(SPOKEN_PROGRESS_MIN_INTERVAL_MS);
      peer.channel.receive({
        type: 'session.delegation.created',
        delegation: { id: 'd3', tool: 'web_search' },
      });
      await vi.advanceTimersByTimeAsync(SPOKEN_PROGRESS_DELAY_MS);
      expect(commentary()).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves the live model a quiet note when a task starts in the chat', async () => {
    const onStartWorkTask = vi.fn(() => true);
    await startSession({ ...callbacks(), onStartWorkTask });
    peer.channel.receive({ type: 'session.started', event_id: 'e1' });
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 'completed', output: 'Started.', isError: false }), {
        status: 200,
      }),
    );

    peer.channel.receive({
      type: 'response.event',
      delegation_id: 'd1',
      event: {
        type: 'response.output_item.done',
        item: {
          type: 'function_call',
          call_id: 'call_1',
          name: 'agi_work',
          arguments: JSON.stringify({ goal: 'Plan the Lisbon trip' }),
        },
      },
    });

    await vi.waitFor(() =>
      expect(peer.channel.sent).toContainEqual(
        expect.objectContaining({
          type: 'session.thinking.append',
          delegation_id: null,
          content: expect.stringContaining('Plan the Lisbon trip'),
        }),
      ),
    );
    expect(onStartWorkTask).toHaveBeenCalledWith('Plan the Lisbon trip');
  });

  it('keeps the written answer, its sources and its search on the spoken answer, and speech while the backend works as a caption', async () => {
    vi.useFakeTimers();
    try {
      const { cb } = await startSession();
      peer.channel.receive({ type: 'session.started', event_id: 'e1' });
      peer.channel.receive({ type: 'session.output_transcript.delta', delta: 'Sure, one moment.' });
      peer.channel.receive({
        type: 'session.delegation.created',
        delegation: { id: 'd1', tool: 'web_search' },
      });
      await vi.advanceTimersByTimeAsync(3_000);
      const item = (value: Record<string, unknown>) => ({
        type: 'response.event',
        delegation_id: 'd1',
        event: { type: 'response.output_item.done', item: value },
      });
      peer.channel.receive(item({ type: 'web_search_call', action: { sources: [] } }));
      // As observed live: GPT-Live starts saying the answer before the backend's
      // message item is done and before its response completes.
      peer.channel.receive({
        type: 'session.output_transcript.delta',
        delta: 'It closed at 150 dollars and 49 cents.',
      });
      peer.channel.receive(
        item({
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: 'NVIDIA closed at **$150.49**.',
              annotations: [
                { type: 'url_citation', url: 'https://apnews.com/nvda', title: 'AP' },
                { type: 'url_citation', url: 'https://apnews.com/nvda', title: 'AP' },
              ],
            },
          ],
        }),
      );
      peer.channel.receive({
        type: 'response.event',
        delegation_id: 'd1',
        event: { type: 'response.completed', response: { output: [] } },
      });
      await vi.advanceTimersByTimeAsync(3_000);

      const finals = cb.turns.filter((turn) => turn.final);
      expect(finals.map((turn) => [turn.kind, turn.text])).toEqual([
        ['caption', 'Sure, one moment.'],
        ['record', 'It closed at 150 dollars and 49 cents.'],
      ]);
      expect(finals[1]?.work).toEqual({
        answer: 'NVIDIA closed at **$150.49**.',
        sources: [{ url: 'https://apnews.com/nvda', title: 'AP' }],
        searches: 1,
        tools: [],
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports standby and asks the host to end a call that stays quiet past its idle limit', async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sessionId: 'live_1',
            sdp: 'answer-sdp',
            settlement: { ceilingSeconds: 600 },
            settings: { voice: 'marin', language: null, pace: 1, idleEndSeconds: 60 },
          }),
          { status: 201 },
        ),
      );
      const cb = { ...callbacks(), onStandby: vi.fn(), onIdleEnded: vi.fn() };
      await startSession(cb);
      peer.channel.receive({ type: 'session.started', event_id: 'e1' });

      peer.channel.receive({ type: 'session.paused' });
      expect(cb.onStandby).toHaveBeenLastCalledWith(true);
      await vi.advanceTimersByTimeAsync(30_000);
      peer.channel.receive({ type: 'session.resumed' });
      expect(cb.onStandby).toHaveBeenLastCalledWith(false);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(cb.onIdleEnded).not.toHaveBeenCalled();

      peer.channel.receive({ type: 'session.paused' });
      await vi.advanceTimersByTimeAsync(59_000);
      expect(cb.onIdleEnded).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(cb.onIdleEnded).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('speaks the written answer of a typed turn as a caption, not a second answer', async () => {
    vi.useFakeTimers();
    try {
      const { cb, session } = await startSession();
      expect(session.speakTypedReply('Paris weather?', 'Cloudy.')).toBe(false);
      peer.channel.receive({ type: 'session.started', event_id: 'e1' });

      expect(session.speakTypedReply('Paris weather?', '## Paris\n**14°C**, cloudy [1].')).toBe(
        true,
      );
      expect(peer.channel.sent.at(-1)).toMatchObject({
        type: 'session.commentary.append',
        delegation_id: null,
        content: expect.stringContaining('14°C, cloudy.'),
      });
      peer.channel.receive({
        type: 'session.output_transcript.delta',
        delta: "It's 14 and cloudy.",
      });
      await vi.advanceTimersByTimeAsync(3_000);
      expect(cb.turns.filter((turn) => turn.final).map((turn) => turn.kind)).toEqual(['caption']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('hands a shared photo to the backend as a Responses input and tells the live model quietly', async () => {
    const { session } = await startSession();
    expect(
      await session.shareAttachment(
        new File([new Uint8Array(4)], 'menu.png', { type: 'image/png' }),
        async () => 'data:image/jpeg;base64,abc',
      ),
    ).toBe('unavailable');

    peer.channel.receive({ type: 'session.started', event_id: 'e1' });
    const outcome = await session.shareAttachment(
      new File([new Uint8Array(4)], 'menu.png', { type: 'image/png' }),
      async () => 'data:image/jpeg;base64,abc',
    );

    expect(outcome).toBe('shared');
    const [item, create, note] = peer.channel.sent.slice(-3);
    expect(item).toMatchObject({
      type: 'response.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [
          { type: 'input_text' },
          { type: 'input_image', image_url: 'data:image/jpeg;base64,abc', detail: 'auto' },
        ],
      },
    });
    expect(create).toMatchObject({ type: 'response.create' });
    expect(note).toMatchObject({ type: 'session.thinking.append', delegation_id: null });
  });

  it('stays quiet about work that finishes quickly', async () => {
    vi.useFakeTimers();
    try {
      await startSession();
      peer.channel.receive({ type: 'session.started', event_id: 'e1' });
      peer.channel.receive({
        type: 'session.delegation.created',
        delegation: { id: 'd1', tool: 'web_search' },
      });
      peer.channel.receive({
        type: 'response.event',
        delegation_id: 'd1',
        event: { type: 'response.completed' },
      });
      await vi.advanceTimersByTimeAsync(SPOKEN_PROGRESS_DELAY_MS * 2);

      expect(peer.channel.sent.map((event) => event['type'])).not.toContain(
        'session.commentary.append',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports a spoken success claim with no tool result behind it', async () => {
    vi.useFakeTimers();
    try {
      const { cb } = await startSession();
      peer.channel.receive({ type: 'session.started', event_id: 'e1' });
      peer.channel.receive({
        type: 'session.output_transcript.delta',
        delta: "I've sent the message.",
      });
      await vi.advanceTimersByTimeAsync(3_000);
      expect(cb.onUnverifiedClaim).toHaveBeenCalledWith(
        expect.objectContaining({ role: 'assistant', final: true }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('accepts the same claim once a tool call actually completed', async () => {
    vi.useFakeTimers();
    try {
      const { cb } = await startSession();
      peer.channel.receive({ type: 'session.started', event_id: 'e1' });
      peer.channel.receive({
        type: 'session.delegation.created',
        delegation: { id: 'd1', tool: 'web_search' },
      });
      peer.channel.receive({
        type: 'response.event',
        delegation_id: 'd1',
        event: { type: 'response.completed' },
      });
      peer.channel.receive({
        type: 'session.output_transcript.delta',
        delta: "I've sent the message.",
      });
      await vi.advanceTimersByTimeAsync(3_000);
      expect(cb.onUnverifiedClaim).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the monthly voice allowance refusal', () => {
  it('reads a 429 voice_minutes_monthly_limit_reached into a usage limit error', async () => {
    const error = await readLiveSessionError(
      new Response(
        JSON.stringify({
          error: {
            code: 'voice_minutes_monthly_limit_reached',
            message: "You've used this month's voice allowance. Wait for next month or upgrade.",
            resets_at: '2026-11-01T00:00:00.000Z',
          },
        }),
        { status: 429 },
      ),
    );

    expect(error.code).toBe('voice_minutes_monthly_limit_reached');
    expect(isUsageLimitError(error)).toBe(true);
  });

  it('names the day and hour a plan limit lifts', async () => {
    const resetsAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const error = await readLiveSessionError(
      new Response(
        JSON.stringify({
          error: {
            code: 'rolling_weekly_limit_reached',
            message: 'Used up.',
            resets_at: resetsAt.toISOString(),
          },
        }),
        { status: 429 },
      ),
    );

    const moment = resetsAt.toLocaleString(undefined, {
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
    expect(error.message).toBe(`Weekly limit reached. Resets ${moment}.`);
  });

  it('reads a spent workspace seat as a usage limit, in the server’s words', async () => {
    const message = 'People who left your workspace have used the usage its seats include.';
    const error = await readLiveSessionError(
      new Response(
        JSON.stringify({ error: { code: 'organization_seat_allowance_reached', message } }),
        { status: 402 },
      ),
    );

    expect(error.message).toBe(message);
    expect(isUsageLimitError(error)).toBe(true);
  });

  it('keeps an unrelated session refusal out of the usage limits', () => {
    expect(isUsageLimitError(new LiveVoiceSessionError('rejected', 'http_400'))).toBe(false);
  });
});
