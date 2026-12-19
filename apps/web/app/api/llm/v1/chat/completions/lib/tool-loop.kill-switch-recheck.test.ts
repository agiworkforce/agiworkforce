import { beforeEach, describe, expect, it, vi } from 'vitest';
type UrlFetchModule = typeof import('@/lib/url-fetch/url-fetch-tool');
type ImageChatModule = typeof import('@/app/api/media/image/lib/image-chat-tools');

const mocks = vi.hoisted(() => ({
  stream: vi.fn(),
  assertCapabilityAvailable: vi.fn(),
  executeUrlFetch: vi.fn(),
  executeImageChatTool: vi.fn(),
}));

vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: mocks.stream,
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<RuntimeModule>()),
  getE2BExecutor: vi.fn().mockResolvedValue(null),
  pauseE2BSession: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/feature-flags/capability-gate', () => ({
  assertCapabilityAvailable: mocks.assertCapabilityAvailable,
  readKillSwitchGate: vi.fn(),
}));
vi.mock('@/lib/url-fetch/url-fetch-tool', async (importOriginal) => ({
  ...(await importOriginal<UrlFetchModule>()),
  executeUrlFetch: mocks.executeUrlFetch,
}));
vi.mock('@/app/api/media/image/lib/image-chat-tools', async (importOriginal) => ({
  ...(await importOriginal<ImageChatModule>()),
  executeImageChatTool: mocks.executeImageChatTool,
}));

import { GENERATE_IMAGE_TOOL_NAME } from '@agiworkforce/types';
import { createError } from '@/lib/errors';
import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';
import { URL_FETCH_TOOL, urlFetchToolDef } from '@/lib/url-fetch/url-fetch-tool';
import { runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type RuntimeModule = typeof import('@/lib/e2b/runtime');

const SUBJECT: FlagSubject = {
  userId: 'user-1',
  workspaceId: null,
  role: null,
  plan: 'premium',
  region: null,
  country: null,
  surface: 'web',
  clientVersion: null,
};
const SWITCHED_OFF =
  'Web search is temporarily switched off while we investigate a problem with it.';

function stream(events: unknown[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')),
      );
      controller.close();
    },
  });
}

function callOf(name: string, args: Record<string, unknown>) {
  return {
    choices: [
      {
        delta: {
          tool_calls: [
            {
              index: 0,
              id: 'call-switch-1',
              type: 'function',
              function: { name, arguments: JSON.stringify(args) },
            },
          ],
        },
        index: 0,
      },
    ],
    model: 'fixture-model',
  };
}
const TOOL_CALLS_DONE = { choices: [{ delta: {}, finish_reason: 'tool_calls', index: 0 }] };
const ANSWER = [
  { choices: [{ delta: { content: 'Done.' }, index: 0 }], model: 'fixture-model' },
  { choices: [{ delta: {}, finish_reason: 'stop', index: 0 }] },
];

function makeProcessed(tools: unknown[], subject?: FlagSubject): ProcessedRequest {
  const messages = [{ role: 'user' as const, content: 'Read https://news.example/ for me.' }];
  return {
    chatSurface: 'web' as const,
    requestId: 'fixture-kill-switch',
    chatRequest: { model: 'fixture-model', messages, stream: true },
    conversationId: undefined,
    requestedModel: 'fixture-model',
    provider: 'anthropic',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 512,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'fixture-model',
    resolvedTaskType: 'general',
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat',
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    ...(subject ? { killSwitchSubject: subject } : {}),
    llmRequest: { model: 'fixture-model', messages, max_tokens: 512, stream: true, tools },
  } as ProcessedRequest;
}

async function drain(generator: AsyncGenerator<Uint8Array>): Promise<void> {
  for await (const _chunk of generator) {
    // drained for its side effects
  }
}

function toolResultSent(): string | undefined {
  const continuation = mocks.stream.mock.calls[1]?.[2] as
    { messages: Array<{ role: string; content: unknown }> } | undefined;
  const result = continuation?.messages.find((message) => message.role === 'tool');
  return typeof result?.content === 'string' ? result.content : JSON.stringify(result?.content);
}

beforeEach(() => {
  mocks.stream.mockReset();
  mocks.assertCapabilityAvailable.mockReset().mockResolvedValue(undefined);
  mocks.executeUrlFetch.mockReset().mockResolvedValue({
    ok: true,
    url: 'https://news.example/',
    title: 'News',
    content: 'Headlines.',
  });
  mocks.executeImageChatTool.mockReset();
});

describe('an operator kill switch read again when a switchable tool runs (S-F57)', () => {
  it('refuses a page fetch once web search is switched off, without fetching', async () => {
    mocks.assertCapabilityAvailable.mockRejectedValue(
      createError.serviceUnavailable(SWITCHED_OFF).asUserSafe(),
    );
    mocks.stream
      .mockResolvedValueOnce(
        stream([callOf(URL_FETCH_TOOL, { url: 'https://news.example/' }), TOOL_CALLS_DONE]),
      )
      .mockResolvedValueOnce(stream(ANSWER));

    await drain(
      runToolLoop(makeProcessed([urlFetchToolDef()], SUBJECT), {
        approvalMode: 'auto',
        toolApprovalPolicy: 'autonomous',
        userId: 'user-1',
      }),
    );

    expect(mocks.assertCapabilityAvailable).toHaveBeenCalledWith(
      SUBJECT,
      'canUseWebSearch',
      'Web search',
    );
    expect(mocks.executeUrlFetch).not.toHaveBeenCalled();
    expect(toolResultSent()).toContain(SWITCHED_OFF);
  });

  it('refuses when the switches cannot be read', async () => {
    mocks.assertCapabilityAvailable.mockRejectedValue(new Error('flag store down'));
    mocks.stream
      .mockResolvedValueOnce(
        stream([callOf(URL_FETCH_TOOL, { url: 'https://news.example/' }), TOOL_CALLS_DONE]),
      )
      .mockResolvedValueOnce(stream(ANSWER));

    await drain(
      runToolLoop(makeProcessed([urlFetchToolDef()], SUBJECT), {
        approvalMode: 'auto',
        toolApprovalPolicy: 'autonomous',
        userId: 'user-1',
      }),
    );

    expect(mocks.executeUrlFetch).not.toHaveBeenCalled();
    expect(toolResultSent()).toContain('Web search is unavailable right now.');
    expect(toolResultSent()).not.toContain('flag store down');
  });

  it('refuses a page fetch when the request names nobody to read the switches for', async () => {
    mocks.stream
      .mockResolvedValueOnce(
        stream([callOf(URL_FETCH_TOOL, { url: 'https://news.example/' }), TOOL_CALLS_DONE]),
      )
      .mockResolvedValueOnce(stream(ANSWER));

    await drain(
      runToolLoop(makeProcessed([urlFetchToolDef()]), {
        approvalMode: 'auto',
        toolApprovalPolicy: 'autonomous',
        userId: 'user-1',
      }),
    );

    expect(mocks.executeUrlFetch).not.toHaveBeenCalled();
    expect(toolResultSent()).toContain('Web search is unavailable right now.');
  });

  it('refuses an image once image generation is switched off, without making one', async () => {
    mocks.assertCapabilityAvailable.mockRejectedValue(
      createError.serviceUnavailable('Image generation is switched off.').asUserSafe(),
    );
    mocks.stream
      .mockResolvedValueOnce(
        stream([callOf(GENERATE_IMAGE_TOOL_NAME, { prompt: 'a lighthouse' }), TOOL_CALLS_DONE]),
      )
      .mockResolvedValueOnce(stream(ANSWER));

    await drain(
      runToolLoop(
        makeProcessed(
          [
            {
              type: 'function',
              function: {
                name: GENERATE_IMAGE_TOOL_NAME,
                parameters: { type: 'object', properties: { prompt: { type: 'string' } } },
              },
            },
          ],
          SUBJECT,
        ),
        { approvalMode: 'auto', toolApprovalPolicy: 'autonomous', userId: 'user-1' },
      ),
    );

    expect(mocks.assertCapabilityAvailable).toHaveBeenCalledWith(
      SUBJECT,
      'canUseImages',
      'Image generation',
    );
    expect(mocks.executeImageChatTool).not.toHaveBeenCalled();
  });

  it('fetches when the switch is open', async () => {
    mocks.stream
      .mockResolvedValueOnce(
        stream([callOf(URL_FETCH_TOOL, { url: 'https://news.example/' }), TOOL_CALLS_DONE]),
      )
      .mockResolvedValueOnce(stream(ANSWER));

    await drain(
      runToolLoop(makeProcessed([urlFetchToolDef()], SUBJECT), {
        approvalMode: 'auto',
        toolApprovalPolicy: 'autonomous',
        userId: 'user-1',
      }),
    );

    expect(mocks.executeUrlFetch).toHaveBeenCalledTimes(1);
  });
});
