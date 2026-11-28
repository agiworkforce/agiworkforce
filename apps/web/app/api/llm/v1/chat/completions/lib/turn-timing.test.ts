import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LibLoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

import { logger } from '@/lib/logger';
import {
  createAnswerTextDetector,
  createTurnTiming,
  markTurnTiming,
  observeFirstAnswerByte,
  runWithTurnTiming,
  serverTimingHeaderValue,
  TURN_TIMING_SEGMENT,
  turnTimingLogFields,
} from './turn-timing';
import { createTurnTimingReporter, SERVER_TIMING_HEADER } from './turn-timing-report';
type LibLoggerModule = typeof import('@/lib/logger');

function clock(...readings: number[]): () => number {
  const queue = [...readings];
  return () => queue.shift() ?? readings[readings.length - 1]!;
}

const encoder = new TextEncoder();

function textFrame(content: string): string {
  return `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content } }] })}\n\n`;
}

describe('turn timing', () => {
  it('splits the turn into contiguous segments that sum to the total', () => {
    const timing = createTurnTiming(clock(0, 12, 30, 31.5, 100));
    timing.mark(TURN_TIMING_SEGMENT.auth);
    timing.mark(TURN_TIMING_SEGMENT.gates);
    timing.mark(TURN_TIMING_SEGMENT.prepare);

    const snapshot = timing.snapshot();

    expect(snapshot.segments).toEqual([
      { name: 'auth', durMs: 12 },
      { name: 'gates', durMs: 18 },
      { name: 'prepare', durMs: 1.5 },
      { name: 'unattributed', durMs: 68.5 },
    ]);
    expect(snapshot.totalMs).toBe(100);
    expect(snapshot.segments.reduce((sum, segment) => sum + segment.durMs, 0)).toBe(
      snapshot.totalMs,
    );
  });

  it('keeps the first occurrence of a segment so later provider steps do not re-split the turn', () => {
    const timing = createTurnTiming(clock(0, 10, 20, 50));
    timing.mark(TURN_TIMING_SEGMENT.stepChecks);
    timing.mark(TURN_TIMING_SEGMENT.stepChecks);
    timing.mark(TURN_TIMING_SEGMENT.firstAnswerLine);

    expect(timing.snapshot().segments.map((segment) => segment.name)).toEqual([
      'step_checks',
      'first_answer_line',
      'unattributed',
    ]);
  });

  it('notifies a listener once when its segment is marked, and at once if it already was', () => {
    const timing = createTurnTiming(clock(0, 5));
    const before = vi.fn();
    timing.onMark(TURN_TIMING_SEGMENT.firstAnswerLine, before);
    timing.mark(TURN_TIMING_SEGMENT.firstAnswerLine);
    timing.mark(TURN_TIMING_SEGMENT.firstAnswerLine);
    const after = vi.fn();
    timing.onMark(TURN_TIMING_SEGMENT.firstAnswerLine, after);

    expect(before).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('marks only the timing bound to the current async context', async () => {
    const bound = createTurnTiming(clock(0, 7, 9));
    markTurnTiming(TURN_TIMING_SEGMENT.auth);
    await runWithTurnTiming(bound, async () => {
      await Promise.resolve();
      markTurnTiming(TURN_TIMING_SEGMENT.auth);
    });

    expect(bound.has(TURN_TIMING_SEGMENT.auth)).toBe(true);
  });

  it('writes a Server-Timing value of segment names and durations only', () => {
    const timing = createTurnTiming(clock(0, 3, 10));
    timing.identify({ turnId: 'agi.chat.web.send.secret-turn', model: 'gpt-test' });
    timing.mark(TURN_TIMING_SEGMENT.auth);

    const header = serverTimingHeaderValue(timing.snapshot());

    expect(header).toBe('auth;dur=3, unattributed;dur=7, total;dur=10');
    expect(header).not.toContain('secret-turn');
    expect(header).not.toContain('gpt-test');
    for (const entry of header.split(', ')) {
      expect(entry).toMatch(/^[a-z_]+;dur=\d+(\.\d)?$/);
    }
  });

  it('flattens the snapshot into log fields that sum to the total', () => {
    const timing = createTurnTiming(clock(0, 4, 9));
    timing.mark(TURN_TIMING_SEGMENT.auth);

    expect(turnTimingLogFields(timing.snapshot())).toEqual({
      'segment.auth_ms': 4,
      'segment.unattributed_ms': 5,
      totalMs: 9,
    });
  });
});

describe('answer text detection on the event stream', () => {
  it('finds the first content delta even when its frame is split across chunks', () => {
    const detect = createAnswerTextDetector();
    const frame = textFrame('Hello');

    expect(detect(encoder.encode(': durable-open\n\n'))).toBe(false);
    expect(
      detect(
        encoder.encode(
          `data: ${JSON.stringify({ choices: [{ delta: { x_agent_event: { type: 'lifecycle' } } }] })}\n\n`,
        ),
      ),
    ).toBe(false);
    expect(detect(encoder.encode(textFrame('')))).toBe(false);
    expect(detect(encoder.encode(frame.slice(0, 20)))).toBe(false);
    expect(detect(encoder.encode(frame.slice(20)))).toBe(true);
    expect(detect(encoder.encode(textFrame('again')))).toBe(false);
  });
});

describe('first answer byte observation', () => {
  it('hands each chunk on as it arrives, without waiting for the next one', async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const source = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(encoder.encode(textFrame('Hi')));
        await held;
        controller.enqueue(encoder.encode(textFrame(' there')));
        controller.close();
      },
    });
    const onFirstAnswerByte = vi.fn();
    const onEnd = vi.fn();
    const reader = observeFirstAnswerByte(source, { onFirstAnswerByte, onEnd }).getReader();

    const first = await reader.read();

    expect(new TextDecoder().decode(first.value)).toBe(textFrame('Hi'));
    expect(onFirstAnswerByte).toHaveBeenCalledTimes(1);
    expect(onEnd).not.toHaveBeenCalled();
    release();
    await reader.read();
    expect((await reader.read()).done).toBe(true);
    expect(onFirstAnswerByte).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('reports the end and cancels the source when the reader goes away', async () => {
    const cancel = vi.fn();
    const source = new ReadableStream<Uint8Array>({ pull() {}, cancel });
    const onEnd = vi.fn();
    const stream = observeFirstAnswerByte(source, { onFirstAnswerByte: vi.fn(), onEnd });

    await stream.cancel('client gone');

    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith('client gone');
  });
});

describe('turn timing reporter', () => {
  it('sets Server-Timing on the stream response and logs once at the first answer byte', async () => {
    const timing = createTurnTiming(clock(0, 5, 40, 41, 200, 201, 202));
    timing.identify({ turnId: 'turn-1', provider: 'openai', model: 'gpt-test' });
    timing.mark(TURN_TIMING_SEGMENT.auth);
    timing.mark(TURN_TIMING_SEGMENT.durableOpen);
    const reporter = createTurnTimingReporter(timing, () => ({ 'phase.auth_gate_ms': 5 }));
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(': durable-open\n\n'));
          controller.enqueue(encoder.encode(textFrame('Hi')));
          controller.close();
        },
      }),
      { headers: { 'Content-Type': 'text/event-stream', 'X-AGI-Tool-Loop': 'durable' } },
    );

    const served = reporter.finish(response);
    expect(served.headers.get(SERVER_TIMING_HEADER)).toMatch(/^auth;dur=5, durable_open;dur=35/);
    vi.mocked(logger.info).mockClear();
    const body = await new Response(served.body).text();

    expect(body).toBe(`: durable-open\n\n${textFrame('Hi')}`);
    const events = vi
      .mocked(logger.info)
      .mock.calls.map((call) => call[0] as Record<string, unknown>)
      .filter((fields) => fields['event'] === 'chat_turn_timing');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      turnId: 'turn-1',
      transport: 'durable',
      answered: true,
      'phase.auth_gate_ms': 5,
    });
    expect(events[0]).toHaveProperty(['segment.first_answer_byte_ms']);
    expect(events[0]!['firstAnswerByteMs']).toBe(events[0]!['totalMs']);
  });

  it('logs a refused JSON turn at once, with no first answer byte', () => {
    const timing = createTurnTiming(clock(0, 2, 3));
    timing.mark(TURN_TIMING_SEGMENT.auth);
    vi.mocked(logger.info).mockClear();

    const served = createTurnTimingReporter(timing, () => ({})).finish(
      Response.json({ error: { code: 'insufficient_credits' } }, { status: 402 }),
    );

    expect(served.headers.get(SERVER_TIMING_HEADER)).toContain('total;dur=');
    expect(vi.mocked(logger.info).mock.calls[0]![0]).toMatchObject({
      event: 'chat_turn_timing',
      status: 402,
      transport: 'json',
      answered: false,
    });
  });
});
