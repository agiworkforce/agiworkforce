/**
 * Unit tests for the Deep Research loop: iteration caps, search caps,
 * wall-clock budget, event emission (x_research_status / x_tool_status /
 * cumulative x_search_results), content suppression on gathering rounds,
 * mid-loop errors, cancellation, and usage accounting.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
type ScanModule0 = typeof import('undici');

const dnsMocks = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock('undici', async (importOriginal) => {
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

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: vi.fn(),
  buildServingRouteId: vi.fn(),
}));
vi.mock('@/lib/services/llm-cost-calculator', async (importOriginal) => ({
  ...(await importOriginal<LlmCostCalculatorModule>()),
  LLMCostCalculator: {
    calculateListCost: vi.fn(() => null),
    calculateListCostMicrousd: vi.fn(() => null),
    estimateListCost: vi.fn(() => null),
    estimateListCostMicrousd: vi.fn(() => null),
    calculateCost: vi.fn(() => 7),
    calculateCostMicrousd: vi.fn(() => 70000),
    calculateCostDollars: vi.fn(() => 0.07),
  },
  normalizeProviderId: (provider: string | null | undefined) =>
    typeof provider === 'string' ? provider.toLowerCase() : null,
}));
import { buildToolLoopStream } from './tool-loop-anthropic';
import { createObservedProviderUsage } from '@/lib/services/managed-usage-accounting-service';
import {
  runResearchLoop,
  researchStatusEvent,
  researchPlanEvent,
  parsePlanQueries,
  parsePlanQuestions,
  extractReportOutline,
  extractUserQuery,
  SourceAggregator,
  READY_MARKER,
  DROP_MARKER,
  parseDroppedPlanSteps,
  deriveResearchGaps,
  hasDiminishingReturns,
  rankResearchResults,
  type ResearchRunReport,
} from './research-loop';
import {
  DEFAULT_RESEARCH_DELIVERABLE,
  SERVED_MODEL_DELTA_KEY,
  type ResearchStep,
} from '@agiworkforce/types';
import { createResearchDomainPolicy } from './research-sources';
import { saveResearchReport } from '@/lib/services/research-report-service';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  getModelMetadataById,
  getModelRegistryFacts,
  listCanonicalModels,
  requireProviderDefaultModel,
} from '@agiworkforce/types';
import { CHAT_SYSTEM_PROMPT_ID } from '@/lib/prompts/chat-system-prompt';
import { buildCapabilityPreamble, servingModelFor } from './capability-preamble';
import { buildFailoverAttemptView } from './managed-failover';
import type { ProcessedRequest } from './request-processor';

type LoggerModule = typeof import('@/lib/logger');
type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type LlmCostCalculatorModule = typeof import('@/lib/services/llm-cost-calculator');

// buildToolLoopStream(provider, processed, stepRequest, responseModel) -- the
// per-step llmRequest is argument index 2.
const streamRequestMock = vi.mocked(buildToolLoopStream);
const GOOGLE_CHAT_MODEL = requireProviderDefaultModel('google');

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sseStream(events: unknown[]): ReadableStream {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const e of events) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      }
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    },
  });
}

function contentEvent(text: string) {
  return { choices: [{ delta: { content: text }, index: 0 }] };
}

function searchResultsEvent(urls: Array<{ url: string; title?: string }>) {
  return {
    choices: [
      {
        delta: {
          x_search_results: {
            content: urls.map((u) => ({
              type: 'web_search_result',
              url: u.url,
              title: u.title ?? u.url,
            })),
          },
        },
        index: 0,
      },
    ],
  };
}

function usageEvent(promptTokens: number, completionTokens: number) {
  return {
    choices: [],
    usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens },
  };
}

function finishEvent() {
  return { choices: [{ delta: {}, finish_reason: 'stop', index: 0 }] };
}

/**
 * The planning turn's stream (CAP-045 slice 2). The loop runs one tool-free
 * planning call before gathering whenever the iteration budget allows it
 * (maxIterations >= 3, which includes the default), so every multi-round
 * expectation below queues this first.
 */
const PLAN_QUERIES = ['query one', 'query two', 'query three'];

function planStream(queries: string[] = PLAN_QUERIES) {
  return sseStream([contentEvent(JSON.stringify(queries)), finishEvent()]);
}

function researchPlans(run: CollectedRun): Array<Record<string, unknown>> {
  return run.events
    .map((e) => delta(e)['x_research_plan'])
    .filter((p): p is Record<string, unknown> => !!p);
}

function planSteps(plan: Record<string, unknown> | undefined): Array<Record<string, unknown>> {
  return (plan?.['steps'] ?? []) as Array<Record<string, unknown>>;
}

function makeProcessed(): ProcessedRequest {
  return {
    requestId: 'req-1',
    requestedModel: GOOGLE_CHAT_MODEL,
    provider: 'google',
    estimatedCostCents: 2,
    quotaFeature: 'chat',
    isFlagshipRequest: false,
    chatRequest: { model: GOOGLE_CHAT_MODEL },
    llmRequest: {
      model: GOOGLE_CHAT_MODEL,
      messages: [{ role: 'user', content: 'research the topic' }],
      max_tokens: 2048,
      tools: [{ google_search: {} }],
    },
  } as unknown as ProcessedRequest;
}

interface CollectedRun {
  /** Parsed data payloads in order ([DONE] excluded). */
  events: Array<Record<string, unknown>>;
  /** Raw decoded SSE text. */
  raw: string;
  doneCount: number;
}

async function collectRun(gen: AsyncGenerator<Uint8Array>): Promise<CollectedRun> {
  const decoder = new TextDecoder();
  let raw = '';
  for await (const chunk of gen) {
    raw += decoder.decode(chunk);
  }
  const events: Array<Record<string, unknown>> = [];
  let doneCount = 0;
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data: ')) continue;
    const payload = trimmed.slice(6);
    if (payload === '[DONE]') {
      doneCount += 1;
      continue;
    }
    events.push(JSON.parse(payload) as Record<string, unknown>);
  }
  return { events, raw, doneCount };
}

function delta(event: Record<string, unknown>): Record<string, unknown> {
  const choices = event['choices'] as Array<Record<string, unknown>> | undefined;
  return (choices?.[0]?.['delta'] ?? {}) as Record<string, unknown>;
}

function researchStatuses(run: CollectedRun): Array<Record<string, unknown>> {
  return run.events
    .map((e) => delta(e)['x_research_status'])
    .filter((s): s is Record<string, unknown> => !!s);
}

function forwardedContent(run: CollectedRun): string {
  return run.events
    .map((e) => delta(e)['content'])
    .filter((c): c is string => typeof c === 'string')
    .join('');
}

function lastSearchResults(run: CollectedRun): Array<Record<string, unknown>> | undefined {
  const all = run.events
    .map((e) => delta(e)['x_search_results'])
    .filter((s): s is Record<string, unknown> => !!s);
  const last = all[all.length - 1];
  return last?.['content'] as Array<Record<string, unknown>> | undefined;
}

function canonicalAgentEvents(run: CollectedRun): Array<Record<string, unknown>> {
  return run.events
    .map((entry) => delta(entry)['x_agent_event'])
    .filter((entry): entry is Record<string, unknown> => Boolean(entry))
    .map((envelope) => envelope['event'] as Record<string, unknown>);
}

const BILLING = { userId: 'user-1', token: 'tok' };

beforeEach(() => {
  vi.clearAllMocks();
  dnsMocks.lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
});

// ─── SourceAggregator ─────────────────────────────────────────────────────────

describe('SourceAggregator', () => {
  it('dedupes by URL with stable 1-based positions in insertion order', () => {
    const agg = new SourceAggregator();
    expect(agg.add({ url: 'https://a.com', title: 'A' })).toBe(true);
    expect(agg.add({ url: 'https://b.com', title: 'B' })).toBe(true);
    expect(agg.add({ url: 'https://a.com', title: 'A again' })).toBe(false);
    const list = agg.list();
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ url: 'https://a.com', position: 1 });
    expect(list[1]).toMatchObject({ url: 'https://b.com', position: 2 });
  });

  it('ignores entries without a usable URL', () => {
    const agg = new SourceAggregator();
    expect(agg.add({ url: '', title: 'no url' })).toBe(false);
    expect(agg.add({ url: 42, title: 'bad type' })).toBe(false);
    expect(agg.size).toBe(0);
    expect(agg.toSearchResultsEvent('m')).toBeNull();
  });

  it('dedupes across protocol, www, trailing-slash and tracking-parameter variants like the client card list does', () => {
    const agg = new SourceAggregator();
    expect(agg.add({ url: 'http://example.com/report', title: 'Report' })).toBe(true);
    expect(agg.add({ url: 'https://www.example.com/report/', title: 'Report dup' })).toBe(false);
    // A share link is the same page. It used to open a second card under the
    // same answer, because this loop kept the query verbatim while the card
    // list that renders it strips trackers.
    expect(agg.add({ url: 'https://example.com/report?utm_source=x', title: 'Shared link' })).toBe(
      false,
    );
    expect(agg.add({ url: 'https://example.com/report?page=2', title: 'Page two' })).toBe(true);
    expect(agg.size).toBe(2);
  });

  it('drops a source the run\u2019s domain restriction refuses, so it never reaches a citation', () => {
    const agg = new SourceAggregator(
      createResearchDomainPolicy({ allow: ['nature.com'], deny: ['blogs.nature.com'] }),
    );

    expect(agg.add({ url: 'https://www.nature.com/articles/x', title: 'Allowed' })).toBe(true);
    expect(agg.add({ url: 'https://blogs.nature.com/x', title: 'Denied subdomain' })).toBe(false);
    expect(agg.add({ url: 'https://elsewhere.example/x', title: 'Outside' })).toBe(false);
    expect(agg.size).toBe(1);
    expect(agg.toPromptList()).not.toContain('elsewhere.example');
  });

  it('keeps an in-app file source, which has no domain to restrict', () => {
    const agg = new SourceAggregator(createResearchDomainPolicy({ allow: ['nature.com'] }));

    expect(agg.add({ url: '/api/files/abc', title: 'My saved notes' })).toBe(true);
  });

  it('drops a search redirect that resolves to a blocked site and never reads that site', async () => {
    dnsMocks.lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    const requested: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input instanceof Request ? input.url : input);
        requested.push(url);
        if (url.includes('grounding-api-redirect/blocked-hop')) {
          return new Response(null, {
            status: 302,
            headers: { location: 'https://news.blocked.example/story' },
          });
        }
        if (url.includes('grounding-api-redirect/open-hop')) {
          return new Response(null, {
            status: 302,
            headers: { location: 'https://open.example/story' },
          });
        }
        return new Response('<html><head><title>Open story</title></head></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      }),
    );
    try {
      const agg = new SourceAggregator(createResearchDomainPolicy({ deny: ['blocked.example'] }));
      const router = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect';
      agg.add({ url: `${router}/blocked-hop`, title: 'blocked.example' });
      agg.add({ url: `${router}/open-hop`, title: 'open.example' });

      await agg.enrichTitles();

      expect(agg.list().map((source) => source.url)).toEqual(['https://open.example/story']);
      expect(agg.list()[0]).toMatchObject({ position: 1, title: 'Open story' });
      expect(agg.toPromptList()).not.toContain('blocked.example');
      expect(requested.some((url) => url.includes('blocked.example'))).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('rankResearchResults', () => {
  it('keeps an opaque provider token out of the snippet the aggregator stores', () => {
    const ranked = rankResearchResults(
      [
        {
          type: 'web_search_result',
          url: 'https://a.example/report',
          title: 'Report',
          encrypted_content: `Ev0D${'Qx9kLm2Pz7Rt'.repeat(12)}`,
        },
        {
          type: 'web_search_result',
          url: 'https://b.example/guide',
          title: 'Guide',
          encrypted_content: 'A readable summary of the guide.',
        },
      ],
      'report guide',
    );

    expect(ranked.find((result) => result.url === 'https://a.example/report')?.snippet).toBe(
      undefined,
    );
    expect(ranked.find((result) => result.url === 'https://b.example/guide')?.snippet).toBe(
      'A readable summary of the guide.',
    );
  });
});

describe('title enrichment on gathering rounds', () => {
  it('enriches a search result missing a title with the page headline before the round-end source event', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(
        sseStream([
          contentEvent(`notes\n${READY_MARKER}`),
          searchResultsEvent([{ url: 'https://notitle.example.com/article', title: '' }]),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([contentEvent('Final report [1]'), finishEvent()]));

    const fetchMock = vi.fn(
      async () =>
        new Response('<html><head><title>Real Headline</title></head><body /></html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    try {
      const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));
      const sources = lastSearchResults(run);
      expect(sources?.[0]).toMatchObject({
        url: 'https://notitle.example.com/article',
        title: 'Real Headline',
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect((fetchMock.mock.calls[0] as unknown[] | undefined)?.[0]).toBe(
        'https://notitle.example.com/article',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('never fetches a search result that already has a title', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(
        sseStream([
          contentEvent(`notes\n${READY_MARKER}`),
          searchResultsEvent([{ url: 'https://titled.example.com/', title: 'Already Titled' }]),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([contentEvent('Final report [1]'), finishEvent()]));

    const fetchMock = vi.fn(async () => new Response('unused', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    try {
      const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));
      const sources = lastSearchResults(run);
      expect(sources?.[0]).toMatchObject({
        url: 'https://titled.example.com/',
        title: 'Already Titled',
      });
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

/**
 * A grounded result never arrives with the publisher's URL: Google hands back a
 * `vertexaisearch.cloud.google.com/grounding-api-redirect/...` link, and those
 * expire. Persisting one means the saved report's citations are dead by the
 * time anyone follows them, months after the run. The gathering round is the
 * one ingestion hop allowed to make the network call that repairs it.
 */
describe('routing redirects resolved on gathering rounds', () => {
  const GROUNDING_REDIRECT =
    'https://vertexaisearch.cloud.google.com/grounding-api-redirect/LoopFixture';

  it('hands the client and the stored report the publisher URL, not the router redirect', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(
        sseStream([
          contentEvent(`notes\n${READY_MARKER}`),
          searchResultsEvent([{ url: GROUNDING_REDIRECT, title: 'nodejs.org' }]),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([contentEvent('Final report [1]'), finishEvent()]));

    const fetchMock = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'https://nodejs.org/en/blog/release/v24.18.0' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const saved: ResearchRunReport[] = [];
    try {
      const run = await collectRun(
        runResearchLoop(makeProcessed(), BILLING, {
          persistReport: async (report) => {
            saved.push(report);
          },
        }),
      );

      expect(lastSearchResults(run)?.[0]).toMatchObject({
        url: 'https://nodejs.org/en/blog/release/v24.18.0',
        title: 'nodejs.org',
      });
      expect(saved[0]?.citations[0]?.url).toBe('https://nodejs.org/en/blog/release/v24.18.0');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the redirect the run already has when the router cannot be reached', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(
        sseStream([
          contentEvent(`notes\n${READY_MARKER}`),
          searchResultsEvent([{ url: `${GROUNDING_REDIRECT}Unreachable`, title: 'nodejs.org' }]),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([contentEvent('Final report [1]'), finishEvent()]));

    const fetchMock = vi.fn(async () => {
      throw new Error('router unreachable');
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));
      expect(lastSearchResults(run)?.[0]).toMatchObject({
        url: `${GROUNDING_REDIRECT}Unreachable`,
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

// ─── researchStatusEvent wire shape ───────────────────────────────────────────

describe('researchStatusEvent', () => {
  it('emits the additive x_research_status delta with snake_case wire fields', () => {
    const line = researchStatusEvent(
      {
        phase: 'searching',
        label: 'Searching the web',
        iteration: 2,
        maxIterations: 6,
        searches: 3,
        maxSearches: 12,
        sources: 5,
        elapsedMs: 1234,
      },
      'test-model',
    );
    const parsed = JSON.parse(line.replace(/^data: /, '')) as Record<string, unknown>;
    const status = delta(parsed)['x_research_status'] as Record<string, unknown>;
    expect(status).toEqual({
      phase: 'searching',
      label: 'Searching the web',
      iteration: 2,
      max_iterations: 6,
      searches: 3,
      // The cap the run is actually bounded by, so a count that stops at 12
      // reads as "budget spent" rather than as the run giving up.
      max_searches: 12,
      sources: 5,
      elapsed_ms: 1234,
    });
    expect(parsed['model']).toBe('test-model');
  });
});

// ─── Loop behavior ────────────────────────────────────────────────────────────

describe('runResearchLoop', () => {
  it('honors durable cancellation before starting a provider side effect', async () => {
    const isCancellationRequested = vi.fn().mockResolvedValue(true);

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, { isCancellationRequested }),
    );

    expect(isCancellationRequested).toHaveBeenCalledOnce();
    expect(streamRequestMock).not.toHaveBeenCalled();
    expect(canonicalAgentEvents(run)).toEqual([
      expect.objectContaining({ type: 'task-state-changed', state: 'cancelled' }),
      { type: 'stop', reason: 'cancelled' },
    ]);
    expect(run.doneCount).toBe(1);
  });

  it('runs plan -> gather -> synthesis, suppresses notes, forwards the report, and emits cumulative deduped sources', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream(['one query']))
      .mockResolvedValueOnce(
        sseStream([
          contentEvent(`secret gathering notes\n${READY_MARKER}`),
          searchResultsEvent([
            { url: 'https://a.com', title: 'A' },
            { url: 'https://b.com', title: 'B' },
            { url: 'https://a.com', title: 'A dup' },
          ]),
          usageEvent(100, 50),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(
        sseStream([contentEvent('Final report [1][2]'), usageEvent(200, 80), finishEvent()]),
      );

    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));

    // Exactly 3 provider calls: planning + one gathering round (READY marker)
    // + synthesis.
    expect(streamRequestMock).toHaveBeenCalledTimes(3);

    // Gathering notes never reach the client; the report does.
    expect(run.raw).not.toContain('secret gathering notes');
    expect(forwardedContent(run)).toBe('Final report [1][2]');
    expect(canonicalAgentEvents(run).filter((event) => event['type'] === 'text-delta')).toEqual([
      { type: 'text-delta', delta: 'Final report [1][2]' },
    ]);

    // Cumulative sources: deduped, stable positions.
    const sources = lastSearchResults(run);
    expect(sources).toHaveLength(2);
    expect(sources?.[0]).toMatchObject({ url: 'https://a.com', position: 1 });
    expect(sources?.[1]).toMatchObject({ url: 'https://b.com', position: 2 });

    // Phase progression and terminal [DONE].
    const phases = researchStatuses(run).map((s) => s['phase']);
    expect(phases[0]).toBe('planning');
    expect(phases).toContain('searching');
    expect(phases).toContain('synthesizing');
    expect(phases[phases.length - 1]).toBe('complete');
    expect(run.doneCount).toBe(1);

    // Synthesis turn saw the gathered notes and the numbered source list.
    const synthesisRequest = streamRequestMock.mock.calls[2]?.[2] as {
      messages: Array<{ role: string; content: string }>;
    };
    const synthDirective = synthesisRequest.messages[synthesisRequest.messages.length - 1];
    expect(synthDirective?.role).toBe('user');
    expect(synthDirective?.content).toContain('[1] A, https://a.com');
    expect(synthDirective?.content).toContain('[2] B, https://b.com');
    // Notes were appended (markers stripped) for the synthesis turn to build on.
    const appendedNotes = synthesisRequest.messages.find(
      (m) => m.role === 'assistant' && m.content.includes('secret gathering notes'),
    );
    expect(appendedNotes).toBeDefined();
    expect(appendedNotes?.content).not.toContain(READY_MARKER);
  });

  it('ends the run with a terminal stop envelope so the activity spine stops spinning', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream([]))
      .mockResolvedValueOnce(sseStream([contentEvent(READY_MARKER), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent('report'), finishEvent()]));

    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));

    const events = canonicalAgentEvents(run);
    expect(events[events.length - 1]).toEqual({ type: 'stop', reason: 'end-turn' });
  });

  it('ends a failed run with a terminal stop envelope', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockRejectedValueOnce(new Error('upstream exploded'));

    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));

    const events = canonicalAgentEvents(run);
    expect(events[events.length - 1]).toEqual({ type: 'stop', reason: 'error' });
  });

  it('emits web_search tool running/completed status events per gathering round', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream([]))
      .mockResolvedValueOnce(sseStream([contentEvent(READY_MARKER), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent('report'), finishEvent()]));

    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));
    const toolStatuses = run.events
      .map((e) => delta(e)['x_tool_status'])
      .filter((s): s is Record<string, unknown> => !!s)
      .filter((s) => s['name'] === 'web_search');
    expect(toolStatuses.map((s) => s['status'])).toEqual(['running', 'completed']);
    expect(toolStatuses[0]?.['status_phrase']).toBe('Searching the web');
  });

  it('stops gathering at the iteration cap and still synthesizes', async () => {
    // Model never signals READY: with maxIterations=3, expect 1 planning turn +
    // 1 gathering round + 1 synthesis = 3 provider calls total. The plan reply
    // is unparseable here, which must not stop the run.
    streamRequestMock.mockImplementation(async () =>
      sseStream([contentEvent('more notes, never ready'), finishEvent()]),
    );

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, { maxIterations: 3, maxSearches: 15 }),
    );
    expect(streamRequestMock).toHaveBeenCalledTimes(3);
    const phases = researchStatuses(run).map((s) => s['phase']);
    expect(phases[phases.length - 1]).toBe('complete');
    expect(run.doneCount).toBe(1);
  });

  it('stops gathering when the search cap is reached and flags the report as cut short', async () => {
    // Each gathering round yields 2 search events; cap of 3 stops after round 2.
    let call = 0;
    streamRequestMock.mockImplementation(async () => {
      call += 1;
      if (call <= 5) {
        // Two distinct search events per round (each x_search_results event
        // counts as one search).
        return sseStream([
          searchResultsEvent([{ url: `https://s${call}a.com` }]),
          searchResultsEvent([{ url: `https://s${call}b.com` }]),
          contentEvent('notes'),
          finishEvent(),
        ]);
      }
      return sseStream([contentEvent('report'), finishEvent()]);
    });

    await collectRun(
      runResearchLoop(makeProcessed(), BILLING, { maxIterations: 8, maxSearches: 3 }),
    );
    // Planning turn, then round 1: searches=2 (<3, continue). Round 2:
    // searches=4 (>=3, stop). +synthesis.
    expect(streamRequestMock).toHaveBeenCalledTimes(4);
    const synthesisRequest = streamRequestMock.mock.calls[3]?.[2] as {
      messages: Array<{ role: string; content: string }>;
    };
    const directive = synthesisRequest.messages[synthesisRequest.messages.length - 1];
    expect(directive?.content).toContain('search budget was reached');
  });

  it('does not credit a zero-search round toward the search cap or the displayed count', async () => {
    let call = 0;
    streamRequestMock.mockImplementation(async () => {
      call += 1;
      if (call === 1) return planStream();
      if (call === 2) {
        return sseStream([
          searchResultsEvent([{ url: 'https://round1.com' }]),
          contentEvent('notes'),
          finishEvent(),
        ]);
      }
      if (call === 3) {
        // A gap-filling round that ran no real search: no x_search_results
        // event at all, just review notes.
        return sseStream([contentEvent('reviewing notes, nothing new'), finishEvent()]);
      }
      if (call === 4) {
        return sseStream([
          searchResultsEvent([{ url: 'https://round3.com' }]),
          contentEvent('notes'),
          finishEvent(),
        ]);
      }
      return sseStream([contentEvent('report'), finishEvent()]);
    });

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, { maxIterations: 5, maxSearches: 2 }),
    );

    // Plan + 3 gathering rounds + synthesis. A phantom floor on round 2 would
    // have tripped the cap of 2 after round 2 and skipped round 3 entirely.
    expect(streamRequestMock).toHaveBeenCalledTimes(5);
    const statuses = researchStatuses(run);
    expect(statuses[statuses.length - 1]?.['searches']).toBe(2);
  });

  it('stops gathering when the wall-clock budget is exhausted', async () => {
    streamRequestMock.mockImplementation(async () =>
      sseStream([contentEvent('notes, never ready'), finishEvent()]),
    );
    // Injected clock: each call advances 31s; 60s budget exhausts after round 2.
    let t = 0;
    const now = () => {
      t += 31_000;
      return t;
    };

    await collectRun(
      runResearchLoop(makeProcessed(), BILLING, {
        maxIterations: 8,
        maxSearches: 15,
        budgetMs: 60_000,
        now,
      }),
    );
    // Fewer than the full 7 gathering rounds ran, and synthesis still happened.
    const calls = streamRequestMock.mock.calls.length;
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(calls).toBeLessThan(8);
    const synthesisRequest = streamRequestMock.mock.calls[calls - 1]?.[2] as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(synthesisRequest.messages[synthesisRequest.messages.length - 1]?.content).toContain(
      'time budget was reached',
    );
  });

  it('surfaces an honest error and stops when the FIRST gathering turn fails', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockRejectedValueOnce(new Error('provider exploded'));

    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));
    expect(streamRequestMock).toHaveBeenCalledTimes(2);
    const phases = researchStatuses(run).map((s) => s['phase']);
    expect(phases[phases.length - 1]).toBe('error');
    expect(forwardedContent(run)).not.toContain('provider exploded');
    expect(forwardedContent(run)).toContain(
      'Deep research failed before any results were gathered',
    );
    expect(run.doneCount).toBe(1);
  });

  it('keeps partial material and synthesizes when a LATER gathering round fails', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://kept.com', title: 'Kept' }]),
          contentEvent('round 1 notes'),
          finishEvent(),
        ]),
      )
      .mockRejectedValueOnce(new Error('round 2 died'))
      .mockResolvedValueOnce(sseStream([contentEvent('partial report [1]'), finishEvent()]));

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, { maxIterations: 6, maxSearches: 15 }),
    );
    expect(streamRequestMock).toHaveBeenCalledTimes(4);
    expect(forwardedContent(run)).toBe('partial report [1]');
    expect(lastSearchResults(run)?.[0]).toMatchObject({ url: 'https://kept.com', position: 1 });
    const synthesisRequest = streamRequestMock.mock.calls[3]?.[2] as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(synthesisRequest.messages[synthesisRequest.messages.length - 1]?.content).toContain(
      'web search round failed mid-run',
    );
    const phases = researchStatuses(run).map((s) => s['phase']);
    expect(phases[phases.length - 1]).toBe('complete');
  });

  it('persists cancellation when Stop aborts a running synthesis call', async () => {
    const controller = new AbortController();
    const reports: ResearchRunReport[] = [];
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://a.com', title: 'A' }]),
          contentEvent(`notes\n${READY_MARKER}`),
          finishEvent(),
        ]),
      )
      .mockImplementationOnce(async () => {
        controller.abort();
        throw controller.signal.reason;
      });
    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, {
        signal: controller.signal,
        persistReport: async (report) => {
          reports.push(report);
        },
      }),
    );
    expect(reports.at(-1)?.status).toBe('interrupted');
    expect(JSON.stringify(run)).toContain('"state":"cancelled"');
    expect(forwardedContent(run)).not.toContain('failed while writing the report');
    expect(run.doneCount).toBe(1);
  });

  it.each([
    ['the planning call', 0],
    ['the first search round', 1],
    ['a later search round', 2],
  ])('says a run was stopped, not failed, when Stop aborts %s', async (_where, answeredCalls) => {
    const controller = new AbortController();
    const reports: ResearchRunReport[] = [];
    const answers = [
      planStream(),
      sseStream([
        searchResultsEvent([{ url: 'https://a.com', title: 'A' }]),
        contentEvent('notes of the first round'),
        finishEvent(),
      ]),
    ];
    for (const answer of answers.slice(0, answeredCalls)) {
      streamRequestMock.mockResolvedValueOnce(answer);
    }
    streamRequestMock.mockImplementationOnce(async () => {
      controller.abort();
      throw controller.signal.reason;
    });
    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, {
        signal: controller.signal,
        requirePlanApproval: answeredCalls === 0,
        persistReport: async (report) => {
          reports.push(report);
        },
      }),
    );
    expect(streamRequestMock).toHaveBeenCalledTimes(answeredCalls + 1);
    expect(reports.map((report) => report.status)).toEqual(['interrupted']);
    expect(reports[0]?.steps.filter((step) => step.status === 'failed')).toEqual([]);
    const phases = researchStatuses(run).map((status) => status['phase']);
    expect(phases).not.toContain('error');
    expect(phases).not.toContain('awaiting_approval');
    expect(JSON.stringify(run)).toContain('"state":"cancelled"');
    expect(forwardedContent(run)).not.toContain('failed');
    expect(run.doneCount).toBe(1);
  });

  it('reports an honest error (keeping sources) when the synthesis turn fails', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://a.com', title: 'A' }]),
          contentEvent(`notes\n${READY_MARKER}`),
          finishEvent(),
        ]),
      )
      .mockRejectedValueOnce(new Error('synthesis died'));

    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));
    const phases = researchStatuses(run).map((s) => s['phase']);
    expect(phases[phases.length - 1]).toBe('error');
    expect(forwardedContent(run)).not.toContain('synthesis died');
    expect(forwardedContent(run)).toContain('failed while writing the report');
    expect(lastSearchResults(run)).toHaveLength(1);
    expect(run.doneCount).toBe(1);
  });

  it('exposes accumulated multi-turn usage for the route-owned settlement', async () => {
    streamRequestMock
      .mockResolvedValueOnce(
        sseStream([contentEvent(JSON.stringify(PLAN_QUERIES)), usageEvent(10, 5), finishEvent()]),
      )
      .mockResolvedValueOnce(
        sseStream([contentEvent(READY_MARKER), usageEvent(100, 50), finishEvent()]),
      )
      .mockResolvedValueOnce(
        sseStream([contentEvent('report'), usageEvent(200, 80), finishEvent()]),
      );

    const usage = createObservedProviderUsage();
    await collectRun(runResearchLoop(makeProcessed(), BILLING, { usage }));

    // The planning turn is billed like every other turn -- it is a real call.
    expect(usage).toMatchObject({
      providerCalls: 3,
      inputTokens: 310,
      outputTokens: 135,
    });
  });

  it('preserves observed usage when cancelled mid-stream (generator.return)', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(
        sseStream([usageEvent(100, 50), contentEvent('notes'), finishEvent()]),
      );

    const usage = createObservedProviderUsage();
    const gen = runResearchLoop(makeProcessed(), BILLING, { usage });
    const decoder = new TextDecoder();
    // Consume until the first gathering round completes (its usage is then
    // recorded), then cancel like route.ts cancel() does.
    let guard = 0;
    while (guard < 50) {
      guard += 1;
      const { value, done } = await gen.next();
      if (done) throw new Error('stream ended before cancellation point');
      const text = decoder.decode(value);
      if (text.includes('"status":"completed"')) break;
    }
    await gen.return(new Uint8Array());
    expect(usage).toMatchObject({ providerCalls: 1, inputTokens: 100, outputTokens: 50 });
  });

  it('strips client-custom function tools but keeps provider-native search tools', async () => {
    const processed = makeProcessed();
    (processed.llmRequest.tools as unknown[]).push({
      type: 'function',
      function: { name: 'custom_tool', parameters: {} },
    });
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(sseStream([contentEvent(READY_MARKER), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent('report'), finishEvent()]));

    await collectRun(runResearchLoop(processed, BILLING));
    // The planning turn is deliberately tool-free; gathering keeps the
    // provider-native search tool and drops the client's custom function tool.
    const planRequest = streamRequestMock.mock.calls[0]?.[2] as { tools?: unknown[] };
    expect(planRequest.tools).toBeUndefined();
    const gatheringRequest = streamRequestMock.mock.calls[1]?.[2] as { tools?: unknown[] };
    expect(gatheringRequest.tools).toEqual([{ google_search: {} }]);
  });
});

// ─── CAP-045 slice 2: plan surface ────────────────────────────────────────────

describe('researchPlanEvent', () => {
  it('emits the additive x_research_plan delta with snake_case wire fields', () => {
    const line = researchPlanEvent(
      [
        {
          id: 'plan-1',
          type: 'search',
          description: 'query one',
          status: 'completed',
          startedAt: '2026-08-05T10:00:00.000Z',
          completedAt: '2026-08-05T10:00:02.000Z',
          durationMs: 2000,
          sourcesConsulted: 4,
        },
        { id: 'plan-2', type: 'search', description: 'query two', status: 'pending' },
      ],
      'test-model',
    );
    const parsed = JSON.parse(line.replace(/^data: /, '')) as Record<string, unknown>;
    const plan = delta(parsed)['x_research_plan'] as Record<string, unknown>;
    expect(plan['steps']).toEqual([
      {
        id: 'plan-1',
        type: 'search',
        description: 'query one',
        status: 'completed',
        started_at: '2026-08-05T10:00:00.000Z',
        completed_at: '2026-08-05T10:00:02.000Z',
        duration_ms: 2000,
        sources_consulted: 4,
      },
      { id: 'plan-2', type: 'search', description: 'query two', status: 'pending' },
    ]);
    expect(parsed['model']).toBe('test-model');
  });
});

describe('clarifying questions in the planning turn', () => {
  it('reads queries and questions from the plan object', () => {
    const text =
      '{"queries": ["ev battery degradation", "cold climate range loss", "fast charging wear"], "questions": ["Which country are you buying in?", "  New or used?  ", "which country are you buying in?", "Budget?", "Fifth?"]}';
    expect(parsePlanQueries(text)).toEqual([
      'ev battery degradation',
      'cold climate range loss',
      'fast charging wear',
    ]);
    expect(parsePlanQuestions(text)).toEqual([
      'Which country are you buying in?',
      'New or used?',
      'Budget?',
    ]);
  });

  it('asks nothing when the plan carries no questions or is a bare list', () => {
    expect(parsePlanQuestions('{"queries": ["a", "b", "c"], "questions": []}')).toEqual([]);
    expect(parsePlanQuestions('["a", "b", "c"]')).toEqual([]);
    expect(parsePlanQuestions('not json')).toEqual([]);
  });

  it('sends the questions with the plan only when there are some', () => {
    const steps: ResearchStep[] = [
      { id: 'plan-1', type: 'search', description: 'a', status: 'pending' },
    ];
    expect(researchPlanEvent(steps, 'model', undefined, ['Which country?'])).toContain(
      '"questions":["Which country?"]',
    );
    expect(researchPlanEvent(steps, 'model')).not.toContain('questions');
  });

  it('hands the client the run id it sends back to continue the run', () => {
    const steps: ResearchStep[] = [
      { id: 'plan-1', type: 'search', description: 'a', status: 'pending' },
    ];
    expect(researchPlanEvent(steps, 'model', undefined, [], {}, 'run-1')).toContain(
      '"run_id":"run-1"',
    );
    expect(researchPlanEvent(steps, 'model')).not.toContain('run_id');
  });
});

describe('parsePlanQueries', () => {
  it('parses a JSON array, trims, dedupes case-insensitively, and caps at 6', () => {
    expect(parsePlanQueries('["  a  ", "b", "A", "c", "d", "e", "f", "g"]')).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
    ]);
  });

  it('falls back to a markdown or numbered list when the model ignores JSON', () => {
    expect(parsePlanQueries('Here is my plan:\n- first query\n2. second query\n')).toEqual([
      'first query',
      'second query',
    ]);
  });

  it('returns an empty plan rather than inventing queries', () => {
    expect(parsePlanQueries('I will research this thoroughly.')).toEqual([]);
    expect(parsePlanQueries('[not json')).toEqual([]);
    expect(parsePlanQueries('[1, 2, 3]')).toEqual([]);
  });
});

describe('research plan emission', () => {
  it('emits the plan before any gathering and drives each planned step to completed', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream(['alpha query', 'beta query']))
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://a.com', title: 'A' }]),
          searchResultsEvent([{ url: 'https://b.com', title: 'B' }]),
          contentEvent(`notes\n${READY_MARKER}`),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([contentEvent('# Report\n\nBody [1]'), finishEvent()]));

    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));

    const plans = researchPlans(run);
    expect(plans.length).toBeGreaterThan(0);

    // The FIRST plan event precedes the first web_search running status.
    const firstPlanIndex = run.events.findIndex((e) => !!delta(e)['x_research_plan']);
    const firstSearchIndex = run.events.findIndex(
      (e) =>
        (delta(e)['x_tool_status'] as Record<string, unknown> | undefined)?.['name'] ===
        'web_search',
    );
    expect(firstPlanIndex).toBeGreaterThanOrEqual(0);
    expect(firstPlanIndex).toBeLessThan(firstSearchIndex);

    // Planned queries appear as search steps, in order.
    const first = planSteps(plans[0]);
    expect(first.map((s) => s['description'])).toEqual(['alpha query', 'beta query']);
    expect(first.every((s) => s['type'] === 'search')).toBe(true);
    expect(first.every((s) => s['status'] === 'running')).toBe(true);

    // The final plan has every search step completed plus a synthesize step.
    const last = planSteps(plans[plans.length - 1]);
    expect(last.map((s) => s['status'])).toEqual(['completed', 'completed', 'completed']);
    expect(last[last.length - 1]).toMatchObject({ type: 'synthesize', status: 'completed' });
  });

  it('sends the planned queries into the round-1 gathering directive', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream(['alpha query', 'beta query']))
      .mockResolvedValueOnce(sseStream([contentEvent(READY_MARKER), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent('report'), finishEvent()]));

    await collectRun(runResearchLoop(makeProcessed(), BILLING));

    const gathering = streamRequestMock.mock.calls[1]?.[2] as {
      messages: Array<{ role: string; content: string }>;
    };
    const directive = gathering.messages[gathering.messages.length - 1]?.content ?? '';
    expect(directive).toContain('- alpha query');
    expect(directive).toContain('- beta query');
  });

  it('falls back to an honest round step when the plan cannot be parsed', async () => {
    streamRequestMock
      .mockResolvedValueOnce(sseStream([contentEvent('I will look into it.'), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent(READY_MARKER), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent('report'), finishEvent()]));

    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));

    const first = planSteps(researchPlans(run)[0]);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ id: 'round-1', description: 'Initial web searches' });
  });

  it('marks the plan failed when the first gathering round dies', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream(['alpha query']))
      .mockRejectedValueOnce(new Error('provider exploded'));

    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));

    const last = planSteps(researchPlans(run).at(-1));
    expect(last).toHaveLength(1);
    expect(last[0]).toMatchObject({ status: 'failed' });
  });

  it('stays additive: the pre-existing event shapes are untouched', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream(['one query']))
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://a.com', title: 'A' }]),
          contentEvent(READY_MARKER),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([contentEvent('report'), finishEvent()]));

    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));

    // A client that ignores x_research_plan still sees the full legacy run.
    const legacy = run.events.filter((e) => !delta(e)['x_research_plan']);
    const phases = legacy
      .map((e) => (delta(e)['x_research_status'] as Record<string, unknown> | undefined)?.['phase'])
      .filter(Boolean);
    expect(phases[0]).toBe('planning');
    expect(phases[phases.length - 1]).toBe('complete');
    expect(legacy.map((e) => delta(e)['content']).filter((c) => typeof c === 'string')).toEqual([
      'report',
    ]);
    // Every plan event carries ONLY the new key -- it never rides on an
    // existing delta whose shape old clients depend on.
    for (const event of run.events) {
      if (!delta(event)['x_research_plan']) continue;
      expect(Object.keys(delta(event))).toEqual(['x_research_plan']);
    }
  });
});

// ─── CAP-045 slice 1: report persistence ──────────────────────────────────────

describe('extractReportOutline', () => {
  it('pulls the title, summary, and key findings out of a real report', () => {
    const outline = extractReportOutline(
      '# Node.js release status\n\nNode 24 is the active LTS line [1].\n\n## Key findings\n\n- v24.18.0 is LTS\n- v26.5.0 is Current\n',
    );
    expect(outline.title).toBe('Node.js release status');
    expect(outline.summary).toBe('Node 24 is the active LTS line [1].');
    expect(outline.keyFindings).toEqual(['v24.18.0 is LTS', 'v26.5.0 is Current']);
  });

  it('degrades to empty fields instead of inventing them', () => {
    expect(extractReportOutline('')).toEqual({ title: '', summary: '', keyFindings: [] });
  });
});

describe('extractUserQuery', () => {
  it('takes the last user turn, including multimodal text parts', () => {
    expect(
      extractUserQuery([
        { role: 'user', content: 'old question' },
        { role: 'assistant', content: 'answer' },
        { role: 'user', content: [{ type: 'text', text: 'new question' }, { type: 'image' }] },
      ] as ProcessedRequest['llmRequest']['messages']),
    ).toBe('new question');
  });

  it('returns an empty string when no user turn carries text', () => {
    expect(
      extractUserQuery([
        { role: 'system', content: 'be helpful' },
      ] as ProcessedRequest['llmRequest']['messages']),
    ).toBe('');
  });
});

describe('durable report persistence', () => {
  function reportDatabase(): DatabaseAdapter & { query: ReturnType<typeof vi.fn> } {
    const db = {
      query: vi.fn(async (_sql: string, params: unknown[]) => [
        {
          id: 'row-1',
          user_id: params[0],
          request_id: params[1],
          conversation_id: params[2],
          query: params[3],
          title: params[4],
          summary: params[5],
          content: params[6],
          citations: JSON.parse(params[7] as string),
          steps: JSON.parse(params[8] as string),
          key_findings: JSON.parse(params[9] as string),
          status: params[10],
          sources_consulted: params[11],
          duration_ms: params[12],
          error: params[13],
          model: params[14],
          provider: params[15],
          created_at: '2026-08-05T10:00:00.000Z',
          updated_at: '2026-08-05T10:00:00.000Z',
          completed_at: params[10] === 'completed' ? '2026-08-05T10:00:00.000Z' : null,
        },
      ]),
      execute: vi.fn(),
      transaction: vi.fn(),
      withUser: vi.fn(),
      dispose: vi.fn(),
    };
    return db as unknown as DatabaseAdapter & { query: ReturnType<typeof vi.fn> };
  }

  it('writes a completed row through the real service when a run finishes', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream(['alpha query']))
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://a.com', title: 'A' }]),
          contentEvent(`notes\n${READY_MARKER}`),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(
        sseStream([
          contentEvent('# Findings\n\nPrices rose [1].\n\n## Key findings\n\n- Prices rose\n'),
          finishEvent(),
        ]),
      );

    const db = reportDatabase();
    await collectRun(
      runResearchLoop(makeProcessed(), BILLING, {
        persistReport: (report) =>
          saveResearchReport(db, {
            userId: BILLING.userId,
            requestId: 'req-1',
            conversationId: null,
            model: GOOGLE_CHAT_MODEL,
            provider: 'google',
            ...report,
          }),
      }),
    );

    expect(db.query).toHaveBeenCalledTimes(1);
    const [sql, params] = db.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('insert into public.research_reports');
    expect(params[0]).toBe('user-1');
    expect(params[1]).toBe('req-1');
    expect(params[3]).toBe('research the topic'); // the user's question
    expect(params[4]).toBe('Findings'); // derived title
    expect(params[10]).toBe('completed');
    expect(params[11]).toBe(1); // one deduped source
    expect(JSON.parse(params[7] as string)).toEqual([
      expect.objectContaining({ id: '1', url: 'https://a.com', title: 'A' }),
    ]);
    // Plan steps ride along so a later retry knows what already ran.
    expect(JSON.parse(params[8] as string)).toEqual([
      expect.objectContaining({ id: 'plan-1', status: 'completed' }),
      expect.objectContaining({ type: 'synthesize', status: 'completed' }),
    ]);
    expect(JSON.parse(params[9] as string)).toEqual(['Prices rose']);
  });

  /**
   * The turn's own row is written when the stream reaches its terminal event,
   * and it reads the report the loop stored. If the sink were still in flight
   * at that point the message would be written without the research activity
   * and the reload would be back where it started, so the ordering is the
   * contract, not an implementation detail.
   */
  it('stores the report before it emits the terminal event', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream(['alpha query']))
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://a.com', title: 'A' }]),
          contentEvent(`notes\n${READY_MARKER}`),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(
        sseStream([contentEvent('# Findings\n\nPrices rose [1].'), finishEvent()]),
      );

    const order: string[] = [];
    const decoder = new TextDecoder();
    for await (const chunk of runResearchLoop(makeProcessed(), BILLING, {
      persistReport: async () => {
        order.push('report-stored');
        return { id: 'report-1' };
      },
    })) {
      if (decoder.decode(chunk).includes('[DONE]')) order.push('done');
    }

    expect(order).toEqual(['report-stored', 'done']);
  });

  it('persists a failed run with its gathered sources so a retry can resume', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream(['alpha query']))
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://kept.com', title: 'Kept' }]),
          contentEvent(`notes\n${READY_MARKER}`),
          finishEvent(),
        ]),
      )
      .mockRejectedValueOnce(new Error('synthesis died'));

    const reports: ResearchRunReport[] = [];
    await collectRun(
      runResearchLoop(makeProcessed(), BILLING, {
        persistReport: async (report) => {
          reports.push(report);
        },
      }),
    );

    expect(reports).toHaveLength(1);
    expect(reports[0]?.status).toBe('failed');
    expect(reports[0]?.error).not.toContain('synthesis died');
    expect(reports[0]?.error).toContain('Try again');
    expect(reports[0]?.citations).toEqual([
      expect.objectContaining({ url: 'https://kept.com', id: '1' }),
    ]);
  });

  it('persists an interrupted run when the request is cancelled', async () => {
    const reports: ResearchRunReport[] = [];
    await collectRun(
      runResearchLoop(makeProcessed(), BILLING, {
        isCancellationRequested: async () => true,
        persistReport: async (report) => {
          reports.push(report);
        },
      }),
    );

    expect(reports).toHaveLength(1);
    expect(reports[0]?.status).toBe('interrupted');
  });

  it('never lets a persistence failure break the stream', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream([]))
      .mockResolvedValueOnce(sseStream([contentEvent(READY_MARKER), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent('report body'), finishEvent()]));

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, {
        persistReport: async () => {
          throw new Error('neon is down');
        },
      }),
    );

    expect(forwardedContent(run)).toBe('report body');
    const phases = researchStatuses(run).map((s) => s['phase']);
    expect(phases[phases.length - 1]).toBe('complete');
    expect(run.doneCount).toBe(1);
  });

  it('retries a failed report write and still announces a saved report once it lands', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream([]))
      .mockResolvedValueOnce(sseStream([contentEvent(READY_MARKER), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent('report body'), finishEvent()]));

    const persistReport = vi
      .fn<(report: ResearchRunReport) => Promise<void>>()
      .mockRejectedValueOnce(new Error('neon blip'))
      .mockResolvedValue(undefined);
    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING, { persistReport }));

    expect(persistReport).toHaveBeenCalledTimes(2);
    expect(persistReport.mock.calls[1]?.[0].status).toBe('completed');
    const labels = researchStatuses(run).map((s) => s['label']);
    expect(labels[labels.length - 1]).toBe('Research complete');
  });

  it('says the report could not be saved and does not overwrite it with an interrupted row', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream([]))
      .mockResolvedValueOnce(sseStream([contentEvent(READY_MARKER), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent('report body'), finishEvent()]));

    const persistReport = vi
      .fn<(report: ResearchRunReport) => Promise<void>>()
      .mockRejectedValue(new Error('neon is down'));
    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING, { persistReport }));

    expect(persistReport).toHaveBeenCalledTimes(3);
    expect(persistReport.mock.calls.every(([report]) => report.status === 'completed')).toBe(true);
    const labels = researchStatuses(run).map((s) => s['label']);
    expect(labels[labels.length - 1]).toBe('Research complete, but the report could not be saved');
    expect(forwardedContent(run)).toBe('report body');
  });

  it('writes the report exactly once per run', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(sseStream([contentEvent(READY_MARKER), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent('report body'), finishEvent()]));

    const persistReport = vi.fn(async () => undefined);
    await collectRun(runResearchLoop(makeProcessed(), BILLING, { persistReport }));

    expect(persistReport).toHaveBeenCalledTimes(1);
  });
});

// ─── CAP-045 slice 4: retry with carried-forward material ─────────────────────

describe('retry with carried sources', () => {
  it('pre-seeds prior sources with stable leading positions and skips finished queries', async () => {
    streamRequestMock
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://new.com', title: 'New' }]),
          contentEvent(READY_MARKER),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([contentEvent('report'), finishEvent()]));

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, {
        priorSources: [{ url: 'https://prior.com', title: 'Prior' }],
        priorSteps: [
          { id: 'plan-1', type: 'search', description: 'already ran', status: 'completed' },
          { id: 'plan-2', type: 'search', description: 'never ran', status: 'pending' },
        ],
      }),
    );

    // Prior source keeps position 1; the new one is appended.
    const sources = lastSearchResults(run);
    expect(sources?.[0]).toMatchObject({ url: 'https://prior.com', position: 1 });
    expect(sources?.[1]).toMatchObject({ url: 'https://new.com', position: 2 });

    // A retry continues the run instead of planning it again, and the gathering
    // turn is told not to repeat the completed query.
    expect(streamRequestMock).toHaveBeenCalledTimes(2);
    const gathering = streamRequestMock.mock.calls[0]?.[2] as {
      messages: Array<{ role: string; content: string }>;
    };
    const resumeNote =
      gathering.messages.find((message) => message.content.includes('resuming from where it'))
        ?.content ?? '';
    expect(resumeNote).toContain('do NOT repeat them');
    expect(resumeNote).toContain('- already ran');

    // The restored completed step is carried into the plan surface as-is; the
    // pending step from the previous attempt is NOT resurrected as completed.
    const firstPlan = planSteps(researchPlans(run)[0]);
    expect(firstPlan[0]).toMatchObject({ id: 'plan-1', status: 'completed' });
    expect(firstPlan.some((s) => s['description'] === 'never ran')).toBe(false);
  });

  it('drops an approved query that duplicates a completed one', async () => {
    streamRequestMock
      .mockResolvedValueOnce(sseStream([contentEvent(READY_MARKER), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent('report'), finishEvent()]));

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, {
        priorSteps: [
          { id: 'plan-1', type: 'search', description: 'already ran', status: 'completed' },
        ],
        approvedPlan: [
          { id: 'plan-2', type: 'search', description: 'Already Ran', status: 'pending' },
          { id: 'plan-3', type: 'search', description: 'fresh query', status: 'pending' },
        ],
      }),
    );

    const firstPlan = planSteps(researchPlans(run)[0]);
    expect(firstPlan.map((s) => s['description'])).toEqual(['already ran', 'fresh query']);
  });
});

describe('plan approval gate', () => {
  it('stops after planning and waits instead of searching', async () => {
    streamRequestMock.mockResolvedValueOnce(planStream(['alpha query', 'beta query']));

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, { requirePlanApproval: true }),
    );

    expect(streamRequestMock).toHaveBeenCalledTimes(1);
    const phases = researchStatuses(run).map((s) => s['phase']);
    expect(phases).toEqual(['planning', 'awaiting_approval']);
    expect(planSteps(researchPlans(run).at(-1)).map((s) => s['description'])).toEqual([
      'alpha query',
      'beta query',
    ]);
    expect(forwardedContent(run)).toBe('');
    expect(run.doneCount).toBe(1);
  });

  it('waits even when the budget is too small to afford a planning turn', async () => {
    // maxIterations below the planning threshold skips the planning turn
    // entirely. The gate used to require a parsed plan, so this path reached
    // the network with approval still outstanding and spent the user's budget
    // on searches they never saw.
    streamRequestMock.mockResolvedValueOnce(planStream(['alpha query']));

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, { requirePlanApproval: true, maxIterations: 2 }),
    );

    const phases = researchStatuses(run).map((s) => s['phase']);
    expect(phases.at(-1)).toBe('awaiting_approval');
    expect(forwardedContent(run)).toBe('');
  });

  it('waits even when the planning turn produced nothing parseable', async () => {
    // A planning turn that returns prose rather than queries yields no steps.
    // That is a reason to ask the user, not a reason to start searching.
    streamRequestMock.mockResolvedValueOnce(planStream([]));

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, { requirePlanApproval: true }),
    );

    const phases = researchStatuses(run).map((s) => s['phase']);
    expect(phases.at(-1)).toBe('awaiting_approval');
    expect(forwardedContent(run)).toBe('');
  });

  it('offers something concrete to accept when no plan could be drafted', async () => {
    streamRequestMock.mockResolvedValueOnce(planStream([]));

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, { requirePlanApproval: true }),
    );

    expect(planSteps(researchPlans(run).at(-1)).length).toBeGreaterThan(0);
  });

  it('never persists a report for a run nobody approved', async () => {
    streamRequestMock.mockResolvedValueOnce(planStream(['alpha query']));
    const persistReport = vi.fn(async () => undefined);

    await collectRun(
      runResearchLoop(makeProcessed(), BILLING, { requirePlanApproval: true, persistReport }),
    );

    expect(persistReport).not.toHaveBeenCalled();
  });

  it('searches the approved plan without re-planning when the user starts it', async () => {
    streamRequestMock
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://a.com', title: 'A' }]),
          searchResultsEvent([{ url: 'https://b.com', title: 'B' }]),
          contentEvent(`notes\n${READY_MARKER}`),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([contentEvent('# Report\n\nBody [1]'), finishEvent()]));

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, {
        requirePlanApproval: true,
        approvedPlan: [
          { id: 'plan-1', type: 'search', description: 'alpha query', status: 'pending' },
          { id: 'plan-2', type: 'search', description: 'beta query', status: 'pending' },
        ],
      }),
    );

    expect(streamRequestMock).toHaveBeenCalledTimes(2);
    const gathering = streamRequestMock.mock.calls[0]?.[2] as {
      messages: Array<{ role: string; content: string }>;
    };
    const directive = gathering.messages[gathering.messages.length - 1]?.content ?? '';
    expect(directive).toContain('- alpha query');
    expect(directive).toContain('- beta query');
    expect(researchStatuses(run).map((s) => s['phase'])).not.toContain('awaiting_approval');
    expect(forwardedContent(run)).toContain('# Report');
  });

  it('asks rather than searching when the plan could not be parsed', async () => {
    // This previously asserted the opposite: an unparseable plan fell through
    // and the run searched to completion, on the reasoning that a plan nobody
    // could read should not strand the user. The browser audit found that this
    // is how research reached the network with approval still outstanding.
    //
    // The concern was right and is still honoured - the user is not stranded,
    // they are asked. What changed is that the loop no longer decides for them
    // that spending their budget is fine.
    streamRequestMock
      .mockResolvedValueOnce(sseStream([contentEvent('I will look into it.'), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent(READY_MARKER), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent('report'), finishEvent()]));

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, { requirePlanApproval: true }),
    );

    expect(
      researchStatuses(run)
        .map((s) => s['phase'])
        .at(-1),
    ).toBe('awaiting_approval');
    expect(forwardedContent(run)).toBe('');
    expect(planSteps(researchPlans(run).at(-1)).length).toBeGreaterThan(0);
  });
});

describe('empty synthesis, attributing the cause honestly', () => {
  /**
   * Observed locally with an Anthropic key at $0: every upstream call was
   * rejected with "Your credit balance is too low to access the Anthropic API",
   * the run gathered nothing, synthesis came back empty, and the user was told
   * "the model returned an empty report. Try running the research again." Both
   * halves were wrong, the model never got a chance to speak, and the retry
   * could not have succeeded. Zero sources plus a captured upstream error is an
   * infrastructure failure, not a shy model.
   */
  it('names the upstream provider error instead of blaming the model when nothing was gathered', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      // Round 1: real content, but no search results at all.
      .mockResolvedValueOnce(sseStream([contentEvent('no luck this round'), finishEvent()]))
      // Round 2: the provider rejects outright.
      .mockRejectedValueOnce(
        new Error('400 Your credit balance is too low to access the Anthropic API.'),
      )
      // Synthesis: nothing to say, so it says nothing.
      .mockResolvedValueOnce(sseStream([contentEvent(''), finishEvent()]));

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, { maxIterations: 6, maxSearches: 15 }),
    );

    const content = forwardedContent(run);
    expect(content).not.toContain('credit balance is too low');
    expect(content).not.toContain('Anthropic API');
    expect(content).toContain('every provider call failed');
    expect(content).toContain('Retrying will not help');
    // The two misattributions this test exists to prevent.
    expect(content).not.toContain('the model returned an empty report');
    expect(content).not.toContain('Try running the research again');

    const statuses = researchStatuses(run);
    const last = statuses[statuses.length - 1];
    expect(last?.['phase']).toBe('error');
    expect(last?.['label']).toBe('Report generation failed upstream');
  });

  it('still blames the model when sources WERE gathered and no upstream error was captured', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream(['one query']))
      .mockResolvedValueOnce(
        sseStream([
          contentEvent(`gathered fine\n${READY_MARKER}`),
          searchResultsEvent([{ url: 'https://a.com', title: 'A' }]),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([contentEvent(''), finishEvent()]));

    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));

    const content = forwardedContent(run);
    expect(content).toContain('the model returned an empty report');
    expect(content).toContain('Try running the research again');
    expect(content).not.toContain('every provider call failed');
  });
});

/**
 * The gathering phase used to end on whatever the model said: one family
 * emitted READY_TO_REPORT after a single round while another ran three, so how
 * much of a plan was executed depended on the provider rather than on the
 * question. The rule below is the plan's, and these cases pin it.
 */
describe('plan-driven stop rule', () => {
  it('keeps gathering when READY arrives with planned queries still unsearched', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream(['alpha query', 'beta query']))
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://a.com', title: 'A' }]),
          contentEvent(`notes\n${READY_MARKER}`),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://b.com', title: 'B' }]),
          contentEvent(`more notes\n${READY_MARKER}`),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([contentEvent('# Report\n\nBody [1]'), finishEvent()]));

    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));

    // plan + two gathering rounds + synthesis: the marker did not end it.
    expect(streamRequestMock).toHaveBeenCalledTimes(4);
    const last = planSteps(researchPlans(run).at(-1));
    const searchSteps = last.filter((step) => step['type'] === 'search');
    expect(searchSteps.every((step) => step['status'] === 'completed')).toBe(true);
  });

  it('names the still-unsearched planned queries in the next round directive', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream(['alpha query', 'beta query']))
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://a.com', title: 'A' }]),
          contentEvent(READY_MARKER),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://b.com', title: 'B' }]),
          contentEvent(READY_MARKER),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([contentEvent('report'), finishEvent()]));

    await collectRun(runResearchLoop(makeProcessed(), BILLING));

    const secondRound = streamRequestMock.mock.calls[2]?.[2] as {
      messages: Array<{ role: string; content: string }>;
    };
    const directive = secondRound.messages[secondRound.messages.length - 1]?.content ?? '';
    expect(directive).toContain('- beta query');
    expect(directive).toContain(DROP_MARKER);
  });

  it('lets an explicit drop end the phase, and records the reason on the step', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream(['alpha query', 'beta query']))
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://a.com', title: 'A' }]),
          contentEvent(
            `notes\n${DROP_MARKER} beta query: the alpha results already answered it\n${READY_MARKER}`,
          ),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([contentEvent('# Report\n\nBody [1]'), finishEvent()]));

    const run = await collectRun(runResearchLoop(makeProcessed(), BILLING));

    expect(streamRequestMock).toHaveBeenCalledTimes(3);
    const last = planSteps(researchPlans(run).at(-1));
    const beta = last.find((step) => step['description'] === 'beta query');
    expect(beta?.['status']).toBe('dropped');
    expect(beta?.['note']).toContain('already answered it');
  });

  it('drops what the plan still owes when the last gathering round is spent', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream(['alpha query', 'beta query']))
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://a.com', title: 'A' }]),
          contentEvent('notes'),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([contentEvent('# Report'), finishEvent()]));

    const run = await collectRun(
      runResearchLoop(makeProcessed(), BILLING, { maxIterations: 3, maxSearches: 3 }),
    );

    const last = planSteps(researchPlans(run).at(-1));
    const beta = last.find((step) => step['description'] === 'beta query');
    expect(beta?.['status']).toBe('dropped');
    expect(String(beta?.['note'])).toContain('not searched');
  });

  it('tells the synthesis turn which planned searches never ran', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream(['alpha query', 'beta query']))
      .mockResolvedValueOnce(
        sseStream([
          searchResultsEvent([{ url: 'https://a.com', title: 'A' }]),
          contentEvent(`notes\n${DROP_MARKER} beta query: the source is paywalled`),
          finishEvent(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([contentEvent('report'), finishEvent()]));

    await collectRun(runResearchLoop(makeProcessed(), BILLING, { maxIterations: 3 }));

    const synthesis = streamRequestMock.mock.calls.at(-1)?.[2] as {
      messages: Array<{ role: string; content: string }>;
    };
    const directive = synthesis.messages[synthesis.messages.length - 1]?.content ?? '';
    expect(directive).toContain('beta query');
    expect(directive).toContain('paywalled');
  });
});

describe('parseDroppedPlanSteps', () => {
  const pending = [
    {
      id: 'plan-1',
      type: 'search' as const,
      description: 'inflation rate spain',
      status: 'pending' as const,
    },
    {
      id: 'plan-2',
      type: 'search' as const,
      description: 'unemployment rate germany',
      status: 'pending' as const,
    },
  ];

  it('matches a drop line to the planned query it names', () => {
    expect(parseDroppedPlanSteps('DROP unemployment rate germany: out of scope', pending)).toEqual([
      { id: 'plan-2', reason: 'out of scope' },
    ]);
  });

  it('ignores a drop line that names no planned query', () => {
    expect(parseDroppedPlanSteps('DROP something unrelated entirely: because', pending)).toEqual(
      [],
    );
  });

  it('ignores a line with no reason, which would record a gap nobody explained', () => {
    expect(parseDroppedPlanSteps('DROP unemployment rate germany:', pending)).toEqual([]);
  });

  it('never drops the same planned step twice', () => {
    const parsed = parseDroppedPlanSteps(
      'DROP inflation rate spain: one\nDROP inflation rate spain: two',
      pending,
    );
    expect(parsed).toHaveLength(1);
  });
});

describe('deriveResearchGaps', () => {
  const step = (
    id: string,
    description: string,
    status: ResearchStep['status'],
    note?: string,
  ): ResearchStep => ({ id, type: 'search', description, status, ...(note ? { note } : {}) });

  it('opens a gap for every planned search the run never ran', () => {
    const gaps = deriveResearchGaps(
      [
        step('plan-1', 'battery degradation rates', 'dropped', 'not searched: budget reached'),
        step('plan-2', 'charging infrastructure coverage', 'pending'),
      ],
      'A report about something else entirely.',
    );

    expect(gaps).toHaveLength(2);
    expect(gaps.every((gap) => gap.status === 'open')).toBe(true);
    expect(gaps[0]?.reason).toContain('budget reached');
  });

  it('opens a gap for a search that ran but left no trace in the report', () => {
    const gaps = deriveResearchGaps(
      [step('plan-1', 'battery degradation rates over time', 'completed')],
      'This report covers pricing and nothing else.',
    );

    expect(gaps[0]?.status).toBe('open');
    expect(gaps[0]?.reason).toContain('does not answer it');
  });

  it('closes a gap the report answers', () => {
    const gaps = deriveResearchGaps(
      [step('plan-1', 'battery degradation rates', 'completed')],
      'Battery degradation rates settle near two percent a year.',
    );

    expect(gaps[0]?.status).toBe('closed');
  });

  it('ignores steps that are not searches', () => {
    expect(
      deriveResearchGaps(
        [
          {
            id: 'synthesize',
            type: 'synthesize',
            description: 'Write the report',
            status: 'completed',
          },
        ],
        '',
      ),
    ).toEqual([]);
  });
});

describe('hasDiminishingReturns', () => {
  it('is true only once a round brings back nothing new', () => {
    expect(hasDiminishingReturns([])).toBe(false);
    expect(hasDiminishingReturns([4, 2])).toBe(false);
    expect(hasDiminishingReturns([4, 0])).toBe(true);
    expect(hasDiminishingReturns([0, 3])).toBe(false);
  });
});

describe('the deliverable spec shapes the report', () => {
  it('asks for an executive summary with tables when that is what was chosen', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(sseStream([contentEvent(`notes\n${READY_MARKER}`), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent('Final report [1]'), finishEvent()]));

    await collectRun(
      runResearchLoop(makeProcessed(), BILLING, {
        maxIterations: 3,
        deliverable: {
          ...DEFAULT_RESEARCH_DELIVERABLE,
          depth: 'executive-summary',
          format: 'prose-with-tables',
        },
      }),
    );

    const calls = streamRequestMock.mock.calls.length;
    const synthesisRequest = streamRequestMock.mock.calls[calls - 1]?.[2] as {
      messages: Array<{ role: string; content: string }>;
    };
    const directives = synthesisRequest.messages.at(-1)?.content ?? '';
    expect(directives).toContain('executive summary');
    expect(directives).toContain('markdown table');
  });
});

describe('a research run after a managed failover to another model', () => {
  it('tells every later turn the model that now answers, not the one that failed', async () => {
    const failed = getModelMetadataById(GOOGLE_CHAT_MODEL);
    const rescuer = listCanonicalModels().find(
      (model) =>
        model.id !== GOOGLE_CHAT_MODEL && getModelRegistryFacts(model.id)?.isRouter !== true,
    );
    if (!failed || !rescuer) throw new Error('the catalog holds fewer than two concrete models');
    const selection = { kind: 'picked' as const, modelId: failed.id };
    const base = makeProcessed();
    const processed = {
      ...base,
      modelSelection: selection,
      llmRequest: {
        ...base.llmRequest,
        messages: [
          {
            role: 'system',
            content: String(
              buildCapabilityPreamble({
                now: new Date('2026-10-02T12:00:00.000Z'),
                tools: [],
                surface: 'web',
                promptSelection: { variants: { [CHAT_SYSTEM_PROMPT_ID]: 8 } },
                servingModel: servingModelFor(failed.id, selection),
              }),
            ),
          },
          { role: 'user', content: 'research the topic' },
        ],
      },
    } as unknown as ProcessedRequest;
    streamRequestMock
      .mockRejectedValueOnce(Object.assign(new Error('overloaded'), { status: 529 }))
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(sseStream([contentEvent(`notes\n${READY_MARKER}`), finishEvent()]))
      .mockResolvedValueOnce(sseStream([contentEvent('Final report [1]'), finishEvent()]));
    const next = vi.fn(() => ({
      model: rescuer.id,
      provider: 'openai',
      processed: buildFailoverAttemptView(processed, rescuer.id, 'openai'),
    }));

    const run = await collectRun(
      runResearchLoop(processed, BILLING, { maxIterations: 3, failover: { next } }),
    );

    const systemOf = (call: number): string =>
      (
        streamRequestMock.mock.calls[call]?.[2] as {
          messages: Array<{ role: string; content: unknown }>;
        }
      ).messages
        .filter((message) => message.role === 'system')
        .map((message) => String(message.content))
        .join('\n\n');
    expect(next).toHaveBeenCalledTimes(1);
    expect(streamRequestMock).toHaveBeenCalledTimes(4);
    expect(systemOf(0)).toContain(`This turn runs on ${failed.name}`);
    for (const call of [1, 2, 3]) {
      expect(systemOf(call)).toContain(`This turn runs on ${rescuer.name}`);
      expect(systemOf(call)).not.toContain(`This turn runs on ${failed.name}`);
    }
    // The response header named the failed model; the stream renames the answer once.
    expect(run.events.map((event) => delta(event)[SERVED_MODEL_DELTA_KEY]).filter(Boolean)).toEqual(
      [{ model: rescuer.id, reason: 'managed_failover' }],
    );
  });
});
