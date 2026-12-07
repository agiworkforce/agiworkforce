import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSkillToolDefinition } from '@agiworkforce/skills';
import { listCanonicalModels } from '@agiworkforce/types';

type ClaimedUserScopeDbModule = typeof import('@/lib/server/claimed-user-scope-db');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type E2BRuntimeModule = typeof import('@/lib/e2b/runtime');

const mockBuildToolLoopStream = vi.fn();
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: (...args: unknown[]) => mockBuildToolLoopStream(...args),
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));

const mockGetE2BExecutor = vi.fn();
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<E2BRuntimeModule>()),
  getE2BExecutor: (...args: unknown[]) => mockGetE2BExecutor(...args),
  pauseE2BSession: vi.fn(),
}));

const scopedDb = vi.hoisted(() => ({ query: vi.fn(async () => []) }));
vi.mock('@/lib/server/claimed-user-scope-db', async (importOriginal) => {
  const actual = await importOriginal<ClaimedUserScopeDbModule>();
  return { ...actual, createClaimedUserScopedDb: () => scopedDb };
});
vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const actual = await importOriginal<NeonDbModule>();
  return {
    ...actual,
    getNeonDb: () => ({
      query: async () => {
        throw new Error('The service database is not part of this test.');
      },
    }),
  };
});

import { runToolLoop, sandboxReadsWaitForWrites } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

// No operator switch is defined here; the store read is kept off the stubbed network.
vi.mock('@/lib/feature-flags/capability-gate', async (importOriginal) => ({
  ...(await importOriginal<CapabilityGateModule>()),
  assertCapabilityAvailable: vi.fn(async () => undefined),
}));
import type { E2BExecutor } from '@/lib/e2b/types';
import { e2bExecutionToolDefs } from '@/lib/e2b/execution-tools';
import { RENDER_PAGES_TOOL, RENDERED_PAGES_MESSAGE_PREFIX } from '@/lib/e2b/page-render';
type CapabilityGateModule = typeof import('@/lib/feature-flags/capability-gate');

const toolModels = listCanonicalModels().filter((model) => model.capabilities.tools === true);
const VISION_MODEL = toolModels.find((model) => model.capabilities.vision === true)!.id;
const TEXT_ONLY_MODEL = toolModels.find((model) => model.capabilities.vision === false)!.id;
const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 7, 7]);
const WORK = '/home/user/.agi-render-test';
const SANDBOX_OWNER = 'user-render';

function sse(lines: unknown[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const line of lines)
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(line)}\n\n`));
      controller.close();
    },
  });
}

function renderCall(model: string) {
  return sse([
    {
      choices: [
        {
          index: 0,
          delta: {
            tool_calls: [
              {
                index: 0,
                id: 'call_render_1',
                type: 'function',
                function: {
                  name: RENDER_PAGES_TOOL,
                  arguments: JSON.stringify({ path: 'report.docx' }),
                },
              },
            ],
          },
        },
      ],
      model,
    },
    { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }], model },
  ]);
}

function answer(model: string) {
  return sse([
    { choices: [{ index: 0, delta: { content: 'The pages look right.' } }], model },
    { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], model },
  ]);
}

function executor(): E2BExecutor {
  return {
    runCode: vi.fn(),
    writeFile: vi.fn(async () => ({ ok: true, output: '' })),
    createFolder: vi.fn(),
    dispose: vi.fn(),
    listFiles: vi.fn(async () => []),
    runCommand: vi.fn(async ({ command }: { command: string }) => ({
      stdout: command.startsWith('python3')
        ? `${JSON.stringify({ pages: 2, first: 1, last: 2, dir: WORK, images: [`${WORK}/page-1.png`, `${WORK}/page-2.png`] })}\n`
        : '',
      stderr: '',
      exitCode: 0,
      ok: true,
      output: '',
    })),
    readFileBytes: vi.fn(async () => PNG),
  };
}

function processed(model: string, requestedModel: string): ProcessedRequest {
  return {
    chatSurface: 'web' as const,
    requestId: 'req-render',
    chatRequest: {
      model,
      messages: [{ role: 'user', content: 'Make the report and check it.' }],
      stream: true,
      code_execution: true,
    } as never,
    conversationId: undefined,
    requestedModel,
    provider: 'openai',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 1000,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: model,
    resolvedTaskType: 'coding' as never,
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat' as never,
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model,
      messages: [{ role: 'user', content: 'Make the report and check it.' }],
      max_tokens: 1000,
      stream: true,
      tools: e2bExecutionToolDefs({ officeRendering: true, pageRendering: true }),
    },
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
  } as unknown as ProcessedRequest;
}

async function runWith(model: string, requestedModel: string) {
  const requests: ProcessedRequest['llmRequest'][] = [];
  mockBuildToolLoopStream
    .mockImplementationOnce(async (...args: unknown[]) => {
      requests.push(JSON.parse(JSON.stringify(args[2])) as ProcessedRequest['llmRequest']);
      return renderCall(model);
    })
    .mockImplementationOnce(async (...args: unknown[]) => {
      requests.push(JSON.parse(JSON.stringify(args[2])) as ProcessedRequest['llmRequest']);
      return answer(model);
    });
  const decoder = new TextDecoder();
  let output = '';
  for await (const chunk of runToolLoop(processed(model, requestedModel), {
    approvalMode: 'auto',
    userId: SANDBOX_OWNER,
  })) {
    output += decoder.decode(chunk);
  }
  return { requests, output };
}

describe('render_pages in the tool loop', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
    mockGetE2BExecutor.mockReset();
    mockGetE2BExecutor.mockResolvedValue(executor());
    vi.stubEnv('AGI_E2B_EXECUTION', '1');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('puts the rendered pages in front of the serving model when it has vision', async () => {
    const { requests, output } = await runWith(VISION_MODEL, TEXT_ONLY_MODEL);

    expect(requests).toHaveLength(2);
    const messages = requests[1]!.messages;
    const toolIndex = messages.findIndex((message) => message.role === 'tool');
    expect(messages[toolIndex]?.content).toContain('Rendered pages 1–2 of 2 from report.docx');
    const pages = messages[toolIndex + 1];
    expect(pages?.role).toBe('user');
    expect(pages?.content.startsWith(RENDERED_PAGES_MESSAGE_PREFIX)).toBe(true);
    const images = (pages?.multimodal_content ?? []).filter(
      (part) => (part as { type?: string }).type === 'image_url',
    );
    expect(images).toHaveLength(2);
    expect(JSON.stringify(images[0])).toContain('data:image/png;base64,');
    expect(output).not.toContain('data:image/png;base64,');
    expect(output).toContain('The pages look right.');
    expect(output).toContain('"summary":"Checking document pages"');
  });

  it('tells a serving model without vision that it cannot see the pages, and sends no images', async () => {
    const { requests } = await runWith(TEXT_ONLY_MODEL, VISION_MODEL);

    const messages = requests[1]!.messages;
    const tool = messages.find((message) => message.role === 'tool');
    expect(tool?.content).toContain('cannot view images');
    expect(JSON.stringify(messages)).not.toContain('data:image/png;base64,');
  });
});

describe('the sandbox path on a deck turn', () => {
  function call(model: string, id: string, name: string, args: Record<string, unknown>) {
    return sse([
      {
        choices: [
          {
            index: 0,
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id,
                  type: 'function',
                  function: { name, arguments: JSON.stringify(args) },
                },
              ],
            },
          },
        ],
        model,
      },
      { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }], model },
    ]);
  }

  function deckExecutor(): E2BExecutor {
    let deckSaved = false;
    const base = executor();
    return {
      ...base,
      runCode: vi.fn(async () => {
        deckSaved = true;
        return { ok: true, output: 'saved' };
      }),
      listFiles: vi.fn(async (path: string) =>
        deckSaved && path === '/home/user'
          ? [
              {
                path: '/home/user/Composting.pptx',
                name: 'Composting.pptx',
                isDir: false,
                byteSize: 900,
                modifiedAt: '2026-11-27T01:00:00.000Z',
              },
            ]
          : [],
      ),
    };
  }

  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
    mockGetE2BExecutor.mockReset();
    mockGetE2BExecutor.mockResolvedValue(deckExecutor());
    vi.stubEnv('AGI_E2B_EXECUTION', '1');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('keeps the file tool from the model, labels the run, and asks for a look at the saved deck', async () => {
    const officeTool = {
      type: 'function',
      function: { name: 'create_office_file', parameters: { type: 'object' } },
    };
    const turn = processed(VISION_MODEL, VISION_MODEL);
    turn.llmRequest.tools = [
      ...(turn.llmRequest.tools ?? []),
      officeTool,
      createSkillToolDefinition(),
    ];
    const requests: ProcessedRequest['llmRequest'][] = [];
    const steps = [
      call(VISION_MODEL, 'call_office_1', 'create_office_file', { format: 'pptx' }),
      call(VISION_MODEL, 'call_code_1', 'execute_code', {
        language: 'python',
        code: 'build()',
        description: 'Build and check the deck',
      }),
      call(VISION_MODEL, 'call_render_2', RENDER_PAGES_TOOL, { path: 'Composting.pptx' }),
      answer(VISION_MODEL),
    ];
    for (const step of steps) {
      mockBuildToolLoopStream.mockImplementationOnce(async (...args: unknown[]) => {
        requests.push(JSON.parse(JSON.stringify(args[2])) as ProcessedRequest['llmRequest']);
        return step;
      });
    }
    const decoder = new TextDecoder();
    let output = '';
    for await (const chunk of runToolLoop(turn, {
      approvalMode: 'auto',
      userId: SANDBOX_OWNER,
    })) {
      output += decoder.decode(chunk);
    }

    const toolResult = (index: number, id: string) =>
      requests[index]!.messages.find(
        (message) => message.role === 'tool' && message.tool_call_id === id,
      )?.content;
    for (const request of requests) {
      expect(JSON.stringify(request.tools)).not.toContain('create_office_file');
    }
    expect(toolResult(1, 'call_office_1')).toContain('create_office_file is not offered');
    expect(toolResult(2, 'call_code_1')).toContain(
      'Composting.pptx was saved and not yet looked at',
    );
    expect(output).toContain('"summary":"Build and check the deck"');
    expect(toolResult(3, 'call_render_2')).toContain('Rendered pages');
    expect(toolResult(3, 'call_render_2')).not.toContain('not yet looked at');
  });
});

describe('ordering within one step', () => {
  it('keeps a sandbox read behind a sandbox write and leaves other reads parallel', () => {
    const waits = sandboxReadsWaitForWrites([
      { qualifiedName: 'execute_code' },
      { qualifiedName: RENDER_PAGES_TOOL },
      { qualifiedName: 'web_search' },
    ]);
    expect(waits({ qualifiedName: RENDER_PAGES_TOOL })).toBe(true);
    expect(waits({ qualifiedName: 'read_file' })).toBe(true);
    expect(waits({ qualifiedName: 'web_search' })).toBe(false);
    expect(
      sandboxReadsWaitForWrites([{ qualifiedName: RENDER_PAGES_TOOL }])({
        qualifiedName: RENDER_PAGES_TOOL,
      }),
    ).toBe(false);
  });

  it('runs the build before the render the model asked for in the same step', async () => {
    const order: string[] = [];
    const base = executor();
    mockBuildToolLoopStream.mockReset();
    mockGetE2BExecutor.mockReset();
    mockGetE2BExecutor.mockResolvedValue({
      ...base,
      runCode: vi.fn(async () => {
        order.push('build');
        return { ok: true, output: 'saved' };
      }),
      runCommand: vi.fn(async (input: { command: string }) => {
        if (input.command.startsWith('python3')) order.push('render');
        return base.runCommand!(input);
      }),
    });
    vi.stubEnv('AGI_E2B_EXECUTION', '1');
    const model = VISION_MODEL;
    mockBuildToolLoopStream
      .mockImplementationOnce(async () =>
        sse([
          {
            choices: [
              {
                index: 0,
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: 'call_build',
                      type: 'function',
                      function: {
                        name: 'execute_code',
                        arguments: JSON.stringify({
                          language: 'python',
                          code: 'build()',
                          description: 'Build the deck',
                        }),
                      },
                    },
                    {
                      index: 1,
                      id: 'call_render',
                      type: 'function',
                      function: {
                        name: RENDER_PAGES_TOOL,
                        arguments: JSON.stringify({ path: 'report.docx' }),
                      },
                    },
                  ],
                },
              },
            ],
            model,
          },
          { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }], model },
        ]),
      )
      .mockImplementationOnce(async () => answer(model));

    for await (const chunk of runToolLoop(processed(model, model), {
      approvalMode: 'auto',
      userId: SANDBOX_OWNER,
    })) {
      void chunk;
    }
    vi.unstubAllEnvs();

    expect(order).toEqual(['build', 'render']);
  });
});
