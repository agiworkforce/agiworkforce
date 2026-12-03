import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockBuildToolLoopStream = vi.fn();
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: (...args: unknown[]) => mockBuildToolLoopStream(...args),
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));

vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<RuntimeModule>()),
  getE2BExecutor: vi.fn(),
  pauseE2BSession: vi.fn(),
}));

const mockExecuteCloudHostStep = vi.fn();
vi.mock('@/lib/device-steps/cloud-host-executor', async (importOriginal) => ({
  ...(await importOriginal<CloudHostExecutorModule>()),
  executeCloudHostStep: (...args: unknown[]) => mockExecuteCloudHostStep(...args),
}));

// The page under a click reads as an ordinary control; the safety plane's own
// cases are in tool-loop.cloud-host-safety.test.ts.
vi.mock('@/lib/device-steps/cloud-host-safety', async (importOriginal) => ({
  ...(await importOriginal<CloudHostSafetyModule>()),
  assessCloudHostCall: vi.fn(async () => ({
    actionClass: 'interact',
    disposition: 'act',
    message: null,
    target: null,
  })),
}));

vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  logRateLimitExceeded: vi.fn(async () => undefined),
  recordAuditEvent: vi.fn(async () => undefined),
  BLOCK_APPEAL_PATH: '/support',
}));

import { runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';

type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type RuntimeModule = typeof import('@/lib/e2b/runtime');
type CloudHostExecutorModule = typeof import('@/lib/device-steps/cloud-host-executor');
type CloudHostSafetyModule = typeof import('@/lib/device-steps/cloud-host-safety');
type SecurityAuditModule = typeof import('@/lib/security-audit');

function sseStreamFrom(lines: string[]): ReadableStream {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const line of lines) controller.enqueue(encoder.encode(line));
      controller.close();
    },
  });
}

function chunk(delta: Record<string, unknown>, finishReason: string | null = null): string {
  return `data: ${JSON.stringify({
    choices: [{ index: 0, delta, finish_reason: finishReason }],
    model: 'test-model',
  })}\n\n`;
}

function callStream(name: string, args: Record<string, unknown>): ReadableStream {
  return sseStreamFrom([
    chunk({ tool_calls: [{ index: 0, id: 'call_1', function: { name, arguments: '' } }] }),
    chunk({ tool_calls: [{ index: 0, function: { arguments: JSON.stringify(args) } }] }),
    chunk({}, 'tool_calls'),
  ]);
}

const HOST = {
  userId: 'user-1',
  agentId: 'agent-1',
  conversationId: '00000000-0000-4000-8000-000000000001',
  planTier: 'max',
  rules: {},
};

function makeProcessed(withCloudHost: boolean): ProcessedRequest {
  return {
    chatSurface: 'web' as const,
    requestId: 'req-cloud',
    chatRequest: { model: 'gpt-test', messages: [], stream: true } as never,
    conversationId: undefined,
    requestedModel: 'gpt-test',
    provider: 'openai',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 1000,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'gpt-test',
    resolvedTaskType: 'general' as never,
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat' as never,
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    ...(withCloudHost ? { cloudHost: HOST } : {}),
    llmRequest: {
      model: 'gpt-test',
      messages: [{ role: 'user', content: 'open example.com and tell me the heading' }],
      max_tokens: 1000,
      stream: true,
      tools: ['device_screenshot', 'device_click', 'device_run_command'].map((name) => ({
        type: 'function',
        function: { name, description: name, parameters: { type: 'object' } },
      })),
    },
  } as unknown as ProcessedRequest;
}

async function drain(gen: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let out = '';
  for await (const value of gen) out += decoder.decode(value);
  return out;
}

describe('runToolLoop on a cloud computer turn', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
    mockExecuteCloudHostStep.mockReset();
  });

  it('runs a screen step on the cloud computer inline and shows the model the capture', async () => {
    mockExecuteCloudHostStep.mockResolvedValue({
      content: 'Screenshot of the cloud computer.',
      isError: false,
      screenshot: { mimeType: 'image/png', base64: 'iVBORw0KGgoCLOUD' },
    });
    mockBuildToolLoopStream.mockResolvedValueOnce(callStream('device_screenshot', {}));
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([chunk({ content: 'The heading is Example Domain.' }, 'stop')]),
    );

    await drain(
      runToolLoop(makeProcessed(true), {
        userId: 'user-1',
        eventSessionId: 'session-1',
        eventTurnId: 'turn-1',
      }),
    );

    expect(mockExecuteCloudHostStep).toHaveBeenCalledWith(
      HOST,
      expect.objectContaining({ qualifiedName: 'device_screenshot' }),
      undefined,
      expect.anything(),
    );
    expect(JSON.stringify(mockBuildToolLoopStream.mock.calls[1])).toContain(
      'data:image/png;base64,iVBORw0KGgoCLOUD',
    );
  });

  it('asks before a command and does not run it', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(
      callStream('device_run_command', { rootId: 'home', command: 'id' }),
    );

    const output = await drain(
      runToolLoop(makeProcessed(true), {
        userId: 'user-1',
        eventSessionId: 'session-1',
        eventTurnId: 'turn-1',
        onApprovalCheckpoint: vi.fn(async () => undefined),
      }),
    );

    expect(mockExecuteCloudHostStep).not.toHaveBeenCalled();
    expect(output).toContain('approval-requested');
  });

  it('never runs a device step on the cloud computer without a server-declared host', async () => {
    mockBuildToolLoopStream.mockResolvedValueOnce(callStream('device_screenshot', {}));
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([chunk({ content: 'I cannot see a screen.' }, 'stop')]),
    );

    await drain(
      runToolLoop(makeProcessed(false), {
        userId: 'user-1',
        eventSessionId: 'session-1',
        eventTurnId: 'turn-1',
      }),
    );

    expect(mockExecuteCloudHostStep).not.toHaveBeenCalled();
  });

  it('runs an approved command on the cloud computer when the turn resumes', async () => {
    mockExecuteCloudHostStep.mockResolvedValue({ content: 'agent', isError: false });
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([chunk({ content: 'It runs as agent.' }, 'stop')]),
    );
    const processed = makeProcessed(true);
    processed.llmRequest.messages.push({
      role: 'assistant',
      content: '',
      tool_calls: [
        {
          id: 'call_cmd',
          type: 'function',
          function: {
            name: 'device_run_command',
            arguments: JSON.stringify({ rootId: 'home', command: 'id -un' }),
          },
        },
      ],
    } as never);

    await drain(
      runToolLoop(processed, {
        userId: 'user-1',
        eventSessionId: 'session-1',
        eventTurnId: 'turn-1',
        resume: { approvals: [{ toolCallId: 'call_cmd', decision: 'approved' }] },
      }),
    );

    expect(mockExecuteCloudHostStep).toHaveBeenCalledWith(
      HOST,
      expect.objectContaining({ qualifiedName: 'device_run_command' }),
      undefined,
      expect.anything(),
    );
  });

  it('carries out a batch of cloud computer steps in the order the model gave them', async () => {
    const order: string[] = [];
    mockExecuteCloudHostStep.mockImplementation(
      async (_host: unknown, call: { qualifiedName: string }) => {
        order.push(call.qualifiedName);
        await new Promise((resolve) =>
          setTimeout(resolve, call.qualifiedName === 'device_click' ? 20 : 0),
        );
        return { content: 'ok', isError: false };
      },
    );
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([
        chunk({
          tool_calls: [
            {
              index: 0,
              id: 'call_a',
              function: { name: 'device_click', arguments: '{"x":1,"y":2}' },
            },
            { index: 1, id: 'call_b', function: { name: 'device_screenshot', arguments: '{}' } },
          ],
        }),
        chunk({}, 'tool_calls'),
      ]),
    );
    mockBuildToolLoopStream.mockResolvedValueOnce(
      sseStreamFrom([chunk({ content: 'Done.' }, 'stop')]),
    );

    await drain(
      runToolLoop(makeProcessed(true), {
        userId: 'user-1',
        eventSessionId: 'session-1',
        eventTurnId: 'turn-1',
      }),
    );

    expect(order).toEqual(['device_click', 'device_screenshot']);
  });
});
