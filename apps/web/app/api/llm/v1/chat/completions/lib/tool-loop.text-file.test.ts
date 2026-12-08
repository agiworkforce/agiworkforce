import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  OFFICE_FILE_FORMATS_NEED_PAID_PLAN_MESSAGE,
  createTextFileToolDefinition,
} from '@/lib/services/managed-office-file-service';

type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type E2BRuntimeModule = typeof import('@/lib/e2b/runtime');
type GeneratedFilePersistModule = typeof import('@/lib/server/generated-file-persist');

const provider = vi.hoisted(() => ({ stream: vi.fn() }));
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: provider.stream,
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));

vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<E2BRuntimeModule>()),
  getE2BExecutor: vi.fn().mockResolvedValue(null),
  pauseE2BSession: vi.fn().mockResolvedValue(undefined),
}));

const persistence = vi.hoisted(() => ({ persist: vi.fn() }));
vi.mock('@/lib/server/generated-file-persist', async (importOriginal) => ({
  ...(await importOriginal<GeneratedFilePersistModule>()),
  persistGeneratedFileBytes: persistence.persist,
  MAX_GENERATED_FILE_BYTES: 20 * 1024 * 1024,
}));

import { runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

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

function fileToolCallStream(args: Record<string, unknown>): ReadableStream<Uint8Array> {
  return stream([
    {
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id: 'call_file_1',
                type: 'function',
                function: { name: 'create_office_file', arguments: JSON.stringify(args) },
              },
            ],
          },
          index: 0,
        },
      ],
      model: 'test-model',
    },
    { choices: [{ delta: {}, finish_reason: 'tool_calls', index: 0 }], model: 'test-model' },
  ]);
}

function finalStream(): ReadableStream<Uint8Array> {
  return stream([
    {
      choices: [{ delta: { content: 'The file is attached.' }, index: 0 }],
      model: 'test-model',
    },
    { choices: [{ delta: {}, finish_reason: 'stop', index: 0 }], model: 'test-model' },
  ]);
}

function makeProcessed(): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'req-text-file',
    subscriptionTier: 'free',
    chatRequest: {
      model: 'test-model',
      messages: [{ role: 'user', content: 'Make me a summary file.' }],
      stream: true,
      office_creation: true,
    },
    conversationId: undefined,
    requestedModel: 'test-model',
    provider: 'openai',
    organizationId: '11111111-1111-4111-8111-111111111111',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 512,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'test-model',
    resolvedTaskType: 'general',
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat',
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model: 'test-model',
      messages: [{ role: 'user', content: 'Make me a summary file.' }],
      max_tokens: 512,
      stream: true,
      tools: [createTextFileToolDefinition()],
    },
  } as ProcessedRequest;
}

async function collect(generator: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let output = '';
  for await (const chunk of generator) output += decoder.decode(chunk);
  return output;
}

describe('text file tool loop on the Free plan', () => {
  beforeEach(() => {
    provider.stream.mockReset();
    persistence.persist.mockReset();
  });

  it('stores a Markdown file the model wrote and emits a download card', async () => {
    provider.stream
      .mockResolvedValueOnce(
        fileToolCallStream({ format: 'md', filename: 'summary', content: '# Summary\n\n- One' }),
      )
      .mockResolvedValueOnce(finalStream());
    persistence.persist.mockResolvedValue({
      ok: true,
      file: {
        id: 'asset-md',
        file_name: 'summary.md',
        mime_type: 'text/markdown',
        uri: '/api/files/asset-md',
        byte_count: 17,
        kind: 'markdown',
        checksum_sha256: 'b'.repeat(64),
        surface: 'artifact',
        previewable: true,
      },
    });

    const output = await collect(
      runToolLoop(makeProcessed(), { approvalMode: 'auto', userId: 'user-1' }),
    );

    expect(persistence.persist).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        filename: 'summary.md',
        mimeType: 'text/markdown',
        provider: 'agi-managed-office',
      }),
    );
    const persisted = persistence.persist.mock.calls[0]?.[0] as { data: Buffer };
    expect(persisted.data.toString('utf8')).toBe('# Summary\n\n- One');
    expect(output).toContain('x_generated_files');
    expect(output).toContain('/api/files/asset-md');
  });

  it('refuses an Office format with the upgrade line and stores nothing', async () => {
    provider.stream
      .mockResolvedValueOnce(
        fileToolCallStream({ format: 'docx', filename: 'plan', title: 'Plan', content: 'Plan' }),
      )
      .mockResolvedValueOnce(finalStream());

    const output = await collect(
      runToolLoop(makeProcessed(), { approvalMode: 'auto', userId: 'user-1' }),
    );

    expect(persistence.persist).not.toHaveBeenCalled();
    expect(output).toContain('"status":"completed"');
    expect(output).not.toContain('"status":"failed"');
    const secondRequest = provider.stream.mock.calls[1]?.[2] as ProcessedRequest['llmRequest'];
    const result = secondRequest.messages.find(
      (message) => message.role === 'tool' && message.tool_call_id === 'call_file_1',
    );
    expect(String(result?.content)).toContain(OFFICE_FILE_FORMATS_NEED_PAID_PLAN_MESSAGE);
  });
});
