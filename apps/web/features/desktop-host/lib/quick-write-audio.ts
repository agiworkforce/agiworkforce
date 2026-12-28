const SPEECH_SAMPLE_RATE = 16_000;
const TAP_MODULE = '/audio/speech-tap.js';
const LOUDEST = 0x7fff;

export interface SpeechTap {
  stop(): void;
}

/** How loud a stretch of speech is, from 0 to 1, for the bars that show it. */
export function speechLevel(samples: Int16Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (const sample of samples) sum += (sample / LOUDEST) ** 2;
  return Math.min(1, Math.sqrt(sum / samples.length) * 4);
}

let prepared: Promise<AudioContext> | null = null;

/**
 * Loads what reading a microphone needs, once. A press then starts without a
 * request to the server, which also keeps speech on this Mac working offline.
 */
export function prepareSpeechTap(): Promise<AudioContext> {
  prepared ??= (async () => {
    const context = new AudioContext({ sampleRate: SPEECH_SAMPLE_RATE });
    try {
      await context.audioWorklet.addModule(TAP_MODULE);
      return context;
    } catch (error) {
      prepared = null;
      void context.close();
      throw error;
    }
  })();
  return prepared;
}

/**
 * Hands over a microphone's sound as 16 kHz mono 16-bit samples, a tenth of a
 * second at a time. It reads the stream and never keeps or stops it.
 */
export async function tapSpeech(
  stream: MediaStream,
  heard: (samples: ArrayBuffer) => void,
): Promise<SpeechTap> {
  const context = await prepareSpeechTap();
  await context.resume();
  const source = context.createMediaStreamSource(stream);
  const tap = new AudioWorkletNode(context, 'speech-tap', { numberOfOutputs: 0 });
  tap.port.onmessage = (event: MessageEvent<ArrayBuffer>) => heard(event.data);
  source.connect(tap);
  return {
    stop() {
      tap.port.onmessage = null;
      source.disconnect();
      void context.suspend();
    },
  };
}

export function openMicrophone(microphoneId: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      ...(microphoneId ? { deviceId: { ideal: microphoneId } } : {}),
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
}

export function closeMicrophone(stream: MediaStream | null): void {
  for (const track of stream?.getTracks() ?? []) track.stop();
}
