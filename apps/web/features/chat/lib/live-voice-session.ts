import {
  isLiveVoiceWebSearchDone,
  liveVoiceBackendAnswerOf,
  LiveVoiceBackendUsageMeter,
  liveVoiceSourcesOf,
  LiveVoiceToolBridge,
  LiveVoiceToolCallResponseSchema,
  LIVE_VOICE_WORK_TASK_TOOL,
  liveVoiceFunctionCallOf,
  liveVoiceToolCallPath,
  liveVoiceWorkTaskGoal,
  type LiveVoicePendingApproval,
  type LiveVoiceBackendUsage,
  type LiveVoiceSource,
  type LiveVoiceToolCallRequest,
  type LiveVoiceToolCallResponse,
  type LiveVoiceToolDecision,
  type LiveVoiceToolFile,
} from '@agiworkforce/cloud-contracts';
import { formatUsageResetIn } from '@agiworkforce/types';
import {
  liveVoiceLanguageInstruction,
  liveVoicePaceInstruction,
  type LiveVoiceReasoning,
} from '@agiworkforce/types/live-voices';
import type { RequestAuthority, SessionAuthority } from '@/lib/identity/request-authority';
import { isDesktopHost } from '@/features/desktop-host/lib/host';
import { ANALYSER_FFT_SIZE, readAnalyserLevel } from '@features/chat/lib/dictation-machine';
import {
  DEFAULT_DATA_CHANNEL_MESSAGE_BYTES,
  prepareVoiceAttachment,
  type ImageDownscaler,
} from '@features/chat/lib/voice-attachments';
import {
  typedReplyCommentary,
  type LiveVoiceTurnWork,
} from '@features/chat/lib/live-voice-turn-record';

export interface LiveVoiceToolOutcome {
  callId: string;
  label: string;
  output: string;
  isError: boolean;
  files: readonly LiveVoiceToolFile[];
}

export const LIVE_SESSION_ENDPOINT = '/api/voice/live/sessions';
const EVENTS_CHANNEL = 'oai-events';
const ICE_GATHERING_TIMEOUT_MS = 10_000;
const CLOSE_TIMEOUT_MS = 3_000;
const DISCONNECT_GRACE_MS = 5_000;
export const KEEPALIVE_INTERVAL_MS = 15_000;
export const KEEPALIVE_TIMEOUT_MS = 60_000;
const LEVEL_SAMPLE_MS = 50;
const ASSISTANT_AUDIO_LEVEL = 0.03;
const ASSISTANT_AUDIO_HOLD_MS = 350;
const ASSISTANT_TURN_SETTLE_MS = 1_500;
const OVERLAP_GRACE_MS = 800;
const ASSISTANT_TRANSCRIPT_IDLE_MS = 2_500;
const CLIENT_EVENT_PREFIX = 'agi';
const DEFAULT_TOOL_TIMEOUT_MS = 20_000;
const NATURAL_PACE = 1;
const INBOUND_STAT_TYPES = new Set(['candidate-pair', 'inbound-rtp']);
const TASK_STOPPED_INSTRUCTION =
  'The user stopped the task that was running. Do not report its result, and tell the user it was stopped only if they ask.';

export const LIVE_SESSION_MESSAGE = {
  microphoneDenied:
    'Microphone access was denied. Allow the microphone for this site in your browser settings, then try again.',
  microphoneInUse: 'The microphone is being used by another app. Close it, then try again.',
  microphoneUnavailable: 'No microphone is available in this browser.',
  unsupported: 'This browser cannot open a voice connection.',
  connectionFailed: 'The voice connection could not be established.',
  connectionDropped: 'The voice connection dropped.',
  reconnecting: 'The voice connection dropped. Reconnecting.',
  reconnectFailed: 'The voice connection could not be restored.',
  sessionEnded: 'The voice session ended.',
  idleEnded: 'The call ended after a long quiet spell. Start it again to keep talking.',
  sessionRejected: 'The voice session could not be started.',
  usageExhausted:
    'Voice ran out of included minutes on this plan, so the session ended. Nothing was lost from the conversation.',
  providerError: 'The voice service could not do that. You can keep talking or ask again.',
} as const;

export type VoiceAttachmentOutcome =
  'shared' | 'too_large' | 'unsupported' | 'unreadable' | 'busy' | 'unavailable';

export interface LiveVoiceProviderError {
  code: string | null;
  message: string;
}

const PLAYBACK_BLOCKED_ERROR = 'NotAllowedError';

export const SPOKEN_PROGRESS_DELAY_MS = 3_000;
export const SPOKEN_PROGRESS_MIN_INTERVAL_MS = 8_000;
const PROGRESS_NOTE_MAX_CHARS = 400;
const GENERIC_PROGRESS_LABEL = 'Working on it';

function progressNote(text: string): string {
  return text.length > PROGRESS_NOTE_MAX_CHARS
    ? `${text.slice(0, PROGRESS_NOTE_MAX_CHARS)}...`
    : text;
}

function stillWorkingOn(label: string): string {
  return label === GENERIC_PROGRESS_LABEL
    ? 'Still working on it.'
    : `Still working on it: ${label.charAt(0).toLowerCase()}${label.slice(1)}.`;
}

export type LiveTranscriptRole = 'user' | 'assistant';

/**
 * How a transcript turn is kept. A record turn goes to the conversation; a
 * caption is shown live and not saved: speech while the backend is still
 * working ("one moment"), or the spoken form of a typed turn whose written
 * answer the chat already holds.
 */
export type LiveTranscriptKind = 'record' | 'caption';

export interface LiveTranscriptTurn {
  turnId: string;
  role: LiveTranscriptRole;
  text: string;
  final: boolean;
  kind?: LiveTranscriptKind;
  /** On a final assistant record: what the backend wrote and used for it. */
  work?: LiveVoiceTurnWork;
}

/** How long the session's voice minutes cover it before the host must extend. */
export interface LiveSessionSettlement {
  ceilingSeconds: number;
}

export interface LiveSessionClosed {
  reason: string;
  seconds: number | null;
}

export interface LiveVoiceToolDescriptor {
  id: string;
  label: string;
  timeoutMs: number;
  requiresApproval: boolean;
}

export type LiveVoiceToolState = 'running' | 'timed_out';

export interface LiveVoiceToolActivity {
  delegationId: string;
  toolId: string;
  label: string;
  state: LiveVoiceToolState;
  startedAt: number;
}

/**
 * The prompt tells the model never to claim an action it did not take. This is
 * the app-level half: a spoken claim of completion with no tool result behind
 * it in this session is reported rather than trusted.
 */
const SUCCESS_CLAIM =
  /\b(?:i(?:'|’)?ve|i\s+have|i\s+just)\s+(?:done|finished|completed|sent|saved|created|updated|deleted|booked|scheduled|posted|cancell?ed|started|run|ran)\b|\b(?:it(?:'|’)?s|that(?:'|’)?s)\s+(?:done|sent|saved|created|updated|deleted|booked|scheduled|posted)\b|\b(?:all\s+set|taken\s+care\s+of|went\s+through)\b/i;
const CLAIM_HEDGE =
  /\b(?:cannot|can(?:'|’)?t|could\s+not|couldn(?:'|’)?t|unable|failed|did\s+not|didn(?:'|’)?t|would\s+you\s+like|do\s+you\s+want|shall\s+i)\b/i;

export function checkSpokenSuccessClaim(
  text: string,
  completedTools: readonly string[],
): { claimsSuccess: boolean; verified: boolean } {
  const claimsSuccess = SUCCESS_CLAIM.test(text) && !CLAIM_HEDGE.test(text);
  return { claimsSuccess, verified: !claimsSuccess || completedTools.length > 0 };
}

const WORK_TASK_NOT_STARTED =
  'The task did not start because the chat could not send it right now. Tell the user to type the request in the chat with Work mode on.';

export interface LiveVoiceSessionCallbacks {
  onStarted: () => void;
  onSpeaking: (active: boolean) => void;
  onBackendBusy: (active: boolean) => void;
  /** Per-tool detail behind the busy flag, for the label and the cancel affordance. */
  onToolActivity?: (activities: readonly LiveVoiceToolActivity[]) => void;
  /** A spoken claim of a completed action with no tool result behind it. */
  onUnverifiedClaim?: (turn: LiveTranscriptTurn) => void;
  onToolApprovals?: (approvals: readonly LiveVoicePendingApproval[]) => void;
  /** A function tool's result, so the surface can show what the voice turn got back. */
  onToolResult?: (outcome: LiveVoiceToolOutcome) => void;
  /** Sends a spoken goal to the chat as an Work turn; false when it could not start. */
  onStartWorkTask?: (goal: string) => boolean;
  onTranscript: (turn: LiveTranscriptTurn) => void;
  onUsage: (seconds: number) => void;
  onClosed: (closed: LiveSessionClosed) => void;
  onError: (message: string) => void;
  /** A transport drop of a started session, which a host can reconnect from.
   *  Hosts without one get onError and the session stays down. */
  onConnectionLost?: (message: string) => void;
  /** An error event from the provider during a running session; the session stays up. */
  onProviderError?: (error: LiveVoiceProviderError) => void;
  /** The browser refused to start the assistant's audio without a user gesture. */
  onPlaybackBlocked?: () => void;
  /** The call moved to or from standby, where it waits for speech at the lower rate. */
  onStandby?: (standby: boolean) => void;
  /** The call stayed in standby past its idle limit; the host ends it. */
  onIdleEnded?: () => void;
}

export interface LiveVoiceSettings {
  voice?: string | null;
  language?: string | null;
  pace?: number;
}

export interface LiveVoiceSessionOptions {
  authority: RequestAuthority;
  voice: string | null;
  conversationId: string | null;
  memoryEnabled?: boolean;
  language?: string | null;
  pace?: number;
  reasoning?: LiveVoiceReasoning;
  /** The model picked in the voice composer; the server decides whether it can be the delegate. */
  backendModel?: string | null;
  isMuted?: () => boolean;
  callbacks: LiveVoiceSessionCallbacks;
}

interface CreateSessionResponse {
  sessionId: string;
  sdp: string;
  settlement: LiveSessionSettlement;
  voiceSessionId?: string | null;
  settings?: {
    voice: string;
    language: string | null;
    pace: number;
    /** The backend the session delegates searches, tools and thinking to. */
    backendModel?: string;
    /** Seconds in standby, with no speech, before the tab ends the call. */
    idleEndSeconds?: number;
  };
  tools?: LiveVoiceToolDescriptor[];
}

interface ServerEvent {
  type: string;
  [key: string]: unknown;
}

const DELEGATION_TERMINAL_EVENTS = new Set([
  'response.completed',
  'response.failed',
  'response.incomplete',
  'response.cancelled',
]);

export class LiveVoiceSessionError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = 'LiveVoiceSessionError';
  }
}

// A spend or quota refusal gets its own code and its own sentence: the generic
// 'could not be started' left the user with no idea why voice stopped.
function isUsageRefusal(status: number): boolean {
  return status === 402 || status === 429;
}

const USAGE_LIMIT_CODES = new Set([
  'usage_exhausted',
  'voice_usage_not_in_plan',
  'rolling_five_hour_limit_reached',
  'rolling_weekly_limit_reached',
  'flagship_weekly_limit_reached',
  'insufficient_credits',
  'extra_usage_required',
  'organization_spend_cap_reached',
  'voice_minutes_monthly_limit_reached',
]);

export function isUsageLimitError(error: unknown): boolean {
  return error instanceof LiveVoiceSessionError && USAGE_LIMIT_CODES.has(error.code);
}

const LIMIT_REACHED: Readonly<Record<string, string>> = {
  rolling_five_hour_limit_reached: '5-hour limit reached',
  rolling_weekly_limit_reached: 'Weekly limit reached',
  insufficient_credits: 'Monthly limit reached',
};

function limitNotice(code: string | undefined, resetsAt: string | undefined): string | null {
  const reached = code ? LIMIT_REACHED[code] : undefined;
  const reset = formatUsageResetIn(resetsAt);
  return reached && reset ? `${reached}. ${reset}.` : null;
}

export async function readLiveSessionError(response: Response): Promise<LiveVoiceSessionError> {
  const fallback = isUsageRefusal(response.status)
    ? LIVE_SESSION_MESSAGE.usageExhausted
    : LIVE_SESSION_MESSAGE.sessionRejected;
  const fallbackCode = isUsageRefusal(response.status)
    ? 'usage_exhausted'
    : `http_${response.status}`;
  try {
    const body = (await response.json()) as {
      error?: { message?: string; code?: string; resets_at?: string };
    };
    const message =
      limitNotice(body.error?.code, body.error?.resets_at) ?? body.error?.message?.trim();
    return new LiveVoiceSessionError(message || fallback, body.error?.code ?? fallbackCode);
  } catch {
    return new LiveVoiceSessionError(fallback, fallbackCode);
  }
}

function microphoneError(error: unknown): LiveVoiceSessionError {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return new LiveVoiceSessionError(LIVE_SESSION_MESSAGE.microphoneDenied, 'microphone_denied');
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return new LiveVoiceSessionError(
      LIVE_SESSION_MESSAGE.microphoneUnavailable,
      'microphone_unavailable',
    );
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return new LiveVoiceSessionError(LIVE_SESSION_MESSAGE.microphoneInUse, 'microphone_in_use');
  }
  return new LiveVoiceSessionError(LIVE_SESSION_MESSAGE.connectionFailed, 'microphone_failed');
}

function waitForIceGathering(peer: RTCPeerConnection, signal: AbortSignal): Promise<void> {
  if (peer.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(finish, ICE_GATHERING_TIMEOUT_MS);
    function finish() {
      window.clearTimeout(timer);
      peer.removeEventListener('icegatheringstatechange', onChange);
      signal.removeEventListener('abort', finish);
      resolve();
    }
    function onChange() {
      if (peer.iceGatheringState === 'complete') finish();
    }
    peer.addEventListener('icegatheringstatechange', onChange);
    signal.addEventListener('abort', finish, { once: true });
    if (signal.aborted) finish();
  });
}

async function closeCreatedVoiceSession(
  sessionId: string,
  session: SessionAuthority,
  body: Record<string, unknown>,
): Promise<void> {
  const token = await session.getToken();
  if (!token?.trim() || !sessionId) throw new Error('Voice cleanup authority is unavailable');
  const response = await fetch(`${LIVE_SESSION_ENDPOINT}/${encodeURIComponent(sessionId)}/close`, {
    method: 'POST',
    credentials: 'omit',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

export class LiveVoiceSession {
  readonly settlement: LiveSessionSettlement;
  readonly sessionId: string;

  private readonly callbacks: LiveVoiceSessionCallbacks;
  private readonly microphone: MediaStream;
  private readonly peer: RTCPeerConnection;
  private readonly channel: RTCDataChannel;
  private readonly audio: HTMLAudioElement;
  private context: AudioContext | null = null;
  private levelTimer: number | null = null;
  private inputLevel = 0;
  private outputLevel = 0;
  private settleTimer: number | null = null;
  private disconnectTimer: number | null = null;
  private keepaliveTimer: number | null = null;
  private lastInboundAt = Date.now();
  private lastAudioAt = 0;
  private speaking = false;
  private started = false;
  private readonly authority: RequestAuthority;
  private releaseSetup: (() => void) | null = null;
  private settlementPromise: Promise<void> | null = null;
  private closing = false;
  private disposed = false;
  private clientEventSeq = 0;
  private userTurn: { id: string; text: string; lastDeltaAt: number } | null = null;
  private assistantTurn: {
    id: string;
    text: string;
    lastDeltaAt: number;
    kind: LiveTranscriptKind;
    /** The spoken form of a typed turn, whose written answer the chat holds. */
    typed: boolean;
    /** Backend work was running at some point while this turn was spoken. */
    duringWork: boolean;
  } | null = null;
  private turnWork: { answer: string | null; searches: number; tools: string[] } = {
    answer: null,
    searches: 0,
    tools: [],
  };
  private readonly turnSources = new Map<string, LiveVoiceSource>();
  private captionNextReply = false;
  private currentBackendModel: string | null;
  private readonly idleEndMs: number | null;
  private idleEndTimer: number | null = null;
  private overlapTimer: number | null = null;
  private idleTimer: number | null = null;
  private readonly pendingDelegations = new Map<string, LiveVoiceToolActivity>();
  private readonly delegationTimers = new Map<string, number>();
  private readonly completedTools: string[] = [];
  private readonly toolDescriptors = new Map<string, LiveVoiceToolDescriptor>();
  private readonly toolBridge: LiveVoiceToolBridge;
  private closeResolve: (() => void) | null = null;
  private usageSeconds: number | null = null;
  private lastDeliveredTurnId: string | null = null;
  private pendingMuted: boolean | null = null;
  private inboundBytes = 0;
  private readonly backendMeter = new LiveVoiceBackendUsageMeter();
  private readonly progressTimers = new Map<string, number>();
  private lastCommentaryAt = Number.NEGATIVE_INFINITY;
  private readonly notedApprovals = new Set<string>();
  private playbackRequested = false;
  private appliedLanguage: string | null;
  private appliedPace: number;

  private constructor(
    microphone: MediaStream,
    peer: RTCPeerConnection,
    channel: RTCDataChannel,
    audio: HTMLAudioElement,
    created: CreateSessionResponse,
    callbacks: LiveVoiceSessionCallbacks,
    authority: RequestAuthority,
  ) {
    this.authority = authority;
    this.microphone = microphone;
    this.peer = peer;
    this.channel = channel;
    this.audio = audio;
    this.sessionId = created.sessionId;
    this.settlement = created.settlement;
    this.callbacks = callbacks;
    this.appliedLanguage = created.settings?.language ?? null;
    this.currentBackendModel = created.settings?.backendModel ?? null;
    const idleEndSeconds = created.settings?.idleEndSeconds;
    this.idleEndMs =
      typeof idleEndSeconds === 'number' && idleEndSeconds > 0 ? idleEndSeconds * 1_000 : null;
    this.appliedPace = created.settings?.pace ?? NATURAL_PACE;
    for (const tool of created.tools ?? []) this.toolDescriptors.set(tool.id, tool);
    this.toolBridge = new LiveVoiceToolBridge({
      callTool: (request) => this.callTool(request),
      send: (event) => this.send(event),
      onApprovalsChanged: (approvals) => {
        if (approvals.length > 0) this.holdDelegationTimers();
        const fresh = approvals.filter((approval) => !this.notedApprovals.has(approval.callId));
        for (const approval of fresh) this.notedApprovals.add(approval.callId);
        if (fresh.length > 0) {
          this.appendThinking(
            `Waiting for the user to approve on screen: ${fresh.map((approval) => approval.summary).join('; ')}.`,
          );
        }
        this.callbacks.onToolApprovals?.(approvals);
        this.publishToolActivity();
      },
      onToolCompleted: (name) => {
        this.completedTools.push(name);
        this.turnWork.tools.push(name);
      },
      onToolResult: (result) =>
        this.callbacks.onToolResult?.({
          callId: result.callId,
          label: this.describeTool(result.name).label,
          output: result.output,
          isError: result.isError,
          files: result.files,
        }),
    });
  }

  get level(): number {
    return Math.max(this.inputLevel, this.outputLevel);
  }

  get outputElement(): HTMLAudioElement {
    return this.audio;
  }

  static async start(options: LiveVoiceSessionOptions): Promise<LiveVoiceSession> {
    const { authority } = options;
    authority.assertCurrent();
    if (typeof RTCPeerConnection === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new LiveVoiceSessionError(LIVE_SESSION_MESSAGE.unsupported, 'unsupported');
    }
    await authority.getToken();
    authority.assertCurrent();
    let microphone: MediaStream | null = null;
    let peer: RTCPeerConnection | null = null;
    let audio: HTMLAudioElement | null = null;
    let channel: RTCDataChannel | null = null;
    let session: LiveVoiceSession | null = null;
    let created: CreateSessionResponse | null = null;
    let released = false;
    const remote = new MediaStream();
    const release = () => {
      released = true;
      microphone?.getTracks().forEach((track) => track.stop());
      remote.getTracks().forEach((track) => track.stop());
      channel?.close();
      peer?.close();
      if (audio) {
        audio.pause();
        audio.srcObject = null;
        audio.remove();
      }
    };
    const abort = () => {
      if (session?.closing && authority.session.isCurrent()) return;
      if (session) session.dispose();
      else release();
    };
    authority.signal.addEventListener('abort', abort, { once: true });
    try {
      try {
        microphone = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      } catch (error) {
        authority.assertCurrent();
        throw microphoneError(error);
      }
      authority.assertCurrent();
      peer = new RTCPeerConnection();
      audio = document.createElement('audio');
      audio.autoplay = true;
      audio.hidden = true;
      audio.srcObject = remote;
      document.body.append(audio);
      channel = peer.createDataChannel(EVENTS_CHANNEL);
      const inbox: MessageEvent[] = [];
      peer.addEventListener('track', (event) => {
        if (released || session?.closing || !authority.isCurrent()) {
          event.track.stop();
          event.streams.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
          return;
        }
        event.streams[0]?.getTracks().forEach((track) => remote.addTrack(track));
        if (event.streams.length === 0) remote.addTrack(event.track);
        session?.watchRemoteAudio(remote);
        session?.startPlayback();
      });
      channel.addEventListener('message', (event) => {
        if (released) return;
        if (session) session.handleMessage(event);
        else if (authority.isCurrent()) inbox.push(event);
      });
      const activePeer = peer;
      const mutedOnAcquire = options.isMuted?.() ?? false;
      if (mutedOnAcquire) {
        microphone.getAudioTracks().forEach((track) => {
          track.enabled = false;
        });
      }
      microphone.getTracks().forEach((track) => activePeer.addTrack(track, microphone!));
      const offer = await peer.createOffer();
      authority.assertCurrent();
      await peer.setLocalDescription(offer);
      authority.assertCurrent();
      await waitForIceGathering(peer, authority.signal);
      authority.assertCurrent();
      const sdp = peer.localDescription?.sdp;
      if (!sdp) throw new LiveVoiceSessionError(LIVE_SESSION_MESSAGE.connectionFailed, 'no_offer');
      const response = await authority.fetch(LIVE_SESSION_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sdp,
          voice: options.voice,
          conversationId: options.conversationId,
          ...(options.memoryEnabled === false ? { memoryEnabled: false } : {}),
          language: options.language ?? null,
          ...(options.pace === undefined ? {} : { pace: options.pace }),
          ...(options.reasoning ? { reasoning: options.reasoning } : {}),
          ...(options.backendModel ? { backendModel: options.backendModel } : {}),
          surface: isDesktopHost() ? 'desktop' : 'web',
          ...(options.callbacks.onStartWorkTask
            ? { clientHandoffs: [LIVE_VOICE_WORK_TASK_TOOL] }
            : {}),
        }),
      });
      if (!response.ok) throw await readLiveSessionError(response);
      created = (await response.json()) as CreateSessionResponse;
      authority.assertCurrent();
      await peer.setRemoteDescription({ type: 'answer', sdp: created.sdp });
      authority.assertCurrent();
      session = new LiveVoiceSession(
        microphone,
        peer,
        channel,
        audio,
        created,
        options.callbacks,
        authority,
      );
      session.releaseSetup = () => {
        authority.signal.removeEventListener('abort', abort);
        release();
      };
      const mutedNow = options.isMuted?.() ?? false;
      if (mutedNow || mutedOnAcquire) session.setMuted(mutedNow);
      session.watchRemoteAudio(remote);
      session.startPlayback();
      session.watchConnection();
      for (const event of inbox) session.handleMessage(event);
      authority.assertCurrent();
      if (session.disposed)
        throw new DOMException('Voice session ended during setup', 'AbortError');
      return session;
    } catch (error) {
      authority.signal.removeEventListener('abort', abort);
      if (session) session.dispose();
      release();
      if (created?.sessionId) {
        void closeCreatedVoiceSession(created.sessionId, authority.session, {
          seconds: session?.lastUsageSeconds ?? 0,
          reason: 'setup_failed',
        }).catch((cleanupError: unknown) => {
          console.warn('[voice] The created session close was not recorded:', cleanupError);
        });
      }
      throw error instanceof LiveVoiceSessionError || !authority.isCurrent()
        ? error
        : new LiveVoiceSessionError(LIVE_SESSION_MESSAGE.connectionFailed, 'connection_failed');
    }
  }

  settle(closed: LiveSessionClosed): Promise<void> {
    this.settlementPromise ??= closeCreatedVoiceSession(this.sessionId, this.authority.session, {
      seconds: closed.seconds ?? this.lastUsageSeconds ?? 0,
      reason: closed.reason,
      ...(this.lastTurnId ? { lastTurnId: this.lastTurnId } : {}),
      ...(this.backendUsage ? { backend: this.backendUsage } : {}),
    });
    return this.settlementPromise;
  }

  extend(block: number): Promise<Response> {
    return this.authority.fetch(
      `${LIVE_SESSION_ENDPOINT}/${encodeURIComponent(this.sessionId)}/extend`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ block }),
      },
    );
  }

  get microphoneLabel(): string {
    return this.microphone.getAudioTracks()[0]?.label ?? '';
  }

  get lastUsageSeconds(): number | null {
    return this.usageSeconds;
  }

  get lastTurnId(): string | null {
    return this.lastDeliveredTurnId;
  }

  get backendUsage(): LiveVoiceBackendUsage | null {
    return this.backendMeter.report();
  }

  private collectTurnWork(event: unknown): void {
    const answer = liveVoiceBackendAnswerOf(event);
    if (answer) this.turnWork.answer = answer;
    if (isLiveVoiceWebSearchDone(event)) this.turnWork.searches += 1;
    for (const source of liveVoiceSourcesOf(event)) {
      if (!this.turnSources.has(source.url)) this.turnSources.set(source.url, source);
    }
  }

  startPlayback(): void {
    if (this.playbackRequested || this.disposed) return;
    const stream = this.audio.srcObject as MediaStream | null;
    if (!stream || stream.getAudioTracks().length === 0) return;
    this.playbackRequested = true;
    void this.playAudio().then((played) => {
      if (!played) this.callbacks.onPlaybackBlocked?.();
    });
  }

  /** Called from a user gesture after the browser blocked autoplay. */
  resumePlayback(): Promise<boolean> {
    return this.playAudio();
  }

  private async playAudio(): Promise<boolean> {
    if (this.disposed || this.closing || !this.authority.isCurrent()) return false;
    try {
      await this.audio.play();
      if (this.disposed || this.closing || !this.authority.isCurrent()) {
        this.audio.pause();
        return false;
      }
      return true;
    } catch (error) {
      return !(error instanceof Error && error.name === PLAYBACK_BLOCKED_ERROR);
    }
  }

  /**
   * GPT-Live fixes the voice at startup and accepts session.update only for
   * the Responses backend, so a voice change waits for the next session.
   * Language and pace are steered through an appended instruction, the
   * documented way to change behaviour mid-session, and only when they changed.
   */
  async updateSettings(settings: LiveVoiceSettings): Promise<void> {
    if (this.closing || this.disposed || !this.authority.isCurrent()) return;
    const body: Record<string, unknown> = {};
    const instructions: string[] = [];
    if (settings.language !== undefined && settings.language !== this.appliedLanguage) {
      this.appliedLanguage = settings.language;
      body['language'] = settings.language;
      instructions.push(liveVoiceLanguageInstruction(settings.language));
    }
    if (settings.pace !== undefined && settings.pace !== this.appliedPace) {
      this.appliedPace = settings.pace;
      body['pace'] = settings.pace;
      instructions.push(
        liveVoicePaceInstruction(settings.pace) ?? 'Speak at your natural speaking pace.',
      );
    }
    if (instructions.length === 0) return;
    this.appendInstruction(instructions.join(' '));
    await this.authority
      .fetch(`${LIVE_SESSION_ENDPOINT}/${encodeURIComponent(this.sessionId)}/settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      .catch(() => undefined);
  }

  private appendInstruction(content: string): void {
    this.send({ type: 'session.instructions.append', delegation_id: null, content });
  }

  /**
   * Hands a photo or PDF to the delegated backend, the only part of the
   * session that can see one, as a Responses input item; the live model is
   * told quietly that it arrived so it can refer the user's questions to it.
   */
  async shareAttachment(file: File, downscale?: ImageDownscaler): Promise<VoiceAttachmentOutcome> {
    if (!this.started || this.disposed || this.channel.readyState !== 'open') return 'unavailable';
    if (this.toolBridge.busy) return 'busy';
    const advertised = this.peer.sctp?.maxMessageSize;
    const maxBytes =
      typeof advertised === 'number' && Number.isFinite(advertised) && advertised > 0
        ? Math.min(advertised, DEFAULT_DATA_CHANNEL_MESSAGE_BYTES)
        : DEFAULT_DATA_CHANNEL_MESSAGE_BYTES;
    const prepared = await prepareVoiceAttachment(file, maxBytes, downscale);
    if (this.closing || this.disposed || !this.authority.isCurrent()) return 'unavailable';
    if (!prepared.ok) return prepared.reason;
    const noun = prepared.kind === 'image' ? 'a photo' : 'a file';
    this.send({
      type: 'response.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [
          {
            type: 'input_text',
            text: `The user shared ${noun} named "${prepared.name}" during the voice conversation. Look at it and answer what they ask about it.`,
          },
          prepared.content,
        ],
      },
    });
    this.send({ type: 'response.create' });
    this.appendThinking(
      `The user just shared ${noun} named "${prepared.name}". The backend can see it; send questions about it there.`,
    );
    return 'shared';
  }

  /**
   * Has the live model say a typed turn's answer aloud. The typed turn ran as
   * a chat turn, admitted and billed as one, so GPT-Live only paraphrases the
   * verified answer (client delegation's session.commentary.append); its
   * speech becomes the caption, not a second answer in the transcript.
   */
  speakTypedReply(question: string, answer: string): boolean {
    if (!this.started || this.disposed || this.closing) return false;
    if (this.channel.readyState !== 'open') return false;
    const content = typedReplyCommentary(question, answer);
    if (!content) return false;
    if (this.assistantTurn) this.finalizeAssistant();
    this.captionNextReply = true;
    this.send({ type: 'session.commentary.append', delegation_id: null, content });
    return true;
  }

  /** The backend this call's searches, tools and thinking run on now. */
  get backendModel(): string | null {
    return this.currentBackendModel;
  }

  /**
   * Asks the server to move the call's delegated work to another model from
   * its next turn. Resolves to the model in use afterwards, which is the old
   * one when the server could not move it.
   */
  async switchBackend(modelId: string, reasoning?: LiveVoiceReasoning): Promise<string | null> {
    if (this.disposed || this.closing) return this.currentBackendModel;
    const response = await this.authority
      .fetch(`${LIVE_SESSION_ENDPOINT}/${encodeURIComponent(this.sessionId)}/backend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ backendModel: modelId, ...(reasoning ? { reasoning } : {}) }),
      })
      .catch(() => null);
    if (!response?.ok) return this.currentBackendModel;
    const body = (await response.json().catch(() => null)) as { backendModel?: unknown } | null;
    if (typeof body?.backendModel === 'string') this.currentBackendModel = body.backendModel;
    return this.currentBackendModel;
  }

  decideToolApproval(callId: string, decision: LiveVoiceToolDecision): Promise<void> {
    return this.toolBridge.decide(callId, decision);
  }

  private async callTool(request: LiveVoiceToolCallRequest): Promise<LiveVoiceToolCallResponse> {
    const response = await this.authority.fetch(liveVoiceToolCallPath(this.sessionId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
    if (!response.ok) throw await readLiveSessionError(response);
    const parsed = LiveVoiceToolCallResponseSchema.parse(await response.json());
    this.authority.assertCurrent();
    if (
      request.name !== LIVE_VOICE_WORK_TASK_TOOL ||
      parsed.status !== 'completed' ||
      parsed.isError
    ) {
      return parsed;
    }
    const goal = liveVoiceWorkTaskGoal(request.arguments);
    if (goal && this.callbacks.onStartWorkTask?.(goal)) {
      this.appendThinking(
        `An Work task started in the chat for: ${goal}. Its progress and result appear in the chat.`,
      );
      return parsed;
    }
    return { status: 'completed', isError: true, output: WORK_TASK_NOT_STARTED };
  }

  setMuted(muted: boolean): void {
    this.microphone.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });
    // Commands are held until the session starts, so a mute chosen while
    // connecting has to be replayed rather than dropped.
    if (!this.started) {
      this.pendingMuted = muted;
      return;
    }
    this.sendMuteState(muted);
  }

  private sendMuteState(muted: boolean): void {
    this.send({ type: muted ? 'session.input_audio.mute' : 'session.input_audio.unmute' });
  }

  async close(): Promise<LiveSessionClosed> {
    if (this.disposed) return { reason: 'disposed', seconds: this.usageSeconds };
    this.closing = true;
    this.cancelBackendWork();
    this.microphone.getTracks().forEach((track) => track.stop());
    this.audio.pause();
    let closed: LiveSessionClosed = { reason: 'close_requested', seconds: this.usageSeconds };
    if (this.channel.readyState === 'open') {
      const settled = new Promise<LiveSessionClosed | null>((resolve) => {
        const timer = window.setTimeout(() => resolve(null), CLOSE_TIMEOUT_MS);
        this.closeResolve = () => {
          window.clearTimeout(timer);
          resolve({ reason: 'close_requested', seconds: this.usageSeconds });
        };
      });
      this.send({ type: 'session.close' });
      closed = (await settled) ?? closed;
    }
    this.finalizeTurns();
    this.dispose();
    return closed;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseSetup?.();
    this.releaseSetup = null;
    this.toolBridge.dispose();
    this.stopTimers();
    this.clearIdleEnd();
    this.microphone.getTracks().forEach((track) => track.stop());
    this.channel.close();
    this.peer.close();
    this.audio.pause();
    this.audio.srcObject = null;
    this.audio.remove();
    void this.context?.close();
    this.context = null;
  }

  private send(event: Record<string, unknown>): void {
    if (
      this.disposed ||
      (event['type'] !== 'session.close' && (this.closing || !this.authority.isCurrent()))
    )
      return;
    if (this.channel.readyState !== 'open') return;
    if (!this.started && event['type'] !== 'session.close') return;
    this.clientEventSeq += 1;
    this.channel.send(
      JSON.stringify({ event_id: `${CLIENT_EVENT_PREFIX}_${this.clientEventSeq}`, ...event }),
    );
  }

  private watchConnection(): void {
    this.peer.addEventListener('connectionstatechange', () => {
      if (this.closing || this.disposed) return;
      const state = this.peer.connectionState;
      if (state === 'connected') {
        this.clearDisconnectTimer();
        this.lastInboundAt = Date.now();
        return;
      }
      if (state === 'disconnected') {
        this.disconnectTimer ??= window.setTimeout(() => {
          this.disconnectTimer = null;
          if (this.peer.connectionState === 'disconnected') this.fail(true);
        }, DISCONNECT_GRACE_MS);
        return;
      }
      if (state === 'failed' || state === 'closed') this.fail(true);
    });
    this.startKeepalive();
  }

  /**
   * A peer stuck in 'connected' with nothing arriving is the drop the connection
   * state never reports, so liveness is any inbound event, inbound audio, or
   * bytes the transport received. GPT-Live defines no ping event to ask for one.
   */
  private startKeepalive(): void {
    this.keepaliveTimer = window.setInterval(() => {
      if (this.closing || this.disposed) return;
      void this.readInboundBytes().then((bytes) => {
        if (this.closing || this.disposed) return;
        if (bytes > this.inboundBytes) {
          this.inboundBytes = bytes;
          this.lastInboundAt = Date.now();
        }
        if (this.started && Date.now() - this.lastInboundAt > KEEPALIVE_TIMEOUT_MS) {
          this.fail(true);
        }
      });
    }, KEEPALIVE_INTERVAL_MS);
  }

  private async readInboundBytes(): Promise<number> {
    try {
      const report = await this.peer.getStats();
      let total = 0;
      report.forEach((stat: { type?: string; bytesReceived?: number }) => {
        if (
          stat.type &&
          INBOUND_STAT_TYPES.has(stat.type) &&
          typeof stat.bytesReceived === 'number'
        ) {
          total += stat.bytesReceived;
        }
      });
      return total;
    } catch {
      return this.inboundBytes;
    }
  }

  private fail(recoverable = false): void {
    if (this.closing || this.disposed) return;
    this.finalizeTurns();
    const started = this.started;
    const reconnect = recoverable && started && this.callbacks.onConnectionLost;
    if (!reconnect) {
      this.callbacks.onError(
        started ? LIVE_SESSION_MESSAGE.connectionDropped : LIVE_SESSION_MESSAGE.connectionFailed,
      );
    }
    this.dispose();
    if (reconnect) this.callbacks.onConnectionLost?.(LIVE_SESSION_MESSAGE.connectionDropped);
  }

  private watchRemoteAudio(remote: MediaStream): void {
    if (
      this.disposed ||
      this.closing ||
      !this.authority.isCurrent() ||
      this.context ||
      remote.getAudioTracks().length === 0
    )
      return;
    const AudioContextCtor =
      (window as unknown as { AudioContext?: typeof AudioContext }).AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    this.context = new AudioContextCtor();
    const analyser = this.context.createAnalyser();
    analyser.fftSize = ANALYSER_FFT_SIZE;
    this.context.createMediaStreamSource(remote).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const microphoneAnalyser = this.context.createAnalyser();
    microphoneAnalyser.fftSize = ANALYSER_FFT_SIZE;
    if (this.microphone.getAudioTracks().length > 0) {
      this.context.createMediaStreamSource(this.microphone).connect(microphoneAnalyser);
    }
    const microphoneSamples = new Uint8Array(microphoneAnalyser.fftSize);
    this.levelTimer = window.setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      microphoneAnalyser.getByteTimeDomainData(microphoneSamples);
      this.outputLevel = readAnalyserLevel(samples);
      this.inputLevel = this.microphone.getAudioTracks().some((track) => track.enabled)
        ? readAnalyserLevel(microphoneSamples)
        : 0;
      const now = Date.now();
      if (this.outputLevel >= ASSISTANT_AUDIO_LEVEL) {
        this.lastAudioAt = now;
        this.lastInboundAt = now;
      }
      const active = now - this.lastAudioAt < ASSISTANT_AUDIO_HOLD_MS;
      if (active !== this.speaking) this.setSpeaking(active);
    }, LEVEL_SAMPLE_MS);
  }

  private setSpeaking(active: boolean): void {
    this.speaking = active;
    this.callbacks.onSpeaking(active);
    if (this.settleTimer !== null) {
      window.clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
    if (!active && this.assistantTurn) {
      this.settleTimer = window.setTimeout(() => {
        this.settleTimer = null;
        if (!this.speaking) this.finalizeAssistant();
      }, ASSISTANT_TURN_SETTLE_MS);
    }
  }

  private handleMessage(event: MessageEvent): void {
    this.lastInboundAt = Date.now();
    let parsed: ServerEvent;
    try {
      parsed = JSON.parse(String(event.data)) as ServerEvent;
    } catch {
      return;
    }
    if (this.disposed) return;
    if (this.closing) {
      if (!this.authority.session.isCurrent()) {
        this.dispose();
        return;
      }
      if (parsed.type === 'response.event') {
        this.backendMeter.observe(parsed['event'] as { type?: string } | undefined);
        return;
      }
      if (
        ![
          'session.closed',
          'session.usage.updated',
          'session.input_transcript.delta',
          'session.output_transcript.delta',
        ].includes(parsed.type)
      )
        return;
    } else if (!this.authority.isCurrent()) return;
    switch (parsed.type) {
      case 'session.started': {
        this.started = true;
        const pendingMuted = this.pendingMuted;
        this.pendingMuted = null;
        if (pendingMuted !== null) this.sendMuteState(pendingMuted);
        this.callbacks.onStarted();
        return;
      }
      case 'session.input_transcript.delta':
        this.appendUser(String(parsed['delta'] ?? ''));
        return;
      case 'session.output_transcript.delta':
        this.appendAssistant(String(parsed['delta'] ?? ''));
        return;
      case 'session.delegation.created': {
        const delegation = parsed['delegation'] as
          { id?: string; tool?: string; type?: string } | undefined;
        if (delegation?.id) this.beginDelegation(delegation.id, delegation.tool ?? delegation.type);
        // Speech already under way when the work starts may be only its
        // acknowledgement; it is shown as a caption until the turn ends.
        if (this.assistantTurn) {
          this.assistantTurn.duringWork = true;
          this.assistantTurn.kind = 'caption';
        }
        this.publishToolActivity();
        return;
      }
      case 'response.event': {
        const nested = parsed['event'] as { type?: string; item?: { type?: string } } | undefined;
        this.backendMeter.observe(nested);
        this.collectTurnWork(nested);
        const delegationId = parsed['delegation_id'];
        const toolId = liveVoiceFunctionCallOf(nested)?.name ?? nested?.item?.type;
        if (typeof delegationId === 'string' && toolId) this.nameDelegation(delegationId, toolId);
        this.toolBridge.observe(nested);
        if (nested?.type && DELEGATION_TERMINAL_EVENTS.has(nested.type)) {
          const succeeded = nested.type === 'response.completed';
          if (succeeded && this.toolBridge.busy) {
            this.publishToolActivity();
            return;
          }
          if (!succeeded) this.toolBridge.cancel();
          if (typeof delegationId === 'string') this.endDelegation(delegationId, succeeded);
          else
            for (const id of [...this.pendingDelegations.keys()]) this.endDelegation(id, succeeded);
          this.publishToolActivity();
        }
        return;
      }
      case 'error': {
        const error = parsed['error'] as { code?: unknown; message?: unknown } | undefined;
        this.callbacks.onProviderError?.({
          code: typeof error?.code === 'string' ? error.code : null,
          message: typeof error?.message === 'string' ? error.message : '',
        });
        return;
      }
      case 'session.paused': {
        this.callbacks.onStandby?.(true);
        if (this.idleEndMs !== null && this.idleEndTimer === null) {
          this.idleEndTimer = window.setTimeout(() => {
            this.idleEndTimer = null;
            this.callbacks.onIdleEnded?.();
          }, this.idleEndMs);
        }
        return;
      }
      case 'session.resumed': {
        this.clearIdleEnd();
        this.callbacks.onStandby?.(false);
        return;
      }
      case 'session.usage.updated': {
        const usage = parsed['usage'] as { seconds?: number } | undefined;
        if (typeof usage?.seconds === 'number') {
          this.usageSeconds = usage.seconds;
          this.callbacks.onUsage(usage.seconds);
        }
        return;
      }
      case 'session.closed': {
        const usage = parsed['usage'] as { seconds?: number } | undefined;
        if (typeof usage?.seconds === 'number') this.usageSeconds = usage.seconds;
        const reason = String(parsed['reason'] ?? 'unknown');
        if (this.closeResolve) {
          this.closeResolve();
          this.closeResolve = null;
          return;
        }
        this.finalizeTurns();
        this.callbacks.onClosed({ reason, seconds: this.usageSeconds });
        this.dispose();
        return;
      }
      default:
        return;
    }
  }

  private beginDelegation(delegationId: string, toolId: string | undefined): void {
    const descriptor = this.describeTool(toolId);
    this.pendingDelegations.set(delegationId, {
      delegationId,
      toolId: descriptor.id,
      label: descriptor.label,
      state: 'running',
      startedAt: Date.now(),
    });
    const timer = window.setTimeout(() => {
      this.delegationTimers.delete(delegationId);
      const activity = this.pendingDelegations.get(delegationId);
      if (!activity) return;
      this.pendingDelegations.set(delegationId, { ...activity, state: 'timed_out' });
      this.appendCommentary(`${activity.label} is taking longer than usual.`);
      this.publishToolActivity();
    }, descriptor.timeoutMs);
    this.delegationTimers.set(delegationId, timer);
    this.progressTimers.set(
      delegationId,
      window.setTimeout(() => {
        this.progressTimers.delete(delegationId);
        const activity = this.pendingDelegations.get(delegationId);
        if (activity?.state === 'running') this.appendCommentary(stillWorkingOn(activity.label));
      }, SPOKEN_PROGRESS_DELAY_MS),
    );
  }

  /**
   * Status for the live model to say aloud while delegated work runs. It may
   * paraphrase it; one per interval at most, so a busy turn does not chatter.
   */
  private appendCommentary(content: string): void {
    const now = Date.now();
    if (now - this.lastCommentaryAt < SPOKEN_PROGRESS_MIN_INTERVAL_MS) return;
    this.lastCommentaryAt = now;
    this.send({
      type: 'session.commentary.append',
      delegation_id: null,
      content: progressNote(content),
    });
  }

  /** Context the live model can use later without saying it now. */
  private appendThinking(content: string): void {
    this.send({
      type: 'session.thinking.append',
      delegation_id: null,
      content: progressNote(content),
    });
  }

  private holdDelegationTimers(): void {
    for (const [delegationId, timer] of this.delegationTimers) {
      window.clearTimeout(timer);
      this.delegationTimers.delete(delegationId);
      const activity = this.pendingDelegations.get(delegationId);
      if (activity) this.pendingDelegations.set(delegationId, { ...activity, state: 'running' });
    }
  }

  private nameDelegation(delegationId: string, toolId: string): void {
    const activity = this.pendingDelegations.get(delegationId);
    if (!activity || activity.toolId !== 'unknown') return;
    const descriptor = this.describeTool(toolId);
    this.pendingDelegations.set(delegationId, {
      ...activity,
      toolId: descriptor.id,
      label: descriptor.label,
    });
  }

  private endDelegation(delegationId: string, succeeded: boolean): void {
    const timer = this.delegationTimers.get(delegationId);
    if (timer !== undefined) window.clearTimeout(timer);
    this.delegationTimers.delete(delegationId);
    const progress = this.progressTimers.get(delegationId);
    if (progress !== undefined) window.clearTimeout(progress);
    this.progressTimers.delete(delegationId);
    const activity = this.pendingDelegations.get(delegationId);
    this.pendingDelegations.delete(delegationId);
    if (succeeded && activity) this.completedTools.push(activity.toolId);
  }

  private describeTool(toolId: string | undefined): LiveVoiceToolDescriptor {
    const known = toolId ? this.toolDescriptors.get(toolId) : undefined;
    if (known) return known;
    return {
      id: toolId ?? 'unknown',
      label: 'Working on it',
      timeoutMs: DEFAULT_TOOL_TIMEOUT_MS,
      requiresApproval: false,
    };
  }

  private publishToolActivity(): void {
    this.callbacks.onBackendBusy(this.pendingDelegations.size > 0 || this.toolBridge.busy);
    this.callbacks.onToolActivity?.([...this.pendingDelegations.values()]);
  }

  /**
   * GPT-Live has no command that cancels a Responses delegation; only
   * session.close cancels queued backend work. Function tools this app runs
   * are cancelled here, and the live model is told the task was stopped so it
   * does not speak a result the user no longer wants.
   */
  cancelBackendWork(): void {
    const hadWork = this.pendingDelegations.size > 0 || this.toolBridge.busy;
    for (const delegationId of [...this.pendingDelegations.keys()]) {
      this.endDelegation(delegationId, false);
    }
    this.toolBridge.cancel();
    if (hadWork && !this.closing) this.appendInstruction(TASK_STOPPED_INSTRUCTION);
    this.publishToolActivity();
  }

  private nextTurnId(): string {
    return crypto.randomUUID();
  }

  private appendUser(delta: string): void {
    if (!delta) return;
    const now = Date.now();
    if (this.assistantTurn && now - this.assistantTurn.lastDeltaAt > OVERLAP_GRACE_MS) {
      this.finalizeAssistant();
    }
    this.captionNextReply = false;
    this.userTurn ??= { id: this.nextTurnId(), text: '', lastDeltaAt: now };
    this.userTurn.text += delta;
    this.userTurn.lastDeltaAt = now;
    this.callbacks.onTranscript({
      turnId: this.userTurn.id,
      role: 'user',
      text: this.userTurn.text,
      final: false,
    });
    this.scheduleOverlapSettle();
  }

  private appendAssistant(delta: string): void {
    if (!delta) return;
    const now = Date.now();
    if (this.userTurn && now - this.userTurn.lastDeltaAt > OVERLAP_GRACE_MS) this.finalizeUser();
    if (!this.assistantTurn) {
      const typed = this.captionNextReply;
      const duringWork = this.pendingDelegations.size > 0;
      this.captionNextReply = false;
      this.assistantTurn = {
        id: this.nextTurnId(),
        text: '',
        lastDeltaAt: now,
        kind: typed || duringWork ? 'caption' : 'record',
        typed,
        duringWork,
      };
    }
    this.assistantTurn.text += delta;
    this.assistantTurn.lastDeltaAt = now;
    this.callbacks.onTranscript({
      turnId: this.assistantTurn.id,
      role: 'assistant',
      text: this.assistantTurn.text,
      final: false,
      kind: this.assistantTurn.kind,
    });
    this.scheduleOverlapSettle();
    this.scheduleAssistantIdle();
  }

  private scheduleAssistantIdle(): void {
    if (this.idleTimer !== null) window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => {
      this.idleTimer = null;
      if (!this.speaking) this.finalizeAssistant();
    }, ASSISTANT_TRANSCRIPT_IDLE_MS);
  }

  private scheduleOverlapSettle(): void {
    if (this.overlapTimer !== null) window.clearTimeout(this.overlapTimer);
    this.overlapTimer = window.setTimeout(() => {
      this.overlapTimer = null;
      const now = Date.now();
      const user = this.userTurn;
      const assistant = this.assistantTurn;
      if (!user || !assistant) return;
      if (now - user.lastDeltaAt > OVERLAP_GRACE_MS && user.lastDeltaAt < assistant.lastDeltaAt) {
        this.finalizeUser();
      } else if (
        now - assistant.lastDeltaAt > OVERLAP_GRACE_MS &&
        assistant.lastDeltaAt < user.lastDeltaAt
      ) {
        this.finalizeAssistant();
      }
    }, OVERLAP_GRACE_MS + 50);
  }

  private finalizeUser(): void {
    const turn = this.userTurn;
    this.userTurn = null;
    if (!turn || !turn.text.trim()) return;
    this.lastDeliveredTurnId = turn.id;
    this.callbacks.onTranscript({ turnId: turn.id, role: 'user', text: turn.text, final: true });
  }

  private finalizeAssistant(): void {
    if (this.idleTimer !== null) window.clearTimeout(this.idleTimer);
    this.idleTimer = null;
    const turn = this.assistantTurn;
    this.assistantTurn = null;
    if (!turn || !turn.text.trim()) return;
    this.lastDeliveredTurnId = turn.id;
    // GPT-Live starts saying the answer before the backend's response ends,
    // so the kind is settled here: a turn that has the backend's written answer
    // is the answer; speech during work without one was the acknowledgement.
    const kind: LiveTranscriptKind = turn.typed
      ? 'caption'
      : this.turnWork.answer !== null || !turn.duringWork
        ? 'record'
        : 'caption';
    const delivered: LiveTranscriptTurn = {
      turnId: turn.id,
      role: 'assistant',
      text: turn.text,
      final: true,
      kind,
      ...(kind === 'record' ? { work: this.takeTurnWork() } : {}),
    };
    this.callbacks.onTranscript(delivered);
    if (!checkSpokenSuccessClaim(turn.text, this.completedTools).verified) {
      this.callbacks.onUnverifiedClaim?.(delivered);
    }
  }

  private clearIdleEnd(): void {
    if (this.idleEndTimer !== null) window.clearTimeout(this.idleEndTimer);
    this.idleEndTimer = null;
  }

  private takeTurnWork(): LiveVoiceTurnWork {
    const work: LiveVoiceTurnWork = {
      answer: this.turnWork.answer,
      sources: [...this.turnSources.values()],
      searches: this.turnWork.searches,
      tools: [...this.turnWork.tools],
    };
    this.turnWork = { answer: null, searches: 0, tools: [] };
    this.turnSources.clear();
    return work;
  }

  private finalizeTurns(): void {
    this.finalizeUser();
    this.finalizeAssistant();
  }

  private clearDisconnectTimer(): void {
    if (this.disconnectTimer === null) return;
    window.clearTimeout(this.disconnectTimer);
    this.disconnectTimer = null;
  }

  private stopTimers(): void {
    for (const timer of this.delegationTimers.values()) window.clearTimeout(timer);
    this.delegationTimers.clear();
    for (const timer of this.progressTimers.values()) window.clearTimeout(timer);
    this.progressTimers.clear();
    if (this.levelTimer !== null) window.clearInterval(this.levelTimer);
    if (this.keepaliveTimer !== null) window.clearInterval(this.keepaliveTimer);
    if (this.settleTimer !== null) window.clearTimeout(this.settleTimer);
    if (this.overlapTimer !== null) window.clearTimeout(this.overlapTimer);
    if (this.idleTimer !== null) window.clearTimeout(this.idleTimer);
    this.keepaliveTimer = null;
    this.levelTimer = null;
    this.settleTimer = null;
    this.overlapTimer = null;
    this.idleTimer = null;
    this.clearDisconnectTimer();
  }
}
