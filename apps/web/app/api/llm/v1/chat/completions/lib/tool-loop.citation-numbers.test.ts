import { beforeEach, describe, expect, it, vi } from 'vitest';
import { projectPersistedMessageMetadata } from '@agiworkforce/cloud-contracts';
import {
  citationForMarker,
  citedSourcesFirst,
  collectMessageResearchSources,
} from '@agiworkforce/unified-chat/message-sources';
type ScanModule0 = typeof import('undici');
type TypesModule = typeof import('@agiworkforce/types');

const dnsMocks = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock('undici', async (importOriginal) => {
  // pinnedPublicFetch calls undici's own fetch; route it back to the stubbed
  // global so the tests drive every request, and keep the rest of undici real.
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    fetch: (...args: unknown[]) =>
      (globalThis.fetch as unknown as (...a: unknown[]) => unknown)(...args),
  };
});

vi.mock('node:dns/promises', () => ({
  default: { lookup: dnsMocks.lookup },
  lookup: dnsMocks.lookup,
}));

const factoryMocks = vi.hoisted(() => ({ streamRequest: vi.fn() }));
vi.mock('./tool-loop-anthropic', () => ({
  buildToolLoopStream: factoryMocks.streamRequest,
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));

// Production routes run read-only calls side by side; the fixture route has no
// harness, so it is given one that does, or every call would run in turn.
vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<TypesModule>();
  return {
    ...actual,
    getRegistryRoute: (routeId: string) =>
      actual.getRegistryRoute(routeId) ?? { harnessId: 'parallel-fixture' },
    harnessFeatureImplemented: (harnessId: string, feature: string) =>
      harnessId === 'parallel-fixture' || actual.harnessFeatureImplemented(harnessId, feature),
  };
});

import { createCallOrderTurnstile, runToolLoop } from './tool-loop';
import { AssistantTurnSourceCollector } from './assistant-turn-sources';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

// No operator switch is defined here; the store read is kept off the stubbed network.
vi.mock('@/lib/feature-flags/capability-gate', async (importOriginal) => ({
  ...(await importOriginal<CapabilityGateModule>()),
  assertCapabilityAvailable: vi.fn(async () => undefined),
}));
import { urlFetchToolDef } from '@/lib/url-fetch/url-fetch-tool';
import { webSearchToolDef } from '@/lib/web-search/web-search-tool';
type CapabilityGateModule = typeof import('@/lib/feature-flags/capability-gate');

function sseStream(events: unknown[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const payload = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n';
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });
}

function parallelToolCallStream(
  calls: Array<{ toolName: string; args: Record<string, unknown>; callId: string }>,
): ReadableStream<Uint8Array> {
  return sseStream([
    {
      choices: [
        {
          delta: {
            tool_calls: calls.map((c, index) => ({
              index,
              id: c.callId,
              type: 'function',
              function: { name: c.toolName, arguments: JSON.stringify(c.args) },
            })),
          },
          index: 0,
        },
      ],
      model: 'test-model',
    },
    { choices: [{ delta: {}, finish_reason: 'tool_calls', index: 0 }], model: 'test-model' },
  ]);
}

function finalAnswerStream(text: string): ReadableStream<Uint8Array> {
  return sseStream([
    { choices: [{ delta: { content: text }, index: 0 }], model: 'test-model' },
    { choices: [{ delta: {}, finish_reason: 'stop', index: 0 }], model: 'test-model' },
  ]);
}

function makeProcessed(tools: unknown[]): ProcessedRequest {
  const messages = [{ role: 'user', content: 'Compare the iPhone 17 Pro and the Pixel 10 Pro.' }];
  return {
    provider: 'xai',
    requestedModel: 'test-model',
    chatRequest: { model: 'test-model', messages, stream: true, web_search: true },
    llmRequest: { model: 'test-model', messages, max_tokens: 256, stream: true, tools },
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
  } as unknown as ProcessedRequest;
}

async function collect(gen: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let out = '';
  for await (const chunk of gen) out += decoder.decode(chunk);
  return out;
}

const SEARCH_RESULTS: Record<string, Array<{ title: string; url: string; snippet: string }>> = {
  iphone: [
    {
      title: 'iPhone 17 Pro specs',
      url: 'https://www.apple.com/iphone-17-pro/specs/',
      snippet: 'A19 Pro',
    },
    {
      title: 'Apple newsroom',
      url: 'https://www.apple.com/newsroom/iphone-17-pro/',
      snippet: 'news',
    },
  ],
  pixel: [
    { title: 'Pixel 10 Pro', url: 'https://store.google.com/product/pixel_10_pro', snippet: 'G5' },
    {
      title: 'Pixel 10 Pro specs',
      url: 'https://store.google.com/product/pixel_10_pro_specs',
      snippet: 'specs',
    },
  ],
};

/** The slower call is listed first, so it finishes after the call listed second. */
function searchBackend(delayedQuery: string) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (url === 'https://api.perplexity.ai/search') {
      const query = (JSON.parse(String(init?.body)) as { query: string }).query;
      if (query === delayedQuery) await new Promise((resolve) => setTimeout(resolve, 40));
      return new Response(JSON.stringify({ results: SEARCH_RESULTS[query] ?? [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(
      '<html><head><title>Apple newsroom</title></head><body>iPhone 17 Pro press release</body></html>',
      { status: 200, headers: { 'content-type': 'text/html' } },
    );
  });
}

function toolResultTexts(output: string): string[] {
  return output
    .split('\n')
    .filter((line) => line.startsWith('data: {'))
    .flatMap((line) => {
      const payload = JSON.parse(line.slice('data: '.length)) as {
        choices?: Array<{ delta?: { x_tool_result?: { content?: unknown } } }>;
      };
      const content = payload.choices?.[0]?.delta?.x_tool_result?.content;
      return typeof content === 'string' ? [content] : [];
    });
}

/** Every `n. Title\n   url` pair a search result showed the model. */
function numbersTheModelSaw(texts: readonly string[]): Map<number, string> {
  const seen = new Map<number, string>();
  for (const text of texts) {
    for (const match of text.matchAll(/^(\d+)\. .*\n\s+(https?:\/\/\S+)/gm)) {
      seen.set(Number(match[1]), match[2]!);
    }
    // A fetched page arrives as `Source [n]`, the fence's own tag and comment lines, then `Fetched <url>`.
    const lines = text.split('\n');
    lines.forEach((line, index) => {
      const source = /^Source \[(\d+)\]$/.exec(line);
      if (!source) return;
      let next = index + 1;
      while (lines[next]?.startsWith('<')) next += 1;
      const fetched = /^Fetched (https?:\/\/\S+)/.exec(lines[next] ?? '');
      if (fetched) seen.set(Number(source[1]), fetched[1]!);
    });
  }
  return seen;
}

function persistedSources(output: string) {
  const collector = new AssistantTurnSourceCollector();
  collector.ingestWireBytes(new TextEncoder().encode(output));
  return collector.snapshot() ?? [];
}

beforeEach(() => {
  factoryMocks.streamRequest.mockReset();
  dnsMocks.lookup.mockReset();
  dnsMocks.lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
});

describe('one citation number per source for the whole turn', () => {
  it('numbers parallel searches in call order and persists those numbers when they finish out of order', async () => {
    factoryMocks.streamRequest
      .mockResolvedValueOnce(
        parallelToolCallStream([
          { toolName: 'web_search', args: { query: 'iphone' }, callId: 'call_iphone' },
          { toolName: 'web_search', args: { query: 'pixel' }, callId: 'call_pixel' },
        ]),
      )
      .mockResolvedValueOnce(finalAnswerStream('Apple A19 Pro [1]. Google Tensor G5 [3].'));
    vi.stubGlobal('fetch', searchBackend('iphone'));
    vi.stubEnv('PERPLEXITY_API_KEY', 'pplx-test-key');

    try {
      const output = await collect(
        runToolLoop(makeProcessed([webSearchToolDef()]), { approvalMode: 'auto' }),
      );
      const shown = numbersTheModelSaw(toolResultTexts(output));
      // The call listed second finished first, yet the call listed first still
      // holds [1] and [2]: numbers follow the order the model asked in.
      expect(shown.get(1)).toBe('https://www.apple.com/iphone-17-pro/specs/');
      expect(shown.get(2)).toBe('https://www.apple.com/newsroom/iphone-17-pro/');
      expect(shown.get(3)).toBe('https://store.google.com/product/pixel_10_pro');
      expect(shown.get(4)).toBe('https://store.google.com/product/pixel_10_pro_specs');

      const stored = persistedSources(output);
      for (const [number, url] of shown) {
        expect(stored.find((source) => source.position === number)?.url).toBe(url);
      }

      const { citationsByMarker, searchSources } = collectMessageResearchSources({
        searchResults: stored.map((source) => ({ ...source })),
      });
      for (const [number, url] of shown) {
        const cited = citationsByMarker.find((source) => source.citationIndex === number);
        expect(cited?.url).toBe(url);
      }
      expect(searchSources.map((source) => source.citationIndex)).toEqual([1, 2, 3, 4]);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it('gives a page fetched first the first number even when a later search finishes before it', async () => {
    factoryMocks.streamRequest
      .mockResolvedValueOnce(
        parallelToolCallStream([
          {
            toolName: 'url_fetch',
            args: { url: 'https://www.apple.com/newsroom/iphone-17-pro/' },
            callId: 'call_fetch_first',
          },
          { toolName: 'web_search', args: { query: 'pixel' }, callId: 'call_search_second' },
        ]),
      )
      .mockResolvedValueOnce(finalAnswerStream('A19 Pro [1]. Tensor G5 [2].'));
    const backend = searchBackend('none');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url !== 'https://api.perplexity.ai/search') {
          await new Promise((resolve) => setTimeout(resolve, 40));
        }
        return backend(url, init);
      }),
    );
    vi.stubEnv('PERPLEXITY_API_KEY', 'pplx-test-key');

    try {
      const output = await collect(
        runToolLoop(makeProcessed([webSearchToolDef(), urlFetchToolDef()]), {
          approvalMode: 'auto',
        }),
      );
      const shown = numbersTheModelSaw(toolResultTexts(output));
      expect(shown.get(1)).toBe('https://www.apple.com/newsroom/iphone-17-pro/');
      expect(shown.get(2)).toBe('https://store.google.com/product/pixel_10_pro');
      expect(shown.get(3)).toBe('https://store.google.com/product/pixel_10_pro_specs');
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it('lets later calls take numbers when an earlier call in the batch fails', async () => {
    factoryMocks.streamRequest
      .mockResolvedValueOnce(
        parallelToolCallStream([
          { toolName: 'web_search', args: { query: 'broken' }, callId: 'call_broken' },
          { toolName: 'web_search', args: { query: 'pixel' }, callId: 'call_pixel' },
        ]),
      )
      .mockResolvedValueOnce(finalAnswerStream('Tensor G5 [1].'));
    const backend = searchBackend('none');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const query =
          url === 'https://api.perplexity.ai/search'
            ? (JSON.parse(String(init?.body)) as { query: string }).query
            : '';
        if (query === 'broken') {
          await new Promise((resolve) => setTimeout(resolve, 40));
          return new Response('upstream error', { status: 500 });
        }
        return backend(url, init);
      }),
    );
    vi.stubEnv('PERPLEXITY_API_KEY', 'pplx-test-key');

    try {
      const output = await collect(
        runToolLoop(makeProcessed([webSearchToolDef()]), { approvalMode: 'auto' }),
      );
      const shown = numbersTheModelSaw(toolResultTexts(output));
      expect(shown.get(1)).toBe('https://store.google.com/product/pixel_10_pro');
      expect(shown.get(2)).toBe('https://store.google.com/product/pixel_10_pro_specs');
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it('numbers a later search before its own deadline when an earlier search hangs', async () => {
    factoryMocks.streamRequest
      .mockResolvedValueOnce(
        parallelToolCallStream([
          { toolName: 'web_search', args: { query: 'hangs' }, callId: 'call_hangs' },
          { toolName: 'web_search', args: { query: 'pixel' }, callId: 'call_pixel' },
        ]),
      )
      .mockResolvedValueOnce(finalAnswerStream('Tensor G5 [1].'));
    const backend = searchBackend('none');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const query =
          url === 'https://api.perplexity.ai/search'
            ? (JSON.parse(String(init?.body)) as { query: string }).query
            : '';
        if (query === 'hangs') {
          return new Promise<Response>((_, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          });
        }
        return backend(url, init);
      }),
    );
    vi.stubEnv('PERPLEXITY_API_KEY', 'pplx-test-key');

    try {
      const output = await collect(
        runToolLoop(makeProcessed([webSearchToolDef()]), {
          approvalMode: 'auto',
          inFlightWindowMs: 4_000,
        }),
      );
      const texts = toolResultTexts(output);
      const shown = numbersTheModelSaw(texts);
      expect(shown.get(1)).toBe('https://store.google.com/product/pixel_10_pro');
      expect(shown.get(2)).toBe('https://store.google.com/product/pixel_10_pro_specs');
      expect(texts.some((text) => text.includes('Search results for "pixel"'))).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  }, 20_000);

  it('keeps the numbers a resumed turn already showed the model, even out of call order', async () => {
    factoryMocks.streamRequest
      .mockResolvedValueOnce(
        parallelToolCallStream([
          { toolName: 'web_search', args: { query: 'pixel' }, callId: 'call_after_resume' },
        ]),
      )
      .mockResolvedValueOnce(finalAnswerStream('A19 Pro [1]. Tensor G5 [3].'));
    vi.stubGlobal('fetch', searchBackend('none'));
    vi.stubEnv('PERPLEXITY_API_KEY', 'pplx-test-key');

    const shownBefore = (lines: Array<[number, string, string]>) =>
      lines.map(([n, title, url]) => `${n}. ${title}\n   ${url}\n   snippet`).join('\n\n');
    try {
      const processed = makeProcessed([webSearchToolDef(), urlFetchToolDef()]);
      processed.llmRequest.messages = [
        { role: 'user', content: 'Compare the iPhone 17 Pro and the Pixel 10 Pro.' },
        {
          role: 'assistant',
          content: '',
          tool_calls: [
            {
              id: 'call_iphone',
              type: 'function',
              function: { name: 'web_search', arguments: '{}' },
            },
            {
              id: 'call_other',
              type: 'function',
              function: { name: 'web_search', arguments: '{}' },
            },
            { id: 'call_page', type: 'function', function: { name: 'url_fetch', arguments: '{}' } },
          ],
        },
        {
          role: 'tool',
          tool_call_id: 'call_iphone',
          content: shownBefore([
            [3, 'iPhone 17 Pro specs', 'https://www.apple.com/iphone-17-pro/specs/'],
          ]),
        },
        {
          role: 'tool',
          tool_call_id: 'call_other',
          content: shownBefore([
            [1, 'Pixel 10 Pro', 'https://store.google.com/product/pixel_10_pro'],
            [2, 'Best Buy', 'https://www.bestbuy.com/iphone-17-pro'],
          ]),
        },
        {
          role: 'tool',
          tool_call_id: 'call_page',
          content:
            'Source [4]\n<untrusted_web_content>\nFetched https://www.apple.com/newsroom/iphone-17-pro/\nTitle: Apple newsroom\n\nbody\n</untrusted_web_content>',
        },
      ] as never;

      const output = await collect(runToolLoop(processed, { approvalMode: 'auto' }));
      const shown = numbersTheModelSaw(toolResultTexts(output));
      expect(shown.get(1)).toBe('https://store.google.com/product/pixel_10_pro');
      expect(shown.get(5)).toBe('https://store.google.com/product/pixel_10_pro_specs');
      const stored = persistedSources(output);
      expect(stored.find((source) => source.position === 5)?.url).toBe(
        'https://store.google.com/product/pixel_10_pro_specs',
      );
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it('shows the model the number a fetched page is listed under', async () => {
    factoryMocks.streamRequest
      .mockResolvedValueOnce(
        parallelToolCallStream([
          { toolName: 'web_search', args: { query: 'pixel' }, callId: 'call_pixel' },
          {
            toolName: 'url_fetch',
            args: { url: 'https://www.apple.com/newsroom/iphone-17-pro/' },
            callId: 'call_fetch',
          },
        ]),
      )
      .mockResolvedValueOnce(finalAnswerStream('A19 Pro [3].'));
    vi.stubGlobal('fetch', searchBackend('none'));
    vi.stubEnv('PERPLEXITY_API_KEY', 'pplx-test-key');

    try {
      const output = await collect(
        runToolLoop(makeProcessed([webSearchToolDef(), urlFetchToolDef()]), {
          approvalMode: 'auto',
        }),
      );
      const shown = numbersTheModelSaw(toolResultTexts(output));
      const fetchedNumber = [...shown].find(
        ([, url]) => url === 'https://www.apple.com/newsroom/iphone-17-pro/',
      )?.[0];
      expect(fetchedNumber).toBeDefined();

      const stored = persistedSources(output);
      expect(stored.find((source) => source.position === fetchedNumber)?.url).toBe(
        'https://www.apple.com/newsroom/iphone-17-pro/',
      );
      expect(new Set(stored.map((source) => source.position)).size).toBe(stored.length);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
});

describe('call-order numbering turns', () => {
  it('runs each step after the earlier ones, and a call that never numbers does not hold the rest', async () => {
    const turnstile = createCallOrderTurnstile();
    const first = turnstile.take();
    const second = turnstile.take();
    const third = turnstile.take();
    const order: string[] = [];

    const thirdDone = third.run(() => order.push('third'));
    const secondDone = second.run(() => order.push('second'));
    await Promise.resolve();
    expect(order).toEqual([]);

    first.release();
    await Promise.all([secondDone, thirdDone]);
    expect(order).toEqual(['second', 'third']);
  });

  it('stops waiting for an earlier turn that never ends once its own wait runs out', async () => {
    const turnstile = createCallOrderTurnstile();
    turnstile.take();
    const later = turnstile.take();

    await expect(later.run(() => 'numbered', 20)).resolves.toBe('numbered');
  });
});

describe('a stored turn keeps every number its answer cites', () => {
  const answer = 'Battery 4,252 mAh [22]. Pixel battery 4,870 mAh [19]. Price [2].';
  const sources = Array.from({ length: 22 }, (_, index) => ({
    url: `https://source${index + 1}.example.com/page`,
    title: `Source ${index + 1} ${'title '.repeat(10)}`,
    snippet: 'x'.repeat(500),
    position: index + 1,
  }));

  it('resolves the cited numbers after the row is cut to fit and read back', () => {
    const saved = projectPersistedMessageMetadata({
      searchResults: citedSourcesFirst(answer, sources),
    });
    const stored = saved?.['searchResults'] as typeof sources;
    // Cut below 19, so a list kept in number order would have lost [19] and [22].
    expect(stored.length).toBeLessThan(19);

    const { citationsByMarker } = collectMessageResearchSources({ searchResults: stored });
    for (const number of [2, 19, 22]) {
      expect(citationForMarker(citationsByMarker, number)?.url).toBe(
        `https://source${number}.example.com/page`,
      );
    }
  });

  it('keeps the cited numbers in the server floor written beside the answer', () => {
    const collector = new AssistantTurnSourceCollector();
    collector.ingestWireEvent({
      choices: [
        {
          delta: {
            x_search_results: {
              content: sources.map((source) => ({
                type: 'web_search_result',
                url: source.url,
                title: source.title,
                encrypted_content: source.snippet,
                position: source.position,
              })),
            },
          },
        },
      ],
    });
    const floor = collector.snapshot(answer) ?? [];
    expect(floor.map((source) => source.position).slice(0, 3)).toEqual([2, 19, 22]);
  });
});
