import { act, waitFor } from '@testing-library/react';
import { expect, vi, type Mocked } from 'vitest';
import type {
  HostQuickWritePanel,
  QuickWriteContext,
  QuickWriteDeviceSpeech,
  QuickWriteOutcome,
  QuickWritePanelRequest,
  QuickWriteResult,
  QuickWriteWindowReading,
} from '@agiworkforce/local-runtime-contract';
import { QUICK_WRITE_PATH } from '@agiworkforce/cloud-contracts';
import { useVoiceInputStore } from '@features/chat/stores/voice-input-store';
import { hostBridgeStub } from '@/test/host-bridge-stub';

export const SPOKEN = 'um so the launch moves to thursday';
export const CLEANED = 'The launch moves to Thursday.';

type Begin = Extract<QuickWritePanelRequest, { kind: 'begin' }>;

export class FakeTrack extends EventTarget {
  readonly kind = 'audio';
  stopped = false;

  constructor(readonly label: string) {
    super();
  }

  stop() {
    this.stopped = true;
  }

  /** The device went away, which is the only way a track ends by itself. */
  unplug() {
    this.stopped = true;
    this.dispatchEvent(new Event('ended'));
  }
}

function fakeStream(track: FakeTrack): MediaStream {
  return {
    getTracks: () => [track],
    getAudioTracks: () => [track],
  } as unknown as MediaStream;
}

/** Everything the browser's audio does here, set up again for each test. */
export const microphone = {
  label: 'Desk microphone',
  tracks: [] as FakeTrack[],
  taps: [] as FakeTap[],
  meterFails: false,
  open: vi.fn<(constraints: MediaStreamConstraints) => Promise<MediaStream>>(),
};

async function openFakeMicrophone(): Promise<MediaStream> {
  const track = new FakeTrack(microphone.label);
  microphone.tracks.push(track);
  return fakeStream(track);
}

class FakeTap {
  readonly port: { onmessage: ((event: { data: ArrayBuffer }) => void) | null } = {
    onmessage: null,
  };

  constructor() {
    if (microphone.meterFails) throw new Error('no worklet');
    microphone.taps.push(this);
  }
}

class FakeAudioContext {
  readonly audioWorklet = { addModule: async () => undefined };
  resume = async () => undefined;
  suspend = async () => undefined;
  close = async () => undefined;
  createMediaStreamSource = () => ({ connect: () => undefined, disconnect: () => undefined });
}

/** Stops by itself when its track ends, and ignores a second stop, as the standard says. */
class FakeRecorder {
  static isTypeSupported = () => true;
  state: 'inactive' | 'recording' = 'inactive';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;

  constructor(stream: MediaStream) {
    stream.getAudioTracks()[0]?.addEventListener('ended', () => this.stop());
  }

  start() {
    this.state = 'recording';
  }

  stop() {
    if (this.state === 'inactive') return;
    this.state = 'inactive';
    queueMicrotask(() => {
      this.ondataavailable?.({ data: new Blob(['sound'], { type: 'audio/webm' }) });
      this.onstop?.();
    });
  }
}

const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** The two routes the panel asks, answered apart so that neither stands in for the other. */
export const server = {
  transcribe: vi.fn<(form: FormData) => Promise<Response>>(),
  write: vi.fn<(body: Record<string, unknown>, signal: AbortSignal) => Promise<Response>>(),
  hears(text: string) {
    server.transcribe.mockImplementation(async () => answer({ text }));
  },
  writes(text: string, use: 'insert' | 'replace' | 'answer' = 'insert') {
    server.write.mockImplementation(async () => answer({ outcome: 'text', use, text, model: 'm' }));
  },
  asked: (call = 0) => server.write.mock.calls[call]?.[0],
  answer,
};

export type FakePanel = Mocked<HostQuickWritePanel> & {
  ask: (request: QuickWritePanelRequest) => Promise<void>;
  begin: (change?: Partial<Begin>) => Promise<void>;
};

/** The shell's side of the panel, with the refusals the shell itself gives. */
function fakePanel(): FakePanel {
  let send: (request: QuickWritePanelRequest) => void = () => undefined;
  const listening = new Set<number>();
  const panel = {
    onRequest: vi.fn((callback: (request: QuickWritePanelRequest) => void) => {
      send = callback;
      return () => {
        send = () => undefined;
      };
    }),
    ready: vi.fn(),
    setLayout: vi.fn(),
    setPhase: vi.fn(),
    deviceSpeech: vi.fn(async (_language: string): Promise<QuickWriteDeviceSpeech> => 'ready'),
    startSpeech: vi.fn(async (id: number, _language: string): Promise<void> => {
      listening.add(id);
    }),
    sendAudio: vi.fn((_id: number, _samples: ArrayBuffer) => undefined),
    finishSpeech: vi.fn(async (id: number): Promise<string> => {
      if (!listening.delete(id)) throw new Error('Nothing was being recognised.');
      return SPOKEN;
    }),
    context: vi.fn(async (_id: number): Promise<QuickWriteContext> => ({
      selection: '',
      selectionCut: false,
      previous: '',
      model: '',
    })),
    readWindow: vi.fn(async (_id: number): Promise<QuickWriteWindowReading> => ({
      state: 'allowed',
      text: 'Can we meet Thursday?',
    })),
    insert: vi.fn(async (_id: number, _result: QuickWriteResult): Promise<QuickWriteOutcome> => ({
      where: 'typed',
    })),
    copy: vi.fn(async (_id: number, _result: QuickWriteResult): Promise<QuickWriteOutcome> => ({
      where: 'copied',
    })),
    close: vi.fn((_id: number) => undefined),
  } satisfies HostQuickWritePanel;
  const ask = (request: QuickWritePanelRequest) => act(async () => send(request));
  const begin = (change: Partial<Begin> = {}) =>
    ask({
      kind: 'begin',
      id: 1,
      mode: 'dictate',
      handsFree: false,
      appName: 'Notes',
      cleanUp: true,
      showWords: true,
      words: [],
      engine: 'auto',
      ...change,
    });
  return { ...panel, ask, begin };
}

export function installPanel(): FakePanel {
  const panel = fakePanel();
  microphone.label = 'Desk microphone';
  microphone.tracks = [];
  microphone.taps = [];
  microphone.meterFails = false;
  microphone.open.mockReset().mockImplementation(openFakeMicrophone);
  server.transcribe.mockReset();
  server.write.mockReset();
  server.hears(SPOKEN);
  server.writes(CLEANED);
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('AudioWorkletNode', FakeTap);
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) =>
    path === QUICK_WRITE_PATH
      ? server.write(JSON.parse(String(init.body)), init.signal as AbortSignal)
      : server.transcribe(init.body as FormData),
  );
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: microphone.open },
  });
  localStorage.clear();
  useVoiceInputStore.getState().cancelListening();
  useVoiceInputStore.setState({ language: 'en-US', microphoneId: '' });
  Object.assign(window, { agiHost: hostBridgeStub({ quickWritePanel: panel }) });
  return panel;
}

export function removePanel(): void {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
  Reflect.deleteProperty(navigator, 'permissions');
  Reflect.deleteProperty(window, 'agiHost');
}

export function setMicrophonePermission(state: PermissionState): void {
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: { query: async () => ({ state }) },
  });
}

export const LOUD = 8_000;
export const SILENT = 0;

/** A tenth of a second of sound, from the microphone that was opened last. */
export async function sound(loudness = LOUD, count = microphone.taps.length): Promise<void> {
  await waitFor(() => expect(microphone.taps.length).toBeGreaterThanOrEqual(Math.max(1, count)));
  await act(async () =>
    microphone.taps
      .at(-1)
      ?.port.onmessage?.({ data: new Int16Array(1_600).fill(loudness).buffer as ArrayBuffer }),
  );
}
