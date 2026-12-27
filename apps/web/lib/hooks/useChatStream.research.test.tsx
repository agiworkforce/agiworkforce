import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const getTokenMock = vi.fn();
vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } = await import('../identity/__tests__/clerk-session-fixture');
  return createClerkSessionFixture(() => ({
    getToken: getTokenMock,
    userId: 'user-1',
    isSignedIn: true,
    isLoaded: true,
    sessionId: 'session-1',
  }));
});
vi.mock('@/lib/client/csrf', () => ({
  getCsrfToken: async () => 'csrf-token',
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
}));

import {
  citationForMarker,
  collectMessageResearchSources,
} from '@agiworkforce/unified-chat/message-sources';

import { isResearchPlanAskedHere } from '@/features/chat/lib/research-plan-decision';
import { useChatStream } from './useChatStream';
import { useChatStore } from '@shared/stores/web-chat-store';

const encoder = new TextEncoder();

function sse(payload: unknown): Uint8Array {
  return encoder.encode(`data: ${JSON.stringify(payload)}\n\n`);
}

function researchStatus(phase: string, extra: Record<string, unknown> = {}) {
  return {
    choices: [
      {
        delta: {
          x_research_status: {
            phase,
            label: `label:${phase}`,
            iteration: 1,
            max_iterations: 6,
            searches: 2,
            sources: 2,
            elapsed_ms: 1500,
            ...extra,
          },
        },
        index: 0,
      },
    ],
  };
}

const searchResults = {
  choices: [
    {
      delta: {
        x_search_results: {
          content: [
            { type: 'web_search_result', url: 'https://a.com', title: 'A', position: 1 },
            { type: 'web_search_result', url: 'https://b.com', title: 'B', position: 2 },
          ],
        },
      },
      index: 0,
    },
  ],
};

const secondSearchResults = {
  choices: [
    {
      delta: {
        x_search_results: {
          content: [
            { type: 'web_search_result', url: 'https://a.com', title: 'A', position: 1 },
            { type: 'web_search_result', url: 'https://c.com', title: 'C', position: 3 },
          ],
        },
      },
      index: 0,
    },
  ],
};

const trackingDuplicateSearchResults = {
  choices: [
    {
      delta: {
        x_search_results: {
          content: [
            {
              type: 'web_search_result',
              url: 'https://a.com/?utm_source=newsletter&utm_campaign=weekly',
              title: 'A via newsletter',
              position: 1,
            },
            { type: 'web_search_result', url: 'https://d.com', title: 'D', position: 3 },
          ],
        },
      },
      index: 0,
    },
  ],
};

function contentDelta(text: string) {
  return { choices: [{ delta: { content: text }, index: 0 }] };
}

type FetchCall = { url: string; init: RequestInit };
let fetchCalls: FetchCall[] = [];
let saveBodies: Array<Record<string, unknown>> = [];

function installFetch(events: unknown[], opts: { hang?: boolean } = {}) {
  fetchCalls = [];
  saveBodies = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      fetchCalls.push({ url, init });
      if (url.includes('/api/llm/v1/chat/completions')) {
        const queue = [...events.map((e) => sse(e))];
        if (!opts.hang) queue.push(encoder.encode('data: [DONE]\n\n'));
        const signal = init.signal as AbortSignal | undefined;
        const body = new ReadableStream({
          async pull(controller) {
            const next = queue.shift();
            if (next) {
              controller.enqueue(next);
              return;
            }
            if (!opts.hang) {
              controller.close();
              return;
            }
            await new Promise((_, reject) => {
              const fail = () => reject(new DOMException('Aborted', 'AbortError'));
              if (signal?.aborted) fail();
              signal?.addEventListener('abort', fail);
            });
          },
        });
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          body,
          json: async () => ({}),
        } as unknown as Response;
      }
      const parsed = init.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : {};
      saveBodies.push({
        ...parsed,
        __auth: new Headers(init.headers).get('Authorization'),
      });
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ message: { id: parsed['id'] ?? 'saved-id' } }),
      } as unknown as Response;
    }),
  );
}

function seedConversation() {
  useChatStore.setState({
    messages: [],
    messagesByConversation: { 'conv-1': [] },
    activeConversationId: 'conv-1',
    conversations: [
      {
        id: 'conv-1',
        title: 'Research chat',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ] as never,
    isStreaming: false,
    streamingMessageId: null,
  } as never);
}

function assistantMessage() {
  return useChatStore.getState().messages.find((m) => m.role === 'assistant');
}

beforeEach(() => {
  vi.restoreAllMocks();
  let tokenCounter = 0;
  getTokenMock.mockReset();
  getTokenMock.mockImplementation(async () => `token-${++tokenCounter}`);
  seedConversation();
});

describe('useChatStream deep research handling', () => {
  it('tracks research phases, sources, and report content from the stream', async () => {
    installFetch([
      researchStatus('planning'),
      researchStatus('searching'),
      searchResults,
      researchStatus('synthesizing'),
      contentDelta('Final report [1][2]'),
      researchStatus('complete'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research the topic', { research: true });
    });

    const msg = assistantMessage();
    expect(msg?.content).toBe('Final report [1][2]');
    expect(msg?.metadata?.research).toMatchObject({
      phase: 'complete',
      label: 'label:complete',
      searches: 2,
      sources: 2,
      elapsedMs: 1500,
    });
    expect(msg?.metadata?.searchResults).toEqual([
      {
        url: 'https://a.com',
        title: 'A',
        snippet: '',
        position: 1,
        retrievedAt: expect.any(String),
      },
      {
        url: 'https://b.com',
        title: 'B',
        snippet: '',
        position: 2,
        retrievedAt: expect.any(String),
      },
    ]);
  });

  it('merges sources across multiple search calls in one turn instead of replacing them', async () => {
    installFetch([
      researchStatus('searching'),
      searchResults,
      researchStatus('searching'),
      secondSearchResults,
      researchStatus('synthesizing'),
      contentDelta('Final report [1][2][3]'),
      researchStatus('complete'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research the topic', { research: true });
    });

    const msg = assistantMessage();
    expect(msg?.metadata?.searchResults).toEqual([
      {
        url: 'https://a.com',
        title: 'A',
        snippet: '',
        position: 1,
        retrievedAt: expect.any(String),
      },
      {
        url: 'https://b.com',
        title: 'B',
        snippet: '',
        position: 2,
        retrievedAt: expect.any(String),
      },
      {
        url: 'https://c.com',
        title: 'C',
        snippet: '',
        position: 3,
        retrievedAt: expect.any(String),
      },
    ]);
  });

  it('stores each source under the number the model saw, whatever order the frames arrive in', async () => {
    const frame = (
      content: Array<{ url: string; title: string; position: number }>,
      tool?: string,
    ) => ({
      choices: [
        {
          delta: {
            x_search_results: {
              ...(tool ? { tool } : {}),
              content: content.map((entry) => ({ type: 'web_search_result', ...entry })),
            },
          },
          index: 0,
        },
      ],
    });
    installFetch([
      frame([
        { url: 'https://www.apple.com/iphone-17-pro/specs/', title: 'iPhone specs', position: 3 },
        { url: 'https://store.google.com/product/pixel_10_pro', title: 'Pixel', position: 1 },
      ]),
      frame(
        [{ url: 'https://www.apple.com/newsroom/', title: 'Apple newsroom', position: 2 }],
        'url_fetch',
      ),
      frame([
        { url: 'https://apple.com/iphone-17-pro/specs', title: 'iPhone specs again', position: 3 },
      ]),
      contentDelta('Apple A19 Pro [3]. Google Tensor G5 [1].'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('compare the phones');
    });

    const stored = assistantMessage()?.metadata?.searchResults as Array<{
      url: string;
      position?: number;
    }>;
    // The cited sources lead, so a row cut to fit keeps every number the answer uses.
    expect(stored.map((source) => [source.position, source.url])).toEqual([
      [1, 'https://store.google.com/product/pixel_10_pro'],
      [3, 'https://www.apple.com/iphone-17-pro/specs/'],
      [2, 'https://www.apple.com/newsroom/'],
    ]);
    await waitFor(() => {
      const saved = saveBodies.find((body) => body['role'] === 'assistant');
      const metadata = saved?.['metadata'] as { searchResults?: Array<{ position?: number }> };
      expect(metadata?.searchResults?.map((source) => source.position)).toEqual([1, 3, 2]);
    });
  });

  it('keeps an opaque provider token out of a streamed raw search result snippet', async () => {
    const opaqueToken = `Ev0D${'Qx9kLm2Pz7Rt'.repeat(12)}`;
    installFetch([
      {
        choices: [
          {
            delta: {
              x_search_results: {
                type: 'web_search_tool_result',
                content: [
                  {
                    type: 'web_search_result',
                    url: 'https://a.com',
                    title: 'A',
                    encrypted_content: opaqueToken,
                  },
                  {
                    type: 'web_search_result',
                    url: 'https://b.com',
                    title: 'B',
                    encrypted_content: 'A readable summary.',
                  },
                ],
              },
            },
            index: 0,
          },
        ],
      },
      contentDelta('Answer [1][2]'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('what changed');
    });

    const msg = assistantMessage();
    expect(msg?.metadata?.searchResults).toEqual([
      { url: 'https://a.com', title: 'A', snippet: '', retrievedAt: expect.any(String) },
      {
        url: 'https://b.com',
        title: 'B',
        snippet: 'A readable summary.',
        retrievedAt: expect.any(String),
      },
    ]);
    expect(JSON.stringify(msg?.metadata)).not.toContain(opaqueToken);
  });

  it('dedupes sources that only differ by tracking query parameters', async () => {
    installFetch([
      researchStatus('searching'),
      searchResults,
      researchStatus('searching'),
      trackingDuplicateSearchResults,
      researchStatus('synthesizing'),
      contentDelta('Final report [1][2][3]'),
      researchStatus('complete'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research the topic', { research: true });
    });

    const msg = assistantMessage();
    expect(msg?.metadata?.searchResults).toEqual([
      {
        url: 'https://a.com',
        title: 'A',
        snippet: '',
        position: 1,
        retrievedAt: expect.any(String),
      },
      {
        url: 'https://b.com',
        title: 'B',
        snippet: '',
        position: 2,
        retrievedAt: expect.any(String),
      },
      {
        url: 'https://d.com',
        title: 'D',
        snippet: '',
        position: 3,
        retrievedAt: expect.any(String),
      },
    ]);
  });

  it('persists the research metadata with a save-time (fresh) auth token', async () => {
    installFetch([
      researchStatus('searching'),
      searchResults,
      contentDelta('Report body'),
      researchStatus('complete'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research the topic', { research: true });
    });

    await waitFor(() => {
      const assistantSave = saveBodies.find((b) => b['role'] === 'assistant');
      expect(assistantSave).toBeDefined();
    });
    const assistantSave = saveBodies.find((b) => b['role'] === 'assistant')!;
    expect(assistantSave['content']).toBe('Report body');
    const metadata = assistantSave['metadata'] as Record<string, unknown>;
    expect(metadata['research']).toMatchObject({ phase: 'complete' });
    expect(assistantSave['__auth']).not.toBe('Bearer token-1');
  });

  it('marks the run interrupted and persists partial content on cancel', async () => {
    installFetch([researchStatus('searching'), searchResults, contentDelta('Partial repo')], {
      hang: true,
    });

    const { result } = renderHook(() => useChatStream());
    let sendPromise: Promise<boolean>;
    await act(async () => {
      sendPromise = result.current.sendMessage('research the topic', { research: true });
      await waitFor(() => {
        expect(assistantMessage()?.metadata?.research?.phase).toBe('searching');
      });
      result.current.stopGeneration();
      await sendPromise;
    });

    const msg = assistantMessage();
    expect(msg?.metadata?.research?.phase).toBe('interrupted');
    expect(msg?.metadata?.research?.label).toBeUndefined();
    expect(msg?.content).toBe('Partial repo');

    await waitFor(() => {
      const assistantSave = saveBodies.find((b) => b['role'] === 'assistant');
      expect(assistantSave).toBeDefined();
    });
    const assistantSave = saveBodies.find((b) => b['role'] === 'assistant')!;
    expect(assistantSave['content']).toBe('Partial repo');
    expect((assistantSave['metadata'] as Record<string, unknown>)['research']).toMatchObject({
      phase: 'interrupted',
    });
  });
});

function researchPlan(steps: Array<Record<string, unknown>>) {
  return { choices: [{ delta: { x_research_plan: { steps } }, index: 0 }] };
}

describe('useChatStream research plan reduction', () => {
  it('stores the plan and replaces it wholesale as steps advance', async () => {
    installFetch([
      researchStatus('planning'),
      researchPlan([
        { id: 'plan-1', type: 'search', description: 'alpha', status: 'pending' },
        { id: 'plan-2', type: 'search', description: 'beta', status: 'pending' },
      ]),
      researchStatus('searching'),
      researchPlan([
        { id: 'plan-1', type: 'search', description: 'alpha', status: 'completed' },
        { id: 'plan-2', type: 'search', description: 'beta', status: 'completed' },
        { id: 'synthesize', type: 'synthesize', description: 'Write report', status: 'running' },
      ]),
      contentDelta('Report'),
      researchStatus('complete'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research the topic', { research: true });
    });

    expect(assistantMessage()?.metadata?.research?.steps).toEqual([
      { id: 'plan-1', type: 'search', description: 'alpha', status: 'completed' },
      { id: 'plan-2', type: 'search', description: 'beta', status: 'completed' },
      { id: 'synthesize', type: 'synthesize', description: 'Write report', status: 'running' },
    ]);
    expect(assistantMessage()?.metadata?.research?.phase).toBe('complete');
  });

  it('ignores a malformed plan event rather than erasing a good plan', async () => {
    installFetch([
      researchPlan([{ id: 'plan-1', type: 'search', description: 'alpha', status: 'running' }]),
      researchPlan([{ id: 'plan-2', type: 'nonsense', description: 'bad', status: 'running' }]),
      contentDelta('Report'),
      researchStatus('complete'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research the topic', { research: true });
    });

    expect(assistantMessage()?.metadata?.research?.steps).toEqual([
      { id: 'plan-1', type: 'search', description: 'alpha', status: 'running' },
    ]);
  });

  it('keeps the gathered sources on the research state for a later retry', async () => {
    installFetch([
      researchStatus('searching'),
      searchResults,
      researchStatus('error'),
      contentDelta('Deep research failed'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research the topic', { research: true });
    });

    expect(assistantMessage()?.metadata?.research?.sourcesForRetry).toEqual([
      {
        url: 'https://a.com',
        title: 'A',
        snippet: '',
        position: 1,
        retrievedAt: expect.any(String),
      },
      {
        url: 'https://b.com',
        title: 'B',
        snippet: '',
        position: 2,
        retrievedAt: expect.any(String),
      },
    ]);
  });
});

describe('useChatStream research retry request', () => {
  function completionBodies(): Array<Record<string, unknown>> {
    return fetchCalls
      .filter((call) => call.url.includes('/api/llm/v1/chat/completions'))
      .map((call) => JSON.parse(call.init.body as string) as Record<string, unknown>);
  }

  it('sends carried sources and completed steps as research_resume', async () => {
    installFetch([contentDelta('Retried report'), researchStatus('complete')]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research the topic', {
        research: true,
        researchResume: {
          sources: [{ url: 'https://a.com', title: 'A' }],
          steps: [{ id: 'plan-1', type: 'search', description: 'alpha', status: 'completed' }],
        },
      });
    });

    const bodies = completionBodies();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]?.['research']).toBe(true);
    expect(bodies[0]?.['research_resume']).toEqual({
      sources: [{ url: 'https://a.com', title: 'A' }],
      steps: [{ id: 'plan-1', type: 'search', description: 'alpha', status: 'completed' }],
    });
  });

  it('keeps the asking card questions and title when the approval status follows the plan', async () => {
    installFetch([
      researchStatus('planning'),
      {
        choices: [
          {
            delta: {
              x_research_plan: {
                title: 'Commute options',
                questions: ['Where are you commuting from and to?'],
                clarify: [
                  {
                    id: 'q1',
                    header: 'Route',
                    question: 'Where are you commuting from and to?',
                    options: [
                      { id: 'q1o1', label: 'Two stations', description: '' },
                      { id: 'q1o2', label: 'Neighborhood to work', description: '' },
                    ],
                    multiSelect: false,
                    isOther: true,
                    isSecret: false,
                  },
                ],
                steps: [{ id: 'plan-1', type: 'search', description: 'alpha', status: 'pending' }],
              },
            },
            index: 0,
          },
        ],
      },
      researchStatus('awaiting_approval'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('Best options for my commute', { research: true });
    });

    const research = assistantMessage()?.metadata?.research;
    expect(research?.phase).toBe('awaiting_approval');
    expect(research?.clarify?.map((question) => question.id)).toEqual(['q1']);
    expect(research?.planTitle).toBe('Commute options');
  });

  it('keeps a plan paused for approval instead of dropping the phase', async () => {
    installFetch([researchStatus('planning'), researchStatus('awaiting_approval')]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research the topic', { research: true });
    });

    expect(assistantMessage()?.metadata?.research?.phase).toBe('awaiting_approval');
    expect(isResearchPlanAskedHere(assistantMessage()?.id)).toBe(true);
  });

  it('sends the approved plan back as research_resume.approved_steps', async () => {
    installFetch([contentDelta('Report'), researchStatus('complete')]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research the topic', {
        research: true,
        researchResume: {
          sources: [],
          steps: [],
          approvedSteps: [
            { id: 'plan-1', type: 'search', description: 'alpha', status: 'pending' },
          ],
          planMessageId: 'plan-message',
          restartsCancelledPlan: true,
        },
      });
    });

    expect(completionBodies()[0]?.['research_resume']).toEqual({
      sources: [],
      steps: [],
      plan_message_id: 'plan-message',
      restarts_cancelled_plan: true,
      approved_steps: [{ id: 'plan-1', type: 'search', description: 'alpha', status: 'pending' }],
    });
  });

  it('sends back the run id the plan carried when the approval replaces that answer', async () => {
    const runId = '11111111-1111-4111-8111-111111111111';
    installFetch([
      researchStatus('planning'),
      {
        choices: [
          {
            delta: {
              x_research_plan: {
                run_id: runId,
                steps: [{ id: 'plan-1', type: 'search', description: 'alpha', status: 'pending' }],
              },
            },
            index: 0,
          },
        ],
      },
      researchStatus('awaiting_approval'),
    ]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research the topic', { research: true });
    });
    const planned = assistantMessage();
    expect(planned).toBeDefined();

    installFetch([contentDelta('Report'), researchStatus('complete')]);
    await act(async () => {
      await result.current.sendMessage('research the topic', {
        research: true,
        researchResume: {
          sources: [],
          steps: [],
          approvedSteps: [
            { id: 'plan-1', type: 'search', description: 'alpha', status: 'pending' },
          ],
        },
        replacesMessageIds: [planned!.id],
      });
    });

    expect(completionBodies()[0]?.['research_resume']).toMatchObject({ run_id: runId });
  });

  it('sends a run id the caller names', async () => {
    installFetch([contentDelta('Report'), researchStatus('complete')]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research the topic', {
        research: true,
        researchResume: { sources: [], steps: [], runId: 'run-named' },
      });
    });

    expect(completionBodies()[0]?.['research_resume']).toMatchObject({ run_id: 'run-named' });
  });

  it('never attaches resume material to a non-research send', async () => {
    installFetch([contentDelta('plain answer')]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('hello', {
        researchResume: { sources: [{ url: 'https://a.com' }], steps: [] },
      });
    });

    expect(completionBodies()[0]?.['research_resume']).toBeUndefined();
  });

  it('bills the retry as a NEW request: its own idempotency key, no reuse of the original', async () => {
    installFetch([contentDelta('first attempt'), researchStatus('error')]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research the topic', { research: true });
    });
    const firstKey = new Headers(
      fetchCalls.find((c) => c.url.includes('/api/llm/v1/chat/completions'))?.init.headers,
    ).get('Idempotency-Key');

    installFetch([contentDelta('second attempt'), researchStatus('complete')]);
    await act(async () => {
      await result.current.sendMessage('research the topic', {
        research: true,
        researchResume: { sources: [{ url: 'https://a.com', title: 'A' }], steps: [] },
      });
    });
    const secondKey = new Headers(
      fetchCalls.find((c) => c.url.includes('/api/llm/v1/chat/completions'))?.init.headers,
    ).get('Idempotency-Key');

    expect(firstKey).toBeTruthy();
    expect(secondKey).toBeTruthy();
    expect(secondKey).not.toBe(firstKey);
  });
});

function citationDelta(url: string, title: string) {
  return { choices: [{ delta: { x_citation: { url, title } }, index: 0 }] };
}

describe('useChatStream native web search citation annotations', () => {
  it('accumulates each x_citation event in first-appearance order, deduped by url', async () => {
    installFetch([
      citationDelta('https://openai.com/index/expanding-daybreak/', 'Expanding Daybreak'),
      citationDelta(
        'https://blog.google/products/pixel-watch-5/',
        'Pixel Watch 5: Proactive assistance',
      ),
      citationDelta('https://openai.com/index/expanding-daybreak/', 'Expanding Daybreak'),
      contentDelta('Two claims, one about OpenAI [1] and one about Google [2].'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('what shipped this week');
    });

    expect(assistantMessage()?.metadata?.citations).toEqual([
      {
        type: 'url_citation',
        url: 'https://openai.com/index/expanding-daybreak/',
        title: 'Expanding Daybreak',
      },
      {
        type: 'url_citation',
        url: 'https://blog.google/products/pixel-watch-5/',
        title: 'Pixel Watch 5: Proactive assistance',
      },
    ]);
  });

  it('dedupes two spellings of one url through the same normalization the inline markers use', async () => {
    installFetch([
      citationDelta('https://openai.com/index/expanding-daybreak/', 'Expanding Daybreak'),
      citationDelta(
        'https://www.openai.com/index/expanding-daybreak?utm_source=share',
        'Expanding Daybreak (shared)',
      ),
      contentDelta('One claim about OpenAI [1].'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('what shipped this week');
    });

    expect(assistantMessage()?.metadata?.citations).toEqual([
      {
        type: 'url_citation',
        url: 'https://openai.com/index/expanding-daybreak/',
        title: 'Expanding Daybreak',
      },
    ]);
  });
});

describe('useChatStream inline citations from a provider that cites as it writes', () => {
  it('places a chip at the end of each sentence a citation arrived in', async () => {
    installFetch([
      contentDelta('Node.js 24 is the current LTS line. '),
      citationDelta('https://nodejs.org/en/about/previous-releases', 'Node.js releases'),
      contentDelta('It moves to maintenance on October 20, 2026. '),
      citationDelta('https://github.com/nodejs/release', 'nodejs/release'),
      contentDelta('Node.js 26 becomes LTS on October 28.'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('latest node lts');
    });

    const expected =
      'Node.js 24 is the current LTS line. It moves to maintenance on October 20, 2026.[1] ' +
      'Node.js 26 becomes LTS on October 28.[2]';
    await waitFor(() => expect(assistantMessage()?.content).toBe(expected));
    expect(saveBodies.at(-1)?.['content']).toBe(expected);
    expect(assistantMessage()?.metadata?.citationOffsets).toBeUndefined();
  });

  it('keeps where each citation arrived when the model numbered its own markers', async () => {
    const rtings = 'https://www.rtings.com/monitor/reviews/best';
    const dell = 'https://www.dell.com/en-us/shop/monitors';
    installFetch([
      citationDelta(rtings, 'RTINGS'),
      contentDelta('The panel peaks at 1,000 nits [3]. '),
      citationDelta(dell, 'Dell'),
      contentDelta('Dell lists it at $899 [1].'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('best monitor');
    });

    const content = 'The panel peaks at 1,000 nits [3]. Dell lists it at $899 [1].';
    await waitFor(() => expect(assistantMessage()?.content).toBe(content));
    const metadata = assistantMessage()?.metadata;
    expect(metadata?.citationOffsets?.offsets).toEqual([
      [0, rtings],
      [35, dell],
    ]);
    const { citationsByMarker } = collectMessageResearchSources(metadata, content);
    expect(citationForMarker(citationsByMarker, 3)?.url).toBe(rtings);
    expect(citationForMarker(citationsByMarker, 1)?.url).toBe(dell);
    const saved = saveBodies.find((body) => body['role'] === 'assistant');
    expect((saved?.['metadata'] as Record<string, unknown>)['citationOffsets']).toEqual(
      metadata?.citationOffsets,
    );
  });
});

function groundedSearchResults(spans: Array<{ endIndex: number; positions: number[] }>) {
  return {
    choices: [
      {
        delta: {
          x_search_results: {
            content: [
              { type: 'web_search_result', url: 'https://a.com', title: 'A', position: 1 },
              { type: 'web_search_result', url: 'https://b.com', title: 'B', position: 2 },
            ],
            citation_spans: spans,
          },
        },
        index: 0,
      },
    ],
  };
}

describe('useChatStream grounded citation spans', () => {
  it('places markers a grounded provider reported as spans onto prose that carries none', async () => {
    installFetch([
      groundedSearchResults([
        { endIndex: 13, positions: [1] },
        { endIndex: 27, positions: [2] },
      ]),
      contentDelta('Headline one. Headline two.'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('two headlines today');
    });

    await waitFor(() =>
      expect(assistantMessage()?.content).toBe('Headline one.[1] Headline two.[2]'),
    );
    expect(saveBodies.at(-1)?.['content']).toBe('Headline one.[1] Headline two.[2]');
  });

  it('leaves prose the model numbered itself untouched', async () => {
    installFetch([
      groundedSearchResults([{ endIndex: 13, positions: [1] }]),
      contentDelta('Headline one.[2] Headline two.'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('two headlines today');
    });

    await waitFor(() => expect(assistantMessage()?.content).toBe('Headline one.[2] Headline two.'));
  });

  it('ignores spans on a turn that delivered no source list', async () => {
    installFetch([
      {
        choices: [
          {
            delta: {
              x_search_results: { content: [], citation_spans: [{ endIndex: 5, positions: [1] }] },
            },
            index: 0,
          },
        ],
      },
      contentDelta('Plain answer.'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('anything');
    });

    await waitFor(() => expect(assistantMessage()?.content).toBe('Plain answer.'));
  });
});
