import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
type ShikiModule = typeof import('../shikiHighlighter');

vi.mock('../shikiHighlighter', async (importOriginal) => ({
  ...(await importOriginal<ShikiModule>()),
  readHighlightCache: () => null,
  highlightToLines: () => new Promise<null>(() => undefined),
}));

const { StreamingMarkdownContent } = await import('../StreamingMarkdownContent');
const { longStreamAnswer } = await import('../__fixtures__/longStreamAnswer');
const { createRng } = await import('../__fixtures__/markdownStreamCorpus');

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FRAME_MS = 16;
const CHARS_PER_FRAME = 23;
const LONG_ANSWER_WORDS = 5000;
const HEADPHONES_ANSWER_CHARS = 2570;
const MS_PER_SECOND = 1000;
const RECEIVED_CHARS_PER_SECOND = 245;
const ARRIVAL_SEED = 26;
const FRAMES_PER_SECOND = MS_PER_SECOND / FRAME_MS;
const ARRIVAL_CHANCE = RECEIVED_CHARS_PER_SECOND / (CHARS_PER_FRAME * FRAMES_PER_SECOND);
const MEASURE_TIMEOUT_MS = 240_000;
const MIN_UPDATES_PER_SECOND = 3.5;
const MAX_UPDATES_PER_SECOND = 5;

interface Cadence {
  readonly updates: number;
  readonly mutatingCommits: number;
  readonly simulatedMs: number;
  readonly updatesPerSecond: number;
  readonly commitsPerSecond: number;
  readonly medianChars: number;
  readonly medianGapMs: number;
  readonly wallMs: number;
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function measureCadence(source: string): Cadence {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const observer = new MutationObserver(() => undefined);
  observer.observe(container, { subtree: true, childList: true, characterData: true });
  const wallStart = Date.now();
  const growth: number[] = [];
  const gaps: number[] = [];
  let mutatingCommits = 0;
  let painted = 0;
  let lastGrowthAt = 0;
  let simulatedMs = 0;

  const sample = () => {
    if (observer.takeRecords().length > 0) mutatingCommits += 1;
    const length = container.textContent?.length ?? 0;
    if (length > painted) {
      growth.push(length - painted);
      if (growth.length > 1) gaps.push(simulatedMs - lastGrowthAt);
      lastGrowthAt = simulatedMs;
      painted = length;
    }
  };

  act(() => root.render(<StreamingMarkdownContent content="" isStreaming announce={false} />));
  const arrives = createRng(ARRIVAL_SEED);
  let end = 0;
  while (end < source.length) {
    if (arrives() < ARRIVAL_CHANCE) {
      end += CHARS_PER_FRAME;
      const content = source.slice(0, end);
      act(() =>
        root.render(<StreamingMarkdownContent content={content} isStreaming announce={false} />),
      );
    }
    act(() => {
      vi.advanceTimersByTime(FRAME_MS);
    });
    simulatedMs += FRAME_MS;
    sample();
  }
  act(() =>
    root.render(<StreamingMarkdownContent content={source} isStreaming={false} announce={false} />),
  );
  sample();

  const wallMs = Date.now() - wallStart;
  observer.disconnect();
  act(() => root.unmount());
  container.remove();
  const seconds = simulatedMs / MS_PER_SECOND;
  return {
    updates: growth.length,
    mutatingCommits,
    simulatedMs,
    updatesPerSecond: growth.length / seconds,
    commitsPerSecond: mutatingCommits / seconds,
    medianChars: median(growth),
    medianGapMs: median(gaps),
    wallMs,
  };
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('streaming reveal cadence', () => {
  it(
    'reports the cadence of a 250-word answer and a 5,000-word answer',
    () => {
      const long = longStreamAnswer(LONG_ANSWER_WORDS);
      const short = long.slice(0, HEADPHONES_ANSWER_CHARS);
      const shortCadence = measureCadence(short);
      const longCadence = measureCadence(long);
      console.debug(
        `[reveal-cadence] ${JSON.stringify({ short: shortCadence, long: { ...longCadence, chars: long.length } })}`,
      );
      for (const cadence of [shortCadence, longCadence]) {
        expect(cadence.updatesPerSecond).toBeGreaterThanOrEqual(MIN_UPDATES_PER_SECOND);
        expect(cadence.updatesPerSecond).toBeLessThanOrEqual(MAX_UPDATES_PER_SECOND);
        expect(cadence.commitsPerSecond).toBeLessThanOrEqual(MAX_UPDATES_PER_SECOND);
        expect(cadence.medianChars).toBeGreaterThan(CHARS_PER_FRAME);
      }
    },
    MEASURE_TIMEOUT_MS,
  );
});
