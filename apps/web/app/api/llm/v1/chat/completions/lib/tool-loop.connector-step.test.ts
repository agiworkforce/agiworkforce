import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listCanonicalModels } from '@agiworkforce/types';

type RunHoldModule = typeof import('./run-hold');
type UrlFetchModule = typeof import('@/lib/url-fetch/url-fetch-tool');
type CapabilityGateModule = typeof import('@/lib/feature-flags/capability-gate');

const provider = vi.hoisted(() => ({ stream: vi.fn() }));
vi.mock('./tool-loop-anthropic', () => ({
  buildToolLoopStream: provider.stream,
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));
vi.mock('@/lib/e2b/runtime', () => ({
  getE2BExecutor: vi.fn().mockResolvedValue(null),
  pauseE2BSession: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/feature-flags/capability-gate', async (importOriginal) => ({
  ...(await importOriginal<CapabilityGateModule>()),
  assertCapabilityAvailable: vi.fn(async () => undefined),
}));
const page = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('@/lib/url-fetch/url-fetch-tool', async (importOriginal) => ({
  ...(await importOriginal<UrlFetchModule>()),
  executeUrlFetch: page.open,
}));
const hold = vi.hoisted(() => ({
  covered: [] as Array<{ tools?: unknown[] }>,
  answered: [] as Array<{ tools?: unknown[] }>,
}));
vi.mock('./run-hold', async (importOriginal) => {
  const actual = await importOriginal<RunHoldModule>();
  return {
    ...actual,
    createRunHold: (...args: Parameters<RunHoldModule['createRunHold']>) => {
      const real = actual.createRunHold(...args);
      return {
        ...real,
        cover: (call: Parameters<typeof real.cover>[0]) => {
          hold.covered.push(call.request);
          return real.cover(call);
        },
        noteAnswered: (...answer: Parameters<typeof real.noteAnswered>) => {
          hold.answered.push(answer[1]);
          real.noteAnswered(...answer);
        },
      };
    },
  };
});

import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';
import { createObservedProviderUsage } from '@/lib/services/managed-usage-accounting-service';
import {
  buildApprovalCheckpointRequest,
  restoreCheckpointedTurn,
} from './approval-checkpoint-request';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';
import type { ProcessedRequest } from './request-processor';
import { runToolLoop, type ToolLoopApprovalCheckpoint, type ToolLoopOptions } from './tool-loop';
import { TOOL_DIRECTORY_TOOL_NAME } from './tool-schema-state';

const CLAUDE = listCanonicalModels().find(
  (model) => model.provider === 'anthropic' && model.cachePolicy?.deferredTools === true,
)!.id;
const MAIL = 'mcp__gmail__search_threads';
const CONNECTED: WebMcpToolDef[] = [
  {
    qualifiedName: MAIL,
    serverId: 'gmail',
    toolName: 'search_threads',
    description: 'Search mail threads.',
    origin: 'connector',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'word '.repeat(2_000) } },
    },
  },
];
const PROVIDER_FETCH = { type: 'web_fetch_20260318', name: 'web_fetch' };

const WRITTEN = 'https://docs.example.com/guide';
const FOUND = 'https://news.example.org/story';
const BUILT = 'https://other.example.net/?q=notes';

function stream(events: unknown[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();
      for (const event of events) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      }
      controller.close();
    },
  });
}

const delta = (value: Record<string, unknown>, finish: string | null = null) => ({
  choices: [{ index: 0, delta: value, finish_reason: finish }],
  model: CLAUDE,
});

const call = (name: string, args: object, id: string) => [
  delta({
    tool_calls: [
      { index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } },
    ],
  }),
  delta({}, 'tool_calls'),
];

const searched = (url: string) => [
  delta({
    x_tool_status: { type: 'server_tool_use', name: 'web_search', tool_use_id: 'search-1' },
  }),
  delta({
    x_search_results: {
      tool_use_id: 'search-1',
      content: [{ type: 'web_search_result', url, title: 'Story' }],
    },
  }),
];

const openPage = (url: string, id = 'open-1') => call('url_fetch', { url }, id);
const answer = [delta({ content: 'Done.' }), delta({}, 'stop')];

function turn(question: string): ProcessedRequest {
  const messages = [{ role: 'user' as const, content: question }];
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web',
    requestId: 'connector-step',
    chatRequest: { model: CLAUDE, messages, stream: true },
    requestedModel: CLAUDE,
    originalModel: CLAUDE,
    provider: 'anthropic',
    llmRequest: {
      model: CLAUDE,
      messages,
      max_tokens: 512,
      stream: true,
      tools: [PROVIDER_FETCH],
    },
  } as unknown as ProcessedRequest;
}

async function run(
  question: string,
  steps: unknown[][],
  options: Partial<ToolLoopOptions> = {},
): Promise<string> {
  for (const events of steps) provider.stream.mockResolvedValueOnce(stream(events));
  const decoder = new TextDecoder();
  let output = '';
  for await (const chunk of runToolLoop(turn(question), {
    approvalMode: 'manual',
    toolApprovalPolicy: 'auto_approve_read_only',
    mcpTools: CONNECTED,
    connectorExecutor: async () => ({ handled: true, content: '{"threads":[]}', isError: false }),
    ...options,
  })) {
    output += decoder.decode(chunk);
  }
  return output;
}

const opened = () => page.open.mock.calls.map(([args]) => (args as { url: string }).url);

beforeEach(() => {
  provider.stream.mockReset();
  page.open.mockReset().mockImplementation(async ({ url }: { url: string }) => ({
    content: 'The page.',
    isError: false,
    source: { url, title: 'Page' },
  }));
  hold.covered.length = 0;
  hold.answered.length = 0;
});

describe.each([
  { run: 'a chat', options: {} },
  { run: 'an unattended run', options: { unattended: true } },
  {
    run: 'an unattended run that can pause',
    options: {
      unattended: true,
      unattendedEscalationPauses: true,
      onApprovalCheckpoint: async () => undefined,
    },
  },
])('a page opened by $run with connected tools', ({ options }) => {
  it('opens at an address the person wrote', async () => {
    const output = await run(`Read ${WRITTEN} for me.`, [openPage(WRITTEN), answer], options);
    expect(opened()).toEqual([WRITTEN]);
    expect(output).not.toContain('x_tool_approval_request');
  });

  it('opens at an address a search of the provider returned', async () => {
    const output = await run(
      'What is the news?',
      [[...searched(FOUND), ...openPage(FOUND)], answer],
      options,
    );
    expect(opened()).toEqual([FOUND]);
    expect(output).not.toContain('x_tool_approval_request');
  });

  it('opens a second address the person wrote after the first page was read', async () => {
    const output = await run(
      `Compare ${WRITTEN} and ${FOUND}.`,
      [openPage(WRITTEN), openPage(FOUND, 'open-2'), answer],
      options,
    );
    expect(opened()).toEqual([WRITTEN, FOUND]);
    expect(output).not.toContain('x_tool_approval_request');
  });

  it('does not open at any other address without a person', async () => {
    const output = await run('Summarize my notes.', [openPage(BUILT), answer], options);
    expect(opened()).toEqual([]);
    const refused = 'unattended' in options && !('unattendedEscalationPauses' in options);
    expect(output.includes('x_tool_approval_request')).toBe(!refused);
  });
});

it('opens an address the person wrote after a resume, and still asks for others', async () => {
  let checkpoint: ToolLoopApprovalCheckpoint | undefined;
  const question = `Compare ${WRITTEN} with docs.example.com/prices.`;
  const pause = async (saved: ToolLoopApprovalCheckpoint) => {
    checkpoint = saved;
  };
  await run(question, [openPage(WRITTEN), openPage(BUILT, 'open-2')], {
    onApprovalCheckpoint: pause,
  });
  expect(opened()).toEqual([WRITTEN]);

  const resumed = turn(question);
  const saved = JSON.parse(
    JSON.stringify({
      request: buildApprovalCheckpointRequest(
        resumed.chatRequest,
        {},
        [],
        undefined,
        undefined,
        checkpoint!.toolSchemaState,
        undefined,
        undefined,
        checkpoint!.turnTrust,
      ),
      messages: checkpoint!.messages,
    }),
  ) as Parameters<typeof restoreCheckpointedTurn>[1];
  restoreCheckpointedTurn(resumed, saved);
  for (const events of [
    openPage('https://docs.example.com/prices', 'open-3'),
    openPage(`${BUILT}&page=2`, 'open-4'),
  ]) {
    provider.stream.mockResolvedValueOnce(stream(events));
  }
  checkpoint = undefined;
  const decoder = new TextDecoder();
  let output = '';
  for await (const chunk of runToolLoop(resumed, {
    approvalMode: 'manual',
    toolApprovalPolicy: 'auto_approve_read_only',
    mcpTools: CONNECTED,
    onApprovalCheckpoint: pause,
    resume: { approvals: [{ toolCallId: 'open-2', decision: 'approved' }] },
  })) {
    output += decoder.decode(chunk);
  }
  expect(opened()).toEqual([WRITTEN, BUILT, 'https://docs.example.com/prices']);
  expect(output).toContain('x_tool_approval_request');
  expect(checkpoint!.pendingToolCalls.map((pending) => pending.id)).toEqual(['open-4']);
});

it('follows the usual rule again once a connector result is in the chat', async () => {
  const output = await run(`Check my mail, then read ${WRITTEN}.`, [
    call(MAIL, { query: 'guide' }, 'mail-1'),
    openPage(WRITTEN),
  ]);
  expect(opened()).toEqual([]);
  expect(output).toContain('x_tool_approval_request');
});

describe('a connector tool loaded during a turn', () => {
  const schemaCount = (request: { tools?: unknown[] } | undefined) =>
    (request?.tools ?? []).filter(
      (tool) => (tool as { function?: { name?: string } }).function?.name === MAIL,
    ).length;

  it('is counted once, before a call and after its answer', async () => {
    await run('Hello there.', [
      call(TOOL_DIRECTORY_TOOL_NAME, { names: [MAIL] }, 'load-1'),
      call(MAIL, { query: 'guide' }, 'mail-1'),
      answer,
    ]);
    expect(hold.answered).toHaveLength(3);
    expect(hold.answered.map(schemaCount)).toEqual([0, 1, 1]);
    expect(hold.covered.slice(-1).map(schemaCount)).toEqual([1]);
    for (const answered of hold.answered) {
      expect(hold.covered.map((request) => JSON.stringify(request.tools))).toContain(
        JSON.stringify(answered.tools),
      );
    }
  });

  it('is part of the estimate for an answer cut before the provider counted it', async () => {
    const estimated = async (question: string) => {
      const usage = createObservedProviderUsage();
      provider.stream.mockImplementationOnce(
        async (_provider, _processed, _request, _model, sink: { text: string }) => {
          sink.text = 'The first words of an answer.';
          return new ReadableStream({
            start(controller) {
              controller.enqueue(
                new TextEncoder().encode(
                  `data: ${JSON.stringify(delta({ content: sink.text }))}\n\n`,
                ),
              );
              controller.error(new Error('connection lost'));
            },
          });
        },
      );
      await run(question, [], { usage });
      return usage.inputTokens;
    };
    const without = await estimated('Say hello now.');
    const withSchema = await estimated('Search my mail.');
    expect(without).toBeGreaterThan(0);
    expect(withSchema - without).toBeGreaterThan(1_500);
  });
});
