import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RESEARCH_STOPPED_STEP_NOTE, requireProviderDefaultModel } from '@agiworkforce/types';

type LoggerModule = typeof import('@/lib/logger');
type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type ProviderDeadlinesModule = typeof import('./provider-deadlines');
type LlmCostCalculatorModule = typeof import('@/lib/services/llm-cost-calculator');

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: vi.fn(),
  buildServingRouteId: vi.fn(),
}));
vi.mock('./provider-deadlines', async (importOriginal) => {
  const actual = await importOriginal<ProviderDeadlinesModule>();
  return { ...actual, armProviderDeadlines: vi.fn(actual.armProviderDeadlines) };
});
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

import { PROVIDER_STREAM_DEADLINE_MS } from '@/lib/deadline-policy';
import { armProviderDeadlines } from './provider-deadlines';
import {
  STOPPED_REPORT_LEAD,
  runResearchLoop,
  siteNameOf,
  withNativeSearchAllowance,
  type ProposedResearchPlan,
  type ResearchRunReport,
} from './research-loop';
import { buildToolLoopStream } from './tool-loop-anthropic';
import type { ProcessedRequest } from './request-processor';
import type { ResearchConnectorRead } from './research-sources';

const streamRequestMock = vi.mocked(buildToolLoopStream);
const armedDeadlines = vi.mocked(armProviderDeadlines);
const CHAT_MODEL = requireProviderDefaultModel('google');
const BILLING = { userId: 'user-1', token: 'tok' };
const ANTHROPIC_SEARCH = { type: 'web_search_20260209', name: 'web_search', max_uses: 20 };
const URL_FETCH = { type: 'function', function: { name: 'url_fetch', parameters: {} } };

function sseStream(events: unknown[]): ReadableStream {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const event of events) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      }
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    },
  });
}

const content = (text: string) => ({ choices: [{ delta: { content: text }, index: 0 }] });
const finish = () => ({ choices: [{ delta: {}, finish_reason: 'stop', index: 0 }] });
const searchResults = (url: string) => ({
  choices: [
    {
      delta: { x_search_results: { content: [{ type: 'web_search_result', url, title: url }] } },
      index: 0,
    },
  ],
});
const planStream = () =>
  sseStream([content(JSON.stringify(['query one', 'query two', 'query three'])), finish()]);

function makeProcessed(tools: unknown[] = [{ google_search: {} }]): ProcessedRequest {
  return {
    requestId: 'req-1',
    requestedModel: CHAT_MODEL,
    provider: 'google',
    estimatedCostCents: 2,
    quotaFeature: 'chat',
    isFlagshipRequest: false,
    chatRequest: { model: CHAT_MODEL },
    llmRequest: {
      model: CHAT_MODEL,
      messages: [{ role: 'user', content: 'research the topic' }],
      max_tokens: 2048,
      tools,
    },
  } as unknown as ProcessedRequest;
}

async function collect(gen: AsyncGenerator<Uint8Array>) {
  const decoder = new TextDecoder();
  let raw = '';
  for await (const chunk of gen) raw += decoder.decode(chunk);
  const events = raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('data: ') && line !== 'data: [DONE]')
    .map(
      (line) =>
        JSON.parse(line.slice(6)) as { choices?: Array<{ delta?: Record<string, unknown> }> },
    );
  const deltas = events.map((event) => event.choices?.[0]?.delta ?? {});
  return {
    statuses: deltas
      .map((entry) => entry['x_research_status'])
      .filter((entry): entry is Record<string, unknown> => Boolean(entry)),
    content: deltas
      .map((entry) => entry['content'])
      .filter((entry): entry is string => typeof entry === 'string')
      .join(''),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('report deadline', () => {
  it('gives the report turn its own stream deadline after the gathering budget is spent', async () => {
    let t = 0;
    const now = () => {
      t += 31_000;
      return t;
    };
    streamRequestMock.mockImplementation(async () =>
      sseStream([content('notes, never ready'), finish()]),
    );

    await collect(
      runResearchLoop(makeProcessed(), BILLING, {
        maxIterations: 8,
        maxSearches: 15,
        budgetMs: 60_000,
        now,
      }),
    );

    const streamBudgets = armedDeadlines.mock.calls.map(([bounds]) => bounds.streamMs);
    expect(streamBudgets.length).toBeGreaterThanOrEqual(3);
    expect(streamBudgets.slice(0, -1).every((ms) => (ms ?? 0) < 60_000)).toBe(true);
    expect(streamBudgets.at(-1)).toBe(PROVIDER_STREAM_DEADLINE_MS);
  });
});

describe('search cap', () => {
  it('bounds hosted search to what the run has left and withdraws it at zero', () => {
    expect(withNativeSearchAllowance([ANTHROPIC_SEARCH, URL_FETCH], 4)).toEqual([
      { ...ANTHROPIC_SEARCH, max_uses: 4 },
      URL_FETCH,
    ]);
    expect(withNativeSearchAllowance([ANTHROPIC_SEARCH, URL_FETCH], 0)).toEqual([URL_FETCH]);
    expect(withNativeSearchAllowance([{ type: 'web_search' }], 0)).toBeUndefined();
    expect(withNativeSearchAllowance([{ type: 'web_search' }], 2)).toEqual([
      { type: 'web_search' },
    ]);
  });

  it('sends the remaining allowance and never reports more searches than the cap', async () => {
    let call = 0;
    streamRequestMock.mockImplementation(async () => {
      call += 1;
      if (call === 1) return planStream();
      if (call === 2) {
        return sseStream([
          ...['a', 'b', 'c', 'd', 'e'].map((id) => searchResults(`https://${id}.example.org`)),
          content('notes'),
          finish(),
        ]);
      }
      return sseStream([content('report'), finish()]);
    });

    const run = await collect(
      runResearchLoop(makeProcessed([ANTHROPIC_SEARCH]), BILLING, { maxSearches: 3 }),
    );

    const roundRequest = streamRequestMock.mock.calls[1]?.[2] as { tools?: unknown[] };
    expect(roundRequest.tools).toEqual([{ ...ANTHROPIC_SEARCH, max_uses: 3 }]);
    const searches = run.statuses.map((status) => Number(status['searches'] ?? 0));
    expect(Math.max(...searches)).toBe(3);
  });

  it('numbers the first gathering round as round 1', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockImplementation(async () => sseStream([content('notes\nREADY_TO_REPORT'), finish()]));

    const run = await collect(runResearchLoop(makeProcessed(), BILLING, {}));

    const searching = run.statuses.find((status) => status['phase'] === 'searching');
    expect(searching?.['round']).toBe(1);
    expect(Number(searching?.['max_rounds'])).toBeGreaterThan(1);
  });
});

describe('stopping hands over what was found', () => {
  it('writes the gathered notes as a partial report and marks open steps stopped', async () => {
    let call = 0;
    streamRequestMock.mockImplementation(async () => {
      call += 1;
      if (call === 1) return planStream();
      return sseStream([
        searchResults(`https://round${call}.example.org/report`),
        content(`notes from round ${call - 1}\nCONTINUE_RESEARCH`),
        finish(),
      ]);
    });
    const reports: ResearchRunReport[] = [];

    const run = await collect(
      runResearchLoop(makeProcessed(), BILLING, {
        isCancellationRequested: async () => call >= 3,
        persistReport: async (report) => {
          reports.push(report);
        },
      }),
    );

    expect(reports).toHaveLength(1);
    const report = reports[0]!;
    expect(report.status).toBe('interrupted');
    expect(report.content.startsWith(STOPPED_REPORT_LEAD)).toBe(true);
    expect(report.content).toContain('notes from round 1');
    expect(
      report.steps.some((step) => step.status === 'running' || step.status === 'pending'),
    ).toBe(false);
    expect(report.steps.some((step) => step.note === RESEARCH_STOPPED_STEP_NOTE)).toBe(true);
    expect(run.content).toContain('notes from round 1');
  });

  it('writes nothing when nothing was gathered', async () => {
    const reports: ResearchRunReport[] = [];
    await collect(
      runResearchLoop(makeProcessed(), BILLING, {
        isCancellationRequested: async () => true,
        persistReport: async (report) => {
          reports.push(report);
        },
      }),
    );
    expect(reports[0]?.status).toBe('interrupted');
    expect(reports[0]?.content).toBe('');
  });
});

describe('source titles', () => {
  it('names a source by its site, never by a path fragment', () => {
    expect(siteNameOf('https://www.pubmed.ncbi.nlm.nih.gov/35087261/')).toBe(
      'pubmed.ncbi.nlm.nih.gov',
    );
    expect(siteNameOf('not a url')).toBe('');
  });
});

describe('asking before the plan', () => {
  const planWithQuestions = () =>
    sseStream([
      content(
        JSON.stringify({
          title: 'Household food waste',
          queries: ['food waste trials', 'food waste reviews', 'city food waste programmes'],
          questions: [
            {
              header: 'Region',
              question: 'Which region should the research cover?',
              options: [{ label: 'Europe' }, { label: 'North America' }],
            },
          ],
        }),
      ),
      finish(),
    ]);

  function planEvents(raw: string): Array<Record<string, unknown>> {
    return raw
      .split('\n')
      .filter((line) => line.startsWith('data: ') && line.includes('x_research_plan'))
      .map(
        (line) =>
          (JSON.parse(line.slice(6)) as { choices: Array<{ delta: Record<string, unknown> }> })
            .choices[0]!.delta['x_research_plan'] as Record<string, unknown>,
      );
  }

  async function rawRun(gen: AsyncGenerator<Uint8Array>): Promise<string> {
    const decoder = new TextDecoder();
    let raw = '';
    for await (const chunk of gen) raw += decoder.decode(chunk);
    return raw;
  }

  it('hands the plan card the questions with choices and a title', async () => {
    streamRequestMock.mockResolvedValueOnce(planWithQuestions());

    const raw = await rawRun(
      runResearchLoop(makeProcessed(), BILLING, { requirePlanApproval: true }),
    );

    const plan = planEvents(raw).at(-1)!;
    expect(plan['title']).toBe('Household food waste');
    const clarify = plan['clarify'] as Array<{
      question: string;
      options: unknown[];
      isOther: boolean;
    }>;
    expect(clarify).toHaveLength(1);
    expect(clarify[0]!.question).toBe('Which region should the research cover?');
    expect(clarify[0]!.options).toHaveLength(2);
    expect(clarify[0]!.isOther).toBe(true);
  });

  it('tells its caller the plan it stopped on', async () => {
    streamRequestMock.mockResolvedValueOnce(planWithQuestions());
    const onPlanProposed = vi.fn();

    const raw = await rawRun(
      runResearchLoop(makeProcessed(), BILLING, { requirePlanApproval: true, onPlanProposed }),
    );

    expect(onPlanProposed).toHaveBeenCalledTimes(1);
    const plan = onPlanProposed.mock.calls[0]![0] as ProposedResearchPlan;
    expect(plan.title).toBe('Household food waste');
    expect(plan.clarify).toHaveLength(1);
    expect(plan.steps.map((step) => step.id)).toEqual(
      (planEvents(raw).at(-1)!['steps'] as Array<{ id: string }>).map((step) => step.id),
    );
    expect(plan.steps.every((step) => step.status === 'pending')).toBe(true);
  });

  it('plans from the answers and does not ask again', async () => {
    streamRequestMock.mockResolvedValueOnce(planWithQuestions());

    const raw = await rawRun(
      runResearchLoop(makeProcessed(), BILLING, {
        requirePlanApproval: true,
        guidance: 'Q: Which region should the research cover?\nA: Europe',
      }),
    );

    const planRequest = streamRequestMock.mock.calls[0]?.[2] as {
      messages: Array<{ content: unknown }>;
    };
    const directive = String(planRequest.messages.at(-1)?.content);
    expect(directive).toContain('already answered');
    expect(planEvents(raw).some((plan) => 'clarify' in plan)).toBe(false);
  });
});

describe('connected apps in the run journal', () => {
  async function lastProgressOf(reads: ResearchConnectorRead[]): Promise<Record<string, string>> {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(sseStream([content('notes\nREADY_TO_REPORT'), finish()]))
      .mockResolvedValue(sseStream([content('report'), finish()]));
    const decoder = new TextDecoder();
    let raw = '';
    for await (const chunk of runResearchLoop(makeProcessed(), BILLING, {
      readConnectorSources: async () => reads,
    })) {
      raw += decoder.decode(chunk);
    }
    const last: Record<string, string> = {};
    for (const line of raw.split('\n')) {
      if (!line.startsWith('data: ') || !line.includes('x_agent_event')) continue;
      const { event } = (
        JSON.parse(line.slice(6)) as {
          choices: Array<{ delta: { x_agent_event: { event: Record<string, string> } } }>;
        }
      ).choices[0]!.delta.x_agent_event;
      if (event['type'] === 'progress-update') last[event['summary']!] = event['status']!;
    }
    return last;
  }

  it('ends the step that stood for all the apps once each app has its own', async () => {
    expect(
      await lastProgressOf([
        { connectorId: 'gmail', label: 'Gmail', outcome: 'read', sources: [] },
        { connectorId: 'slack', label: 'Slack', outcome: 'failed', sources: [] },
      ]),
    ).toMatchObject({
      'Search your connected apps': 'completed',
      'Search Gmail': 'completed',
      'Search Slack': 'failed',
    });
  });

  it('ends it as failed when no app could be searched, and as done when there was none', async () => {
    const failed = await lastProgressOf([
      { connectorId: 'gmail', label: 'Gmail', outcome: 'unavailable', sources: [] },
    ]);
    expect(failed['Search your connected apps']).toBe('failed');
    expect((await lastProgressOf([]))['Search your connected apps']).toBe('completed');
  });
});

describe('what is left to spend', () => {
  it.each([
    ['credits', 'credits left would not cover another round'],
    ['plan', 'usage left would not cover another round'],
  ] as const)('stops searching when the %s cannot pay for another round', async (short, said) => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(
        sseStream([
          searchResults('https://a.example.org'),
          content('notes\nCONTINUE_RESEARCH'),
          finish(),
        ]),
      )
      .mockResolvedValue(sseStream([content('report'), finish()]));

    await collect(
      runResearchLoop(makeProcessed(), BILLING, {
        nextRoundShortfall: async () => short,
      }),
    );

    expect(streamRequestMock).toHaveBeenCalledTimes(3);
    const synthesis = streamRequestMock.mock.calls[2]?.[2] as {
      messages: Array<{ content: unknown }>;
    };
    expect(String(synthesis.messages.at(-1)?.content)).toContain(said);
  });

  it('goes on while the account can pay, and when that cannot be read', async () => {
    for (const nextRoundShortfall of [
      async () => null,
      async () => Promise.reject(new Error('unreadable')),
    ]) {
      streamRequestMock.mockReset();
      streamRequestMock
        .mockResolvedValueOnce(planStream())
        .mockResolvedValueOnce(
          sseStream([
            searchResults('https://a.example.org'),
            content('notes\nCONTINUE_RESEARCH'),
            finish(),
          ]),
        )
        .mockResolvedValueOnce(
          sseStream([searchResults('https://b.example.org'), content('done'), finish()]),
        )
        .mockResolvedValue(sseStream([content('report'), finish()]));
      await collect(runResearchLoop(makeProcessed(), BILLING, { nextRoundShortfall }));
      expect(streamRequestMock.mock.calls.length).toBeGreaterThan(3);
    }
  });
});

describe('a plan that needs facts only the person has', () => {
  const COMMUTE_PLAN = JSON.stringify({
    title: 'Best commute options',
    queries: [
      'official transit trip planner schedules and fares from [start] to [destination]',
      'driving route time and tolls from [start] to [destination]',
      'park and ride locations near [destination]',
      'commute mode comparison cost time studies',
    ],
    questions: [],
  });

  async function planOf(gen: AsyncGenerator<Uint8Array>) {
    const decoder = new TextDecoder();
    let raw = '';
    for await (const chunk of gen) raw += decoder.decode(chunk);
    const plans = raw
      .split('\n')
      .filter((line) => line.startsWith('data: ') && line.includes('x_research_plan'))
      .map(
        (line) =>
          (JSON.parse(line.slice(6)) as { choices: Array<{ delta: Record<string, unknown> }> })
            .choices[0]!.delta['x_research_plan'] as {
            steps: Array<{ description: string; query?: string }>;
            clarify?: Array<{ id: string; question: string; options: unknown[] }>;
          },
      );
    return plans.at(-1)!;
  }

  it('asks about the placeholders after one retry instead of planning around them', async () => {
    streamRequestMock
      .mockResolvedValueOnce(sseStream([content(COMMUTE_PLAN), finish()]))
      .mockResolvedValueOnce(
        sseStream([
          content(
            JSON.stringify({
              plan: [
                {
                  step: 'Compare how people commute and what it costs',
                  search: 'commute mode comparison cost time studies',
                },
              ],
              questions: [
                {
                  header: 'From',
                  question: 'Where does your commute start?',
                  options: [{ label: 'Home' }, { label: 'Work' }],
                },
              ],
            }),
          ),
          finish(),
        ]),
      );

    const plan = await planOf(
      runResearchLoop(makeProcessed(), BILLING, { requirePlanApproval: true }),
    );

    expect(streamRequestMock).toHaveBeenCalledTimes(2);
    const retry = streamRequestMock.mock.calls[1]?.[2] as { messages: Array<{ content: unknown }> };
    expect(String(retry.messages.at(-1)?.content)).toContain('[start], [destination]');
    expect(plan.clarify?.[0]?.question).toBe('Where does your commute start?');
    expect(plan.steps.every((step) => !/\[[^\]]+\]/.test(step.description))).toBe(true);
    expect(plan.steps[0]).toMatchObject({
      description: 'Compare how people commute and what it costs',
      query: 'commute mode comparison cost time studies',
    });
  });

  it('falls back to asking what the research should focus on', async () => {
    streamRequestMock.mockImplementation(async () => sseStream([content(COMMUTE_PLAN), finish()]));

    const plan = await planOf(
      runResearchLoop(makeProcessed(), BILLING, { requirePlanApproval: true }),
    );

    expect(streamRequestMock).toHaveBeenCalledTimes(2);
    expect(plan.clarify?.map((question) => question.id)).toEqual(['focus']);
    expect(plan.steps.map((step) => step.description)).toEqual([
      'commute mode comparison cost time studies',
    ]);
  });

  it('runs the search behind a plain-language step', async () => {
    streamRequestMock
      .mockResolvedValueOnce(sseStream([content(READY_PLAN), finish()]))
      .mockResolvedValue(sseStream([content('notes\nREADY_TO_REPORT'), finish()]));

    await planOf(runResearchLoop(makeProcessed(), BILLING, {}));

    const round = streamRequestMock.mock.calls[1]?.[2] as { messages: Array<{ content: unknown }> };
    const directive = String(round.messages.at(-1)?.content);
    expect(directive).toContain('- household food waste randomized trials');
    expect(directive).not.toContain('- Find trials that measured household food waste');
  });
});

const READY_PLAN = JSON.stringify({
  title: 'Food waste',
  plan: [
    {
      step: 'Find trials that measured household food waste',
      search: 'household food waste randomized trials',
    },
    { step: 'Read the main reviews', search: 'household food waste systematic review' },
    { step: 'Check city programmes', search: 'city food waste programme evaluation' },
  ],
});

describe('a research turn on the only route', () => {
  it('asks a busy provider again instead of ending the run', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockRejectedValueOnce(Object.assign(new Error('overloaded'), { status: 529 }))
      .mockImplementation(async () => sseStream([content('notes\nREADY_TO_REPORT'), finish()]));

    const run = await collect(
      runResearchLoop(makeProcessed(), BILLING, { failover: { next: () => null } }),
    );

    expect(run.content).toContain('notes');
    expect(run.statuses.some((status) => status['status'] === 'error')).toBe(false);
    expect(streamRequestMock.mock.calls.length).toBeGreaterThanOrEqual(4);
  });

  it('reports a wait longer than its first-token room at once, as the rate limit it is', async () => {
    vi.useFakeTimers();
    try {
      const refusal = Object.assign(new Error('rate limited'), {
        status: 429,
        retryAfterSeconds: 28,
      });
      streamRequestMock.mockResolvedValueOnce(planStream()).mockRejectedValue(refusal);
      const next = vi.fn(() => null);
      const startedAt = Date.now();
      const pending = collect(runResearchLoop(makeProcessed(), BILLING, { failover: { next } }));
      await vi.runAllTimersAsync();
      const run = await pending;

      expect(next).toHaveBeenCalledOnce();
      expect(Date.now() - startedAt).toBeLessThan(5_000);
      expect(JSON.stringify(run)).toMatch(/28 seconds/);
      expect(JSON.stringify(run)).not.toMatch(/too long to respond/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tells the shared health data of a busy route once, however often it asks', async () => {
    streamRequestMock
      .mockResolvedValueOnce(planStream())
      .mockRejectedValue(Object.assign(new Error('overloaded'), { status: 529 }));
    const next = vi.fn((_error: unknown, _context?: { alreadyObserved?: boolean }) => null);
    vi.useFakeTimers();
    try {
      const pending = collect(runResearchLoop(makeProcessed(), BILLING, { failover: { next } }));
      await vi.runAllTimersAsync();
      await pending;
    } finally {
      vi.useRealTimers();
    }

    expect(next.mock.calls.map(([, context]) => context?.alreadyObserved)).toEqual([
      false,
      true,
      true,
    ]);
  });
});

describe('files the person chose as a source', () => {
  async function runWithFiles(options: Parameters<typeof runResearchLoop>[2]) {
    streamRequestMock
      .mockReset()
      .mockResolvedValueOnce(planStream())
      .mockResolvedValueOnce(
        sseStream([
          ...['a', 'b', 'c'].map((id) => searchResults(`https://${id}.example.org`)),
          content('notes\nREADY_TO_REPORT'),
          finish(),
        ]),
      )
      .mockResolvedValueOnce(sseStream([content('report'), finish()]));
    const reports: ResearchRunReport[] = [];
    await collect(
      runResearchLoop(makeProcessed(), BILLING, {
        ...options,
        persistReport: async (report) => {
          reports.push(report);
        },
      }),
    );
    const reportCall = streamRequestMock.mock.calls.at(-1)?.[2] as {
      messages: Array<{ content: unknown }>;
    };
    return {
      fileStep: reports[0]?.steps.find((step) => step.id === 'saved-files'),
      told: reportCall.messages.map((message) => String(message.content)).join('\n'),
    };
  }

  it('says on the plan and to the report writer that they could not be searched', async () => {
    const { fileStep, told } = await runWithFiles({ fileOutcome: 'failed', fileSources: [] });

    expect(fileStep).toMatchObject({
      type: 'read',
      status: 'failed',
      note: 'Your files could not be searched',
    });
    expect(told).toContain('they could not be searched, so none of them was read. Say so');
  });

  it('says that nothing in them matched', async () => {
    const { fileStep, told } = await runWithFiles({ fileOutcome: 'no_match', fileSources: [] });

    expect(fileStep).toMatchObject({ status: 'completed', sourcesConsulted: 0 });
    expect(fileStep?.note).toContain('Nothing matched in your files');
    expect(told).toContain('nothing matched in the files');
  });

  it('adds nothing to the report brief when they were read', async () => {
    const { fileStep, told } = await runWithFiles({
      fileOutcome: 'read',
      fileSources: [{ url: '/api/files/1', title: 'Contract', snippet: 'Clause 4' }],
    });

    expect(fileStep).toMatchObject({ status: 'completed', sourcesConsulted: 1 });
    expect(fileStep?.note).toBeUndefined();
    expect(told).not.toContain('The user chose their own saved files as a source');
    expect(told).toContain('Clause 4');
  });

  it('adds no file step to a run that did not choose them', async () => {
    expect((await runWithFiles({})).fileStep).toBeUndefined();
  });
});
