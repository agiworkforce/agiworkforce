import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
type ScanModule0 = typeof import('@agiworkforce/types');

const { canonicalVoiceModel } = vi.hoisted(() => ({
  canonicalVoiceModel: 'catalog-voice-transcription-model',
}));

vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getRoutingSlotModel: () => canonicalVoiceModel,
}));

import {
  DICTATION_MAX_RECORDING_BYTES,
  DICTATION_RECORDING_LIMIT_BYTES,
  useVoiceInputStore,
  _resetRuntimeRefs,
} from './voice-input-store';
import { payloadCeilingBytes } from '@/lib/payload-ceiling';
import { createRequestAuthority, type RequestAuthority } from '@/lib/identity/request-authority';
import { clearCsrfToken } from '@/lib/client/csrf';

const CSRF_ENDPOINT = '/api/csrf';
const CSRF_TOKEN = 'csrf-token-fixture';
const TRANSCRIBE_ENDPOINT = '/api/voice/transcribe';
const newOwner = () =>
  createRequestAuthority({
    userId: 'user-a',
    sessionId: 'session-a',
    isCurrent: () => true,
    getToken: async () => 'original-session-token',
  });
let owner: RequestAuthority;

function stubFetch(transcribe: () => unknown) {
  const mock = vi.fn(async (url: string) => {
    if (url === CSRF_ENDPOINT) {
      return { ok: true, json: async () => ({ token: CSRF_TOKEN, expiresIn: 3_600_000 }) };
    }
    return transcribe();
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

function transcribeCall(mock: ReturnType<typeof stubFetch>) {
  const call = mock.mock.calls.find(([url]) => url === TRANSCRIBE_ENDPOINT);
  if (!call) throw new Error('the transcription endpoint was never called');
  return call as unknown as [string, RequestInit | undefined];
}

class MockMediaRecorder {
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;

  start = vi.fn((_timeslice?: number) => {
    this.ondataavailable?.({ data: new Blob(['audio'], { type: 'audio/webm' }) });
  });
  stop = vi.fn(() => {
    this.onstop?.();
  });

  static isTypeSupported(_type: string): boolean {
    return true;
  }
}

let currentMockRecorder: MockMediaRecorder;
let recorderOptions: MediaRecorderOptions | undefined;

function MediaRecorderCtor(
  this: MockMediaRecorder,
  _stream: MediaStream,
  options?: MediaRecorderOptions,
) {
  recorderOptions = options;
  return currentMockRecorder;
}
(MediaRecorderCtor as unknown as { isTypeSupported: (t: string) => boolean }).isTypeSupported =
  MockMediaRecorder.isTypeSupported;

function resetStore() {
  useVoiceInputStore.setState({
    mode: 'idle',
    transcript: '',
    error: null,
    language: 'en-US',
    microphoneId: '',
    captureStream: null,
    canRetryTranscription: false,
    allowanceRefusal: null,
    recordingLimitReached: false,
  });
}

function defineWindowValue(key: string, value: unknown) {
  Object.defineProperty(window, key, { value, writable: true, configurable: true });
}

function installCapture(): { stream: MediaStream; stop: ReturnType<typeof vi.fn> } {
  _resetRuntimeRefs();
  currentMockRecorder = new MockMediaRecorder();
  defineWindowValue('MediaRecorder', MediaRecorderCtor);

  const stop = vi.fn();
  const stream = { getTracks: vi.fn().mockReturnValue([{ stop }]) } as unknown as MediaStream;

  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    writable: true,
    configurable: true,
  });

  return { stream, stop };
}

function installFailingCapture(error: DOMException) {
  _resetRuntimeRefs();
  currentMockRecorder = new MockMediaRecorder();
  defineWindowValue('MediaRecorder', MediaRecorderCtor);
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: vi.fn().mockRejectedValue(error) },
    writable: true,
    configurable: true,
  });
}

describe('voiceInputStore', () => {
  beforeEach(() => {
    _resetRuntimeRefs();
    owner = newOwner();
    resetStore();
    clearCsrfToken();
    vi.clearAllMocks();
  });

  afterEach(() => {
    _resetRuntimeRefs();
    owner.retire();
    resetStore();
    defineWindowValue('MediaRecorder', undefined);
    vi.unstubAllGlobals();
  });

  describe('initial state', () => {
    it('starts in idle mode', () => {
      expect(useVoiceInputStore.getState().mode).toBe('idle');
    });

    it('starts with empty transcript', () => {
      expect(useVoiceInputStore.getState().transcript).toBe('');
    });

    it('starts with no error', () => {
      expect(useVoiceInputStore.getState().error).toBeNull();
    });

    it('starts with no capture stream', () => {
      expect(useVoiceInputStore.getState().captureStream).toBeNull();
    });

    it('has a default language string', () => {
      const { language } = useVoiceInputStore.getState();
      expect(typeof language).toBe('string');
      expect(language.length).toBeGreaterThan(0);
    });
  });

  describe('clearTranscript', () => {
    it('resets the owned transcript to empty string', async () => {
      installCapture();
      await useVoiceInputStore.getState().startListening(owner);
      useVoiceInputStore.setState({ transcript: 'hello world' });
      useVoiceInputStore.getState().clearTranscript(owner);
      expect(useVoiceInputStore.getState().transcript).toBe('');
    });

    it('does not change mode', async () => {
      installCapture();
      await useVoiceInputStore.getState().startListening(owner);
      useVoiceInputStore.setState({ mode: 'listening', transcript: 'hello' });
      useVoiceInputStore.getState().clearTranscript(owner);
      expect(useVoiceInputStore.getState().mode).toBe('listening');
    });
  });

  describe('clearError', () => {
    it('resets error to null', () => {
      useVoiceInputStore.setState({ error: 'boom' });
      useVoiceInputStore.getState().clearError();
      expect(useVoiceInputStore.getState().error).toBeNull();
    });

    it('resets mode to idle', () => {
      useVoiceInputStore.setState({ mode: 'error', error: 'boom' });
      useVoiceInputStore.getState().clearError();
      expect(useVoiceInputStore.getState().mode).toBe('idle');
    });
  });

  describe('setLanguage', () => {
    it('updates the language setting', () => {
      useVoiceInputStore.getState().setLanguage('fr-FR');
      expect(useVoiceInputStore.getState().language).toBe('fr-FR');
    });

    it('accepts any BCP-47 language tag', () => {
      useVoiceInputStore.getState().setLanguage('ja-JP');
      expect(useVoiceInputStore.getState().language).toBe('ja-JP');
    });
  });

  describe('a choice made in another window', () => {
    it('reaches this one, and is not written back over', async () => {
      const { name, version } = useVoiceInputStore.persist.getOptions();
      const chosen = JSON.stringify({
        state: { language: 'ja-JP', microphoneId: 'usb-1' },
        version,
      });
      localStorage.setItem(String(name), chosen);
      window.dispatchEvent(new StorageEvent('storage', { key: 'other' }));
      expect(useVoiceInputStore.getState().language).toBe('en-US');

      window.dispatchEvent(new StorageEvent('storage', { key: name }));
      expect(useVoiceInputStore.getState()).toMatchObject({
        language: 'ja-JP',
        microphoneId: 'usb-1',
      });
      useVoiceInputStore.getState().clearError();
      expect(JSON.parse(localStorage.getItem(String(name)) ?? '')).toEqual(JSON.parse(chosen));
    });
  });

  describe('startListening', () => {
    beforeEach(() => {
      installCapture();
    });

    it('transitions mode to listening after getUserMedia resolves', async () => {
      await useVoiceInputStore.getState().startListening(owner);
      expect(useVoiceInputStore.getState().mode).toBe('listening');
    });

    it('asks for the chosen microphone, and for none when the system default is set', async () => {
      useVoiceInputStore.getState().setMicrophoneId('usb-mic');
      await useVoiceInputStore.getState().startListening(owner);
      const chosen = vi.mocked(navigator.mediaDevices.getUserMedia).mock.calls[0]![0] as {
        audio: MediaTrackConstraints;
      };
      expect(chosen.audio.deviceId).toEqual({ ideal: 'usb-mic' });

      useVoiceInputStore.getState().cancelListening();
      installCapture();
      owner = newOwner();
      useVoiceInputStore.getState().setMicrophoneId('');
      await useVoiceInputStore.getState().startListening(owner);
      const fallback = vi.mocked(navigator.mediaDevices.getUserMedia).mock.calls[0]![0] as {
        audio: MediaTrackConstraints;
      };
      expect(fallback.audio.deviceId).toBeUndefined();
    });

    it('exposes the capture stream so a level meter can read it', async () => {
      const { stream } = installCapture();
      await useVoiceInputStore.getState().startListening(owner);
      expect(useVoiceInputStore.getState().captureStream).toBe(stream);
    });

    it('captures audio even where the browser offers speech recognition', async () => {
      defineWindowValue('webkitSpeechRecognition', function noop() {});
      await useVoiceInputStore.getState().startListening(owner);
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce();
      expect(useVoiceInputStore.getState().captureStream).not.toBeNull();
      defineWindowValue('webkitSpeechRecognition', undefined);
    });

    it('clears previous error on start', async () => {
      useVoiceInputStore.setState({ error: 'previous error' });
      await useVoiceInputStore.getState().startListening(owner);
      expect(useVoiceInputStore.getState().error).toBeNull();
    });

    it('clears previous transcript on start', async () => {
      useVoiceInputStore.setState({ transcript: 'old transcript' });
      await useVoiceInputStore.getState().startListening(owner);
      expect(useVoiceInputStore.getState().transcript).toBe('');
    });

    it('does nothing if already in listening mode', async () => {
      await useVoiceInputStore.getState().startListening(owner);
      await useVoiceInputStore.getState().startListening(owner);
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce();
    });

    it('sets mode to error on NotAllowedError', async () => {
      installFailingCapture(new DOMException('Permission denied', 'NotAllowedError'));

      await useVoiceInputStore.getState().startListening(owner);

      expect(useVoiceInputStore.getState().mode).toBe('error');
      expect(useVoiceInputStore.getState().error).toContain('denied');
      expect(useVoiceInputStore.getState().captureStream).toBeNull();
    });

    it('sets mode to error on NotFoundError', async () => {
      installFailingCapture(new DOMException('Device not found', 'NotFoundError'));

      await useVoiceInputStore.getState().startListening(owner);

      expect(useVoiceInputStore.getState().mode).toBe('error');
      expect(useVoiceInputStore.getState().error).toContain('microphone');
    });

    it.each([
      ['NotReadableError', /busy or unavailable/i],
      ['TrackStartError', /busy or unavailable/i],
      ['AbortError', /interrupted/i],
      ['SecurityError', /browser blocked/i],
    ])('gives an actionable message for %s', async (name, expected) => {
      installFailingCapture(new DOMException('host detail', name));

      await useVoiceInputStore.getState().startListening(owner);

      expect(useVoiceInputStore.getState().error).toMatch(expected);
      expect(useVoiceInputStore.getState().error).not.toContain('host detail');
    });

    it('does not expose an unknown microphone failure', async () => {
      installFailingCapture(
        new DOMException('SELECT token FROM credentials trace 0xdeadbeef', 'UnknownError'),
      );

      await useVoiceInputStore.getState().startListening(owner);

      expect(useVoiceInputStore.getState().error).toBe(
        'Could not start the microphone. Check your device and browser permissions, then try again.',
      );
    });
  });

  describe('stopListening', () => {
    it('returns immediately if not in listening mode', async () => {
      useVoiceInputStore.setState({ mode: 'idle' });
      await expect(useVoiceInputStore.getState().stopListening(owner)).resolves.toBeUndefined();
      expect(useVoiceInputStore.getState().mode).toBe('idle');
    });

    it('POSTs to /api/voice/transcribe with the catalog voice model and original session bearer', async () => {
      installCapture();
      const fetchMock = stubFetch(() => ({
        ok: true,
        json: async () => ({ text: 'hello' }),
        text: async () => '',
      }));

      await useVoiceInputStore.getState().startListening(owner);
      await useVoiceInputStore.getState().stopListening(owner);

      const [, init] = transcribeCall(fetchMock);
      const request = init as RequestInit;
      expect((request.body as FormData).get('model')).toBe(canonicalVoiceModel);
      expect(new Headers(request.headers).get('Authorization')).toBe(
        'Bearer original-session-token',
      );
      expect(request.credentials).toBe('omit');
      expect(useVoiceInputStore.getState().transcript).toBe('hello');
      expect(useVoiceInputStore.getState().captureStream).toBeNull();
    });

    it('sends what a recorder kept that ended by itself, and does not wait for it', async () => {
      installCapture();
      stubFetch(() => ({ ok: true, json: async () => ({ text: 'hello' }) }));
      await useVoiceInputStore.getState().startListening(owner);
      Object.assign(currentMockRecorder, { state: 'inactive', stop: vi.fn() });

      void useVoiceInputStore.getState().stopListening(owner);
      await vi.waitFor(() => expect(useVoiceInputStore.getState().transcript).toBe('hello'));
      expect(useVoiceInputStore.getState().mode).toBe('idle');
    });

    it('sends the primary subtag the provider accepts, not the stored locale', async () => {
      installCapture();
      useVoiceInputStore.setState({ language: 'en-US' });
      const fetchMock = stubFetch(() => ({
        ok: true,
        json: async () => ({ text: 'hello' }),
        text: async () => '',
      }));

      await useVoiceInputStore.getState().startListening(owner);
      await useVoiceInputStore.getState().stopListening(owner);

      const [, init] = transcribeCall(fetchMock);
      expect(((init as RequestInit).body as FormData).get('language')).toBe('en');
    });

    it('omits the language when the stored tag is not one the catalog supports', async () => {
      installCapture();
      useVoiceInputStore.setState({ language: 'xx-YY' });
      const fetchMock = stubFetch(() => ({
        ok: true,
        json: async () => ({ text: 'hello' }),
        text: async () => '',
      }));

      await useVoiceInputStore.getState().startListening(owner);
      await useVoiceInputStore.getState().stopListening(owner);

      const [, init] = transcribeCall(fetchMock);
      expect(((init as RequestInit).body as FormData).get('language')).toBeNull();
    });

    it('reports a transcription failure without keeping the recording', async () => {
      installCapture();
      stubFetch(() => ({ ok: false, status: 500 }));

      await useVoiceInputStore.getState().startListening(owner);
      await useVoiceInputStore.getState().stopListening(owner);

      expect(useVoiceInputStore.getState().mode).toBe('error');
      expect(useVoiceInputStore.getState().transcript).toBe('');
    });
  });

  describe('a recording at the request limit', () => {
    function audio(bytes: number): Blob {
      return new Blob([new Uint8Array(bytes)], { type: 'audio/webm' });
    }

    it('fits the cap inside the transcription route body ceiling', () => {
      expect(DICTATION_RECORDING_LIMIT_BYTES).toBeLessThan(DICTATION_MAX_RECORDING_BYTES);
      expect(DICTATION_MAX_RECORDING_BYTES).toBeLessThan(payloadCeilingBytes(TRANSCRIBE_ENDPOINT));
    });

    it('asks the recorder for a speech bitrate so the cap holds a long recording', async () => {
      installCapture();
      await useVoiceInputStore.getState().startListening(owner);
      expect(recorderOptions?.audioBitsPerSecond).toBeGreaterThan(0);
      expect(recorderOptions?.audioBitsPerSecond).toBeLessThanOrEqual(64_000);
    });

    it('flags the limit and never sends more audio than one request can carry', async () => {
      installCapture();
      const fetchMock = stubFetch(() => ({
        ok: true,
        json: async () => ({ text: 'a long dictation' }),
        text: async () => '',
      }));
      await useVoiceInputStore.getState().startListening(owner);
      expect(useVoiceInputStore.getState().recordingLimitReached).toBe(false);

      currentMockRecorder.ondataavailable?.({ data: audio(DICTATION_RECORDING_LIMIT_BYTES) });
      expect(useVoiceInputStore.getState().recordingLimitReached).toBe(true);
      currentMockRecorder.ondataavailable?.({ data: audio(DICTATION_MAX_RECORDING_BYTES) });

      await useVoiceInputStore.getState().stopListening(owner);

      const [, init] = transcribeCall(fetchMock);
      const file = ((init as RequestInit).body as FormData).get('file') as File;
      expect(file.size).toBeGreaterThan(DICTATION_RECORDING_LIMIT_BYTES);
      expect(file.size).toBeLessThanOrEqual(DICTATION_MAX_RECORDING_BYTES);
      expect(useVoiceInputStore.getState().transcript).toBe('a long dictation');
    });

    it('retries the capped recording, not a larger one', async () => {
      installCapture();
      let response: unknown = { ok: false, status: 503, json: async () => ({}) };
      const fetchMock = stubFetch(() => response);
      await useVoiceInputStore.getState().startListening(owner);
      currentMockRecorder.ondataavailable?.({ data: audio(DICTATION_MAX_RECORDING_BYTES) });
      await useVoiceInputStore.getState().stopListening(owner);
      expect(useVoiceInputStore.getState().canRetryTranscription).toBe(true);

      response = { ok: true, json: async () => ({ text: 'retried' }), text: async () => '' };
      await useVoiceInputStore.getState().retryTranscription(owner);

      const sizes = (fetchMock.mock.calls as unknown as [string, RequestInit][])
        .filter(([url]) => url === TRANSCRIBE_ENDPOINT)
        .map(([, init]) => (init.body as FormData).get('file') as File)
        .map((file) => file.size);
      expect(sizes).toHaveLength(2);
      for (const size of sizes) expect(size).toBeLessThanOrEqual(DICTATION_MAX_RECORDING_BYTES);
      expect(useVoiceInputStore.getState().transcript).toBe('retried');
    });

    it.each([401, 503])(
      'says the recording is kept after a %i, since Try again sends it',
      async (status) => {
        installCapture();
        stubFetch(() => ({ ok: false, status, json: async () => ({}) }));
        await useVoiceInputStore.getState().startListening(owner);
        currentMockRecorder.ondataavailable?.({ data: audio(1_000) });
        await useVoiceInputStore.getState().stopListening(owner);

        const { canRetryTranscription, error } = useVoiceInputStore.getState();
        expect(canRetryTranscription).toBe(true);
        expect(error).toContain('Your recording is kept');
        expect(error).not.toContain('not saved');
      },
    );

    it('clears the flag for the next recording', async () => {
      installCapture();
      stubFetch(() => ({ ok: true, json: async () => ({ text: 'x' }), text: async () => '' }));
      await useVoiceInputStore.getState().startListening(owner);
      currentMockRecorder.ondataavailable?.({ data: audio(DICTATION_RECORDING_LIMIT_BYTES) });
      await useVoiceInputStore.getState().stopListening(owner);

      installCapture();
      await useVoiceInputStore.getState().startListening(owner);
      expect(useVoiceInputStore.getState().recordingLimitReached).toBe(false);
    });
  });

  describe('a refused transcription', () => {
    async function recordAgainst(response: unknown) {
      installCapture();
      stubFetch(() => response);
      await useVoiceInputStore.getState().startListening(owner);
      await useVoiceInputStore.getState().stopListening(owner);
    }

    it('says the month of voice minutes is used up when the allowance code comes back', async () => {
      await recordAgainst({
        ok: false,
        status: 429,
        json: async () => ({ error: { code: 'voice_minutes_monthly_limit_reached' } }),
      });

      expect(useVoiceInputStore.getState().mode).toBe('error');
      expect(useVoiceInputStore.getState().error).toBe(
        'This month’s voice minutes are used up. Type instead.',
      );
      expect(useVoiceInputStore.getState().allowanceRefusal).toBe('plan');
      expect(useVoiceInputStore.getState().canRetryTranscription).toBe(false);
    });

    it('treats a plan refusal as spent, not as something to send again', async () => {
      await recordAgainst({ ok: false, status: 402, json: async () => ({}) });

      const state = useVoiceInputStore.getState();
      expect(state.error).toBe(
        'Voice input needs an active plan. Nothing was charged for this recording.',
      );
      expect(state.allowanceRefusal).toBe('plan');
      expect(state.canRetryTranscription).toBe(false);
    });

    it.each([
      [402, 'plan_upgrade_required'],
      [429, 'free_trial_feature_unavailable'],
    ])('says voice needs a plan, not that a limit is spent, for a %i %s', async (status, code) => {
      await recordAgainst({ ok: false, status, json: async () => ({ error: { code } }) });

      const state = useVoiceInputStore.getState();
      expect(state.error).toBe(
        'Voice input needs an active plan. Nothing was charged for this recording.',
      );
      expect(state.allowanceRefusal).toBe('plan');
      expect(state.canRetryTranscription).toBe(false);
    });

    it('blames the organization cap, not the plan, and never sends the recording again', async () => {
      installCapture();
      const fetchMock = stubFetch(() => ({
        ok: false,
        status: 402,
        json: async () => ({ error: { code: 'organization_spend_cap_reached' } }),
      }));
      await useVoiceInputStore.getState().startListening(owner);
      await useVoiceInputStore.getState().stopListening(owner);

      const state = useVoiceInputStore.getState();
      expect(state.mode).toBe('error');
      expect(state.error).toBe('Your organization has reached its usage limit. Type instead.');
      expect(state.allowanceRefusal).toBe('organization');
      expect(state.canRetryTranscription).toBe(false);

      await useVoiceInputStore.getState().retryTranscription(owner);
      const uploads = fetchMock.mock.calls.filter(([url]) => url === TRANSCRIBE_ENDPOINT);
      expect(uploads).toHaveLength(1);
    });

    it('says a new member’s seat has nothing left, not that voice needs a plan', async () => {
      await recordAgainst({
        ok: false,
        status: 402,
        json: async () => ({ error: { code: 'organization_seat_allowance_reached' } }),
      });

      const state = useVoiceInputStore.getState();
      expect(state.error).toBe(
        'The usage included with your workspace’s seats is used up for this billing period.',
      );
      expect(state.allowanceRefusal).toBe('organization');
      expect(state.canRetryTranscription).toBe(false);
    });

    it('keeps a passing failure retryable', async () => {
      await recordAgainst({ ok: false, status: 503, json: async () => ({}) });

      expect(useVoiceInputStore.getState().allowanceRefusal).toBeNull();
      expect(useVoiceInputStore.getState().canRetryTranscription).toBe(true);
    });

    it('clears the spent flag when the failure is dismissed', async () => {
      await recordAgainst({
        ok: false,
        status: 429,
        json: async () => ({ error: { code: 'voice_minutes_monthly_limit_reached' } }),
      });
      useVoiceInputStore.getState().cancelListening(owner);

      expect(useVoiceInputStore.getState().allowanceRefusal).toBeNull();
    });

    it('keeps the wait-a-moment message for a plain 429', async () => {
      await recordAgainst({
        ok: false,
        status: 429,
        json: async () => ({ error: { code: 'rate_limited' } }),
      });

      expect(useVoiceInputStore.getState().error).toBe(
        'Too many recordings just now. Wait a moment, then try again.',
      );
    });

    it.each(['rolling_five_hour_limit_reached', 'rolling_weekly_limit_reached'])(
      'treats a spent %s window as a usage limit, not a moment to wait',
      async (code) => {
        await recordAgainst({ ok: false, status: 429, json: async () => ({ error: { code } }) });

        const state = useVoiceInputStore.getState();
        expect(state.mode).toBe('error');
        expect(state.error).toBe(
          'You’ve reached your usage limit. Type instead, or try again later.',
        );
        expect(state.allowanceRefusal).toBe('plan');
        expect(state.canRetryTranscription).toBe(false);
      },
    );

    it('says the usage limit is reached when a billing-period allowance refuses with 402', async () => {
      await recordAgainst({
        ok: false,
        status: 402,
        json: async () => ({ error: { code: 'insufficient_credits' } }),
      });

      expect(useVoiceInputStore.getState().error).toBe(
        'You’ve reached your usage limit. Type instead, or try again later.',
      );
      expect(useVoiceInputStore.getState().allowanceRefusal).toBe('plan');
    });

    it('drops a spent-limit recording so a retry never resends it', async () => {
      installCapture();
      const fetchMock = stubFetch(() => ({
        ok: false,
        status: 429,
        json: async () => ({ error: { code: 'rolling_five_hour_limit_reached' } }),
      }));
      await useVoiceInputStore.getState().startListening(owner);
      await useVoiceInputStore.getState().stopListening(owner);
      await useVoiceInputStore.getState().retryTranscription(owner);

      const uploads = fetchMock.mock.calls.filter(([url]) => url === TRANSCRIBE_ENDPOINT);
      expect(uploads).toHaveLength(1);
    });

    it('stops offering a retry once the retried recording meets a spent limit', async () => {
      installCapture();
      let response: unknown = { ok: false, status: 503, json: async () => ({}) };
      const fetchMock = stubFetch(() => response);
      await useVoiceInputStore.getState().startListening(owner);
      await useVoiceInputStore.getState().stopListening(owner);
      expect(useVoiceInputStore.getState().canRetryTranscription).toBe(true);

      response = {
        ok: false,
        status: 429,
        json: async () => ({ error: { code: 'rolling_weekly_limit_reached' } }),
      };
      await useVoiceInputStore.getState().retryTranscription(owner);
      expect(useVoiceInputStore.getState().allowanceRefusal).toBe('plan');
      expect(useVoiceInputStore.getState().canRetryTranscription).toBe(false);

      await useVoiceInputStore.getState().retryTranscription(owner);
      const uploads = fetchMock.mock.calls.filter(([url]) => url === TRANSCRIBE_ENDPOINT);
      expect(uploads).toHaveLength(2);
    });

    it('keeps a true rate limit retryable with the wait-a-moment message', async () => {
      await recordAgainst({
        ok: false,
        status: 429,
        json: async () => ({ error: { code: 'RATE_LIMIT_EXCEEDED' } }),
      });

      const state = useVoiceInputStore.getState();
      expect(state.error).toBe('Too many recordings just now. Wait a moment, then try again.');
      expect(state.allowanceRefusal).toBeNull();
      expect(state.canRetryTranscription).toBe(true);
    });

    it('keeps the wait-a-moment message for a 429 whose body cannot be read', async () => {
      await recordAgainst({
        ok: false,
        status: 429,
        json: async () => {
          throw new Error('not json');
        },
      });

      expect(useVoiceInputStore.getState().error).toBe(
        'Too many recordings just now. Wait a moment, then try again.',
      );
    });
  });

  describe('cancelListening', () => {
    it('does not let an older microphone grant replace a newer recording', async () => {
      installCapture();
      let grant!: (stream: MediaStream) => void;
      const pending = new Promise<MediaStream>((resolve) => {
        grant = resolve;
      });
      vi.mocked(navigator.mediaDevices.getUserMedia).mockReturnValueOnce(pending);
      const first = useVoiceInputStore.getState().startListening(owner);
      useVoiceInputStore.getState().cancelListening();
      owner = newOwner();
      await useVoiceInputStore.getState().startListening(owner);
      const current = useVoiceInputStore.getState().captureStream;
      const stopOld = vi.fn();
      grant({ getTracks: () => [{ stop: stopOld }] } as unknown as MediaStream);
      await first;
      expect(stopOld).toHaveBeenCalledOnce();
      expect(useVoiceInputStore.getState().captureStream).toBe(current);
      expect(useVoiceInputStore.getState().mode).toBe('listening');
    });

    it('does not restore a transcript after cancellation', async () => {
      installCapture();
      let resolveText!: (body: unknown) => void;
      const body = new Promise((resolve) => {
        resolveText = resolve;
      });
      let began!: () => void;
      const started = new Promise<void>((resolve) => {
        began = resolve;
      });
      stubFetch(() => ({
        ok: true,
        json: () => {
          began();
          return body;
        },
      }));
      await useVoiceInputStore.getState().startListening(owner);
      const stopping = useVoiceInputStore.getState().stopListening(owner);
      await started;
      useVoiceInputStore.getState().cancelListening();
      resolveText({ text: 'discarded speech' });
      await stopping;
      expect(useVoiceInputStore.getState().transcript).toBe('');
      expect(useVoiceInputStore.getState().mode).toBe('idle');
    });

    it('releases the microphone and drops the recording', async () => {
      const { stop } = installCapture();
      await useVoiceInputStore.getState().startListening(owner);

      useVoiceInputStore.getState().cancelListening();

      expect(stop).toHaveBeenCalled();
      expect(useVoiceInputStore.getState().mode).toBe('idle');
      expect(useVoiceInputStore.getState().transcript).toBe('');
      expect(useVoiceInputStore.getState().captureStream).toBeNull();
    });
  });

  describe('recording authority', () => {
    it('retires a pending permission request when stopped before capture begins', async () => {
      installCapture();
      let grant!: (stream: MediaStream) => void;
      vi.mocked(navigator.mediaDevices.getUserMedia).mockReturnValueOnce(
        new Promise((resolve) => {
          grant = resolve;
        }),
      );
      const starting = useVoiceInputStore.getState().startListening(owner);
      await useVoiceInputStore.getState().stopListening(owner);
      const stop = vi.fn();
      grant({ getTracks: () => [{ stop }] } as unknown as MediaStream);
      await starting;
      expect(stop).toHaveBeenCalledOnce();
      expect(owner.isCurrent()).toBe(false);
      expect(useVoiceInputStore.getState().captureStream).toBeNull();
      expect(useVoiceInputStore.getState().mode).toBe('idle');
    });

    it('does not let an old owner cancel or clear a newer owner', async () => {
      installCapture();
      await useVoiceInputStore.getState().startListening(owner);
      const newer = newOwner();
      await useVoiceInputStore.getState().startListening(newer);
      useVoiceInputStore.setState({ transcript: 'newer draft' });
      useVoiceInputStore.getState().cancelListening(owner);
      useVoiceInputStore.getState().clearTranscript(owner);
      expect(useVoiceInputStore.getState().mode).toBe('listening');
      expect(useVoiceInputStore.getState().transcript).toBe('newer draft');
      expect(newer.isCurrent()).toBe(true);
    });

    it('retries the original audio language with original session authority', async () => {
      installCapture();
      const fetchMock = stubFetch(() => ({ ok: false, status: 503, json: async () => ({}) }));
      useVoiceInputStore.getState().setLanguage('fr-FR');
      await useVoiceInputStore.getState().startListening(owner);
      await useVoiceInputStore.getState().stopListening(owner);
      useVoiceInputStore.getState().setLanguage('de-DE');
      await useVoiceInputStore.getState().retryTranscription(owner);
      const requests = fetchMock.mock.calls as unknown as [string, RequestInit][];
      expect(requests).toHaveLength(2);
      for (const [, init] of requests) {
        expect((init.body as FormData).get('language')).toBe('fr');
        expect(new Headers(init.headers).get('Authorization')).toBe(
          'Bearer original-session-token',
        );
        expect(init.credentials).toBe('omit');
      }
    });

    it('does not upload after its captured session changes during token acquisition', async () => {
      installCapture();
      let current = true;
      let release!: (token: string) => void;
      let requested!: () => void;
      const tokenRequested = new Promise<void>((resolve) => {
        requested = resolve;
      });
      owner = createRequestAuthority({
        userId: 'user-a',
        sessionId: 'session-a',
        isCurrent: () => current,
        getToken: () => {
          requested();
          return new Promise((resolve) => {
            release = resolve;
          });
        },
      });
      const fetchMock = stubFetch(() => ({ ok: true, json: async () => ({ text: 'stale' }) }));
      await useVoiceInputStore.getState().startListening(owner);
      const stopping = useVoiceInputStore.getState().stopListening(owner);
      await tokenRequested;
      current = false;
      release('old-token');
      await stopping;
      expect(fetchMock).not.toHaveBeenCalled();
      expect(useVoiceInputStore.getState().canRetryTranscription).toBe(false);
      expect(useVoiceInputStore.getState().transcript).toBe('');
    });
  });

  describe('error state management', () => {
    it('error mode persists until clearError is called', () => {
      useVoiceInputStore.setState({ mode: 'error', error: 'test error' });
      expect(useVoiceInputStore.getState().mode).toBe('error');
      useVoiceInputStore.getState().clearError();
      expect(useVoiceInputStore.getState().mode).toBe('idle');
      expect(useVoiceInputStore.getState().error).toBeNull();
    });
  });

  describe('state immutability', () => {
    it('language change produces updated state without mutating the previous snapshot', () => {
      const snapshot = { ...useVoiceInputStore.getState() };
      useVoiceInputStore.getState().setLanguage('ko-KR');
      expect(useVoiceInputStore.getState().language).toBe('ko-KR');
      expect(snapshot.language).toBe('en-US');
    });
  });
});
