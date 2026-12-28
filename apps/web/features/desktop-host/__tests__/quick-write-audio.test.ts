import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeTrack } from './quick-write-harness';

const log: string[] = [];
let moduleFails = false;
let contexts = 0;

class FakeContext {
  readonly audioWorklet = {
    addModule: async (path: string) => {
      log.push(`load ${path}`);
      if (moduleFails) throw new Error('offline');
    },
  };
  constructor(readonly options: AudioContextOptions) {
    contexts += 1;
  }
  resume = async () => void log.push('resume');
  suspend = async () => void log.push('suspend');
  close = async () => void log.push('close');
  createMediaStreamSource = () => ({
    connect: () => log.push('connect'),
    disconnect: () => log.push('disconnect'),
  });
}

class FakeNode {
  static last: FakeNode;
  readonly port: { onmessage: ((event: { data: ArrayBuffer }) => void) | null } = {
    onmessage: null,
  };
  constructor(
    readonly context: FakeContext,
    readonly name: string,
  ) {
    FakeNode.last = this;
  }
}

/** The module keeps one audio context, so each test takes a fresh copy of it. */
async function load() {
  vi.resetModules();
  return import('../lib/quick-write-audio');
}

beforeEach(() => {
  log.length = 0;
  contexts = 0;
  moduleFails = false;
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('AudioWorkletNode', FakeNode);
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('reading a microphone', () => {
  it('loads its module once, before the first press', async () => {
    const { prepareSpeechTap, tapSpeech } = await load();
    await prepareSpeechTap();
    const stream = {} as MediaStream;
    await tapSpeech(stream, () => undefined);
    await tapSpeech(stream, () => undefined);
    expect(contexts).toBe(1);
    expect(log.filter((entry) => entry.startsWith('load'))).toEqual(['load /audio/speech-tap.js']);
    expect(FakeNode.last.name).toBe('speech-tap');
    expect(FakeNode.last.context.options.sampleRate).toBe(16_000);
  });

  it('tries again after it could not be loaded', async () => {
    const { prepareSpeechTap } = await load();
    moduleFails = true;
    await expect(prepareSpeechTap()).rejects.toThrow('offline');
    expect(log).toContain('close');
    moduleFails = false;
    await expect(prepareSpeechTap()).resolves.toBeInstanceOf(FakeContext);
    expect(contexts).toBe(2);
  });

  it('hands the sound over until it is stopped', async () => {
    const { tapSpeech } = await load();
    const heard = vi.fn();
    const tap = await tapSpeech({} as MediaStream, heard);
    expect(log.slice(-2)).toEqual(['resume', 'connect']);
    const samples = new ArrayBuffer(4);
    FakeNode.last.port.onmessage?.({ data: samples });
    expect(heard).toHaveBeenCalledExactlyOnceWith(samples);

    tap.stop();
    expect(log.slice(-2)).toEqual(['disconnect', 'suspend']);
    FakeNode.last.port.onmessage?.({ data: samples });
    expect(heard).toHaveBeenCalledOnce();
  });
});

describe('the microphone itself', () => {
  it.each([
    ['the chosen one', 'usb-1', { ideal: 'usb-1' }],
    ['the one macOS uses', '', undefined],
  ])('opens %s', async (_name, id, deviceId) => {
    const getUserMedia = vi.fn(async (_constraints: MediaStreamConstraints) => ({}) as MediaStream);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    const { openMicrophone } = await load();
    await openMicrophone(id);
    const audio = getUserMedia.mock.lastCall?.[0].audio as MediaTrackConstraints;
    expect(audio.deviceId).toEqual(deviceId);
    expect(audio.noiseSuppression).toBe(true);
  });

  it('is let go with every track, and there may be none', async () => {
    const { closeMicrophone } = await load();
    const tracks = [new FakeTrack('a'), new FakeTrack('b')];
    closeMicrophone({ getTracks: () => tracks } as unknown as MediaStream);
    expect(tracks.map((track) => track.stopped)).toEqual([true, true]);
    expect(() => closeMicrophone(null)).not.toThrow();
  });
});

it('measures how loud speech is, from silence to one', async () => {
  const { speechLevel } = await load();
  expect(speechLevel(new Int16Array())).toBe(0);
  expect(speechLevel(new Int16Array(100))).toBe(0);
  expect(speechLevel(new Int16Array(100).fill(0x7fff))).toBe(1);
  const quiet = speechLevel(new Int16Array(100).fill(300));
  const louder = speechLevel(new Int16Array(100).fill(-3_000));
  expect(quiet).toBeGreaterThan(0);
  expect(louder).toBeGreaterThan(quiet);
  expect(louder).toBeLessThan(1);
});
