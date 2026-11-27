import { AsyncLocalStorage } from 'node:async_hooks';

export const TURN_TIMING_SEGMENT = {
  auth: 'auth',
  turnSlot: 'turn_slot',
  gates: 'gates',
  prepare: 'prepare',
  failoverView: 'failover_view',
  secretGate: 'secret_gate',
  providerStartMark: 'provider_start_mark',
  tools: 'tools',
  runStart: 'run_start',
  durableStart: 'durable_start',
  durableOpen: 'durable_open',
  stepRestore: 'step_restore',
  stepPolicy: 'step_policy',
  loopSetup: 'loop_setup',
  stepChecks: 'step_checks',
  stepReservation: 'step_reservation',
  providerDispatch: 'provider_dispatch',
  providerConnect: 'provider_connect',
  providerFirstLine: 'provider_first_line',
  providerFirstText: 'provider_first_text',
  firstAnswerLine: 'first_answer_line',
  firstAnswerByte: 'first_answer_byte',
  unattributed: 'unattributed',
} as const;

export type TurnTimingSegment = (typeof TURN_TIMING_SEGMENT)[keyof typeof TURN_TIMING_SEGMENT];

const SEGMENT_NAMES: ReadonlySet<string> = new Set(Object.values(TURN_TIMING_SEGMENT));

export const TURN_TIMING_TOTAL = 'total';

export interface TurnTimingSnapshot {
  readonly segments: ReadonlyArray<{ readonly name: TurnTimingSegment; readonly durMs: number }>;
  readonly totalMs: number;
}

export interface TurnTimingIdentity {
  readonly turnId?: string;
  readonly provider?: string;
  readonly model?: string;
}

export interface TurnTiming {
  mark(segment: TurnTimingSegment): void;
  identify(identity: TurnTimingIdentity): void;
  identity(): TurnTimingIdentity;
  has(segment: TurnTimingSegment): boolean;
  onMark(segment: TurnTimingSegment, listener: () => void): void;
  snapshot(): TurnTimingSnapshot;
}

const MS_PRECISION = 10;

function roundMs(value: number): number {
  return Math.round(Math.max(0, value) * MS_PRECISION) / MS_PRECISION;
}

export function createTurnTiming(now: () => number = () => performance.now()): TurnTiming {
  const startedAt = now();
  let lastMarkAt = startedAt;
  const recorded: Array<{ name: TurnTimingSegment; durMs: number }> = [];
  const seen = new Set<TurnTimingSegment>();
  const listeners = new Map<TurnTimingSegment, Array<() => void>>();
  let described: TurnTimingIdentity = {};

  return {
    identify(identity) {
      described = { ...described, ...identity };
    },
    identity() {
      return described;
    },
    mark(segment) {
      if (seen.has(segment) || segment === TURN_TIMING_SEGMENT.unattributed) return;
      const at = now();
      recorded.push({ name: segment, durMs: at - lastMarkAt });
      lastMarkAt = at;
      seen.add(segment);
      const waiting = listeners.get(segment);
      if (!waiting) return;
      listeners.delete(segment);
      for (const listener of waiting) listener();
    },
    has(segment) {
      return seen.has(segment);
    },
    onMark(segment, listener) {
      if (seen.has(segment)) {
        listener();
        return;
      }
      const waiting = listeners.get(segment) ?? [];
      waiting.push(listener);
      listeners.set(segment, waiting);
    },
    snapshot() {
      const at = now();
      const segments = [
        ...recorded,
        { name: TURN_TIMING_SEGMENT.unattributed, durMs: at - lastMarkAt },
      ].map((segment) => ({ name: segment.name, durMs: roundMs(segment.durMs) }));
      const totalMs = segments.reduce((sum, segment) => sum + segment.durMs, 0);
      return { segments, totalMs: roundMs(totalMs) };
    },
  };
}

export function serverTimingHeaderValue(snapshot: TurnTimingSnapshot): string {
  return [
    ...snapshot.segments
      .filter((segment) => SEGMENT_NAMES.has(segment.name))
      .map((segment) => `${segment.name};dur=${segment.durMs}`),
    `${TURN_TIMING_TOTAL};dur=${snapshot.totalMs}`,
  ].join(', ');
}

export function turnTimingLogFields(snapshot: TurnTimingSnapshot): Record<string, number> {
  const fields: Record<string, number> = {};
  for (const segment of snapshot.segments) {
    fields[`segment.${segment.name}_ms`] = roundMs(
      (fields[`segment.${segment.name}_ms`] ?? 0) + segment.durMs,
    );
  }
  fields['totalMs'] = snapshot.totalMs;
  return fields;
}

const SSE_FRAME_END = '\n\n';
const SSE_DATA_PREFIX = 'data:';
const MAX_SCANNED_FRAME_CHARS = 256 * 1024;

function frameCarriesAnswerText(frame: string): boolean {
  const data = frame
    .split('\n')
    .filter((line) => line.startsWith(SSE_DATA_PREFIX))
    .map((line) => line.slice(SSE_DATA_PREFIX.length).trimStart())
    .join('\n');
  if (!data || data === '[DONE]') return false;
  try {
    const event = JSON.parse(data) as { choices?: Array<{ delta?: { content?: unknown } }> };
    const content = event.choices?.[0]?.delta?.content;
    return typeof content === 'string' && content.length > 0;
  } catch {
    return false;
  }
}

export function createAnswerTextDetector(): (chunk: Uint8Array) => boolean {
  const decoder = new TextDecoder();
  let pending = '';
  let found = false;
  return (chunk) => {
    if (found) return false;
    pending += decoder.decode(chunk, { stream: true });
    let end = pending.indexOf(SSE_FRAME_END);
    while (end !== -1) {
      const frame = pending.slice(0, end);
      pending = pending.slice(end + SSE_FRAME_END.length);
      if (frameCarriesAnswerText(frame)) {
        found = true;
        pending = '';
        return true;
      }
      end = pending.indexOf(SSE_FRAME_END);
    }
    if (pending.length > MAX_SCANNED_FRAME_CHARS) pending = '';
    return false;
  };
}

export function observeFirstAnswerByte(
  source: ReadableStream<Uint8Array>,
  observer: { onFirstAnswerByte(): void; onEnd(): void },
): ReadableStream<Uint8Array> {
  const reader = source.getReader();
  const detect = createAnswerTextDetector();
  let ended = false;
  const end = (): void => {
    if (ended) return;
    ended = true;
    observer.onEnd();
  };
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      let next: ReadableStreamReadResult<Uint8Array>;
      try {
        next = await reader.read();
      } catch (error) {
        end();
        controller.error(error);
        return;
      }
      if (next.done) {
        end();
        controller.close();
        return;
      }
      controller.enqueue(next.value);
      if (detect(next.value)) observer.onFirstAnswerByte();
    },
    cancel(reason) {
      end();
      return reader.cancel(reason);
    },
  });
}

const storage = new AsyncLocalStorage<TurnTiming>();

export function runWithTurnTiming<R>(timing: TurnTiming, fn: () => R): R {
  return storage.run(timing, fn);
}

export function markTurnTiming(segment: TurnTimingSegment): void {
  storage.getStore()?.mark(segment);
}

export function currentTurnTiming(): TurnTiming | null {
  return storage.getStore() ?? null;
}
