import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  classifyManagedQuotaErrorCode,
  getRoutingSlotModel,
  type ManagedQuotaBlockPresentation,
} from '@agiworkforce/types';
import {
  TRANSCRIPTION_KEYWORDS_FIELD,
  TRANSCRIPTION_MAX_KEYWORDS,
} from '@agiworkforce/cloud-contracts';
import { isSupportedLanguage } from '@agiworkforce/i18n';
import type { RequestAuthority } from '@/lib/identity/request-authority';
import { payloadCeilingBytes } from '@/lib/payload-ceiling';

const CLOUD_TRANSCRIPTION_MODEL = getRoutingSlotModel('voice_transcription');

const STORE_NAME = 'agi-web-voice-input';
const STORE_VERSION = 1;
const DEFAULT_LANGUAGE = 'en-US';
const TRANSCRIBE_ENDPOINT = '/api/voice/transcribe';
const RECORDER_TIMESLICE_MS = 100;
/**
 * Opus carries speech at this rate without loss a listener or a transcriber
 * notices, and it is a quarter of what a browser picks by default, so a
 * recording can run four times as long before it reaches the cap below.
 */
const DICTATION_AUDIO_BITS_PER_SECOND = 32_000;
/** The form's other fields and boundaries. */
const TRANSCRIBE_FORM_HEADROOM_BYTES = 16 * 1024;
/**
 * The most audio one transcription request can carry. A body over the route's
 * ceiling is refused with 413 before the route reads it, so a recording is
 * never allowed to grow past what can be sent.
 */
export const DICTATION_MAX_RECORDING_BYTES =
  payloadCeilingBytes(TRANSCRIBE_ENDPOINT) - TRANSCRIBE_FORM_HEADROOM_BYTES;
/** Room for the audio the recorder still flushes after it is told to stop. */
const RECORDING_STOP_MARGIN_BYTES = 64 * 1024;
export const DICTATION_RECORDING_LIMIT_BYTES =
  DICTATION_MAX_RECORDING_BYTES - RECORDING_STOP_MARGIN_BYTES;
const LOCALE_SUBTAG_SEPARATOR = '-';

export type VoiceInputMode = 'idle' | 'listening' | 'transcribing' | 'error';
export type AllowanceRefusal = 'plan' | 'organization';

export interface VoiceInputState {
  mode: VoiceInputMode;
  transcript: string;
  error: string | null;
  language: string;
  microphoneId: string;
  captureStream: MediaStream | null;
  canRetryTranscription: boolean;
  allowanceRefusal: AllowanceRefusal | null;
  /** The system or the browser does not let this page use a microphone. */
  microphoneRefused: boolean;
  /**
   * The recording reached the most one request can carry. The owner stops it
   * and transcribes what was captured; nothing past the cap is kept.
   */
  recordingLimitReached: boolean;
}

interface VoiceInputActions {
  /** `keywords` are names and terms the transcription should expect to hear. */
  startListening: (owner: RequestAuthority, keywords?: readonly string[]) => Promise<void>;
  stopListening: (owner: RequestAuthority) => Promise<void>;
  cancelListening: (owner?: RequestAuthority) => void;
  clearTranscript: (owner: RequestAuthority) => void;
  setLanguage: (lang: string) => void;
  setMicrophoneId: (deviceId: string) => void;
  clearError: () => void;
  retryTranscription: (owner: RequestAuthority) => Promise<void>;
}

interface RuntimeRefs {
  generation: number;
  mediaStream: MediaStream | null;
  mediaRecorder: MediaRecorder | null;
  audioChunks: Blob[];
  recordedBytes: number;
  stopResolve: (() => void) | null;
  failedRecording: Blob | null;
  owner: RequestAuthority | null;
  language: string;
  keywords: readonly string[];
}

const rt: RuntimeRefs = {
  generation: 0,
  mediaStream: null,
  mediaRecorder: null,
  audioChunks: [],
  recordedBytes: 0,
  stopResolve: null,
  failedRecording: null,
  owner: null,
  language: DEFAULT_LANGUAGE,
  keywords: [],
};

/**
 * Reset all module-level runtime refs to their initial state.
 * Exported for test isolation only · do not call in production code.
 *
 * @internal
 */
export function _resetRuntimeRefs(): void {
  rt.generation += 1;
  rt.owner?.retire();
  rt.owner = null;
  releaseCapture();
  rt.mediaStream = null;
  rt.mediaRecorder = null;
  rt.audioChunks = [];
  rt.recordedBytes = 0;
  rt.stopResolve = null;
  rt.failedRecording = null;
}

const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
];

const MP4_CONTAINER = 'mp4';
const DEFAULT_RECORDING_MIME = 'audio/webm';
const DEFAULT_RECORDING_EXTENSION = 'webm';

const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_PAYMENT_REQUIRED = 402;
const HTTP_PAYLOAD_TOO_LARGE = 413;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR = 500;

const VOICE_ALLOWANCE_USED_CODE = 'voice_minutes_monthly_limit_reached';
const ORGANIZATION_SPEND_CAP_CODE = 'organization_spend_cap_reached';
const SEAT_ALLOWANCE_CODE = 'organization_seat_allowance_reached';

class TranscriptionError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null = null,
  ) {
    super(`transcription_failed_${status}`);
    this.name = 'TranscriptionError';
  }
}

async function readTranscriptionErrorCode(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { error?: { code?: unknown } };
    return typeof body.error?.code === 'string' ? body.error.code : null;
  } catch {
    return null;
  }
}

const PLAN_REQUIRED_MESSAGE =
  'Voice input needs an active plan. Nothing was charged for this recording.';
const VOICE_MINUTES_USED_MESSAGE = 'This month’s voice minutes are used up. Type instead.';
const USAGE_LIMIT_MESSAGE = 'You’ve reached your usage limit. Type instead, or try again later.';
const ORGANIZATION_LIMIT_MESSAGE = 'Your organization has reached its usage limit. Type instead.';
const SEAT_ALLOWANCE_MESSAGE =
  'The usage included with your workspace’s seats is used up for this billing period.';
const PLAN_CAPABILITY_FEATURES: ReadonlySet<ManagedQuotaBlockPresentation['feature']> = new Set([
  'model_access',
  'paid_capability',
]);

interface TranscriptionFailure {
  message: string;
  allowanceRefusal: AllowanceRefusal | null;
}

function retryable(message: string): TranscriptionFailure {
  return { message, allowanceRefusal: null };
}

function refusedByPlan(message: string): TranscriptionFailure {
  return { message, allowanceRefusal: 'plan' };
}

function allowanceBlock(error: TranscriptionError): ManagedQuotaBlockPresentation | null {
  const block = classifyManagedQuotaErrorCode(error.code);
  return block && block.kind !== 'rate_limit' ? block : null;
}

function describeTranscriptionFailure(error: unknown): TranscriptionFailure {
  if (!(error instanceof TranscriptionError)) {
    return retryable('Could not reach transcription. Check your connection and try again.');
  }
  if (error.status === HTTP_UNAUTHORIZED || error.status === HTTP_FORBIDDEN) {
    return retryable(
      'Sign in again to use voice input. Your recording is kept until you leave this page.',
    );
  }
  if (error.code === VOICE_ALLOWANCE_USED_CODE) return refusedByPlan(VOICE_MINUTES_USED_MESSAGE);
  if (error.code === ORGANIZATION_SPEND_CAP_CODE) {
    return { message: ORGANIZATION_LIMIT_MESSAGE, allowanceRefusal: 'organization' };
  }
  if (error.code === SEAT_ALLOWANCE_CODE) {
    return { message: SEAT_ALLOWANCE_MESSAGE, allowanceRefusal: 'organization' };
  }
  const block = allowanceBlock(error);
  if (block) {
    return refusedByPlan(
      PLAN_CAPABILITY_FEATURES.has(block.feature) ? PLAN_REQUIRED_MESSAGE : USAGE_LIMIT_MESSAGE,
    );
  }
  if (error.status === HTTP_PAYMENT_REQUIRED) return refusedByPlan(PLAN_REQUIRED_MESSAGE);
  if (error.status === HTTP_PAYLOAD_TOO_LARGE) {
    return retryable('That recording was too long to transcribe. Try a shorter one.');
  }
  if (error.status === HTTP_TOO_MANY_REQUESTS) {
    return retryable('Too many recordings just now. Wait a moment, then try again.');
  }
  if (error.status >= HTTP_SERVER_ERROR) {
    return retryable(
      'Transcription is unavailable right now. Your recording is kept, so you can try again shortly.',
    );
  }
  return retryable('That recording could not be transcribed. Try again, or type instead.');
}

function getBestMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const mime of PREFERRED_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function releaseCapture(): void {
  if (rt.mediaRecorder) {
    rt.mediaRecorder.ondataavailable = null;
    rt.mediaRecorder.onstop = null;
  }
  if (rt.mediaRecorder && rt.mediaRecorder.state !== 'inactive') {
    rt.mediaRecorder.stop();
  }
  rt.mediaRecorder = null;
  rt.mediaStream?.getTracks().forEach((track) => track.stop());
  rt.mediaStream = null;
  rt.audioChunks = [];
  rt.recordedBytes = 0;
  rt.stopResolve?.();
  rt.stopResolve = null;
}

// The store holds whatever BCP-47 tag the browser or the picker supplied, but the
// transcription provider takes a bare ISO-639-1 code and rejects a region-qualified one
// such as en-US outright. An unrecognised primary subtag is dropped rather than forced to
// a default, which leaves the provider free to detect the language itself.
export function toProviderLanguage(language: string): string {
  const primary = language.split(LOCALE_SUBTAG_SEPARATOR)[0]?.trim().toLowerCase() ?? '';
  return isSupportedLanguage(primary) ? primary : '';
}

async function transcribeViaServer(
  blob: Blob,
  language: string,
  owner: RequestAuthority,
): Promise<string> {
  owner.assertCurrent();
  const form = new FormData();
  const ext = blob.type.includes(MP4_CONTAINER) ? MP4_CONTAINER : DEFAULT_RECORDING_EXTENSION;
  form.append('file', blob, `recording.${ext}`);
  form.append('model', CLOUD_TRANSCRIPTION_MODEL);
  const providerLanguage = toProviderLanguage(language);
  if (providerLanguage) form.append('language', providerLanguage);
  for (const keyword of rt.keywords.slice(0, TRANSCRIPTION_MAX_KEYWORDS)) {
    form.append(TRANSCRIPTION_KEYWORDS_FIELD, keyword);
  }

  const response = await owner.fetch(TRANSCRIBE_ENDPOINT, {
    method: 'POST',
    body: form,
  });

  if (!response.ok) {
    throw new TranscriptionError(response.status, await readTranscriptionErrorCode(response));
  }

  const data = (await response.json()) as { text?: string };
  owner.assertCurrent();
  return data?.text?.trim() ?? '';
}

export const useVoiceInputStore = create<VoiceInputState & VoiceInputActions>()(
  persist(
    (set, get) => ({
      mode: 'idle',
      transcript: '',
      error: null,
      language:
        typeof navigator !== 'undefined'
          ? (navigator.language ?? DEFAULT_LANGUAGE)
          : DEFAULT_LANGUAGE,
      microphoneId: '',
      captureStream: null,
      canRetryTranscription: false,
      allowanceRefusal: null,
      microphoneRefused: false,
      recordingLimitReached: false,

      startListening: async (owner, keywords = []) => {
        if (!owner.isCurrent()) return;
        if (rt.owner === owner && get().mode !== 'idle') return;
        // An owner whose words are written down has nothing left here to cancel, and
        // may still be at work with them.
        if (get().mode === 'idle') rt.owner = null;
        get().cancelListening();
        rt.owner = owner;
        owner.signal.addEventListener('abort', () => get().cancelListening(owner), { once: true });
        rt.language = get().language;
        rt.keywords = keywords;
        const generation = ++rt.generation;
        const { microphoneId } = get();
        rt.failedRecording = null;

        set({
          mode: 'listening',
          error: null,
          transcript: '',
          canRetryTranscription: false,
          allowanceRefusal: null,
          microphoneRefused: false,
          recordingLimitReached: false,
        });

        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              ...(microphoneId ? { deviceId: { ideal: microphoneId } } : {}),
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });

          if (generation !== rt.generation || rt.owner !== owner || !owner.isCurrent()) {
            stream.getTracks().forEach((track) => track.stop());
            return;
          }

          rt.mediaStream = stream;
          rt.audioChunks = [];
          rt.recordedBytes = 0;

          const mimeType = getBestMimeType();
          const recorder = new MediaRecorder(stream, {
            ...(mimeType ? { mimeType } : {}),
            audioBitsPerSecond: DICTATION_AUDIO_BITS_PER_SECOND,
          });
          rt.mediaRecorder = recorder;

          recorder.ondataavailable = (e) => {
            if (
              generation !== rt.generation ||
              rt.owner !== owner ||
              !owner.isCurrent() ||
              e.data.size === 0
            )
              return;
            // Audio past the cap is dropped rather than sent: the request it
            // would make is refused whole, and the transcript of everything
            // before it would be lost with it.
            if (rt.recordedBytes + e.data.size > DICTATION_MAX_RECORDING_BYTES) {
              if (!get().recordingLimitReached) set({ recordingLimitReached: true });
              return;
            }
            rt.audioChunks.push(e.data);
            rt.recordedBytes += e.data.size;
            if (rt.recordedBytes >= DICTATION_RECORDING_LIMIT_BYTES && !get().recordingLimitReached)
              set({ recordingLimitReached: true });
          };

          recorder.onstop = () => {
            if (generation !== rt.generation || rt.owner !== owner) return;
            rt.stopResolve?.();
            rt.stopResolve = null;
          };

          recorder.start(RECORDER_TIMESLICE_MS);
          set({ captureStream: stream });
        } catch (err) {
          if (generation !== rt.generation || rt.owner !== owner || !owner.isCurrent()) return;
          rt.mediaStream?.getTracks()?.forEach((t) => t.stop());
          rt.mediaStream = null;
          rt.mediaRecorder = null;
          set({
            mode: 'error',
            error: buildMediaError(err),
            microphoneRefused: isMicrophoneRefusal(err),
            captureStream: null,
          });
        }
      },

      stopListening: async (owner) => {
        if (rt.owner !== owner) return;
        if (!owner.isCurrent()) {
          get().cancelListening(owner);
          return;
        }
        const { mode } = get();
        const language = rt.language;
        if (mode !== 'listening') return;
        const generation = rt.generation;

        if (!rt.mediaRecorder) {
          get().cancelListening(owner);
          return;
        }

        set({ mode: 'transcribing', captureStream: null });

        // A recorder ends by itself when its microphone is unplugged.
        if (rt.mediaRecorder.state !== 'inactive') {
          await new Promise<void>((resolve) => {
            rt.stopResolve = resolve;
            rt.mediaRecorder!.stop();
          });
        }
        if (generation !== rt.generation || rt.owner !== owner || !owner.isCurrent()) return;

        rt.mediaStream?.getTracks().forEach((t) => t.stop());
        rt.mediaStream = null;
        rt.mediaRecorder = null;

        const chunks = rt.audioChunks.slice();
        rt.audioChunks = [];
        rt.recordedBytes = 0;

        if (chunks.length === 0) {
          set({ mode: 'idle' });
          return;
        }

        const mimeType = chunks[0]?.type ?? DEFAULT_RECORDING_MIME;
        const blob = new Blob(chunks, { type: mimeType });

        try {
          const text = await transcribeViaServer(blob, language, owner);
          if (generation !== rt.generation || rt.owner !== owner || !owner.isCurrent()) return;
          set({ transcript: text, mode: 'idle' });
        } catch (err) {
          if (generation !== rt.generation || rt.owner !== owner || !owner.isCurrent()) return;
          const failure = describeTranscriptionFailure(err);
          const refused = failure.allowanceRefusal !== null;
          rt.failedRecording = refused ? null : blob;
          set({
            mode: 'error',
            error: failure.message,
            canRetryTranscription: !refused,
            allowanceRefusal: failure.allowanceRefusal,
          });
        }
      },

      retryTranscription: async (owner) => {
        if (rt.owner !== owner) return;
        if (!owner.isCurrent()) {
          get().cancelListening(owner);
          return;
        }
        const blob = rt.failedRecording;
        if (!blob || get().mode === 'listening' || get().mode === 'transcribing') return;
        const generation = ++rt.generation;
        set({ mode: 'transcribing', error: null, transcript: '' });
        try {
          const text = await transcribeViaServer(blob, rt.language, owner);
          if (generation !== rt.generation || rt.owner !== owner || !owner.isCurrent()) return;
          rt.failedRecording = null;
          set({ transcript: text, mode: 'idle', canRetryTranscription: false });
        } catch (err) {
          if (generation !== rt.generation || rt.owner !== owner || !owner.isCurrent()) return;
          const failure = describeTranscriptionFailure(err);
          const refused = failure.allowanceRefusal !== null;
          if (refused) rt.failedRecording = null;
          set({
            mode: 'error',
            error: failure.message,
            canRetryTranscription: !refused,
            allowanceRefusal: failure.allowanceRefusal,
          });
        }
      },

      cancelListening: (owner) => {
        if (owner && rt.owner !== owner) return;
        const previous = rt.owner;
        rt.owner = null;
        rt.generation += 1;
        previous?.retire();
        rt.failedRecording = null;
        if (get().canRetryTranscription || get().allowanceRefusal !== null) {
          set({ canRetryTranscription: false, allowanceRefusal: null });
        }
        releaseCapture();
        set({
          mode: 'idle',
          transcript: '',
          error: null,
          captureStream: null,
          recordingLimitReached: false,
        });
      },

      clearTranscript: (owner) => {
        if (rt.owner === owner) set({ transcript: '' });
      },
      setLanguage: (lang) => set({ language: lang }),
      setMicrophoneId: (deviceId) => set({ microphoneId: deviceId }),
      clearError: () => set({ error: null, mode: 'idle' }),
    }),
    {
      name: STORE_NAME,
      version: STORE_VERSION,
      partialize: (state) => ({
        language: state.language,
        microphoneId: state.microphoneId,
      }),
    },
  ),
);

function mediaErrorName(err: unknown): string {
  return typeof err === 'object' &&
    err !== null &&
    typeof (err as { name?: unknown }).name === 'string'
    ? (err as { name: string }).name
    : '';
}

export function isMicrophoneRefusal(err: unknown): boolean {
  return ['NotAllowedError', 'PermissionDeniedError'].includes(mediaErrorName(err));
}

function buildMediaError(err: unknown): string {
  const name = mediaErrorName(err);
  if (isMicrophoneRefusal(err)) {
    return 'Microphone permission denied. Please allow access in your browser settings.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone found. Connect one and try again.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your microphone is busy or unavailable. Close other apps using it, then try again.';
  }
  if (name === 'AbortError') {
    return 'Microphone access was interrupted. Try again.';
  }
  if (name === 'SecurityError') {
    return 'This browser blocked microphone access. Check the site permissions and try again.';
  }
  return 'Could not start the microphone. Check your device and browser permissions, then try again.';
}

// The desktop app has several windows on one account, and language and microphone
// are chosen in only one of them. A window that kept its own old copy would also
// write it back over the new choice.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORE_NAME) void useVoiceInputStore.persist.rehydrate();
  });
}
