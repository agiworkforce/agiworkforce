import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import {
  DURABLE_STEP_LIVENESS_INTERVAL_MS,
  DURABLE_STREAM_SILENCE_DEADLINE_MS,
  DURABLE_STREAM_WRITE_DEADLINE_MS,
} from '@/lib/deadline-policy';
import { boundDurableStreamLifetime, DURABLE_STREAM_SILENT_CODE } from '../durable-stream-bounds';
import { DURABLE_STEP_LIVENESS_FRAME, withStepLiveness } from '../durable-step-liveness';
import { readInFlightTurnVerdict } from '@/lib/hooks/inFlightTurnRecovery';

const SILENCE_MS = 40;
const BEAT_MS = 10;
const THINKS_FOR_MS = SILENCE_MS * 3;
const enc = new TextEncoder();

async function* thinksThenAnswers(): AsyncGenerator<string> {
  yield 'data: {"step":1}\n\n';
  await new Promise((resolve) => setTimeout(resolve, THINKS_FOR_MS));
  yield 'data: {"answer":"Bakery page"}\n\n';
}

async function drain(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let out = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out += dec.decode(value);
  }
  return out;
}

async function runStep(beats: boolean): Promise<{ out: string; silent: boolean }> {
  const pipe = new TransformStream<Uint8Array, Uint8Array>();
  const writer = pipe.writable.getWriter();
  let silent = false;
  const bounded = boundDurableStreamLifetime(pipe.readable, {
    silenceMs: SILENCE_MS,
    detachMs: THINKS_FOR_MS * 10,
    onSilence: async () => {
      silent = true;
    },
  });
  const read = drain(bounded);
  const step = (async () => {
    const write = (frame: string) => writer.write(enc.encode(frame)).catch(() => undefined);
    if (beats) {
      for await (const paced of withStepLiveness(thinksThenAnswers(), BEAT_MS)) {
        await write(paced.kind === 'beat' ? DURABLE_STEP_LIVENESS_FRAME : paced.value);
      }
    } else {
      for await (const frame of thinksThenAnswers()) await write(frame);
    }
    await writer.close().catch(() => undefined);
  })();
  const out = await read;
  await step;
  return { out, silent };
}

describe('withStepLiveness', () => {
  it('passes every chunk through in order and beats while the source is quiet', async () => {
    const seen: string[] = [];
    for await (const paced of withStepLiveness(thinksThenAnswers(), BEAT_MS)) {
      seen.push(paced.kind === 'beat' ? 'beat' : paced.value);
    }

    const chunks = seen.filter((entry) => entry !== 'beat');
    expect(chunks).toEqual(['data: {"step":1}\n\n', 'data: {"answer":"Bakery page"}\n\n']);
    expect(seen.indexOf('beat')).toBeGreaterThan(0);
    expect(seen.lastIndexOf('beat')).toBeLessThan(seen.length - 1);
  });

  it('ends the source when the reader stops early', async () => {
    let finished = false;
    async function* source(): AsyncGenerator<number> {
      try {
        yield 1;
        yield 2;
      } finally {
        finished = true;
      }
    }
    for await (const paced of withStepLiveness(source(), BEAT_MS)) {
      if (paced.kind === 'chunk') break;
    }

    expect(finished).toBe(true);
  });
});

describe('a durable step that is still reasoning', () => {
  it('keeps the stream open past the silence bound and delivers the answer', async () => {
    const { out, silent } = await runStep(true);

    expect(silent).toBe(false);
    expect(out).toContain('Bakery page');
    expect(out).toContain(DURABLE_STEP_LIVENESS_FRAME.trim());
    expect(out).not.toContain(DURABLE_STREAM_SILENT_CODE);
  });

  it('is still judged silent when the step itself sends nothing', async () => {
    const { out, silent } = await runStep(false);

    expect(silent).toBe(true);
    expect(out).toContain(DURABLE_STREAM_SILENT_CODE);
    expect(out).not.toContain('Bakery page');
  });

  it('beats, with its write, well inside the silence bound', () => {
    expect(DURABLE_STEP_LIVENESS_INTERVAL_MS + DURABLE_STREAM_WRITE_DEADLINE_MS).toBeLessThan(
      DURABLE_STREAM_SILENCE_DEADLINE_MS,
    );
  });
});

describe('a page reloaded while the step is still reasoning', () => {
  it('reads the run as running when its last beat is as old as a beat can get', () => {
    const oldestBeatMs = DURABLE_STEP_LIVENESS_INTERVAL_MS + DURABLE_STREAM_WRITE_DEADLINE_MS;

    expect(readInFlightTurnVerdict([{ state: 'running', staleForMs: oldestBeatMs }])).toBe(
      'running',
    );
  });

  it('still reads a run with no beat past the silence bound as stalled', () => {
    expect(
      readInFlightTurnVerdict([
        { state: 'running', staleForMs: DURABLE_STREAM_SILENCE_DEADLINE_MS + 1 },
      ]),
    ).toBe('stalled');
  });
});
